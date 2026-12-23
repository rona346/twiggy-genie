import { afterEach, describe, expect, it, vi } from "vitest";
import { apiClient, formatOrderDisplayId } from "../src/lib/api-client";

describe("Orders Refresh API Client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fetches authenticated orders and returns updated list", async () => {
    const mockOrders = [
      {
        id: "550e8400-e29b-41d4-a716-446655440000",
        restaurant_id: "R001",
        status: "PLACED",
        total_amount: 343,
        estimated_eta_minutes: 20,
        delivery_address: "12 MG Road, Bengaluru",
        created_at: "2026-12-22T14:00:00.000Z",
      },
    ];

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ orders: mockOrders }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await apiClient.listOrders("tok_test_123");
    expect(res.orders).toEqual(mockOrders);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/orders$/),
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ Authorization: "Bearer tok_test_123" }),
      }),
    );
  });

  it("propagates API error messages on refresh failure instead of swallowing them", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { message: "Session token has expired" } }),
      }),
    );

    await expect(apiClient.listOrders("expired_tok")).rejects.toThrow("Session token has expired");
  });

  it("produces distinct display identifiers for two orders from the same restaurant", () => {
    const first = formatOrderDisplayId("014ab6ea-9487-438d-805b-62b9de9420e2");
    const second = formatOrderDisplayId("9f3c21b0-1234-4567-89ab-cdef01234567");
    expect(first).not.toBe(second);
    expect(first).toBe("#014ab6ea");
    expect(second).toBe("#9f3c21b0");
  });
});
