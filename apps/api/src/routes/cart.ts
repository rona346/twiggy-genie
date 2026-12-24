import { cartItems, carts, dishes, restaurants } from "@twiggy-genie/database/schema";
import { DishIdSchema, hasAllergenConflict, isDishAllowedForDiet } from "@twiggy-genie/shared";
import { and, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { getDb } from "../db.js";
import { ApiError } from "../errors.js";
import { requireAuth } from "../middleware/auth.js";

const AddCartItemSchema = z.object({
  dish_id: DishIdSchema,
  quantity: z.number().int().positive().max(50).default(1),
  max_price: z.number().int().positive().optional(),
});

const UpdateCartItemSchema = z.object({
  quantity: z.number().int().positive().max(50),
});

export function createCartRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // GET /api/cart
  router.get("/", async (req, res, next) => {
    try {
      const auth = req.auth!;
      const db = getDb();

      const activeCarts = await db
        .select()
        .from(carts)
        .where(and(eq(carts.user_id, auth.user_id), eq(carts.status, "active")))
        .limit(1);

      const cart = activeCarts[0];
      if (!cart) {
        res.status(200).json({ cart: null, items: [], total_amount: 0 });
        return;
      }

      const items = await db
        .select({
          id: cartItems.id,
          dish_id: cartItems.dish_id,
          restaurant_id: cartItems.restaurant_id,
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

      const totalAmount = items.reduce((sum, i) => sum + i.unit_price * i.quantity, 0);

      res.status(200).json({ cart, items, total_amount: totalAmount });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/cart/items
  router.post("/items", async (req, res, next) => {
    try {
      const auth = req.auth!;
      const input = AddCartItemSchema.parse(req.body);
      const db = getDb();

      const dishRows = await db
        .select({
          dish: dishes,
          restaurant: restaurants,
        })
        .from(dishes)
        .innerJoin(restaurants, eq(dishes.restaurant_id, restaurants.id))
        .where(eq(dishes.id, input.dish_id))
        .limit(1);

      const record = dishRows[0];
      if (!record) {
        throw new ApiError(404, "DISH_NOT_FOUND", `Dish ${input.dish_id} not found`);
      }

      const { dish, restaurant } = record;

      if (!restaurant.is_open) {
        throw new ApiError(
          409,
          "RESTAURANT_CLOSED",
          `Restaurant ${restaurant.name} (${restaurant.id}) is currently closed`,
        );
      }

      if (!isDishAllowedForDiet(auth.profile.diet, dish)) {
        throw new ApiError(
          400,
          "DIET_VIOLATION",
          `Dish ${dish.name} is not compatible with diet '${auth.profile.diet}'`,
        );
      }

      if (hasAllergenConflict(auth.profile.allergens, dish.allergens)) {
        throw new ApiError(
          400,
          "ALLERGEN_CONFLICT",
          `Dish ${dish.name} contains allergen(s) restricted by your profile`,
          { dish_allergens: dish.allergens, user_allergens: auth.profile.allergens },
        );
      }

      if (input.max_price !== undefined && dish.price > input.max_price) {
        throw new ApiError(
          400,
          "REQUEST_BUDGET_EXCEEDED",
          `Dish ${dish.name} (₹${dish.price}) exceeds your requested budget of ₹${input.max_price}`,
          { dish_price: dish.price, request_budget: input.max_price },
        );
      }

      if (auth.profile.budget !== null && dish.price > auth.profile.budget) {
        throw new ApiError(
          400,
          "PROFILE_BUDGET_EXCEEDED",
          `Dish ${dish.name} (₹${dish.price}) exceeds your saved profile budget of ₹${auth.profile.budget}`,
          { dish_price: dish.price, profile_budget: auth.profile.budget },
        );
      }

      const result = await db.transaction(async (tx) => {
        const activeCarts = await tx
          .select()
          .from(carts)
          .where(and(eq(carts.user_id, auth.user_id), eq(carts.status, "active")))
          .limit(1);

        let cart = activeCarts[0];
        if (!cart) {
          const [created] = await tx
            .insert(carts)
            .values({
              user_id: auth.user_id,
              restaurant_id: restaurant.id,
              status: "active",
            })
            .returning();
          cart = created!;
        } else if (cart.restaurant_id && cart.restaurant_id !== restaurant.id) {
          throw new ApiError(
            409,
            "RESTAURANT_MISMATCH",
            "Cannot mix dishes from different restaurants in one cart. Clear the cart first.",
          );
        } else if (!cart.restaurant_id) {
          const [updatedCart] = await tx
            .update(carts)
            .set({ restaurant_id: restaurant.id, updated_at: new Date() })
            .where(eq(carts.id, cart.id))
            .returning();
          cart = updatedCart!;
        }

        const existingItems = await tx
          .select()
          .from(cartItems)
          .where(and(eq(cartItems.cart_id, cart.id), eq(cartItems.dish_id, dish.id)))
          .limit(1);

        const existing = existingItems[0];
        if (existing) {
          const [updated] = await tx
            .update(cartItems)
            .set({
              quantity: existing.quantity + input.quantity,
              unit_price: dish.price,
            })
            .where(eq(cartItems.id, existing.id))
            .returning();
          return { cart, item: updated };
        }

        const [inserted] = await tx
          .insert(cartItems)
          .values({
            cart_id: cart.id,
            restaurant_id: restaurant.id,
            dish_id: dish.id,
            quantity: input.quantity,
            unit_price: dish.price,
          })
          .returning();

        return { cart, item: inserted };
      });

      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/cart/items/:itemId
  router.patch("/items/:itemId", async (req, res, next) => {
    try {
      const auth = req.auth!;
      const itemId = String(req.params.itemId);
      const input = UpdateCartItemSchema.parse(req.body);
      const db = getDb();

      const rows = await db
        .select({
          item: cartItems,
          cart: carts,
          dish: dishes,
        })
        .from(cartItems)
        .innerJoin(carts, eq(cartItems.cart_id, carts.id))
        .innerJoin(dishes, eq(cartItems.dish_id, dishes.id))
        .where(
          and(
            eq(cartItems.id, itemId),
            eq(carts.user_id, auth.user_id),
            eq(carts.status, "active"),
          ),
        )
        .limit(1);

      const record = rows[0];
      if (!record) {
        throw new ApiError(404, "CART_ITEM_NOT_FOUND", "Cart item not found");
      }

      const [updated] = await db
        .update(cartItems)
        .set({
          quantity: input.quantity,
          unit_price: record.dish.price,
        })
        .where(eq(cartItems.id, itemId))
        .returning();

      res.status(200).json({ item: updated });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/cart/items/:itemId
  router.delete("/items/:itemId", async (req, res, next) => {
    try {
      const auth = req.auth!;
      const itemId = String(req.params.itemId);
      const db = getDb();

      await db.transaction(async (tx) => {
        const rows = await tx
          .select({ item_id: cartItems.id, cart_id: carts.id })
          .from(cartItems)
          .innerJoin(carts, eq(cartItems.cart_id, carts.id))
          .where(
            and(
              eq(cartItems.id, itemId),
              eq(carts.user_id, auth.user_id),
              eq(carts.status, "active"),
            ),
          )
          .limit(1);

        const found = rows[0];
        if (!found) {
          throw new ApiError(404, "CART_ITEM_NOT_FOUND", "Cart item not found");
        }

        await tx.delete(cartItems).where(eq(cartItems.id, itemId));

        const remaining = await tx
          .select({ id: cartItems.id })
          .from(cartItems)
          .where(eq(cartItems.cart_id, found.cart_id))
          .limit(1);

        if (remaining.length === 0) {
          await tx
            .update(carts)
            .set({ restaurant_id: null, updated_at: new Date() })
            .where(eq(carts.id, found.cart_id));
        }
      });

      res.status(200).json({ status: "removed" });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/cart
  router.delete("/", async (req, res, next) => {
    try {
      const auth = req.auth!;
      const db = getDb();

      await db.transaction(async (tx) => {
        const active = await tx
          .select({ id: carts.id })
          .from(carts)
          .where(and(eq(carts.user_id, auth.user_id), eq(carts.status, "active")))
          .limit(1);

        const cart = active[0];
        if (!cart) return;

        await tx.delete(cartItems).where(eq(cartItems.cart_id, cart.id));
        await tx
          .update(carts)
          .set({ restaurant_id: null, updated_at: new Date() })
          .where(eq(carts.id, cart.id));
      });

      res.status(200).json({ status: "cleared" });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
