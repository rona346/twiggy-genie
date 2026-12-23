import {
  cartItems,
  carts,
  dishes,
  orderConfirmations,
  orderItems,
  orders,
  restaurants,
} from "@twiggy-genie/database/schema";
import {
  hasAllergenConflict,
  HIGH_VALUE_ORDER_THRESHOLD_INR,
  isDishAllowedForDiet,
} from "@twiggy-genie/shared";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { getDb } from "../db.js";
import { ApiError } from "../errors.js";
import { calculateEta } from "../eta.js";
import { requireAuth } from "../middleware/auth.js";
import {
  computeCartHash,
  generateConfirmationId,
  generateHighValueReconfirmationId,
  type CartSnapshot,
} from "../security.js";

const CONFIRMATION_TTL_MS = 10 * 60 * 1000; // 10 minutes
const CANCELLABLE_STATUSES = new Set(["PLACED", "ACCEPTED", "PREPARING"]);

const PlaceOrderSchema = z.object({
  confirmation_id: z.string().min(1),
  approve_budget_overrun: z.boolean().optional(),
});

export function createOrdersRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // POST /api/orders/preview — creates a pre-order confirmation bound to user_id & cart_id
  router.post("/preview", async (req, res, next) => {
    try {
      const auth = req.auth!;
      const db = getDb();

      const activeCarts = await db
        .select()
        .from(carts)
        .where(and(eq(carts.user_id, auth.user_id), eq(carts.status, "active")))
        .limit(1);

      const cart = activeCarts[0];
      if (!cart || !cart.restaurant_id) {
        throw new ApiError(400, "CART_EMPTY", "Your active cart is empty");
      }

      const [restaurant] = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, cart.restaurant_id))
        .limit(1);

      if (!restaurant) {
        throw new ApiError(404, "RESTAURANT_NOT_FOUND", "Restaurant not found");
      }
      if (!restaurant.is_open) {
        throw new ApiError(
          409,
          "RESTAURANT_CLOSED",
          `Restaurant ${restaurant.name} is currently closed`,
        );
      }

      const items = await db
        .select({
          dish_id: dishes.id,
          dish_name: dishes.name,
          quantity: cartItems.quantity,
          unit_price: dishes.price,
          veg_type: dishes.veg_type,
          jain_friendly: dishes.jain_friendly,
          allergens: dishes.allergens,
          prep_minutes: dishes.prep_minutes,
        })
        .from(cartItems)
        .innerJoin(dishes, eq(cartItems.dish_id, dishes.id))
        .where(eq(cartItems.cart_id, cart.id));

      if (items.length === 0) {
        throw new ApiError(400, "CART_EMPTY", "Your active cart is empty");
      }

      for (const item of items) {
        if (!isDishAllowedForDiet(auth.profile.diet, item)) {
          throw new ApiError(
            400,
            "DIET_VIOLATION",
            `Dish ${item.dish_name} violates diet '${auth.profile.diet}'`,
          );
        }
        if (hasAllergenConflict(auth.profile.allergens, item.allergens)) {
          throw new ApiError(
            400,
            "ALLERGEN_CONFLICT",
            `Dish ${item.dish_name} conflicts with your allergen restrictions`,
          );
        }
      }

      const totalAmount = items.reduce((sum, i) => sum + i.unit_price * i.quantity, 0);
      const maxPrepMinutes = Math.max(...items.map((i) => i.prep_minutes));
      const eta = calculateEta(
        maxPrepMinutes,
        restaurant.lat,
        restaurant.lng,
        restaurant.city,
        auth.profile.delivery_lat,
        auth.profile.delivery_lng,
      );

      const snapshot: CartSnapshot = {
        restaurant_id: restaurant.id,
        items: items.map((i) => ({
          dish_id: i.dish_id,
          dish_name: i.dish_name,
          quantity: i.quantity,
          unit_price: i.unit_price,
        })),
        total_amount: totalAmount,
        delivery_address: auth.profile.delivery_address,
      };
      const cartHash = computeCartHash(snapshot);
      const requiresHighValue = totalAmount > HIGH_VALUE_ORDER_THRESHOLD_INR;
      const confirmationId = generateConfirmationId();
      const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);

      await db.insert(orderConfirmations).values({
        id: confirmationId,
        user_id: auth.user_id,
        cart_id: cart.id,
        confirmed_total: totalAmount,
        cart_snapshot: snapshot,
        cart_hash: cartHash,
        requires_high_value_reconfirmation: requiresHighValue,
        expires_at: expiresAt,
      });

      const exceedsBudget = auth.profile.budget !== null && totalAmount > auth.profile.budget;

      res.status(200).json({
        confirmation_id: confirmationId,
        cart_id: cart.id,
        restaurant_id: restaurant.id,
        total_amount: totalAmount,
        ...eta,
        delivery_address: auth.profile.delivery_address,
        address_required: !auth.profile.delivery_address,
        saved_budget: auth.profile.budget,
        exceeds_budget: exceedsBudget,
        budget_overrun_amount: exceedsBudget ? totalAmount - auth.profile.budget! : 0,
        requires_high_value_reconfirmation: requiresHighValue,
        high_value_threshold: HIGH_VALUE_ORDER_THRESHOLD_INR,
        expires_at: expiresAt.toISOString(),
        items: snapshot.items,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/orders/confirmations/:id/reconfirm-high-value — stage 2 confirmation (> ₹2,000)
  router.post("/confirmations/:id/reconfirm-high-value", async (req, res, next) => {
    try {
      const auth = req.auth!;
      const confirmationId = String(req.params.id);
      const db = getDb();

      const now = new Date();
      const reconfId = generateHighValueReconfirmationId();

      const [updated] = await db
        .update(orderConfirmations)
        .set({
          high_value_reconfirmed_at: now,
          high_value_reconfirmation_id: reconfId,
        })
        .where(
          and(
            eq(orderConfirmations.id, confirmationId),
            eq(orderConfirmations.user_id, auth.user_id),
            isNull(orderConfirmations.consumed_at),
            gt(orderConfirmations.expires_at, now),
          ),
        )
        .returning({
          id: orderConfirmations.id,
          confirmed_total: orderConfirmations.confirmed_total,
          requires_high_value_reconfirmation: orderConfirmations.requires_high_value_reconfirmation,
          high_value_reconfirmed_at: orderConfirmations.high_value_reconfirmed_at,
          high_value_reconfirmation_id: orderConfirmations.high_value_reconfirmation_id,
          expires_at: orderConfirmations.expires_at,
        });

      if (!updated) {
        throw new ApiError(
          409,
          "CONFIRMATION_INVALID",
          "Confirmation not found, expired, or already used",
        );
      }

      res.status(200).json({ confirmation: updated });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/orders — atomic confirmation consumption & order placement
  router.post("/", async (req, res, next) => {
    try {
      const auth = req.auth!;
      const input = PlaceOrderSchema.parse(req.body);
      const db = getDb();

      if (!auth.profile.delivery_address) {
        throw new ApiError(
          400,
          "DELIVERY_ADDRESS_REQUIRED",
          "A delivery address is required before placing an order",
        );
      }

      const orderResult = await db.transaction(async (tx) => {
        const now = new Date();

        // Atomically consume confirmation (user-bound, unexpired, single-use)
        const [confirmation] = await tx
          .update(orderConfirmations)
          .set({ consumed_at: now })
          .where(
            and(
              eq(orderConfirmations.id, input.confirmation_id),
              eq(orderConfirmations.user_id, auth.user_id),
              isNull(orderConfirmations.consumed_at),
              gt(orderConfirmations.expires_at, now),
            ),
          )
          .returning();

        if (!confirmation) {
          throw new ApiError(
            409,
            "CONFIRMATION_INVALID",
            "Confirmation is invalid, expired, already used, or belongs to another user",
          );
        }

        if (
          confirmation.requires_high_value_reconfirmation &&
          confirmation.high_value_reconfirmed_at === null
        ) {
          throw new ApiError(
            409,
            "HIGH_VALUE_RECONFIRMATION_REQUIRED",
            `Orders above ₹${HIGH_VALUE_ORDER_THRESHOLD_INR} require explicit high-value reconfirmation`,
          );
        }

        if (
          auth.profile.budget !== null &&
          confirmation.confirmed_total > auth.profile.budget &&
          !input.approve_budget_overrun
        ) {
          throw new ApiError(
            409,
            "BUDGET_OVERRUN_CONFIRMATION_REQUIRED",
            `Order total ₹${confirmation.confirmed_total} exceeds your saved budget of ₹${auth.profile.budget}. Explicit approval is required.`,
          );
        }

        const [cart] = await tx
          .select()
          .from(carts)
          .where(
            and(
              eq(carts.id, confirmation.cart_id),
              eq(carts.user_id, auth.user_id),
              eq(carts.status, "active"),
            ),
          )
          .limit(1);

        if (!cart || !cart.restaurant_id) {
          throw new ApiError(409, "CART_CHANGED", "Cart is no longer active");
        }

        const [restaurant] = await tx
          .select()
          .from(restaurants)
          .where(eq(restaurants.id, cart.restaurant_id))
          .limit(1);

        if (!restaurant || !restaurant.is_open) {
          throw new ApiError(
            409,
            "RESTAURANT_CLOSED",
            "Restaurant is no longer open for orders",
          );
        }

        const items = await tx
          .select({
            dish_id: dishes.id,
            dish_name: dishes.name,
            quantity: cartItems.quantity,
            unit_price: dishes.price,
            veg_type: dishes.veg_type,
            jain_friendly: dishes.jain_friendly,
            allergens: dishes.allergens,
            prep_minutes: dishes.prep_minutes,
          })
          .from(cartItems)
          .innerJoin(dishes, eq(cartItems.dish_id, dishes.id))
          .where(eq(cartItems.cart_id, cart.id));

        if (items.length === 0) {
          throw new ApiError(400, "CART_EMPTY", "Cart is empty");
        }

        for (const item of items) {
          if (!isDishAllowedForDiet(auth.profile.diet, item)) {
            throw new ApiError(
              400,
              "DIET_VIOLATION",
              `Dish ${item.dish_name} violates diet '${auth.profile.diet}'`,
            );
          }
          if (hasAllergenConflict(auth.profile.allergens, item.allergens)) {
            throw new ApiError(
              400,
              "ALLERGEN_CONFLICT",
              `Dish ${item.dish_name} conflicts with your allergen restrictions`,
            );
          }
        }

        const totalAmount = items.reduce((sum, i) => sum + i.unit_price * i.quantity, 0);
        const currentSnapshot: CartSnapshot = {
          restaurant_id: restaurant.id,
          items: items.map((i) => ({
            dish_id: i.dish_id,
            dish_name: i.dish_name,
            quantity: i.quantity,
            unit_price: i.unit_price,
          })),
          total_amount: totalAmount,
          delivery_address: auth.profile.delivery_address,
        };

        if (computeCartHash(currentSnapshot) !== confirmation.cart_hash) {
          throw new ApiError(
            409,
            "CART_CHANGED",
            "Cart contents, prices, or delivery address changed after preview. Please preview again.",
          );
        }

        const maxPrepMinutes = Math.max(...items.map((i) => i.prep_minutes));
        const eta = calculateEta(
          maxPrepMinutes,
          restaurant.lat,
          restaurant.lng,
          restaurant.city,
          auth.profile.delivery_lat,
          auth.profile.delivery_lng,
        );

        const [order] = await tx
          .insert(orders)
          .values({
            user_id: auth.user_id,
            restaurant_id: restaurant.id,
            status: "PLACED",
            total_amount: totalAmount,
            prep_minutes: eta.prep_minutes,
            travel_minutes: eta.travel_minutes,
            estimated_eta_minutes: eta.estimated_eta_minutes,
            delivery_address: auth.profile.delivery_address!,
            delivery_lat: auth.profile.delivery_lat,
            delivery_lng: auth.profile.delivery_lng,
          })
          .returning();

        const insertedItems = await tx
          .insert(orderItems)
          .values(
            items.map((i) => ({
              order_id: order!.id,
              dish_id: i.dish_id,
              dish_name: i.dish_name,
              quantity: i.quantity,
              unit_price: i.unit_price,
            })),
          )
          .returning();

        await tx
          .update(orderConfirmations)
          .set({ order_id: order!.id })
          .where(eq(orderConfirmations.id, confirmation.id));

        await tx
          .update(carts)
          .set({ status: "checked_out", updated_at: now })
          .where(eq(carts.id, cart.id));

        return { order: order!, items: insertedItems };
      });

      res.status(201).json(orderResult);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/orders
  router.get("/", async (req, res, next) => {
    try {
      const auth = req.auth!;
      const db = getDb();

      const rows = await db
        .select()
        .from(orders)
        .where(eq(orders.user_id, auth.user_id))
        .orderBy(desc(orders.created_at));

      res.status(200).json({ orders: rows });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/orders/:id
  router.get("/:id", async (req, res, next) => {
    try {
      const auth = req.auth!;
      const orderId = String(req.params.id);
      const db = getDb();

      const [order] = await db
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.user_id, auth.user_id)))
        .limit(1);

      if (!order) {
        throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found");
      }

      const items = await db
        .select()
        .from(orderItems)
        .where(eq(orderItems.order_id, order.id));

      res.status(200).json({ order, items });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/orders/:id/cancel
  router.post("/:id/cancel", async (req, res, next) => {
    try {
      const auth = req.auth!;
      const orderId = String(req.params.id);
      const db = getDb();

      const [existing] = await db
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.user_id, auth.user_id)))
        .limit(1);

      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found");
      }

      if (!CANCELLABLE_STATUSES.has(existing.status)) {
        throw new ApiError(
          409,
          "ORDER_NOT_CANCELLABLE",
          `Order in status '${existing.status}' cannot be cancelled`,
        );
      }

      const [updated] = await db
        .update(orders)
        .set({ status: "CANCELLED", updated_at: new Date() })
        .where(eq(orders.id, orderId))
        .returning();

      res.status(200).json({ order: updated });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
