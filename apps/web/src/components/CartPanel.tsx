"use client";

import { useState } from "react";
import {
  apiClient,
  type CartResponse,
  type OrderPreviewResponse,
} from "@/lib/api-client";

interface CartPanelProps {
  token: string;
  cart: CartResponse | null;
  activeRequestBudget?: number | null;
  onRefresh: () => Promise<void>;
  onOrderPlaced: () => Promise<void>;
}

export function CartPanel({
  token,
  cart,
  activeRequestBudget = null,
  onRefresh,
  onOrderPlaced,
}: CartPanelProps) {
  const [preview, setPreview] = useState<OrderPreviewResponse | null>(null);
  const [highValueConfirmed, setHighValueConfirmed] = useState(false);
  const [budgetOverrunApproved, setBudgetOverrunApproved] = useState(false);
  const [addressInput, setAddressInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const items = cart?.items ?? [];

  const handleQty = async (itemId: string, nextQty: number) => {
    setError(null);
    setBusy(true);
    try {
      if (nextQty <= 0) {
        await apiClient.removeCartItem(token, itemId);
      } else {
        await apiClient.updateCartItem(token, itemId, nextQty);
      }
      setPreview(null);
      setHighValueConfirmed(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update item");
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    setError(null);
    setBusy(true);
    try {
      await apiClient.clearCart(token);
      setPreview(null);
      setHighValueConfirmed(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear cart");
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const p = await apiClient.previewOrder(token);
      setPreview(p);
      setHighValueConfirmed(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Preview failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAddress = async () => {
    if (!addressInput.trim()) return;
    setError(null);
    setBusy(true);
    try {
      await apiClient.updateAddress(token, addressInput.trim());
      setAddressInput("");
      const p = await apiClient.previewOrder(token);
      setPreview(p);
      setHighValueConfirmed(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save address");
    } finally {
      setBusy(false);
    }
  };

  const handleHighValueReconfirm = async () => {
    if (!preview) return;
    setError(null);
    setBusy(true);
    try {
      await apiClient.reconfirmHighValue(token, preview.confirmation_id);
      setHighValueConfirmed(true);
      setNotice("High-value order reconfirmed. You may now place the order.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "High-value reconfirmation failed");
    } finally {
      setBusy(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!preview) return;
    setError(null);
    setBusy(true);
    try {
      const res = await apiClient.placeOrder(
        token,
        preview.confirmation_id,
        preview.exceeds_budget ? budgetOverrunApproved : undefined,
      );
      setPreview(null);
      setHighValueConfirmed(false);
      setBudgetOverrunApproved(false);
      setNotice(`Order placed! Status: ${res.order.status} (ETA ~${res.order.estimated_eta_minutes}m)`);
      await onOrderPlaced();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Order placement failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-semibold text-neutral-900">Your Cart</h2>
        {items.length > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={handleClear}
            className="text-xs text-neutral-500 hover:text-red-600"
          >
            Clear
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="py-6 text-center text-sm text-neutral-500">
          Your cart is empty. Ask Twiggy Genie to add dishes.
        </p>
      ) : (
        <div className="flex-1 space-y-2 overflow-y-auto">
          <p className="text-xs font-medium text-orange-600">
            Restaurant: {cart?.cart?.restaurant_id}
          </p>
          {activeRequestBudget !== null &&
            items.some((i) => i.unit_price > activeRequestBudget) && (
              <div
                role="alert"
                className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs text-amber-900"
              >
                Some existing cart items exceed your current search budget of ₹
                {activeRequestBudget}:{" "}
                {items
                  .filter((i) => i.unit_price > activeRequestBudget)
                  .map((i) => `${i.dish_name} (₹${i.unit_price})`)
                  .join(", ")}
                . Items were kept in your cart.
              </div>
            )}
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between rounded-xl border border-neutral-200/80 bg-neutral-50/80 p-3 transition hover:border-orange-200"
            >
              <div className="min-w-0 pr-2">
                <p className="truncate text-sm font-medium text-neutral-900">{item.dish_name}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold tabular-nums text-orange-700">
                    ₹{item.unit_price}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                      item.veg_type === "veg"
                        ? "bg-emerald-50 text-emerald-700"
                        : item.veg_type === "egg"
                          ? "bg-amber-50 text-amber-700"
                          : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {item.veg_type}
                  </span>
                  {item.jain_friendly && (
                    <span className="rounded bg-green-100 px-1.5 py-0.5 text-[10px] font-medium text-green-800">
                      Jain
                    </span>
                  )}
                  {item.allergens.length > 0 && (
                    <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] text-red-700">
                      {item.allergens.join(", ")}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 rounded-lg border border-neutral-200 bg-white p-0.5 shadow-sm">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleQty(item.id, item.quantity - 1)}
                  className="h-6 w-6 rounded text-xs font-semibold text-neutral-700 hover:bg-neutral-100"
                >
                  -
                </button>
                <span className="w-5 text-center text-xs font-semibold tabular-nums">
                  {item.quantity}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleQty(item.id, item.quantity + 1)}
                  className="h-6 w-6 rounded text-xs font-semibold text-orange-600 hover:bg-orange-50"
                >
                  +
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {items.length > 0 && (
        <div className="mt-4 border-t border-neutral-200 pt-3">
          <div className="mb-3 flex justify-between text-sm font-semibold">
            <span>Total</span>
            <span>₹{cart?.total_amount ?? 0}</span>
          </div>

          {!preview && (
            <button
              type="button"
              disabled={busy}
              onClick={handlePreview}
              className="w-full rounded-lg bg-orange-600 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
            >
              Preview Order
            </button>
          )}
        </div>
      )}

      {preview && (
        <div className="mt-3 space-y-2 rounded-xl border border-orange-200 bg-orange-50 p-3 text-xs">
          <p className="font-semibold text-orange-900">Order Preview</p>
          <p>Total: ₹{preview.total_amount} · ETA: ~{preview.estimated_eta_minutes} min</p>
          <p>Address: {preview.delivery_address ?? "Missing (required)"}</p>

          {preview.address_required && (
            <div className="flex gap-1.5 pt-1">
              <input
                type="text"
                value={addressInput}
                onChange={(e) => setAddressInput(e.target.value)}
                placeholder="Enter delivery address"
                className="flex-1 rounded border border-neutral-300 bg-white px-2 py-1 text-xs"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveAddress}
                className="rounded bg-neutral-900 px-2.5 py-1 text-xs font-medium text-white"
              >
                Save
              </button>
            </div>
          )}

          {preview.exceeds_budget && (
            <label className="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 p-2 text-amber-900">
              <input
                type="checkbox"
                checked={budgetOverrunApproved}
                onChange={(e) => setBudgetOverrunApproved(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                Total ₹{preview.total_amount} exceeds your preferred budget of ₹
                {preview.saved_budget} by ₹{preview.budget_overrun_amount}. I approve proceeding.
              </span>
            </label>
          )}

          {preview.requires_high_value_reconfirmation && !highValueConfirmed && (
            <div className="rounded border border-amber-300 bg-amber-50 p-2 text-amber-900">
              <p className="font-medium">
                Orders above ₹{preview.high_value_threshold} require separate confirmation.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={handleHighValueReconfirm}
                className="mt-1.5 w-full rounded bg-amber-600 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
              >
                Reconfirm High-Value Order (₹{preview.total_amount})
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={
              busy ||
              preview.address_required ||
              (Boolean(preview.exceeds_budget) && !budgetOverrunApproved) ||
              (preview.requires_high_value_reconfirmation && !highValueConfirmed)
            }
            onClick={handlePlaceOrder}
            className="w-full rounded-lg bg-green-600 py-2 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50"
          >
            Confirm & Place Order
          </button>
        </div>
      )}

      {error && <p className="mt-2 rounded bg-red-50 px-2 py-1.5 text-xs text-red-700">{error}</p>}
      {notice && (
        <p className="mt-2 rounded bg-green-50 px-2 py-1.5 text-xs text-green-700">{notice}</p>
      )}
    </aside>
  );
}
