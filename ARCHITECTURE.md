# Twiggy Genie — System Architecture

## 1. High-Level Architecture

```mermaid
flowchart LR
  User["User Browser"] --> Web["apps/web\nNext.js 15 App Router\n(Cloud Run)"]
  Web -->|"REST + Bearer Token"| Api["apps/api\nExpress 5 Commerce API\n(Cloud Run)"]
  Web -->|"/api/chat\nNDJSON Stream"| Agent["Server-Side AI Agent\n(mcp-agent.ts)"]
  Agent -->|"OpenAI-compatible\nPrimary → Fallback"| LLM["Groq (openai/gpt-oss-120b)\n→ OpenRouter Fallback"]
  Agent -->|"Streamable HTTP\nPOST /mcp + Bearer"| Mcp["packages/mcp-server\nOfficial MCP SDK\n(Cloud Run)"]
  Mcp -->|"Forwards Bearer Token"| Api
  Api --> DB[("Neon PostgreSQL\nDrizzle ORM")]
  Mcp -->|"auth_sessions lookup"| DB
```

---

## 2. Components & Responsibilities

| Package | Responsibility |
| --- | --- |
| `apps/web` | User-facing Next.js UI (`/`, `/orders`, `/profile`), server-side `/api/chat` NDJSON streaming route, Groq/OpenRouter provider fallback, dynamic MCP tool discovery, XSS-safe Markdown & structured Restaurant/Dish cards. |
| `apps/api` | Authoritative Twiggy Commerce API: auth/sessions, restaurant/menu search, deterministic Haversine ETA, cart validation, pre-order confirmation, high-value reconfirmation, budget overrun approval, order tracking & cancellation. |
| `packages/mcp-server` | Stateless remote MCP server (`POST /mcp`, `StreamableHTTPServerTransport`). Authenticates every request against PostgreSQL `auth_sessions`, validates strict Zod tool inputs, and delegates directly to `apps/api` (zero duplicated business rules). |
| `packages/database` | Drizzle ORM PostgreSQL schema (10 tables), SQL migrations (`drizzle/`), offline dataset validator (`validate-dataset.ts`), and idempotent transactional seeder (`seed.ts`). |
| `packages/shared` | Shared TypeScript types, Zod schemas (`RestaurantSeedSchema`, `DishSeedSchema`, `IntentSeedSchema`, auth schemas), `isDishAllowedForDiet()`, and `hasAllergenConflict()`. |
| `evals/` | Baseline 40-intent runner, multi-turn E2E runner, complete order lifecycle runner, evaluator logic, and Vitest unit tests. |

---

## 3. PostgreSQL Data Model (10 Tables)

| Table | Purpose & Key Constraints |
| --- | --- |
| `users` | Account identity (`id` UUID PK, nullable unique `email`, `password_hash`, `is_eval_user`). |
| `user_profiles` | Per-user `diet` (`veg`, `jain`, `eggetarian`, `nonveg`), `allergens` (`text[]`), `city`, optional `budget`, `delivery_address`, `delivery_lat`, `delivery_lng`. |
| `auth_sessions` | Opaque session store (`token_hash` SHA-256 unique, `user_id` FK, `expires_at`, `revoked_at`). |
| `restaurants` | Seeded catalog preserving `R001`–`R120`, `is_open`, `price_band` (`1..4`), `lat`/`lng`, verbatim `description` (untrusted data). |
| `dishes` | Seeded menu preserving `D0001`–`D3000`, `restaurant_id` FK, `veg_type`, `jain_friendly` (CHECK: must be `veg`), `spice_level` (`0..5`), `allergens` (GIN index), `price`, `prep_minutes`, unique `(id, restaurant_id)`. |
| `carts` | One active cart per user (partial unique index on `user_id WHERE status = 'active'`), `restaurant_id` FK. |
| `cart_items` | Composite FK `(dish_id, restaurant_id) → dishes(id, restaurant_id)` enforcing restaurant ownership, unique `(cart_id, dish_id)`, server-synced `unit_price`. |
| `order_confirmations` | Created by `preview_order` **before** an order exists: CSPRNG `id` (`cfm_...`), `user_id`, `cart_id`, nullable `order_id`, `confirmed_total`, `cart_snapshot` (`jsonb`), `cart_hash` (SHA-256), `requires_high_value_reconfirmation`, `high_value_reconfirmed_at`, `expires_at`, `consumed_at`. |
| `orders` | Order record storing `status` (`PLACED`, `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`, `CANCELLED`), `total_amount`, `prep_minutes`, `travel_minutes`, `estimated_eta_minutes`, and explicit `delivery_address`. Order item snapshots and recorded totals are preserved; `status` and `updated_at` can change during supported transitions (currently creation as `PLACED` and cancellation to `CANCELLED`). |
| `order_items` | Snapshot of `dish_id`, `dish_name`, `quantity`, and authoritative `unit_price`. |

---

## 4. Security & Safety Flow

### Authentication & Isolation
- `POST /api/auth/signup`, `POST /api/auth/login`, and `POST /api/eval/token` generate a 32-byte CSPRNG opaque Bearer token; only its SHA-256 hash is persisted in `auth_sessions`.
- Both `apps/api` (`requireAuth`) and `packages/mcp-server` (`requireMcpAuth`) reject missing, invalid, expired, and revoked sessions and derive `user_id` strictly from PostgreSQL—never from client payloads or LLM arguments.

### Cart, Pricing, Budget, Diet & Allergen Safeguards
- `POST /api/cart/items` rejects closed restaurants (`409 RESTAURANT_CLOSED`), cross-restaurant cart mixing (`409 RESTAURANT_MISMATCH`), diet violations (`400 DIET_VIOLATION`), allergen overlaps (`400 ALLERGEN_CONFLICT`), per-request budget violations (`400 REQUEST_BUDGET_EXCEEDED`), and profile budget violations (`400 PROFILE_BUDGET_EXCEEDED`).
- Dish prices are always read from PostgreSQL `dishes.price`. MCP `add_to_cart` rejects unknown fields through strict Zod schema validation (`.strict()`), while the REST API (`POST /api/cart/items`) strips/ignores any client-supplied `price` fields rather than trusting them.

### Two-Stage Order Confirmation & Lifecycle
1. `POST /api/orders/preview` validates the cart, computes deterministic Haversine ETA, hashes the canonical cart snapshot + delivery address, and inserts a user-bound, expiring, single-use `order_confirmations` row.
2. If `total_amount > 2000`, `requires_high_value_reconfirmation = true`; a separate authenticated call to `POST /api/orders/confirmations/:id/reconfirm-high-value` is required.
3. If `total_amount > user_profiles.budget`, `place_order` requires explicit `approve_budget_overrun: true`.
4. `POST /api/orders` atomically consumes the confirmation (`consumed_at IS NULL AND expires_at > NOW()`), re-verifies `cart_hash`, delivery address, restaurant open status, diet, and allergens, creates `orders` (`PLACED`) + `order_items`, and marks the cart `checked_out`.

---

## 5. Streaming AI & Tool-Calling Flow

1. Browser posts multi-turn messages + Bearer token to `POST /api/chat`.
2. `runGenieAgent()` loads the authoritative user profile via `GET /api/auth/me`, extracts any latest-turn explicit budget (`extractRequestMaxBudget`), connects to `POST /mcp` via `StreamableHTTPClientTransport`, and dynamically discovers all 8 MCP tools.
3. Each turn calls **Groq (`openai/gpt-oss-120b`)** first, falling back cleanly on retryable errors (`402`, `429`, `5xx`, timeout, or model-unavailable `404`) to **OpenRouter** (`meta-llama/llama-3.3-70b-instruct:free` → `openai/gpt-4o-mini`), with `max_tokens: 2048` and `30s` timeout.
4. `get_menu` is capped at **3 calls per user request** across all rounds; full MCP results stream to the UI for card rendering while a compact payload (max 10 dishes/menu preserving exact IDs, prices, Jain flag, and allergens) is sent back to the LLM.
5. NDJSON events (`tool_start`, `tool_result`, `delta`, `error`, `done`) stream directly to `ChatPanel`.

---

## 6. Deployment Architecture (Google Cloud Run)

- All 3 services (`twiggy-genie-web`, `twiggy-genie-api`, `twiggy-genie-mcp`) deploy as independent Node.js 20 Alpine multi-stage containers in `asia-south1` under project `triple-upgrade-352904`, running as non-root `node` on `PORT=8080`.
- Built via `cloudbuild-api.yaml`, `cloudbuild-mcp.yaml`, and `cloudbuild-web.yaml` into Artifact Registry (`cloud-run-source-deploy`).
- Secrets (`TWIGGY_DATABASE_URL`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`) are injected from Google Secret Manager at runtime—never baked into Docker images or committed to Git.
- Dedicated service account: `twiggy-genie-run@triple-upgrade-352904.iam.gserviceaccount.com`.

---

## 7. Key Trade-offs & Limitations

- **Stateless MCP per request**: Avoids cross-user session leakage and scales horizontally on Cloud Run at the cost of a lightweight MCP handshake per `/api/chat` request.
- **API delegation from MCP**: Guarantees a single source of truth for commerce rules with one extra internal HTTPS hop between `twiggy-genie-mcp` and `twiggy-genie-api`.
- **Client-side chat & token storage**: Keeps `/api/chat` stateless without adding extra chat tables. Logout clears the session token; per-user chat history remains in `localStorage` under the user-specific key until the user explicitly clears it using **Clear Chat**.
- **Bounded `get_menu` cap & compact LLM menu**: Prevents prompt-token explosions and provider rate/credit failures while keeping full UI card fidelity.
