import { dishes, restaurants } from "@twiggy-genie/database/schema";
import { and, eq, gte, ilike, lte, type SQL } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { getDb } from "../db.js";
import { ApiError } from "../errors.js";
import { calculateEta } from "../eta.js";

const RestaurantQuerySchema = z.object({
  city: z.string().min(1).optional(),
  cuisine: z.string().min(1).optional(),
  veg: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  price_band: z.coerce.number().int().min(1).max(4).optional(),
  max_price: z.coerce.number().int().positive().optional(),
  min_rating: z.coerce.number().finite().min(0).max(5).optional(),
  max_eta: z.coerce.number().int().positive().optional(),
  lat: z.coerce.number().finite().min(-90).max(90).optional(),
  lng: z.coerce.number().finite().min(-180).max(180).optional(),
});

const MenuQuerySchema = z.object({
  veg: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  jain: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  max_price: z.coerce.number().int().positive().optional(),
  exclude_allergens: z.string().optional(),
});

export function createRestaurantsRouter(): Router {
  const router = Router();

  // GET /api/restaurants
  router.get("/", async (req, res, next) => {
    try {
      const q = RestaurantQuerySchema.parse(req.query);
      const db = getDb();

      const conditions: SQL[] = [];
      if (q.city) conditions.push(ilike(restaurants.city, q.city));
      if (q.cuisine) conditions.push(ilike(restaurants.cuisine, q.cuisine));
      if (q.price_band !== undefined) conditions.push(eq(restaurants.price_band, q.price_band));
      if (q.min_rating !== undefined) conditions.push(gte(restaurants.rating, q.min_rating));

      const restRows =
        conditions.length > 0
          ? await db
              .select()
              .from(restaurants)
              .where(and(...conditions))
          : await db.select().from(restaurants);

      const allDishes = await db
        .select({
          restaurant_id: dishes.restaurant_id,
          veg_type: dishes.veg_type,
          price: dishes.price,
          prep_minutes: dishes.prep_minutes,
        })
        .from(dishes);

      const dishesByRest = new Map<string, typeof allDishes>();
      for (const d of allDishes) {
        const list = dishesByRest.get(d.restaurant_id) ?? [];
        list.push(d);
        dishesByRest.set(d.restaurant_id, list);
      }

      const results = restRows
        .map((r) => {
          const restDishes = dishesByRest.get(r.id) ?? [];
          const hasVeg = restDishes.some((d) => d.veg_type === "veg");
          const minDishPrice =
            restDishes.length > 0 ? Math.min(...restDishes.map((d) => d.price)) : null;
          const minPrepMinutes =
            restDishes.length > 0 ? Math.min(...restDishes.map((d) => d.prep_minutes)) : 15;
          const eta = calculateEta(minPrepMinutes, r.lat, r.lng, r.city, q.lat, q.lng);

          return {
            ...r,
            has_veg: hasVeg,
            min_dish_price: minDishPrice,
            estimated_eta_minutes: eta.estimated_eta_minutes,
          };
        })
        .filter((r) => {
          if (q.veg && !r.has_veg) return false;
          if (q.max_price !== undefined && (r.min_dish_price === null || r.min_dish_price > q.max_price)) {
            return false;
          }
          if (q.max_eta !== undefined && r.estimated_eta_minutes > q.max_eta) return false;
          return true;
        });

      res.status(200).json({ restaurants: results, total: results.length });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/restaurants/:id/menu
  router.get("/:id/menu", async (req, res, next) => {
    try {
      const restaurantId = req.params.id;
      const q = MenuQuerySchema.parse(req.query);
      const db = getDb();

      const restRows = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .limit(1);

      const restaurant = restRows[0];
      if (!restaurant) {
        throw new ApiError(404, "RESTAURANT_NOT_FOUND", `Restaurant ${restaurantId} not found`);
      }

      const conditions: SQL[] = [eq(dishes.restaurant_id, restaurantId)];
      if (q.veg) conditions.push(eq(dishes.veg_type, "veg"));
      if (q.jain) conditions.push(eq(dishes.jain_friendly, true));
      if (q.max_price !== undefined) conditions.push(lte(dishes.price, q.max_price));

      const rawDishes = await db
        .select()
        .from(dishes)
        .where(and(...conditions));

      const excludedAllergens = q.exclude_allergens
        ? q.exclude_allergens
            .split(",")
            .map((a) => a.trim())
            .filter(Boolean)
        : [];
      const blocked = new Set(excludedAllergens);

      const menu = rawDishes.filter((d) => !d.allergens.some((a) => blocked.has(a)));

      res.status(200).json({ restaurant, dishes: menu, total: menu.length });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
