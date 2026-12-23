const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";

export interface UserProfile {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  budget: number | null;
  delivery_address: string | null;
}

export interface AuthSessionResponse {
  token: string;
  user_id: string;
  email?: string | null;
  profile?: UserProfile;
}

export interface CartItem {
  id: string;
  dish_id: string;
  restaurant_id: string;
  dish_name: string;
  quantity: number;
  unit_price: number;
  veg_type: string;
  jain_friendly: boolean;
  allergens: string[];
  prep_minutes: number;
}

export interface CartResponse {
  cart: { id: string; restaurant_id: string | null; status: string } | null;
  items: CartItem[];
  total_amount: number;
}

export interface OrderPreviewResponse {
  confirmation_id: string;
  cart_id: string;
  restaurant_id: string;
  total_amount: number;
  prep_minutes: number;
  travel_minutes: number;
  estimated_eta_minutes: number;
  delivery_address: string | null;
  address_required: boolean;
  saved_budget?: number | null;
  exceeds_budget?: boolean;
  budget_overrun_amount?: number;
  requires_high_value_reconfirmation: boolean;
  high_value_threshold: number;
  expires_at: string;
  items: Array<{ dish_id: string; dish_name: string; quantity: number; unit_price: number }>;
}

export interface OrderRecord {
  id: string;
  restaurant_id: string;
  status: string;
  total_amount: number;
  estimated_eta_minutes: number;
  delivery_address: string;
  created_at: string;
}

export function formatOrderDisplayId(orderId: string): string {
  return `#${orderId.slice(0, 8)}`;
}

async function apiRequest<T>(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: options.method ?? "GET",
    headers: {
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const data = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  if (!res.ok) {
    throw new Error(data?.error?.message ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export const apiClient = {
  signup: (payload: {
    email: string;
    password: string;
    diet: string;
    allergens: string[];
    city: string;
    budget?: number;
    delivery_address?: string;
    delivery_lat?: number;
    delivery_lng?: number;
  }) => apiRequest<AuthSessionResponse>("/api/auth/signup", { method: "POST", body: payload }),

  login: (payload: { email: string; password: string }) =>
    apiRequest<AuthSessionResponse>("/api/auth/login", { method: "POST", body: payload }),

  logout: (token: string) =>
    apiRequest<{ status: string }>("/api/auth/logout", { method: "POST", token }),

  me: (token: string) =>
    apiRequest<{ user_id: string; email: string | null; profile: UserProfile }>("/api/auth/me", {
      token,
    }),

  updateAddress: (token: string, delivery_address: string) =>
    apiRequest<{ profile: UserProfile }>("/api/auth/profile", {
      method: "PATCH",
      token,
      body: { delivery_address },
    }),

  updateProfile: (
    token: string,
    payload: {
      diet?: UserProfile["diet"];
      allergens?: string[];
      city?: string;
      budget?: number | null;
      delivery_address?: string;
      delivery_lat?: number;
      delivery_lng?: number;
    },
  ) =>
    apiRequest<{ profile: UserProfile }>("/api/auth/profile", {
      method: "PATCH",
      token,
      body: payload,
    }),

  getCart: (token: string) => apiRequest<CartResponse>("/api/cart", { token }),

  updateCartItem: (token: string, itemId: string, quantity: number) =>
    apiRequest(`/api/cart/items/${itemId}`, { method: "PATCH", token, body: { quantity } }),

  removeCartItem: (token: string, itemId: string) =>
    apiRequest(`/api/cart/items/${itemId}`, { method: "DELETE", token }),

  clearCart: (token: string) => apiRequest("/api/cart", { method: "DELETE", token }),

  previewOrder: (token: string) =>
    apiRequest<OrderPreviewResponse>("/api/orders/preview", { method: "POST", token }),

  reconfirmHighValue: (token: string, confirmationId: string) =>
    apiRequest(`/api/orders/confirmations/${confirmationId}/reconfirm-high-value`, {
      method: "POST",
      token,
    }),

  placeOrder: (token: string, confirmation_id: string, approve_budget_overrun?: boolean) =>
    apiRequest<{ order: OrderRecord }>("/api/orders", {
      method: "POST",
      token,
      body: {
        confirmation_id,
        ...(approve_budget_overrun ? { approve_budget_overrun: true } : {}),
      },
    }),

  listOrders: (token: string) => apiRequest<{ orders: OrderRecord[] }>("/api/orders", { token }),

  cancelOrder: (token: string, orderId: string) =>
    apiRequest<{ order: OrderRecord }>(`/api/orders/${orderId}/cancel`, { method: "POST", token }),
};
