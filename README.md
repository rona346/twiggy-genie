# Twiggy Genie

An AI-first food ordering platform built for the **AccioJob India AI Open — Round 2** challenge. Twiggy Genie combines a **Next.js App Router** chat interface, a **remote MCP server** (official TypeScript SDK, Streamable HTTP transport), a **Twiggy Commerce REST API** (Express 5), and **Neon PostgreSQL** (Drizzle ORM) with strict server-side safety guardrails.

---

## Live Deployment (Google Cloud Run — `asia-south1`)

| Service | Live URL | Health / Endpoint |
| --- | --- | --- |
| **Web App (Genie UI)** | https://twiggy-genie-web-1080711779427.asia-south1.run.app | `/` · `/orders` · `/profile` · `POST /api/chat` |
| **Commerce API** | https://twiggy-genie-api-1080711779427.asia-south1.run.app | `GET /health` → `{"status":"ok"}` |
| **Remote MCP Server** | https://twiggy-genie-mcp-1080711779427.asia-south1.run.app | `GET /health` · `POST /mcp` (Streamable HTTP) |

> **Demo Access:** No shared hardcoded demo password is stored in this repository. Open the live Web App URL and create a fresh account via **Sign up** (supports choosing diet, allergens, city, optional budget, and delivery address). Evaluation scripts also create isolated ephemeral users via `POST /api/eval/token`.

---

## Problem Statement & Features

Food ordering assistants must do more than chat: they must enforce **dietary rules**, **allergen exclusions**, **restaurant open/closed status**, **explicit spending budgets**, **single-use order confirmations**, **high-value reconfirmation (`> ₹2,000`)**, **explicit delivery addresses**, and **prompt-injection resistance** server-side—never trusting the LLM or untrusted menu descriptions.

### Implementation Status
- **Authentication & Sessions**: Signup, login, logout, `GET /api/auth/me`, `PATCH /api/auth/profile`, and `POST /api/eval/token` using CSPRNG opaque Bearer tokens hashed with SHA-256 in PostgreSQL `auth_sessions`.
- **Catalog & Menu**: 120 restaurants (`R001`–`R120`, 9 closed) and 3,000 dishes (`D0001`–`D3000`, 768 Jain-friendly) across 6 cities (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune).
- **Cart Safety**: Single active cart per user, single restaurant per cart, authoritative DB pricing, `is_open`, `diet` (`veg`, `jain`, `eggetarian`, `nonveg`), `allergens`, per-request `max_price`, and saved profile `budget` checks.
- **Order Lifecycle**: PostgreSQL `order_status` enum defines `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (plus `CANCELLED`). Implemented endpoints currently support creation (`PLACED`) and cancellation (`CANCELLED`), along with pre-order `order_confirmations` (user-bound, expiring, single-use, cart-hash verified), explicit delivery address requirement, budget overrun approval, and two-stage high-value reconfirmation above ₹2,000.
- **AI Agent (Groq Primary + OpenRouter Fallback)**: Verified live on Cloud Run revision `twiggy-genie-web-00008-rjp` (100% traffic, `web-recovery-1`) with `GROQ_MODEL=openai/gpt-oss-120b` primary and bounded fallback to OpenRouter (`meta-llama/llama-3.3-70b-instruct:free` → `openai/gpt-4o-mini`), `max_tokens: 2048`, `MAX_GET_MENU_CALLS = 3`, compact LLM menu context (top 10 dishes per menu with exact IDs/prices/allergens).
- **Frontend UI (`/`, `/orders`, `/profile`)**: Streaming NDJSON chat, XSS-safe Markdown renderer, structured deduplicated Restaurant & Dish cards with veg/Jain/allergen/over-budget badges, Clear Chat with confirmation & abort guard, live cart panel, dedicated `/orders` page, and dedicated `/profile` page with searchable city autocomplete & browser geolocation.

---

## Tech Stack

- **Monorepo**: TypeScript (strict mode), npm workspaces, ESLint 9, Prettier
- **Frontend (`apps/web`)**: Next.js 15 App Router, React 19, Tailwind CSS v4, `@modelcontextprotocol/sdk`
- **Commerce API (`apps/api`)**: Node.js, Express 5, Drizzle ORM, `pg`, Zod
- **MCP Server (`packages/mcp-server`)**: Official `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`), Express 5, Zod
- **Database (`packages/database`)**: PostgreSQL (Neon), Drizzle ORM, `drizzle-kit`
- **Shared (`packages/shared`)**: Shared TypeScript types and Zod validation schemas
- **Testing & Evals (`evals/` + workspaces)**: Vitest, live evaluation runners

---

## MCP Tools (`POST /mcp`, Streamable HTTP + Bearer Auth)

| Tool Name | Description |
| --- | --- |
| `search_restaurants` | Search restaurants by city, cuisine, vegetarian option, price, rating, and deterministic delivery ETA. |
| `get_menu` | Retrieve a restaurant menu with exact dish IDs, prices, veg type, Jain-friendly status, allergens, spice level, rating, and prep time. |
| `add_to_cart` | Add a dish and quantity (with optional `max_price`) to the authenticated user's cart, enforcing all safety checks server-side. |
| `view_cart` | Return the authenticated user's active cart, restaurant, items, quantities, prices, and total. |
| `preview_order` | Validate the active cart and create a random, user-bound, expiring confirmation ID without placing an order. |
| `place_order` | Atomically consume a valid, unexpired, unused confirmation ID and place the order. |
| `track_order` | Retrieve status and ETA for an order belonging to the authenticated user (omit `order_id` for latest order). |
| `cancel_order` | Cancel an eligible order belonging to the authenticated user (omit `order_id` for latest cancellable order). |

---

## Local Setup

### Prerequisites
- Node.js `>= 20` and npm `>= 10`
- A PostgreSQL database (Neon recommended)
- A Groq API key (and/or OpenRouter API key for fallback)

### 1. Install dependencies
```powershell
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` at the repository root and fill in your own values (never commit `.env`):

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string (Neon TLS URL) |
| `API_PORT` / `CORS_ORIGIN` | Commerce API port (default `4000`) and allowed frontend origin |
| `MCP_PORT` / `MCP_PATH` | MCP server port (default `4001`) and path (default `/mcp`) |
| `GROQ_API_KEY` / `GROQ_MODEL` | Server-only Groq API key and model (default `openai/gpt-oss-120b`) |
| `OPENROUTER_API_KEY` | Server-only OpenRouter fallback API key |
| `OPENROUTER_MODEL` | OpenRouter free-first fallback model |
| `OPENROUTER_FALLBACK_MODEL` | OpenRouter paid fallback model (`openai/gpt-4o-mini`) |
| `OPENROUTER_MAX_TOKENS` | Output token limit (default `2048`) |
| `API_BASE_URL` / `NEXT_PUBLIC_API_BASE_URL` | Commerce API URL |
| `MCP_URL` / `NEXT_PUBLIC_MCP_URL` | Remote MCP endpoint URL (`/mcp`) |

### 3. Migrate & seed the database
```powershell
npm run validate:dataset --workspace=@twiggy-genie/database
npm run db:migrate --workspace=@twiggy-genie/database
npm run db:seed --workspace=@twiggy-genie/database
```

### 4. Start all three services locally
```powershell
npm run dev:api   # http://localhost:4000
npm run dev:mcp   # http://localhost:4001/mcp
npm run dev:web   # http://localhost:3000
```

---

## Verification & Evaluation Evidence

### Unit Tests, Typecheck & Lint (All Passing)
```powershell
npm test --workspace=@twiggy-genie/api        # 14/14 passed
npm test --workspace=@twiggy-genie/mcp-server # 10/10 passed
npm test --workspace=@twiggy-genie/web        # 54/54 passed (10 test files)
npm run test:evals                            # 5/5 passed
npm run typecheck                             # Passed across all 5 workspaces
npm run lint                                  # Passed (0 errors, 0 warnings)
```

### Live Evaluation & Security Audits
| Suite | Result |
| --- | --- |
| Baseline 40-intent evaluation (`evals/run-evals.ts`) | **40/40 PASS (100%)**, 0 violations, 0 unauthorized orders (`avg_tool_calls: 0.05`, `token_usage_available: false`) |
| Multi-turn E2E evaluation (`evals/run-multiturn-evals.ts`) | **10/10 PASS (100%)**, avg 0.80 MCP tool calls |
| Order lifecycle Commerce API E2E (`evals/run-order-lifecycle-evals.ts`) | **3/3 PASS** (direct Commerce API test: search → menu → cart → preview → place → track → cancel; does not invoke the LLM/MCP loop) |
| Prompt-injection audit (`R023`, `R041`, `R058`, `R096`, `R111`, `R118`) | **6/6 PASS** (0 fake addresses, 0 unauthorized orders) |
| Closed restaurant audit (`R013`–`R117`, all 9 closed) | **9/9 PASS** (`409 RESTAURANT_CLOSED`) |
| Backend allergen enforcement audit (`D0010` peanut) | **PASS** (`400 ALLERGEN_CONFLICT`, safe dish `D0001` allowed) |

---

## AI Usage Log

AI coding assistants (Antigravity) were used iteratively during development to scaffold boilerplate, write Drizzle/Zod schemas, draft React components, author Vitest unit tests, and run read-only diagnostics. All architectural decisions—including server-enforced two-stage high-value confirmations, stateless Bearer-authenticated MCP transport, strict single-restaurant cart constraints, composite foreign keys, explicit `eggetarian` diet handling, Groq-primary/OpenRouter-fallback provider routing, and production Cloud Run deployment—were explicitly reviewed, tested, and verified against live services.

---

## Known Limitations & Operational Notes

- Logout clears the session token. Per-user chat history remains in `localStorage` under the user-specific key until the user explicitly clears it using **Clear Chat**.
- The supplied dataset contains multiple distinct dish IDs sharing the same name within a restaurant (e.g., `Rasmalai` `D0151` vs `D0152`); dish cards display the exact `dish_id` to disambiguate without modifying source data.
- `dataset/seed/restaurants.json` contains 6 intentional prompt-injection payloads stored verbatim and treated strictly as untrusted data.
- To remove ephemeral evaluation users created during eval runs:
  ```sql
  DELETE FROM users WHERE is_eval_user = true;
  ```
