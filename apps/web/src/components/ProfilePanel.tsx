"use client";

import { useState } from "react";
import { CityAutocomplete } from "@/components/CityAutocomplete";
import { apiClient, type UserProfile } from "@/lib/api-client";
import type { CityOption } from "@/lib/cities";

const DIETS: UserProfile["diet"][] = ["veg", "jain", "eggetarian", "nonveg"];
const ALLERGENS = ["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"] as const;

interface ProfilePanelProps {
  token: string;
  profile: UserProfile;
  onUpdated: (updated: UserProfile) => void;
}

export function ProfilePanel({ token, profile, onUpdated }: ProfilePanelProps) {
  const [diet, setDiet] = useState<UserProfile["diet"]>(profile.diet);
  const [allergens, setAllergens] = useState<string[]>(profile.allergens);
  const [city, setCity] = useState(profile.city);
  const [selectedCity, setSelectedCity] = useState<CityOption | null>(null);
  const [budget, setBudget] = useState(profile.budget !== null ? String(profile.budget) : "");
  const [deliveryAddress, setDeliveryAddress] = useState(profile.delivery_address ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!city.trim()) {
      setError("Please select a city.");
      return;
    }

    let parsedBudget: number | null = null;
    if (budget.trim()) {
      const num = Number(budget);
      if (!Number.isInteger(num) || num <= 0) {
        setError("Budget must be a positive whole number in ₹.");
        return;
      }
      parsedBudget = num;
    }

    if (deliveryAddress.trim() && deliveryAddress.trim().length < 5) {
      setError("Delivery address must be at least 5 characters.");
      return;
    }

    setSaving(true);
    try {
      const res = await apiClient.updateProfile(token, {
        diet,
        allergens,
        city: city.trim(),
        budget: parsedBudget,
        ...(deliveryAddress.trim() ? { delivery_address: deliveryAddress.trim() } : {}),
        ...(selectedCity ? { delivery_lat: selectedCity.lat, delivery_lng: selectedCity.lng } : {}),
      });
      onUpdated(res.profile);
      setNotice("Profile saved. Twiggy Genie will use your updated preferences immediately.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-4">
      <h2 className="mb-3 text-base font-semibold text-neutral-900">Your Profile</h2>

      <form onSubmit={handleSave} className="space-y-3 text-xs">
        <div>
          <label htmlFor="profile-diet" className="mb-1 block font-medium text-neutral-700">
            Diet
          </label>
          <select
            id="profile-diet"
            value={diet}
            onChange={(e) => setDiet(e.target.value as UserProfile["diet"])}
            className="w-full rounded-lg border border-neutral-300 px-2.5 py-1.5 text-sm"
          >
            {DIETS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div>
          <span className="mb-1 block font-medium text-neutral-700">Allergens</span>
          <div className="flex flex-wrap gap-1.5">
            {ALLERGENS.map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => toggleAllergen(a)}
                className={`rounded-full border px-2.5 py-1 text-xs ${
                  allergens.includes(a)
                    ? "border-red-500 bg-red-50 font-medium text-red-700"
                    : "border-neutral-300 text-neutral-600"
                }`}
              >
                {a}
              </button>
            ))}
          </div>
        </div>

        <CityAutocomplete
          id="profile-city"
          value={city}
          selectedCity={selectedCity}
          onSelect={(option) => {
            setSelectedCity(option);
            setCity(option.name);
          }}
          onClear={() => {
            setSelectedCity(null);
            setCity("");
          }}
        />

        <div>
          <label htmlFor="profile-budget" className="mb-1 block font-medium text-neutral-700">
            Preferred Budget (₹)
          </label>
          <input
            id="profile-budget"
            type="number"
            min={1}
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            placeholder="500"
            className="w-full rounded-lg border border-neutral-300 px-2.5 py-1.5 text-sm"
          />
          <p className="mt-1 text-[11px] text-neutral-500">
            Orders above this amount require explicit approval. Orders above ₹2,000 always require
            separate high-value reconfirmation.
          </p>
        </div>

        <div>
          <label htmlFor="profile-address" className="mb-1 block font-medium text-neutral-700">
            Delivery Address
          </label>
          <input
            id="profile-address"
            type="text"
            value={deliveryAddress}
            onChange={(e) => setDeliveryAddress(e.target.value)}
            placeholder="12 MG Road, Bengaluru"
            className="w-full rounded-lg border border-neutral-300 px-2.5 py-1.5 text-sm"
          />
        </div>

        {error && (
          <p role="alert" className="rounded bg-red-50 px-2.5 py-1.5 text-red-700">
            {error}
          </p>
        )}
        {notice && <p className="rounded bg-green-50 px-2.5 py-1.5 text-green-700">{notice}</p>}

        <button
          type="submit"
          disabled={saving}
          className="w-full rounded-lg bg-orange-600 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save Profile"}
        </button>
      </form>
    </div>
  );
}
