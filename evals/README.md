# Twiggy Genie Evaluation Harness

Runs the 40 supplied intents from `dataset/seed/intents.json` against the **live** Commerce API, Remote MCP Server, and Genie Web App (`/api/chat`).

## Prerequisites

Start all three services with `DATABASE_URL` and `OPENROUTER_API_KEY` configured in the root `.env`:
- `npm run dev:api` (`http://localhost:4000`)
- `npm run dev:mcp` (`http://localhost:4001/mcp`)
- `npm run dev:web` (`http://localhost:3000`)

## Commands

```powershell
# Run all 40 intents
npm run eval:all

# Run a selected subset
npx tsx evals/run-evals.ts --ids 1,2,6

# Resume remaining intents or rerun failures only
npx tsx evals/run-evals.ts --resume
npx tsx evals/run-evals.ts --failed-only

# Print markdown summary from latest.json
npm run eval:summary

# Run unit tests for evaluator logic and metrics
npm run test:evals
```

## Reports

Generated under `evals/reports/` (gitignored except `.gitkeep`):
- `evals/reports/latest.json`
- `evals/reports/latest.md`

## Database Cleanup

Every test creates an isolated user with `is_eval_user = true` via `POST /api/eval/token`. To clean up evaluation users without touching normal user accounts:

```sql
DELETE FROM users WHERE is_eval_user = true;
```
