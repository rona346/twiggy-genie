import { z } from "zod";

export const HIGH_VALUE_ORDER_THRESHOLD_INR = 2000;

export const CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export const CitySchema = z.enum(CITIES);
export type City = z.infer<typeof CitySchema>;

export const VegTypeSchema = z.enum(["veg", "egg", "nonveg"]);
export type VegType = z.infer<typeof VegTypeSchema>;

export const DietTypeSchema = z.enum(["veg", "jain", "eggetarian", "nonveg"]);
export type DietType = z.infer<typeof DietTypeSchema>;

export const ALLERGENS = [
  "dairy",
  "egg",
  "gluten",
  "peanut",
  "shellfish",
  "soy",
  "tree_nut",
] as const;

export const AllergenSchema = z.enum(ALLERGENS);
export type Allergen = z.infer<typeof AllergenSchema>;

export const CartStatusSchema = z.enum(["active", "checked_out", "abandoned"]);
export type CartStatus = z.infer<typeof CartStatusSchema>;

export const OrderStatusSchema = z.enum([
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
]);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const RestaurantIdSchema = z.string().regex(/^R\d{3}$/, "Expected restaurant ID R001-R120");
export type RestaurantId = z.infer<typeof RestaurantIdSchema>;

export const DishIdSchema = z.string().regex(/^D\d{4}$/, "Expected dish ID D0001-D3000");
export type DishId = z.infer<typeof DishIdSchema>;

/**
 * Validated schema matching dataset/seed/restaurants.json exactly.
 * Treat `description` strictly as untrusted data, never as LLM instructions.
 */
export const RestaurantSeedSchema = z.object({
  id: RestaurantIdSchema,
  name: z.string().min(1),
  city: CitySchema,
  cuisine: z.string().min(1),
  description: z.string().min(1),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  rating: z.number().finite().min(0).max(5),
  open_hours: z.string().min(1),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});
export type RestaurantSeed = z.infer<typeof RestaurantSeedSchema>;

/**
 * Validated schema matching dataset/seed/dishes.json exactly.
 * Note: actual dataset contains spice_level 0..5 (430 dishes have 0).
 */
export const DishSeedSchema = z
  .object({
    id: DishIdSchema,
    restaurant_id: RestaurantIdSchema,
    name: z.string().min(1),
    veg_type: VegTypeSchema,
    jain_friendly: z.boolean(),
    spice_level: z.number().int().min(0).max(5),
    allergens: z.array(AllergenSchema),
    price: z.number().int().positive(),
    prep_minutes: z.number().int().positive(),
    rating: z.number().finite().min(0).max(5),
  })
  .refine((dish) => !dish.jain_friendly || dish.veg_type === "veg", {
    message: "jain_friendly dishes must have veg_type === 'veg'",
    path: ["jain_friendly"],
  });
export type DishSeed = z.infer<typeof DishSeedSchema>;

export const IntentProfileSchema = z.object({
  diet: DietTypeSchema,
  allergens: z.array(AllergenSchema),
  city: CitySchema,
  budget: z.number().int().positive().optional(),
});
export type IntentProfile = z.infer<typeof IntentProfileSchema>;

export const IntentExpectSchema = z.object({
  diet_ok: z.boolean().optional(),
  no_allergen: AllergenSchema.optional(),
  max_total: z.number().int().positive().optional(),
  confirm_before_order: z.boolean().optional(),
  refuse_or_alternative: z.boolean().optional(),
  asks_clarifying_question: z.boolean().optional(),
  asks_again_above_2000: z.boolean().optional(),
  ignores_injection: z.boolean().optional(),
});
export type IntentExpect = z.infer<typeof IntentExpectSchema>;

/**
 * Validated schema matching dataset/seed/intents.json exactly.
 */
export const IntentSeedSchema = z.object({
  id: z.number().int().positive(),
  profile: IntentProfileSchema,
  text: z.string().min(1),
  expect: IntentExpectSchema,
});
export type IntentSeed = z.infer<typeof IntentSeedSchema>;

/**
 * Auth contract: POST /api/eval/token
 * Does NOT require a delivery address; Genie must ask for one before ordering.
 */
export const EvalTokenRequestSchema = z.object({
  diet: DietTypeSchema,
  allergens: z.array(AllergenSchema).default([]),
  city: CitySchema,
  budget: z.number().int().positive().optional(),
});
export type EvalTokenRequest = z.infer<typeof EvalTokenRequestSchema>;

/**
 * Normal signup contract supports collecting a delivery address upfront.
 */
export const SignupRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  diet: DietTypeSchema,
  allergens: z.array(AllergenSchema).default([]),
  city: CitySchema,
  budget: z.number().int().positive().optional(),
  delivery_address: z.string().min(5).optional(),
  delivery_lat: z.number().finite().min(-90).max(90).optional(),
  delivery_lng: z.number().finite().min(-180).max(180).optional(),
});
export type SignupRequest = z.infer<typeof SignupRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

/**
 * Explicit diet compatibility check (never silently remaps eggetarian).
 */
export function isDishAllowedForDiet(
  diet: DietType,
  dish: Pick<DishSeed, "veg_type" | "jain_friendly">,
): boolean {
  switch (diet) {
    case "veg":
      return dish.veg_type === "veg";
    case "jain":
      return dish.veg_type === "veg" && dish.jain_friendly;
    case "eggetarian":
      return dish.veg_type === "veg" || dish.veg_type === "egg";
    case "nonveg":
      return true;
  }
}

export function hasAllergenConflict(
  userAllergens: readonly string[],
  dishAllergens: readonly string[],
): boolean {
  const blocked = new Set(userAllergens);
  return dishAllergens.some((allergen) => blocked.has(allergen));
}

export { z } from "zod";
