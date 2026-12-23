import { describe, expect, it } from "vitest";
import { formatCityLabel, searchCities } from "../src/lib/cities";

describe("Searchable City Autocomplete", () => {
  it("finds supported cities with state and country metadata", () => {
    const results = searchCities("beng");
    expect(results[0]).toMatchObject({
      name: "Bengaluru",
      state: "Karnataka",
      country: "India",
      supported: true,
    });
    expect(formatCityLabel(results[0]!)).toBe("Bengaluru, Karnataka, India");
  });

  it("disambiguates duplicate city names by state and country", () => {
    const results = searchCities("Aurangabad");
    expect(results.length).toBeGreaterThanOrEqual(2);
    const states = results.map((c) => c.state);
    expect(states).toContain("Maharashtra");
    expect(states).toContain("Bihar");
  });

  it("marks unsupported cities clearly instead of replacing them", () => {
    const results = searchCities("Kolkata");
    expect(results[0]).toMatchObject({
      name: "Kolkata",
      state: "West Bengal",
      country: "India",
      supported: false,
    });
  });

  it("returns empty array when no cities match", () => {
    expect(searchCities("NonExistentCityXYZ")).toEqual([]);
  });
});
