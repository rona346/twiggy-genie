"use client";

import { useState } from "react";
import { apiClient, type UserProfile } from "@/lib/api-client";
import { CityAutocomplete } from "@/components/CityAutocomplete";
import type { CityOption } from "@/lib/cities";
import {
  findNearestSupportedCity,
  requestBrowserLocation,
  SUPPORTED_CITIES,
} from "@/lib/location";

const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
const ALLERGENS = ["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"] as const;

interface AuthPanelProps {
  onAuthenticated: (token: string, profile: UserProfile, email?: string | null) => void;
}

export function AuthPanel({ onAuthenticated }: AuthPanelProps) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [diet, setDiet] = useState<string>("veg");
  const [city, setCity] = useState<string>("Bengaluru");
  const [selectedCity, setSelectedCity] = useState<CityOption | null>(null);
  const [allergens, setAllergens] = useState<string[]>([]);
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryCoords, setDeliveryCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState<string | null>(null);
  const [budget, setBudget] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleUseCurrentLocation = async () => {
    setLocationMessage(null);
    setError(null);
    setLocating(true);
    try {
      const coords = await requestBrowserLocation();
      const match = findNearestSupportedCity(coords.lat, coords.lng);
      if (!match) {
        setDeliveryCoords(null);
        setLocationMessage(
          `Your current location is outside our 6 supported service cities (${SUPPORTED_CITIES.join(", ")}). Please select a city manually.`,
        );
        return;
      }
      setCity(match.city);
      setDeliveryCoords(coords);
      setLocationMessage(
        `Detected city: ${match.city}. Please enter your full delivery address below.`,
      );
    } catch (err) {
      setDeliveryCoords(null);
      setLocationMessage(
        err instanceof Error
          ? err.message
          : "Unable to detect your location. Please select your city manually.",
      );
    } finally {
      setLocating(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!trimmedEmail || !emailPattern.test(trimmedEmail) || trimmedEmail.length > 254) {
      setError("Please enter a valid email address (max 254 characters).");
      return;
    }
    if (password.length < 8 || password.length > 128) {
      setError("Password must be between 8 and 128 characters.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "login") {
        const res = await apiClient.login({ email: trimmedEmail, password });
        const me = await apiClient.me(res.token);
        onAuthenticated(res.token, me.profile, me.email);
      } else {
        const res = await apiClient.signup({
          email: trimmedEmail,
          password,
          diet,
          allergens,
          city,
          ...(budget ? { budget: Number(budget) } : {}),
          ...(deliveryAddress.trim() ? { delivery_address: deliveryAddress.trim() } : {}),
          ...(deliveryCoords
            ? { delivery_lat: deliveryCoords.lat, delivery_lng: deliveryCoords.lng }
            : {}),
        });
        onAuthenticated(res.token, res.profile!, res.email);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <div className="rounded-2xl border border-neutral-200 bg-white p-8 shadow-sm">
        <div className="mb-6 text-center">
          <h1 className="text-3xl font-bold tracking-tight text-orange-600">Twiggy Genie</h1>
          <p className="mt-1 text-sm text-neutral-600">
            AI-first food ordering with strict diet & allergen safety
          </p>
        </div>

        <div className="mb-6 flex rounded-lg bg-neutral-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setShowPassword(false);
              setError(null);
            }}
            className={`flex-1 rounded-md py-1.5 text-sm font-medium ${
              mode === "login" ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-600"
            }`}
          >
            Log in
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setShowPassword(false);
              setError(null);
            }}
            className={`flex-1 rounded-md py-1.5 text-sm font-medium ${
              mode === "signup" ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-600"
            }`}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="auth-email" className="mb-1 block text-xs font-medium text-neutral-700">
              Email
            </label>
            <input
              id="auth-email"
              name="email"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              placeholder="Enter your email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1 block text-xs font-medium text-neutral-700"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="auth-password"
                name="password"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                maxLength={128}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-neutral-300 py-2 pl-3 pr-10 text-sm focus:border-orange-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-neutral-500 hover:text-neutral-700 focus:outline-none"
              >
                {showPassword ? (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4"
                    aria-hidden="true"
                  >
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                    <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                ) : (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4"
                    aria-hidden="true"
                  >
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          {mode === "signup" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-700">Diet</label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value)}
                    className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                  >
                    {DIETS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <CityAutocomplete
                    id="auth-city"
                    value={city}
                    selectedCity={selectedCity}
                    onSelect={(option) => {
                      setSelectedCity(option);
                      setCity(option.name);
                      setDeliveryCoords({ lat: option.lat, lng: option.lng });
                      setLocationMessage(
                        option.supported
                          ? null
                          : `Twiggy Genie is not available in ${option.name} yet.`,
                      );
                    }}
                    onClear={() => {
                      setSelectedCity(null);
                      setCity("");
                      setDeliveryCoords(null);
                    }}
                  />
                </div>
              </div>

              <div>
                <button
                  type="button"
                  disabled={locating}
                  onClick={() => void handleUseCurrentLocation()}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-700 hover:bg-orange-100 disabled:opacity-50"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4"
                    aria-hidden="true"
                  >
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                    <circle cx="12" cy="10" r="3" />
                  </svg>
                  {locating ? "Detecting location..." : "Use my current location"}
                </button>
                {locationMessage && (
                  <p className="mt-1.5 text-xs text-neutral-600">{locationMessage}</p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-700">Allergens</label>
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

              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-700">
                  Delivery Address (optional at signup, required to order)
                </label>
                <input
                  type="text"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="12 MG Road, Bengaluru"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-700">
                  Budget in ₹ (optional)
                </label>
                <input
                  type="number"
                  min={50}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="500"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                />
              </div>
            </>
          )}

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-orange-600 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
          >
            {loading ? "Please wait..." : mode === "login" ? "Log in" : "Create account"}
          </button>
        </form>
      </div>
    </div>
  );
}
