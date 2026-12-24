import { describe, expect, it } from "vitest";
import {
  dedupeDishes,
  dedupeRestaurants,
  extractMaxBudget,
  parseDishCards,
  parseRestaurantCards,
} from "../src/components/ToolResultCards";

describe("Structured MCP Tool Result Card Parsers", () => {
  it("parses real search_restaurants JSON into compact card data", () => {
    const raw = JSON.stringify({
      restaurants: [
        {
          id: "R001",
          name: "Chaat Hub 1",
          cuisine: "South Indian",
          rating: 4.7,
          is_open: true,
          min_dish_price: 228,
          estimated_eta_minutes: 25,
        },
      ],
    });
    expect(parseRestaurantCards(raw)).toEqual([
      {
        id: "R001",
        name: "Chaat Hub 1",
        cuisine: "South Indian",
        rating: 4.7,
        is_open: true,
        min_dish_price: 228,
        estimated_eta_minutes: 25,
      },
    ]);
  });

  it("parses real get_menu JSON with veg, Jain, and allergen metadata", () => {
    const raw = JSON.stringify({
      dishes: [
        {
          id: "D0001",
          name: "Mysore Masala Dosa",
          price: 343,
          veg_type: "veg",
          jain_friendly: false,
          allergens: [],
          rating: 4.1,
        },
      ],
    });
    expect(parseDishCards(raw)).toEqual([
      {
        id: "D0001",
        name: "Mysore Masala Dosa",
        price: 343,
        veg_type: "veg",
        jain_friendly: false,
        allergens: [],
        rating: 4.1,
      },
    ]);
  });

  it("returns empty arrays safely on malformed JSON", () => {
    expect(parseRestaurantCards("{bad")).toEqual([]);
    expect(parseDishCards("{bad")).toEqual([]);
  });

  it("deduplicates overlapping restaurant and dish results keeping latest valid entry", () => {
    const rests = dedupeRestaurants([
      { id: "R001", name: "Old", cuisine: "South Indian", rating: 4.1, is_open: true },
      { id: "R001", name: "Chaat Hub 1", cuisine: "South Indian", rating: 4.7, is_open: true },
      { id: "R002", name: "Dosa Plaza", cuisine: "South Indian", rating: 4.3, is_open: true },
    ]);
    expect(rests).toHaveLength(2);
    expect(rests[0]?.name).toBe("Chaat Hub 1");

    const dishes = dedupeDishes([
      {
        id: "D0001",
        restaurant_id: "R001",
        name: "Mysore Masala Dosa",
        price: 343,
        veg_type: "veg",
        jain_friendly: false,
        allergens: [],
      },
      {
        id: "D0001",
        restaurant_id: "R001",
        name: "Mysore Masala Dosa",
        price: 343,
        veg_type: "veg",
        jain_friendly: false,
        allergens: [],
      },
    ]);
    expect(dishes).toHaveLength(1);
  });

  it("extracts explicit user budget limits accurately", () => {
    expect(extractMaxBudget("Find veg dishes under ₹300")).toBe(300);
    expect(extractMaxBudget("Something below 250 please")).toBe(250);
    expect(extractMaxBudget("Show me the menu")).toBeNull();
  });

  it("attaches restaurant name and preserves legitimate dish variants", () => {
    const raw = JSON.stringify({
      restaurant: { id: "R001", name: "Chaat Hub 1" },
      dishes: [
        {
          id: "D0001",
          restaurant_id: "R001",
          name: "Mysore Masala Dosa",
          price: 343,
          veg_type: "veg",
          jain_friendly: false,
          allergens: [],
        },
        {
          id: "D0012",
          restaurant_id: "R001",
          name: "Mysore Masala Dosa (Special)",
          price: 343,
          veg_type: "veg",
          jain_friendly: false,
          allergens: ["tree_nut"],
        },
      ],
    });
    const parsed = parseDishCards(raw);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]?.restaurant_name).toBe("Chaat Hub 1");
    expect(parsed[1]?.allergens).toEqual(["tree_nut"]);
    expect(dedupeDishes(parsed)).toHaveLength(2);
  });
});
