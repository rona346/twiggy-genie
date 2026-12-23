import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../src/lib/api-client";
import {
  clearStoredToken,
  getStoredToken,
  setStoredToken,
} from "../src/lib/session-storage";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
}

describe("Session Storage & Persistence", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { localStorage: createMemoryStorage() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("persists token after login/signup and restores it across reload", () => {
    expect(getStoredToken()).toBeNull();
    setStoredToken("tok_session_abc");
    expect(getStoredToken()).toBe("tok_session_abc");
  });

  it("restores authenticated profile via /api/auth/me", async () => {
    setStoredToken("tok_valid");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        user_id: "u1",
        email: "user@example.com",
        profile: {
          diet: "veg",
          allergens: [],
          city: "Bengaluru",
          budget: null,
          delivery_address: "12 MG Road",
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const token = getStoredToken()!;
    const me = await apiClient.me(token);
    expect(me.email).toBe("user@example.com");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/auth\/me$/),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer tok_valid" }),
      }),
    );
  });

  it("rejects expired or revoked session tokens cleanly", async () => {
    setStoredToken("tok_expired");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { message: "Session token has expired" } }),
      }),
    );

    await expect(apiClient.me(getStoredToken()!)).rejects.toThrow("Session token has expired");
    clearStoredToken();
    expect(getStoredToken()).toBeNull();
  });

  it("clears stored token on logout so reload does not restore session", () => {
    setStoredToken("tok_to_logout");
    clearStoredToken();
    expect(getStoredToken()).toBeNull();
  });
});
