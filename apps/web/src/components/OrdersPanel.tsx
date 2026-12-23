"use client";

import { useState } from "react";
import { apiClient, formatOrderDisplayId, type OrderRecord } from "@/lib/api-client";

interface OrdersPanelProps {
  token: string;
  orders: OrderRecord[];
  onRefresh: () => Promise<void>;
}

const CANCELLABLE = new Set(["PLACED", "ACCEPTED", "PREPARING"]);

export function OrdersPanel({ token, orders, onRefresh }: OrdersPanelProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRefresh = async () => {
    if (refreshing) return;
    setError(null);
    setRefreshing(true);
    try {
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to refresh orders");
    } finally {
      setRefreshing(false);
    }
  };

  const handleCancel = async (orderId: string) => {
    setError(null);
    setBusyId(orderId);
    try {
      await apiClient.cancelOrder(token, orderId);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cancellation failed");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-semibold text-neutral-900">Your Orders</h2>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => void handleRefresh()}
          className="text-xs font-medium text-orange-600 hover:underline disabled:opacity-50"
        >
          {refreshing ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {error && (
        <p role="alert" className="mb-2 rounded bg-red-50 px-2 py-1 text-xs text-red-700">
          {error}
        </p>
      )}

      {orders.length === 0 ? (
        <p className="py-4 text-center text-sm text-neutral-500">No orders yet.</p>
      ) : (
        <div className="space-y-2.5">
          {orders.map((order) => (
            <div key={order.id} className="rounded-lg border border-neutral-200 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-neutral-900" title={order.id}>
                  Order {formatOrderDisplayId(order.id)} · ₹{order.total_amount}
                </span>
                <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-medium text-neutral-700">
                  {order.status}
                </span>
              </div>
              <p className="mt-1 text-neutral-600">
                Restaurant: {order.restaurant_id} · ETA: ~{order.estimated_eta_minutes} min
              </p>
              <p className="mt-0.5 text-neutral-500">{order.delivery_address}</p>
              {CANCELLABLE.has(order.status) && (
                <button
                  type="button"
                  disabled={busyId === order.id}
                  onClick={() => handleCancel(order.id)}
                  className="mt-2 rounded border border-red-300 px-2 py-1 text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  {busyId === order.id ? "Cancelling..." : "Cancel order"}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
