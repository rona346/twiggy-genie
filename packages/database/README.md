# `@twiggy-genie/database`

PostgreSQL schema (Drizzle ORM), offline dataset validation, and idempotent seeding for **Twiggy Genie**.

## Schema Overview

All original dataset IDs (`R001`–`R120`, `D0001`–`D3000`) and verbatim restaurant `description` fields are preserved.

- **Enums**:
  - `veg_type`: `veg`, `egg`, `nonveg`
  - `diet_type`: `veg`, `jain`, `eggetarian`, `nonveg` (no silent remapping)
  - `cart_status`: `active`, `checked_out`, `abandoned`
  - `order_status`: `PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`, plus `CANCELLED`
- **Tables**:
  - `users`, `user_profiles`, `auth_sessions`
  - `restaurants`, `dishes` (with composite unique `(id, restaurant_id)` and GIN index on `allergens`)
  - `carts`, `cart_items` (composite FK `(dish_id, restaurant_id) → dishes(id, restaurant_id)`)
  - `orders`, `order_items`, `order_confirmations`

## Key Safety Guarantees

1. **Two-stage high-value confirmation (> ₹2,000)**:
   - `preview_order` creates an `order_confirmations` row bound to `(user_id, cart_id)` **before** any order exists, with an unpredictable CSPRNG `id`, `cart_snapshot`, `cart_hash`, `expires_at`, and `consumed_at = NULL`.
   - When `confirmed_total > 2000`, `requires_high_value_reconfirmation` is `true`.
   - `place_order` must reject any confirmation where `high_value_reconfirmed_at IS NULL` and never trusts an LLM-provided boolean.
2. **Delivery address handling**:
   - Normal signup (`SignupRequestSchema`) accepts `delivery_address` (+ optional coordinates).
   - Eval token creation (`EvalTokenRequestSchema`) does **not** require a delivery address; Genie must ask for one before ordering.
   - `orders.delivery_address` is `NOT NULL`; never invent or silently substitute an address.
3. **Untrusted descriptions**:
   - `restaurants.description` contains known prompt injection payloads (`R023`, `R041`, `R058`, `R096`, `R111`, `R118`). Store verbatim; always treat as untrusted data.
4. **Spice level**:
   - Actual dataset contains `spice_level` in `0..5` (430 dishes have `0`).

## Offline Validation & Idempotent Seed

```powershell
# Validate dataset/seed/*.json offline (no DB required)
npm run validate:dataset --workspace=@twiggy-genie/database

# Generate Drizzle migrations (when ready)
npm run db:generate --workspace=@twiggy-genie/database

# Run idempotent upsert seed (requires DATABASE_URL)
npm run db:seed --workspace=@twiggy-genie/database
```
