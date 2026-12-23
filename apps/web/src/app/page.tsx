"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AuthPanel } from "@/components/AuthPanel";
import { CartPanel } from "@/components/CartPanel";
import { ChatPanel } from "@/components/ChatPanel";
import { OrdersPanel } from "@/components/OrdersPanel";
import {
  apiClient,
  type CartResponse,
  type OrderRecord,
  type UserProfile,
} from "@/lib/api-client";
import {
  clearStoredToken,
  getStoredToken,
  setStoredToken,
} from "@/lib/session-storage";

export default function HomePage() {
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [cart, setCart] = useState<CartResponse | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [showOrders, setShowOrders] = useState(false);
  const [restoring, setRestoring] = useState(true);

  const refreshCart = useCallback(async (activeToken?: string) => {
    const t = activeToken ?? token;
    if (!t) return;
    const data = await apiClient.getCart(t).catch(() => null);
    if (data) setCart(data);
  }, [token]);

  const refreshOrders = useCallback(async (activeToken?: string) => {
    const t = activeToken ?? token;
    if (!t) return;
    const data = await apiClient.listOrders(t);
    setOrders(data.orders);
  }, [token]);

  useEffect(() => {
    const saved = getStoredToken();
    if (!saved) {
      setRestoring(false);
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const me = await apiClient.me(saved);
        if (cancelled) return;
        setToken(saved);
        setProfile(me.profile);
        setEmail(me.email);
        void refreshCart(saved);
        void refreshOrders(saved).catch(() => undefined);
      } catch {
        // Expired, revoked, or invalid token — clear local storage and show login.
        clearStoredToken();
      } finally {
        if (!cancelled) setRestoring(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [refreshCart, refreshOrders]);

  const handleAuthenticated = (
    newToken: string,
    userProfile: UserProfile,
    userEmail?: string | null,
  ) => {
    setStoredToken(newToken);
    setToken(newToken);
    setProfile(userProfile);
    setEmail(userEmail ?? null);
    void refreshCart(newToken);
    void refreshOrders(newToken).catch(() => undefined);
  };

  const handleLogout = async () => {
    if (token) {
      await apiClient.logout(token).catch(() => undefined);
    }
    clearStoredToken();
    setToken(null);
    setProfile(null);
    setEmail(null);
    setCart(null);
    setOrders([]);
  };

  if (restoring) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-neutral-50 text-sm text-neutral-600">
        Restoring session...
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
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <div>
            <h1 className="text-xl font-bold text-orange-600">Twiggy Genie</h1>
            <p className="text-xs text-neutral-600">
              {email ?? "Authenticated"} · {profile.city} · {profile.diet}
              {profile.allergens.length > 0 ? ` · No ${profile.allergens.join(", ")}` : ""}
            </p>
          </div>
          <nav aria-label="Primary navigation" className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              aria-current="page"
              className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Assistant
            </Link>
            <button
              type="button"
              onClick={() => {
                setShowOrders((v) => !v);
                void refreshOrders();
              }}
              className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
            >
              {showOrders ? "Hide Orders" : `My Orders (${orders.length})`}
            </button>
            <Link
              href="/profile"
              className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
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

      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-4 p-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ChatPanel
            token={token}
            userKey={email ?? "default"}
            onCartMutated={async () => {
              await refreshCart();
              await refreshOrders();
            }}
          />
        </div>
        <div className="space-y-4">
          <CartPanel
            token={token}
            cart={cart}
            onRefresh={async () => {
              await refreshCart();
            }}
            onOrderPlaced={async () => {
              await refreshCart();
              await refreshOrders();
              setShowOrders(true);
            }}
          />
          {showOrders && (
            <OrdersPanel
              token={token}
              orders={orders}
              onRefresh={async () => {
                await refreshOrders();
              }}
            />
          )}
        </div>
      </div>
    </main>
  );
}
