import { describe, expect, it, vi } from "vitest";
import { isTransientDbError, withTransientDbRetry } from "../src/db.js";

describe("Transient DB Retry Helper", () => {
  it("detects transient DNS and socket error codes only", () => {
    expect(isTransientDbError({ code: "ENOTFOUND" })).toBe(true);
    expect(isTransientDbError({ code: "EAI_AGAIN" })).toBe(true);
    expect(isTransientDbError({ code: "ECONNRESET" })).toBe(true);
    expect(isTransientDbError({ code: "23505" })).toBe(false);
    expect(isTransientDbError(new Error("boom"))).toBe(false);
  });

  it("retries once on ENOTFOUND and succeeds", async () => {
    const fn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(Object.assign(new Error("dns blip"), { code: "ENOTFOUND" }))
      .mockResolvedValueOnce("ok");

    const result = await withTransientDbRetry(fn, 2, 1);
    expect(result).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("does not retry non-transient errors", async () => {
    const fn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(Object.assign(new Error("unique violation"), { code: "23505" }));

    await expect(withTransientDbRetry(fn, 2, 1)).rejects.toThrow("unique violation");
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
