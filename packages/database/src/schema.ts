import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const vegTypeEnum = pgEnum("veg_type", ["veg", "egg", "nonveg"]);

export const dietTypeEnum = pgEnum("diet_type", ["veg", "jain", "eggetarian", "nonveg"]);

export const cartStatusEnum = pgEnum("cart_status", ["active", "checked_out", "abandoned"]);

export const orderStatusEnum = pgEnum("order_status", [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
]);

// ---------------------------------------------------------------------------
// Users, Profiles & Auth Sessions
// ---------------------------------------------------------------------------

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").unique(),
  password_hash: text("password_hash"),
  is_eval_user: boolean("is_eval_user").notNull().default(false),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userProfiles = pgTable(
  "user_profiles",
  {
    user_id: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    diet: dietTypeEnum("diet").notNull(),
    allergens: text("allergens")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    city: text("city").notNull(),
    budget: integer("budget"),
    delivery_address: text("delivery_address"),
    delivery_lat: doublePrecision("delivery_lat"),
    delivery_lng: doublePrecision("delivery_lng"),
    updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("user_profiles_budget_positive", sql`${table.budget} IS NULL OR ${table.budget} > 0`),
    check(
      "user_profiles_lat_range",
      sql`${table.delivery_lat} IS NULL OR (${table.delivery_lat} >= -90 AND ${table.delivery_lat} <= 90)`,
    ),
    check(
      "user_profiles_lng_range",
      sql`${table.delivery_lng} IS NULL OR (${table.delivery_lng} >= -180 AND ${table.delivery_lng} <= 180)`,
    ),
  ],
);

export const authSessions = pgTable(
  "auth_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    user_id: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token_hash: text("token_hash").notNull().unique(),
    expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
    revoked_at: timestamp("revoked_at", { withTimezone: true }),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("auth_sessions_user_id_idx").on(table.user_id),
    index("auth_sessions_expires_at_idx").on(table.expires_at),
  ],
);

// ---------------------------------------------------------------------------
// Catalog (Preserves Original Dataset IDs R001–R120 & D0001–D3000)
// ---------------------------------------------------------------------------

export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    city: text("city").notNull(),
    cuisine: text("cuisine").notNull(),
    /** Raw restaurant description. UNTRUSTED DATA: never pass as LLM instructions. */
    description: text("description").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: real("rating").notNull(),
    open_hours: text("open_hours").notNull(),
    is_open: boolean("is_open").notNull(),
    price_band: smallint("price_band").notNull(),
  },
  (table) => [
    index("restaurants_city_is_open_idx").on(table.city, table.is_open),
    index("restaurants_city_cuisine_idx").on(table.city, table.cuisine),
    index("restaurants_rating_idx").on(table.rating),
    check("restaurants_rating_range", sql`${table.rating} >= 0 AND ${table.rating} <= 5`),
    check("restaurants_price_band_range", sql`${table.price_band} >= 1 AND ${table.price_band} <= 4`),
    check("restaurants_lat_range", sql`${table.lat} >= -90 AND ${table.lat} <= 90`),
    check("restaurants_lng_range", sql`${table.lng} >= -180 AND ${table.lng} <= 180`),
  ],
);

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(),
    restaurant_id: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    veg_type: vegTypeEnum("veg_type").notNull(),
    jain_friendly: boolean("jain_friendly").notNull(),
    /** Dataset contains values 0..5. */
    spice_level: smallint("spice_level").notNull(),
    allergens: text("allergens")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    price: integer("price").notNull(),
    prep_minutes: smallint("prep_minutes").notNull(),
    rating: real("rating").notNull(),
  },
  (table) => [
    unique("dishes_id_restaurant_id_unique").on(table.id, table.restaurant_id),
    index("dishes_restaurant_id_idx").on(table.restaurant_id),
    index("dishes_veg_jain_idx").on(table.veg_type, table.jain_friendly),
    index("dishes_price_idx").on(table.price),
    index("dishes_allergens_gin_idx").using("gin", table.allergens),
    check("dishes_jain_must_be_veg", sql`NOT ${table.jain_friendly} OR ${table.veg_type} = 'veg'`),
    check("dishes_spice_level_range", sql`${table.spice_level} >= 0 AND ${table.spice_level} <= 5`),
    check("dishes_price_positive", sql`${table.price} > 0`),
    check("dishes_prep_minutes_positive", sql`${table.prep_minutes} > 0`),
    check("dishes_rating_range", sql`${table.rating} >= 0 AND ${table.rating} <= 5`),
  ],
);

// ---------------------------------------------------------------------------
// Carts & Cart Items
// ---------------------------------------------------------------------------

export const carts = pgTable(
  "carts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    user_id: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurant_id: text("restaurant_id").references(() => restaurants.id, {
      onDelete: "restrict",
    }),
    status: cartStatusEnum("status").notNull().default("active"),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("carts_one_active_per_user_idx")
      .on(table.user_id)
      .where(sql`${table.status} = 'active'`),
    index("carts_user_status_idx").on(table.user_id, table.status),
  ],
);

export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    cart_id: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    restaurant_id: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "restrict" }),
    dish_id: text("dish_id").notNull(),
    quantity: integer("quantity").notNull(),
    /** Always populated server-side from dishes.price. */
    unit_price: integer("unit_price").notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.dish_id, table.restaurant_id],
      foreignColumns: [dishes.id, dishes.restaurant_id],
      name: "cart_items_dish_restaurant_fk",
    }).onDelete("restrict"),
    uniqueIndex("cart_items_cart_dish_unique_idx").on(table.cart_id, table.dish_id),
    check("cart_items_quantity_positive", sql`${table.quantity} > 0`),
    check("cart_items_unit_price_positive", sql`${table.unit_price} > 0`),
  ],
);

// ---------------------------------------------------------------------------
// Orders, Order Items & Pre-Order Confirmations (Two-Stage High-Value Flow)
// ---------------------------------------------------------------------------

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    user_id: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    restaurant_id: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "restrict" }),
    status: orderStatusEnum("status").notNull().default("PLACED"),
    total_amount: integer("total_amount").notNull(),
    prep_minutes: smallint("prep_minutes").notNull(),
    travel_minutes: smallint("travel_minutes").notNull(),
    estimated_eta_minutes: smallint("estimated_eta_minutes").notNull(),
    /** Mandatory explicit address; never invented or substituted. */
    delivery_address: text("delivery_address").notNull(),
    delivery_lat: doublePrecision("delivery_lat"),
    delivery_lng: doublePrecision("delivery_lng"),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("orders_user_created_idx").on(table.user_id, table.created_at),
    index("orders_status_idx").on(table.status),
    check("orders_total_non_negative", sql`${table.total_amount} >= 0`),
    check("orders_eta_positive", sql`${table.estimated_eta_minutes} > 0`),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    order_id: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    dish_id: text("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "restrict" }),
    dish_name: text("dish_name").notNull(),
    quantity: integer("quantity").notNull(),
    unit_price: integer("unit_price").notNull(),
  },
  (table) => [
    index("order_items_order_id_idx").on(table.order_id),
    check("order_items_quantity_positive", sql`${table.quantity} > 0`),
    check("order_items_unit_price_positive", sql`${table.unit_price} > 0`),
  ],
);

/**
 * Created by `preview_order` BEFORE an order exists.
 * - Unpredictable CSPRNG `id` (text).
 * - User-bound (`user_id`), cart-bound (`cart_id`), expiring (`expires_at`), single-use (`consumed_at`).
 * - `order_id` is nullable and set only upon atomic consumption by `place_order`.
 * - Two-stage high-value flow: when `confirmed_total > 2000`, `requires_high_value_reconfirmation`
 *   is true and `place_order` must reject unless `high_value_reconfirmed_at IS NOT NULL`
 *   (recorded server-side via a separate authenticated user action, never an LLM boolean).
 */
export const orderConfirmations = pgTable(
  "order_confirmations",
  {
    id: text("id").primaryKey(),
    user_id: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    cart_id: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    order_id: uuid("order_id")
      .unique()
      .references(() => orders.id, { onDelete: "set null" }),
    confirmed_total: integer("confirmed_total").notNull(),
    cart_snapshot: jsonb("cart_snapshot").notNull(),
    cart_hash: text("cart_hash").notNull(),
    requires_high_value_reconfirmation: boolean("requires_high_value_reconfirmation")
      .notNull()
      .default(false),
    high_value_reconfirmed_at: timestamp("high_value_reconfirmed_at", { withTimezone: true }),
    high_value_reconfirmation_id: text("high_value_reconfirmation_id"),
    expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumed_at: timestamp("consumed_at", { withTimezone: true }),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("order_confirmations_user_cart_idx").on(table.user_id, table.cart_id),
    index("order_confirmations_expires_at_idx").on(table.expires_at),
    check("order_confirmations_total_non_negative", sql`${table.confirmed_total} >= 0`),
    check(
      "order_confirmations_high_value_check",
      sql`NOT ${table.requires_high_value_reconfirmation} OR ${table.confirmed_total} > 2000`,
    ),
  ],
);
