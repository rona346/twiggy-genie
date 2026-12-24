"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AuthPanel } from "@/components/AuthPanel";
import { CityAutocomplete } from "@/components/CityAutocomplete";
import { apiClient, type UserProfile } from "@/lib/api-client";
import type { CityOption } from "@/lib/cities";
import {
  clearStoredToken,
  getStoredToken,
  setStoredToken,
} from "@/lib/session-storage";

const DIET_OPTIONS: Array<{ value: UserProfile["diet"]; label: string; hint: string }> = [
  { value: "veg", label: "Vegetarian", hint: "No meat, fish, or egg" },
  { value: "jain", label: "Jain", hint: "Strictly Jain-friendly veg dishes" },
  { value: "eggetarian", label: "Eggetarian", hint: "Veg and egg dishes allowed" },
  { value: "nonveg", label: "Non-Vegetarian", hint: "All dish types allowed" },
];

const ALLERGENS = [
  "dairy",
  "egg",
  "gluten",
  "peanut",
  "shellfish",
  "soy",
  "tree_nut",
] as const;

export default function ProfilePage() {
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const restoreIdRef = useRef(0);

  // Editable fields
  const [diet, setDiet] = useState<UserProfile["diet"]>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [city, setCity] = useState("");
  const [selectedCity, setSelectedCity] = useState<CityOption | null>(null);
  const [budget, setBudget] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const hydrateFields = (p: UserProfile) => {
    setDiet(p.diet);
    setAllergens(p.allergens);
    setCity(p.city);
    setBudget(p.budget !== null ? String(p.budget) : "");
    setDeliveryAddress(p.delivery_address ?? "");
  };

  useEffect(() => {
    const id = ++restoreIdRef.current;
    const isDev = process.env.NODE_ENV !== "production";
    if (isDev) console.debug("[profile] effect start", { id });

    const saved = getStoredToken();
    if (isDev) console.debug("[profile] token present", { id, hasToken: Boolean(saved) });

    if (!saved) {
      setRestoreError(null);
      setRestoring(false);
      return;
    }

    setRestoring(true);
    setRestoreError(null);

    const timeoutId = window.setTimeout(() => {
      if (isDev) console.debug("[profile] timeout fired", { id, activeId: restoreIdRef.current });
      if (restoreIdRef.current === id) {
        setRestoreError(
          "Unable to reach the Twiggy Genie API. Please make sure the API server is running and try again.",
        );
        setRestoring(false);
      }
    }, 10_000);

    void (async () => {
      try {
        if (isDev) console.debug("[profile] calling apiClient.me()", { id });
        const me = await apiClient.me(saved);
        if (isDev) console.debug("[profile] apiClient.me() succeeded", { id });
        if (restoreIdRef.current !== id) return;
        setToken(saved);
        setEmail(me.email);
        setProfile(me.profile);
        hydrateFields(me.profile);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to verify session";
        if (isDev) console.debug("[profile] apiClient.me() failed", { id, msg });
        if (restoreIdRef.current !== id) return;
        if (/invalid|expired|revoked|unauthorized|token/i.test(msg)) {
          clearStoredToken();
        } else {
          setRestoreError(msg);
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (restoreIdRef.current === id) {
          if (isDev) console.debug("[profile] setting restoring=false", { id });
          setRestoring(false);
        }
      }
    })();

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [restoreAttempt]);

  const handleAuthenticated = (
    newToken: string,
    userProfile: UserProfile,
    userEmail?: string | null,
  ) => {
    setStoredToken(newToken);
    setToken(newToken);
    setEmail(userEmail ?? null);
    setProfile(userProfile);
    hydrateFields(userProfile);
  };

  const handleLogout = async () => {
    if (token) {
      await apiClient.logout(token).catch(() => undefined);
    }
    clearStoredToken();
    setToken(null);
    setEmail(null);
    setProfile(null);
  };

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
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
        setError("Preferred budget must be a positive whole number in ₹.");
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
      setProfile(res.profile);
      hydrateFields(res.profile);
      setNotice("Profile saved. Twiggy Genie will use your updated preferences in your next chat turn.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setSaving(false);
    }
  };

  if (restoring) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-neutral-50 text-sm text-neutral-600">
        Restoring session...
      </main>
    );
  }

  if (restoreError) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-neutral-50 px-4 text-center">
        <p role="alert" className="max-w-md rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {restoreError}
        </p>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setRestoreAttempt((n) => n + 1)}
            className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={() => {
              clearStoredToken();
              setRestoreError(null);
            }}
            className="rounded-xl border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100"
          >
            Sign in again
          </button>
        </div>
      </main>
    );
  }

  if (!token || !profile) {
    return (
      <main className="min-h-screen bg-neutral-50">
        <AuthPanel onAuthenticated={handleAuthenticated} />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-neutral-50">
      <header className="sticky top-0 z-10 border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="text-xl font-bold text-orange-600">Twiggy Genie</h1>
            <p className="text-xs text-neutral-600">{email ?? "Authenticated account"}</p>
          </div>
          <nav aria-label="Primary navigation" className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
            >
              Assistant
            </Link>
            <Link
              href="/orders"
              className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
            >
              My Orders
            </Link>
            <Link
              href="/profile"
              aria-current="page"
              className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white"
            >
              My Profile
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
            >
              Log out
            </button>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-6">
          <h2 className="text-2xl font-bold tracking-tight text-neutral-900">My Profile</h2>
          <p className="mt-1 text-sm text-neutral-600">
            Manage your food preferences, allergies, location, spending budget, and delivery
            address. Changes apply immediately to your next AI conversation.
          </p>
        </div>

        <form onSubmit={handleSave} className="space-y-5">
          {/* Read-only Account Email row */}
          <section className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-neutral-200 bg-white px-5 py-3.5 shadow-sm">
            <span className="text-xs font-medium uppercase tracking-wide text-neutral-500">
              Account Email
            </span>
            <span className="text-sm font-medium text-neutral-900">
              {email ?? "Authenticated account"}
            </span>
          </section>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Food Preferences (Diet) */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
              <h3 className="text-base font-semibold text-neutral-900">Food Preferences</h3>
              <p className="mt-0.5 text-xs text-neutral-500">
                Enforced server-side on every menu lookup and cart addition.
              </p>
              <div className="mt-4 space-y-2">
                {DIET_OPTIONS.map((opt) => (
                  <label
                    key={opt.value}
                    className={`flex cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm transition ${
                      diet === opt.value
                        ? "border-orange-500 bg-orange-50 text-orange-950"
                        : "border-neutral-200 hover:bg-neutral-50"
                    }`}
                  >
                    <div>
                      <p className="font-medium">{opt.label}</p>
                      <p className="text-xs text-neutral-500">{opt.hint}</p>
                    </div>
                    <input
                      type="radio"
                      name="diet"
                      value={opt.value}
                      checked={diet === opt.value}
                      onChange={() => setDiet(opt.value)}
                      className="accent-orange-600"
                    />
                  </label>
                ))}
              </div>
            </section>

            {/* Allergies & Restrictions */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
              <h3 className="text-base font-semibold text-neutral-900">Allergies & Restrictions</h3>
              <p className="mt-0.5 text-xs text-neutral-500">
                Select any ingredients that must be strictly excluded from your orders.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {ALLERGENS.map((a) => {
                  const selected = allergens.includes(a);
                  return (
                    <button
                      key={a}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleAllergen(a)}
                      className={`rounded-full border px-3.5 py-1.5 text-xs font-medium capitalize transition ${
                        selected
                          ? "border-red-500 bg-red-50 text-red-700 shadow-sm"
                          : "border-neutral-300 bg-white text-neutral-700 hover:border-neutral-400"
                      }`}
                    >
                      {selected ? `✕ ${a.replace("_", " ")}` : a.replace("_", " ")}
                    </button>
                  );
                })}
              </div>
              <p className="mt-4 text-xs text-neutral-500">
                {allergens.length === 0
                  ? "No allergens currently excluded."
                  : `Excluding: ${allergens.map((a) => a.replace("_", " ")).join(", ")}`}
              </p>
            </section>

            {/* Location (City) */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
              <h3 className="text-base font-semibold text-neutral-900">Location</h3>
              <p className="mt-0.5 text-xs text-neutral-500">
                Search your city. Restaurants are currently available in Bengaluru, Mumbai, Delhi,
                Hyderabad, Chennai, and Pune.
              </p>
              <div className="mt-4">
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
              </div>
            </section>

            {/* Preferred Budget */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
              <h3 className="text-base font-semibold text-neutral-900">Preferred Budget</h3>
              <p className="mt-0.5 text-xs text-neutral-500">
                Orders above this amount require explicit approval before placing.
              </p>
              <div className="mt-4">
                <label
                  htmlFor="profile-budget"
                  className="mb-1 block text-xs font-medium text-neutral-700"
                >
                  Budget (₹)
                </label>
                <input
                  id="profile-budget"
                  type="number"
                  min={1}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="500"
                  className="w-full rounded-xl border border-neutral-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                />
                <p className="mt-2 text-xs text-neutral-500">
                  Separate mandatory high-value reconfirmation always applies to orders above
                  ₹2,000.
                </p>
              </div>
            </section>
          </div>

          {/* Delivery Address */}
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
            <h3 className="text-base font-semibold text-neutral-900">Delivery Address</h3>
            <p className="mt-0.5 text-xs text-neutral-500">
              Required before placing any order. Twiggy Genie never invents or substitutes an
              address.
            </p>
            <div className="mt-4">
              <label
                htmlFor="profile-address"
                className="mb-1 block text-xs font-medium text-neutral-700"
              >
                Full Street Address
              </label>
              <input
                id="profile-address"
                type="text"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="12 MG Road, Bengaluru"
                className="w-full rounded-xl border border-neutral-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
              />
            </div>
          </section>

          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
              {notice}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3">
            <Link
              href="/"
              className="rounded-xl border border-neutral-300 px-5 py-2.5 text-sm font-medium text-neutral-700 hover:bg-neutral-100"
            >
              Back to Assistant
            </Link>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-orange-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-orange-700 disabled:opacity-50"
            >
              {saving ? "Saving Changes..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
