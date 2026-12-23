import { afterEach, describe, expect, it, vi } from "vitest";
import {
  findNearestSupportedCity,
  formatGeolocationError,
  requestBrowserLocation,
} from "../src/lib/location";

describe("Location Detection & Supported Cities", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("matches coordinates inside supported cities", () => {
    const blr = findNearestSupportedCity(12.9716, 77.5946);
    expect(blr?.city).toBe("Bengaluru");

    const mum = findNearestSupportedCity(19.08, 72.88);
    expect(mum?.city).toBe("Mumbai");
  });

  it("returns null for locations outside supported service cities", () => {
    // London coordinates (never silently remapped to a supported Indian city)
    expect(findNearestSupportedCity(51.5074, -0.1278)).toBeNull();
    // Kolkata coordinates (~1500+ km from nearest supported city)
    expect(findNearestSupportedCity(22.5726, 88.3639)).toBeNull();
  });

  it("formats geolocation errors gracefully for denial, unavailable, and timeout", () => {
    expect(formatGeolocationError(1)).toMatch(/denied/i);
    expect(formatGeolocationError(2)).toMatch(/unavailable/i);
    expect(formatGeolocationError(3)).toMatch(/timed out/i);
    expect(formatGeolocationError(99)).toMatch(/manually/i);
  });

  it("resolves coordinates on browser geolocation success", async () => {
    vi.stubGlobal("navigator", {
      geolocation: {
        getCurrentPosition: (ok: (pos: { coords: { latitude: number; longitude: number } }) => void) =>
          ok({ coords: { latitude: 12.97, longitude: 77.59 } }),
      },
    });
    const coords = await requestBrowserLocation();
    expect(coords).toEqual({ lat: 12.97, lng: 77.59 });
  });

  it("rejects with clear message when permission is denied or unavailable", async () => {
    vi.stubGlobal("navigator", {
      geolocation: {
        getCurrentPosition: (_ok: unknown, err: (e: { code: number }) => void) => err({ code: 1 }),
      },
    });
    await expect(requestBrowserLocation()).rejects.toThrow(/denied/i);

    vi.stubGlobal("navigator", {});
    await expect(requestBrowserLocation()).rejects.toThrow(/not supported/i);
  });
});
