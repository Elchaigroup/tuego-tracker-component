import { describe, expect, it, vi } from "vitest";
import { requestJson } from "./http";

describe("requestJson", () => {
  it("tries once more when the connection drops, and fails only if it drops again", async () => {
    vi.useFakeTimers();
    let calls = 0;
    const flaky = (async () => {
      calls++;
      if (calls === 1) throw new TypeError("fetch failed");
      return new Response('{"ok":true}');
    }) as typeof fetch;
    const ok = requestJson<{ ok: boolean }>(flaky, "tiktok", "https://example.test/a");
    await vi.runAllTimersAsync();
    expect(await ok).toEqual({ ok: true });
    expect(calls).toBe(2);

    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const failed = requestJson(down, "tiktok", "https://example.test/b").catch((e: Error) => e.message);
    await vi.runAllTimersAsync();
    expect(await failed).toBe("fetch failed");
    vi.useRealTimers();
  });
});
