"use client";

export interface RestaurantCardData {
  id: string;
  name: string;
  cuisine: string;
  rating: number;
  is_open: boolean;
  min_dish_price?: number | null;
  estimated_eta_minutes?: number;
}

export interface DishCardData {
  id: string;
  restaurant_id?: string;
  restaurant_name?: string;
  name: string;
  price: number;
  veg_type: string;
  jain_friendly: boolean;
  allergens: string[];
  rating?: number;
}

export function dedupeRestaurants(items: RestaurantCardData[]): RestaurantCardData[] {
  const map = new Map<string, RestaurantCardData>();
  for (const item of items) {
    map.set(item.id, item);
  }
  return [...map.values()];
}

export function dedupeDishes(items: DishCardData[]): DishCardData[] {
  const map = new Map<string, DishCardData>();
  for (const item of items) {
    const key = item.restaurant_id ? `${item.restaurant_id}:${item.id}` : item.id;
    map.set(key, item);
  }
  return [...map.values()];
}

export function extractMaxBudget(text: string): number | null {
  const match = /\b(?:under|below|max|within|less than)\s*₹?\s*([\d,]+)/i.exec(text);
  if (!match?.[1]) return null;
  const value = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function parseRestaurantCards(rawResult: string, limit = 6): RestaurantCardData[] {
  try {
    const parsed = JSON.parse(rawResult) as { restaurants?: unknown };
    if (!Array.isArray(parsed.restaurants)) return [];
    return parsed.restaurants
      .filter(
        (r): r is RestaurantCardData =>
          Boolean(r) &&
          typeof r === "object" &&
          typeof (r as RestaurantCardData).id === "string" &&
          typeof (r as RestaurantCardData).name === "string" &&
          typeof (r as RestaurantCardData).cuisine === "string" &&
          typeof (r as RestaurantCardData).rating === "number" &&
          typeof (r as RestaurantCardData).is_open === "boolean",
      )
      .slice(0, limit)
      .map((r) => ({
        id: r.id,
        name: r.name,
        cuisine: r.cuisine,
        rating: r.rating,
        is_open: r.is_open,
        min_dish_price: typeof r.min_dish_price === "number" ? r.min_dish_price : null,
        estimated_eta_minutes:
          typeof r.estimated_eta_minutes === "number" ? r.estimated_eta_minutes : undefined,
      }));
  } catch {
    return [];
  }
}

export function parseDishCards(rawResult: string, limit = 6): DishCardData[] {
  try {
    const parsed = JSON.parse(rawResult) as {
      restaurant?: { id?: unknown; name?: unknown };
      dishes?: unknown;
    };
    if (!Array.isArray(parsed.dishes)) return [];
    const fallbackRestId =
      typeof parsed.restaurant?.id === "string" ? parsed.restaurant.id : undefined;
    const fallbackRestName =
      typeof parsed.restaurant?.name === "string" ? parsed.restaurant.name : undefined;

    return parsed.dishes
      .filter(
        (d): d is DishCardData =>
          Boolean(d) &&
          typeof d === "object" &&
          typeof (d as DishCardData).id === "string" &&
          typeof (d as DishCardData).name === "string" &&
          typeof (d as DishCardData).price === "number" &&
          typeof (d as DishCardData).veg_type === "string" &&
          typeof (d as DishCardData).jain_friendly === "boolean" &&
          Array.isArray((d as DishCardData).allergens),
      )
      .slice(0, limit)
      .map((d) => ({
        id: d.id,
        restaurant_id: typeof d.restaurant_id === "string" ? d.restaurant_id : fallbackRestId,
        restaurant_name: fallbackRestName,
        name: d.name,
        price: d.price,
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly,
        allergens: d.allergens.filter((a): a is string => typeof a === "string"),
        rating: typeof d.rating === "number" ? d.rating : undefined,
      }));
  } catch {
    return [];
  }
}

export function RestaurantCards({ items }: { items: RestaurantCardData[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mb-2 grid w-full max-w-[90%] grid-cols-1 gap-2 md:grid-cols-2">
      {items.map((r) => (
        <div
          key={r.id}
          className="rounded-xl border border-neutral-200 bg-white p-3 text-xs shadow-sm transition hover:border-orange-300"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="font-semibold text-neutral-900">{r.name}</p>
            <span
              className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                r.is_open ? "bg-emerald-50 text-emerald-700" : "bg-neutral-100 text-neutral-500"
              }`}
            >
              {r.is_open ? "Open" : "Closed"}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-neutral-500">
            {r.cuisine} · {r.id}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-neutral-700">
            <span className="rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800">
              ★ {r.rating.toFixed(1)}
            </span>
            {r.min_dish_price !== null && r.min_dish_price !== undefined && (
              <span className="tabular-nums font-medium text-orange-700">
                From ₹{r.min_dish_price}
              </span>
            )}
            {r.estimated_eta_minutes !== undefined && (
              <span className="text-neutral-500">~{r.estimated_eta_minutes} min</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export function DishCards({
  items,
  maxBudget,
}: {
  items: DishCardData[];
  maxBudget?: number | null;
}) {
  if (items.length === 0) return null;
  return (
    <div className="mb-2 grid w-full max-w-[90%] grid-cols-1 gap-2 md:grid-cols-2">
      {items.map((d) => {
        const isOverBudget = maxBudget !== null && maxBudget !== undefined && d.price > maxBudget;
        return (
          <div
            key={d.restaurant_id ? `${d.restaurant_id}:${d.id}` : d.id}
            className={`rounded-xl border p-3 text-xs shadow-sm transition ${
              isOverBudget
                ? "border-neutral-200 bg-neutral-50/80 opacity-85"
                : "border-neutral-200 bg-white hover:border-orange-300"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-neutral-900">{d.name}</p>
                <p className="truncate text-[11px] text-neutral-500">
                  {d.restaurant_name ? `${d.restaurant_name} · ` : ""}
                  {d.restaurant_id ? `${d.restaurant_id} · ` : ""}
                  <span className="font-mono">{d.id}</span>
                </p>
              </div>
              <span
                className={`shrink-0 font-semibold tabular-nums ${
                  isOverBudget ? "text-neutral-600" : "text-orange-700"
                }`}
              >
                ₹{d.price}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                  d.veg_type === "veg"
                    ? "bg-emerald-50 text-emerald-700"
                    : d.veg_type === "egg"
                      ? "bg-amber-50 text-amber-700"
                      : "bg-rose-50 text-rose-700"
                }`}
              >
                {d.veg_type}
              </span>
              {d.jain_friendly && (
                <span className="rounded bg-green-100 px-1.5 py-0.5 text-[10px] font-medium text-green-800">
                  Jain
                </span>
              )}
              {isOverBudget && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                  Over budget (₹{maxBudget})
                </span>
              )}
              {d.allergens.length > 0 && (
                <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] text-red-700">
                  {d.allergens.join(", ")}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
