"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AuthPanel } from "@/components/AuthPanel";
import { OrdersPanel } from "@/components/OrdersPanel";
import {
  apiClient,
  type OrderRecord,
  type UserProfile,
} from "@/lib/api-client";
import {
  clearStoredToken,
  getStoredToken,
  setStoredToken,
} from "@/lib/session-storage";

export default function OrdersPage() {
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [restoring, setRestoring] = useState(true);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreAttempt, setRestoreAttempt] = useState(0);

  const refreshOrders = useCallback(async (activeToken?: string) => {
    const t = activeToken ?? token;
    if (!t) return;
    const data = await apiClient.listOrders(t);
    setOrders(data.orders);
  }, [token]);

  useEffect(() => {
    const saved = getStoredToken();
    if (!saved) {
      setRestoreError(null);
      setRestoring(false);
      return;
    }

    let cancelled = false;
    setRestoring(true);
    setRestoreError(null);

    void (async () => {
      try {
        const me = await apiClient.me(saved);
        if (cancelled) return;
        setToken(saved);
        setEmail(me.email);
        setProfile(me.profile);
        const orderData = await apiClient.listOrders(saved);
        if (!cancelled) setOrders(orderData.orders);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : "Failed to verify session";
        if (/invalid|expired|revoked|unauthorized|token/i.test(msg)) {
          clearStoredToken();
        } else {
          setRestoreError(msg);
        }
      } finally {
        if (!cancelled) setRestoring(false);
      }
    })();

    return () => {
      cancelled = true;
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
    void refreshOrders(newToken).catch(() => undefined);
  };

  const handleLogout = async () => {
    if (token) {
      await apiClient.logout(token).catch(() => undefined);
    }
    clearStoredToken();
    setToken(null);
    setEmail(null);
    setProfile(null);
    setOrders([]);
  };

  if (restoring) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-neutral-50 text-sm text-neutral-600">
        Loading your orders...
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
      <header className="sticky top-0 z-10 border-b border-neutral-200/80 bg-white/95 backdrop-blur">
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
              aria-current="page"
              className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white"
            >
              My Orders
            </Link>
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

      <div className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-6">
          <h2 className="text-2xl font-bold tracking-tight text-neutral-900">My Orders</h2>
          <p className="mt-1 text-sm text-neutral-600">
            Track live statuses, delivery ETAs, addresses, and cancel eligible orders.
          </p>
        </div>
        <OrdersPanel
          token={token}
          orders={orders}
          onRefresh={async () => {
            await refreshOrders();
          }}
        />
      </div>
    </main>
  );
}
