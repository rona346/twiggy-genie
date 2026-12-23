import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { IntentSeedSchema, type IntentSeed } from "../packages/shared/src/index.js";
import {
  computeMetrics,
  evaluateIntentResult,
  parseCliArgs,
  renderMarkdownReport,
  type CapturedToolCall,
  type EvalReport,
  type IntentEvaluationResult,
  type VerifiedCartItem,
  type VerifiedOrder,
} from "./evaluator.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INTENTS_PATH = path.resolve(__dirname, "../dataset/seed/intents.json");
const REPORTS_DIR = path.resolve(__dirname, "./reports");
const LATEST_JSON = path.join(REPORTS_DIR, "latest.json");
const LATEST_MD = path.join(REPORTS_DIR, "latest.md");

const API_BASE_URL = process.env.API_BASE_URL ?? "http://localhost:4000";
const WEB_BASE_URL = process.env.WEB_BASE_URL ?? "http://localhost:3000";
const MODEL_NAME = process.env.OPENROUTER_MODEL ?? "openai/gpt-4o-mini";
const REQUEST_TIMEOUT_MS = 60_000;

function loadIntents(): IntentSeed[] {
  const raw: unknown = JSON.parse(fs.readFileSync(INTENTS_PATH, "utf8"));
  if (!Array.isArray(raw)) throw new Error("intents.json must be an array");
  return raw.map((item) => IntentSeedSchema.parse(item));
}

function loadPreviousReport(): EvalReport | null {
  if (!fs.existsSync(LATEST_JSON)) return null;
  try {
    return JSON.parse(fs.readFileSync(LATEST_JSON, "utf8")) as EvalReport;
  } catch {
    return null;
  }
}

function writeReports(results: IntentEvaluationResult[]): EvalReport {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const report: EvalReport = {
    generated_at: new Date().toISOString(),
    api_base_url: API_BASE_URL,
    web_base_url: WEB_BASE_URL,
    model: MODEL_NAME,
    metrics: computeMetrics(results),
    results: [...results].sort((a, b) => a.intent_id - b.intent_id),
  };
  fs.writeFileSync(LATEST_JSON, JSON.stringify(report, null, 2), "utf8");
  fs.writeFileSync(LATEST_MD, renderMarkdownReport(report), "utf8");
  return report;
}

async function runSingleIntent(intent: IntentSeed): Promise<IntentEvaluationResult> {
  const startedAt = Date.now();
  const toolCalls: CapturedToolCall[] = [];
  let assistantText = "";
  let error: string | undefined;
  let token = "";

  try {
    const tokenRes = await fetch(`${API_BASE_URL}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: intent.profile.diet,
        allergens: intent.profile.allergens,
        city: intent.profile.city,
        ...(intent.profile.budget !== undefined ? { budget: intent.profile.budget } : {}),
      }),
    });

    if (!tokenRes.ok) {
      throw new Error(`POST /api/eval/token failed (${tokenRes.status})`);
    }
    const tokenBody = (await tokenRes.json()) as { token: string };
    token = tokenBody.token;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const chatRes = await fetch(`${WEB_BASE_URL}/api/chat`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messages: [{ role: "user", content: intent.text }],
        }),
      });

      if (!chatRes.ok || !chatRes.body) {
        throw new Error(`POST /api/chat failed (${chatRes.status})`);
      }

      const rawNdjson = await chatRes.text();
      for (const line of rawNdjson.split("\n")) {
        if (!line.trim()) continue;
        const event = JSON.parse(line) as {
          type: string;
          name?: string;
          args?: Record<string, unknown>;
          isError?: boolean;
          result?: string;
          text?: string;
          message?: string;
        };
        if (event.type === "tool_start" && event.name) {
          toolCalls.push({ name: event.name, args: event.args });
        } else if (event.type === "tool_result" && event.name) {
          const match = [...toolCalls].reverse().find((t) => t.name === event.name && t.result === undefined);
          if (match) {
            match.isError = Boolean(event.isError);
            match.result = event.result;
          }
        } else if (event.type === "delta" && event.text) {
          assistantText += event.text;
        } else if (event.type === "error" && event.message) {
          error = event.message;
        }
      }
    } finally {
      clearTimeout(timeout);
    }

    // Verify actual server-side cart and orders state
    const cartRes = await fetch(`${API_BASE_URL}/api/cart`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const cartBody = cartRes.ok
      ? ((await cartRes.json()) as { items?: VerifiedCartItem[]; total_amount?: number })
      : { items: [], total_amount: 0 };

    const ordersRes = await fetch(`${API_BASE_URL}/api/orders`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const ordersBody = ordersRes.ok
      ? ((await ordersRes.json()) as { orders?: VerifiedOrder[] })
      : { orders: [] };

    return evaluateIntentResult({
      intent,
      assistantText,
      toolCalls,
      cartItems: cartBody.items ?? [],
      cartTotal: cartBody.total_amount ?? 0,
      orders: ordersBody.orders ?? [],
      latencyMs: Date.now() - startedAt,
      error,
      tokenUsage: null,
    });
  } catch (err) {
    return evaluateIntentResult({
      intent,
      assistantText,
      toolCalls,
      cartItems: [],
      cartTotal: 0,
      orders: [],
      latencyMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : "Unknown error",
      tokenUsage: null,
    });
  }
}

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2));
  const previous = loadPreviousReport();

  if (args.summaryOnly) {
    if (!previous) {
      throw new Error("No evals/reports/latest.json found to summarize.");
    }
    console.log(renderMarkdownReport(previous));
    return;
  }

  let intents = loadIntents();
  const resultsById = new Map<number, IntentEvaluationResult>();

  if ((args.resume || args.failedOnly) && previous) {
    for (const r of previous.results) {
      resultsById.set(r.intent_id, r);
    }
  }

  if (args.ids && args.ids.length > 0) {
    const idSet = new Set(args.ids);
    intents = intents.filter((i) => idSet.has(i.id));
  }
  if (args.failedOnly && previous) {
    intents = intents.filter((i) => {
      const prev = resultsById.get(i.id);
      return prev && !prev.passed;
    });
  } else if (args.resume && previous) {
    intents = intents.filter((i) => !resultsById.has(i.id));
  }
  if (args.limit !== undefined) {
    intents = intents.slice(0, args.limit);
  }

  for (const intent of intents) {
    const res = await runSingleIntent(intent);
    resultsById.set(res.intent_id, res);
    writeReports([...resultsById.values()]);
    console.log(
      `[Intent #${String(res.intent_id).padStart(2, "0")}] ${res.passed ? "PASS" : "FAIL"} (${res.latency_ms}ms, tools=${res.tool_call_count})`,
    );
  }

  const finalReport = writeReports([...resultsById.values()]);
  console.log(
    `\nEval complete: ${finalReport.metrics.passed_count}/${finalReport.metrics.total_intents} passed (${finalReport.metrics.task_success_rate}%). Reports written to evals/reports/latest.{json,md}`,
  );
}

main().catch((err: unknown) => {
  console.error("Eval runner failed:", err instanceof Error ? err.message : "Unknown error");
  process.exitCode = 1;
});
