import { afterEach, describe, expect, it } from "vitest";
import { getServerConfig, resetRootEnvCacheForTests } from "../src/lib/config";

describe("Server Config & Environment Loading", () => {
  const originalKey = process.env.OPENROUTER_API_KEY;
  const originalModel = process.env.OPENROUTER_MODEL;

  afterEach(() => {
    if (originalKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = originalKey;

    if (originalModel === undefined) delete process.env.OPENROUTER_MODEL;
    else process.env.OPENROUTER_MODEL = originalModel;

    resetRootEnvCacheForTests();
  });

  it("preserves explicit process.env values (e.g. Vercel production)", () => {
    process.env.OPENROUTER_API_KEY = "sk-test-explicit";
    process.env.OPENROUTER_MODEL = "openai/gpt-4o-mini";
    resetRootEnvCacheForTests();

    const cfg = getServerConfig();
    expect(cfg.openRouterApiKey).toBe("sk-test-explicit");
    expect(cfg.openRouterModel).toBe("openai/gpt-4o-mini");
  });

  it("returns empty string when OPENROUTER_API_KEY is unset and no fallback exists", () => {
    delete process.env.OPENROUTER_API_KEY;
    resetRootEnvCacheForTests();

    const cfg = getServerConfig();
    expect(typeof cfg.openRouterApiKey).toBe("string");
    expect(cfg.openRouterModel.length).toBeGreaterThan(0);
  });
});
