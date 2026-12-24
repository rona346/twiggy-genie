import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { describe, expect, it } from "vitest";
import { extractBearerToken, hashToken, type McpAuthContext } from "../src/auth.js";
import {
  AddToCartInputSchema,
  ALL_TOOL_NAMES,
  CancelOrderInputSchema,
  GetMenuInputSchema,
  PlaceOrderInputSchema,
  PreviewOrderInputSchema,
  SearchRestaurantsInputSchema,
  TrackOrderInputSchema,
  ViewCartInputSchema,
} from "../src/schemas.js";
import { registerTwiggyTools } from "../src/tools.js";

describe("MCP Auth Helpers", () => {
  it("extracts valid Bearer tokens and rejects missing/malformed headers", () => {
    expect(extractBearerToken("Bearer tok_123")).toBe("tok_123");
    expect(extractBearerToken("bearer tok_456")).toBe("tok_456");
    expect(extractBearerToken("Basic abc")).toBeNull();
    expect(extractBearerToken(undefined)).toBeNull();
  });

  it("hashes bearer tokens with SHA-256 and never returns raw token", () => {
    const raw = "opaque-secret-token";
    const h = hashToken(raw);
    expect(h).toHaveLength(64);
    expect(h).not.toBe(raw);
  });
});

describe("MCP Tool Input Schemas (all 8 tools)", () => {
  it("defines exactly 8 required tool names", () => {
    expect(ALL_TOOL_NAMES).toEqual([
      "search_restaurants",
      "get_menu",
      "add_to_cart",
      "view_cart",
      "preview_order",
      "place_order",
      "track_order",
      "cancel_order",
    ]);
  });

  it("validates search_restaurants and rejects unknown fields", () => {
    expect(
      SearchRestaurantsInputSchema.parse({
        city: "Bengaluru",
        cuisine: "South Indian",
        veg: true,
        max_price: 300,
        min_rating: 4,
        max_eta: 30,
      }),
    ).toBeDefined();
    expect(() =>
      SearchRestaurantsInputSchema.parse({ user_id: "spoofed-user" }),
    ).toThrow();
  });

  it("validates get_menu with R### format", () => {
    expect(GetMenuInputSchema.parse({ restaurant_id: "R001", jain: true })).toBeDefined();
    expect(() => GetMenuInputSchema.parse({ restaurant_id: "bad-id" })).toThrow();
  });

  it("validates add_to_cart with D#### format, optional max_price, and rejects unknown fields", () => {
    expect(AddToCartInputSchema.parse({ dish_id: "D0001", quantity: 2 })).toEqual({
      dish_id: "D0001",
      quantity: 2,
    });
    expect(AddToCartInputSchema.parse({ dish_id: "D0001", quantity: 1, max_price: 300 })).toEqual({
      dish_id: "D0001",
      quantity: 1,
      max_price: 300,
    });
    expect(() => AddToCartInputSchema.parse({ dish_id: "D0001", quantity: 0 })).toThrow();
    expect(() =>
      AddToCartInputSchema.parse({ dish_id: "D0001", quantity: 1, price: 1 }),
    ).toThrow();
  });

  it("validates view_cart and preview_order accept empty objects only", () => {
    expect(ViewCartInputSchema.parse({})).toEqual({});
    expect(PreviewOrderInputSchema.parse({})).toEqual({});
    expect(() => PreviewOrderInputSchema.parse({ user_id: "spoof" })).toThrow();
  });

  it("validates place_order rejects LLM-supplied confirmation booleans", () => {
    expect(PlaceOrderInputSchema.parse({ confirmation_id: "cfm_abc123" })).toBeDefined();
    expect(() =>
      PlaceOrderInputSchema.parse({ confirmation_id: "cfm_abc123", user_confirmed: true }),
    ).toThrow();
  });

  it("validates track_order and cancel_order accept omitted order_id or UUID, and reject invalid IDs", () => {
    const id = "550e8400-e29b-41d4-a716-446655440000";
    expect(TrackOrderInputSchema.parse({})).toEqual({});
    expect(TrackOrderInputSchema.parse({ order_id: id })).toEqual({ order_id: id });
    expect(CancelOrderInputSchema.parse({})).toEqual({});
    expect(CancelOrderInputSchema.parse({ order_id: id })).toEqual({ order_id: id });
    expect(() => TrackOrderInputSchema.parse({ order_id: "not-a-uuid" })).toThrow();
    expect(() => CancelOrderInputSchema.parse({ order_id: "not-a-uuid" })).toThrow();
  });
});

describe("MCP Tool Registration", () => {
  it("registers all 8 tools on McpServer without throwing", () => {
    const server = new McpServer({ name: "test-mcp", version: "0.1.0" });
    const mockAuth: McpAuthContext = {
      raw_token: "tok",
      user_id: "550e8400-e29b-41d4-a716-446655440000",
      session_id: "660e8400-e29b-41d4-a716-446655440000",
      is_eval_user: true,
      profile: {
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 500,
        delivery_address: null,
      },
    };
    expect(() => registerTwiggyTools(server, mockAuth, "http://localhost:4000")).not.toThrow();
  });
});
