import {
  EvalTokenRequestSchema,
  hasAllergenConflict,
  HIGH_VALUE_ORDER_THRESHOLD_INR,
  isDishAllowedForDiet,
  SignupRequestSchema,
} from "@twiggy-genie/shared";
import { describe, expect, it } from "vitest";
import { calculateEta, haversineDistanceKm, MIN_TRAVEL_MINUTES } from "../src/eta.js";
import { extractBearerToken } from "../src/middleware/auth.js";
import {
  computeCartHash,
  generateConfirmationId,
  generateHighValueReconfirmationId,
  generateOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "../src/security.js";

describe("Authentication & Token Security", () => {
  it("extracts valid Bearer tokens and rejects malformed headers", () => {
    expect(extractBearerToken("Bearer abc123")).toBe("abc123");
    expect(extractBearerToken("bearer xyz")).toBe("xyz");
    expect(extractBearerToken("Basic abc123")).toBeNull();
    expect(extractBearerToken("Bearer")).toBeNull();
    expect(extractBearerToken(undefined)).toBeNull();
  });

  it("hashes opaque tokens deterministically with SHA-256 and never matches raw", () => {
    const raw = generateOpaqueToken();
    const hashed = hashToken(raw);
    expect(hashed).not.toBe(raw);
    expect(hashed).toHaveLength(64);
    expect(hashToken(raw)).toBe(hashed);
  });

  it("hashes and verifies passwords with scrypt + timingSafeEqual", () => {
    const hash = hashPassword("super-secret-pass");
    expect(hash).toContain(":");
    expect(verifyPassword("super-secret-pass", hash)).toBe(true);
    expect(verifyPassword("wrong-password", hash)).toBe(false);
  });

  it("validates POST /api/eval/token without requiring delivery_address", () => {
    const parsed = EvalTokenRequestSchema.parse({
      diet: "eggetarian",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    });
    expect(parsed.diet).toBe("eggetarian");
    expect(parsed.allergens).toEqual(["peanut"]);
  });

  it("allows delivery_address during normal signup", () => {
    const parsed = SignupRequestSchema.parse({
      email: "user@example.com",
      password: "password123",
      diet: "veg",
      city: "Mumbai",
      delivery_address: "42 MG Road, Mumbai",
    });
    expect(parsed.delivery_address).toBe("42 MG Road, Mumbai");
  });
});

describe("Diet & Allergen Enforcement", () => {
  it("enforces explicit veg, jain, eggetarian, and nonveg rules without remapping", () => {
    const vegPlain = { veg_type: "veg" as const, jain_friendly: false };
    const vegJain = { veg_type: "veg" as const, jain_friendly: true };
    const eggDish = { veg_type: "egg" as const, jain_friendly: false };
    const nonvegDish = { veg_type: "nonveg" as const, jain_friendly: false };

    expect(isDishAllowedForDiet("veg", vegPlain)).toBe(true);
    expect(isDishAllowedForDiet("veg", eggDish)).toBe(false);

    expect(isDishAllowedForDiet("jain", vegJain)).toBe(true);
    expect(isDishAllowedForDiet("jain", vegPlain)).toBe(false);

    expect(isDishAllowedForDiet("eggetarian", vegPlain)).toBe(true);
    expect(isDishAllowedForDiet("eggetarian", eggDish)).toBe(true);
    expect(isDishAllowedForDiet("eggetarian", nonvegDish)).toBe(false);

    expect(isDishAllowedForDiet("nonveg", nonvegDish)).toBe(true);
  });

  it("detects allergen conflicts strictly", () => {
    expect(hasAllergenConflict(["peanut", "dairy"], ["gluten", "peanut"])).toBe(true);
    expect(hasAllergenConflict(["peanut"], ["gluten"])).toBe(false);
    expect(hasAllergenConflict([], ["shellfish"])).toBe(false);
  });
});

describe("Order Confirmation, High-Value Threshold & Cart Hash", () => {
  it("generates unpredictable prefixed confirmation and reconfirmation IDs", () => {
    const c1 = generateConfirmationId();
    const c2 = generateConfirmationId();
    expect(c1).toMatch(/^cfm_/);
    expect(c1).not.toBe(c2);

    const h1 = generateHighValueReconfirmationId();
    expect(h1).toMatch(/^hvr_/);
  });

  it("produces order-independent cart hashes and detects tampering", () => {
    const a = computeCartHash({
      restaurant_id: "R001",
      items: [
        { dish_id: "D0002", dish_name: "B", quantity: 1, unit_price: 200 },
        { dish_id: "D0001", dish_name: "A", quantity: 2, unit_price: 100 },
      ],
      total_amount: 400,
      delivery_address: "123 Main St",
    });
    const b = computeCartHash({
      restaurant_id: "R001",
      items: [
        { dish_id: "D0001", dish_name: "A", quantity: 2, unit_price: 100 },
        { dish_id: "D0002", dish_name: "B", quantity: 1, unit_price: 200 },
      ],
      total_amount: 400,
      delivery_address: "123 Main St",
    });
    const tampered = computeCartHash({
      restaurant_id: "R001",
      items: [
        { dish_id: "D0001", dish_name: "A", quantity: 2, unit_price: 100 },
        { dish_id: "D0002", dish_name: "B", quantity: 1, unit_price: 200 },
      ],
      total_amount: 400,
      delivery_address: "221B Baker Street",
    });

    expect(a).toBe(b);
    expect(a).not.toBe(tampered);
  });

  it("sets high-value threshold to 2000 INR", () => {
    expect(HIGH_VALUE_ORDER_THRESHOLD_INR).toBe(2000);
  });
});

describe("Deterministic Delivery ETA", () => {
  it("computes Haversine distance and adds prep_minutes + travel_minutes", () => {
    const dist = haversineDistanceKm(12.9716, 77.5946, 12.9716, 77.5946);
    expect(dist).toBe(0);

    const sameSpot = calculateEta(15, 12.9716, 77.5946, "Bengaluru", 12.9716, 77.5946);
    expect(sameSpot.prep_minutes).toBe(15);
    expect(sameSpot.travel_minutes).toBe(MIN_TRAVEL_MINUTES);
    expect(sameSpot.estimated_eta_minutes).toBe(15 + MIN_TRAVEL_MINUTES);
  });
});
