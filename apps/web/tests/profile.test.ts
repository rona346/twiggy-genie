import { afterEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../src/lib/api-client";

describe("Profile API Client & Budget Overrun Approval", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("updates all editable profile fields via PATCH /api/auth/profile", async () => {
    const updatedProfile = {
      diet: "jain" as const,
      allergens: ["peanut"],
      city: "Mumbai",
      budget: 500,
      delivery_address: "42 Marine Drive, Mumbai",
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ profile: updatedProfile }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await apiClient.updateProfile("tok_profile", updatedProfile);
    expect(res.profile).toEqual(updatedProfile);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/auth\/profile$/),
      expect.objectContaining({
        method: "PATCH",
        headers: expect.objectContaining({ Authorization: "Bearer tok_profile" }),
      }),
    );
  });

  it("sends approve_budget_overrun only when explicitly approved", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ order: { id: "o1" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await apiClient.placeOrder("tok_order", "cfm_123", true);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/orders$/),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ confirmation_id: "cfm_123", approve_budget_overrun: true }),
      }),
    );
  });
});
