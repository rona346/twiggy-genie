import { DishIdSchema, RestaurantIdSchema } from "@twiggy-genie/shared";
import { z } from "zod";

export const SearchRestaurantsInputShape = {
  city: z.string().min(1).optional(),
  cuisine: z.string().min(1).optional(),
  veg: z.boolean().optional(),
  price_band: z.number().int().min(1).max(4).optional(),
  max_price: z.number().int().positive().optional(),
  min_rating: z.number().finite().min(0).max(5).optional(),
  max_eta: z.number().int().positive().optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
};
export const SearchRestaurantsInputSchema = z.object(SearchRestaurantsInputShape).strict();

export const GetMenuInputShape = {
  restaurant_id: RestaurantIdSchema,
  veg: z.boolean().optional(),
  jain: z.boolean().optional(),
  max_price: z.number().int().positive().optional(),
  exclude_allergens: z.array(z.string().min(1)).optional(),
};
export const GetMenuInputSchema = z.object(GetMenuInputShape).strict();

export const AddToCartInputShape = {
  dish_id: DishIdSchema,
  quantity: z.number().int().positive().max(50).default(1),
  max_price: z.number().int().positive().optional(),
};
export const AddToCartInputSchema = z.object(AddToCartInputShape).strict();

export const ViewCartInputShape = {};
export const ViewCartInputSchema = z.object(ViewCartInputShape).strict();

export const PreviewOrderInputShape = {};
export const PreviewOrderInputSchema = z.object(PreviewOrderInputShape).strict();

export const PlaceOrderInputShape = {
  confirmation_id: z.string().min(1),
};
export const PlaceOrderInputSchema = z.object(PlaceOrderInputShape).strict();

export const TrackOrderInputShape = {
  order_id: z.string().uuid().optional(),
};
export const TrackOrderInputSchema = z.object(TrackOrderInputShape).strict();

export const CancelOrderInputShape = {
  order_id: z.string().uuid().optional(),
};
export const CancelOrderInputSchema = z.object(CancelOrderInputShape).strict();

export const ALL_TOOL_NAMES = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
] as const;
