import fs from "node:fs";
import path from "node:path";

let rootEnvLoaded = false;

/**
 * Loads the monorepo root `.env` (../../.env) as a fallback for local development
 * when Next.js runs inside `apps/web`. Never overwrites existing process.env values
 * (preserving Vercel / production environment variables) and never logs secret values.
 */
function loadRootEnvFallback(): void {
  if (rootEnvLoaded) return;
  rootEnvLoaded = true;

  const candidates = [
    path.resolve(process.cwd(), "../../.env"),
    path.resolve(process.cwd(), ".env"),
  ];

  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    const content = fs.readFileSync(envPath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eqIndex = line.indexOf("=");
      if (eqIndex <= 0) continue;
      const key = line.slice(0, eqIndex).trim();
      let value = line.slice(eqIndex + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
    break;
  }
}

export function resetRootEnvCacheForTests(): void {
  rootEnvLoaded = false;
}

export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
const RETIRED_GROQ_MODELS = new Set(["llama-3.3-70b-versatile"]);

export function resolveGroqModel(envValue?: string): string {
  const trimmed = envValue?.trim();
  if (!trimmed || RETIRED_GROQ_MODELS.has(trimmed)) {
    return DEFAULT_GROQ_MODEL;
  }
  return trimmed;
}

export function getServerConfig() {
  if (!process.env.GROQ_API_KEY || !process.env.OPENROUTER_API_KEY) {
    loadRootEnvFallback();
  }

  return {
    apiBaseUrl:
      process.env.API_BASE_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000",
    mcpUrl: process.env.MCP_URL ?? process.env.NEXT_PUBLIC_MCP_URL ?? "http://localhost:4001/mcp",
    groqApiKey: process.env.GROQ_API_KEY ?? "",
    groqModel: resolveGroqModel(process.env.GROQ_MODEL),
    openRouterApiKey: process.env.OPENROUTER_API_KEY ?? "",
    openRouterModel: process.env.OPENROUTER_MODEL ?? "meta-llama/llama-3.3-70b-instruct:free",
    openRouterFallbackModel: process.env.OPENROUTER_FALLBACK_MODEL ?? "openai/gpt-4o-mini",
    openRouterMaxTokens: (() => {
      const parsed = Number(process.env.OPENROUTER_MAX_TOKENS ?? 2048);
      return Number.isInteger(parsed) && parsed > 0 ? parsed : 2048;
    })(),
  };
}
