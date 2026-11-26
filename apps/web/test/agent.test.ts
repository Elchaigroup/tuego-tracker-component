import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

// A scripted stand-in for the Claude API: each call to messages.stream() returns the next reply.
const replies: unknown[] = [];
const sent: { messages: { role: string; content: unknown }[] }[] = [];
vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {}
  class Anthropic {
    static APIError = APIError;
    messages = {
      stream: (params: { messages: { role: string; content: unknown }[] }) => {
        sent.push({ messages: structuredClone(params.messages) });
        const next = replies.shift();
        return { finalMessage: async () => (next instanceof Error ? Promise.reject(next) : next) };
      },
    };
  }
  return { default: Anthropic };
});

const { runAgent, defineTool, AgentError } = await import("@/server/agent/engine");
const { dataTools } = await import("@/server/agent/tools");
const { testDb } = await import("./helpers");
const schema = await import("@/db/schema");

const usage = { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const toolCall = (id: string, name: string, input: unknown) => ({ stop_reason: "tool_use", usage, content: [{ type: "tool_use", id, name, input }] });
const final = (text: string) => ({ stop_reason: "end_turn", usage, content: [{ type: "text", text }] });

beforeEach(() => {
  replies.length = 0;
  sent.length = 0;
  process.env.ANTHROPIC_API_KEY = "sk-ant-test";
});

describe("agent loop", () => {
  const seen: unknown[] = [];
  const echo = defineTool({
    name: "echo",
    description: "Echo",
    inputSchema: { type: "object", properties: { n: { type: "integer" } }, required: ["n"] },
    schema: z.object({ n: z.number().int() }),
    run: async (input: { n: number }) => {
      seen.push(input);
      return { doubled: input.n * 2 };
    },
  });

  it("runs valid tool calls, rejects invalid ones, and returns the final answer with token totals", async () => {
    replies.push(toolCall("a", "echo", { n: 2 }), toolCall("b", "echo", { n: "two" }), toolCall("c", "nope", {}), final("Done: 4."));
    const res = await runAgent({ system: "s", prompt: "p", tools: [echo] });
    expect(res.text).toBe("Done: 4.");
    expect(seen).toEqual([{ n: 2 }]);
    expect(res.steps.map((s) => [s.tool, s.ok])).toEqual([
      ["echo", true],
      ["echo", false],
      ["nope", false],
    ]);
    expect(res.inputTokens).toBe(400);
    expect(res.outputTokens).toBe(80);
    // The tool result goes back to the model; the invalid call comes back as an error it can correct.
    const second = sent[1]!.messages.at(-1)!.content as { content: string; is_error?: boolean }[];
    expect(JSON.parse(second[0]!.content)).toEqual({ doubled: 4 });
    const third = sent[2]!.messages.at(-1)!.content as { content: string; is_error?: boolean }[];
    expect(third[0]!.is_error).toBe(true);
  });

  it("stops on a refusal and when turns run out", async () => {
    replies.push({ stop_reason: "refusal", usage, content: [] });
    await expect(runAgent({ system: "s", prompt: "p", tools: [echo] })).rejects.toBeInstanceOf(AgentError);
    replies.push(toolCall("a", "echo", { n: 1 }), toolCall("b", "echo", { n: 1 }));
    await expect(runAgent({ system: "s", prompt: "p", tools: [echo], maxTurns: 2 })).rejects.toThrow(/every turn/);
  });

  it("refuses to run without an API key", async () => {
    process.env.ANTHROPIC_API_KEY = "";
    await expect(runAgent({ system: "s", prompt: "p", tools: [] })).rejects.toThrow(/ANTHROPIC_API_KEY/);
  });
});

describe("data tools", () => {
  let db: Awaited<ReturnType<typeof testDb>>["db"];
  let close: () => Promise<void>;
  beforeAll(async () => {
    ({ db, close } = await testDb());
    await db.insert(schema.adCampaigns).values({ platform: "google_ads" as const, id: "c1", name: "Finance video", status: "ENABLED" });
    await db.insert(schema.adInsightsDaily).values([
      { date: "2026-11-20", platform: "google_ads" as const, campaignId: "c1", creativeId: "ad1", spend: 60, currency: "AED", impressions: 1000, clicks: 3, videoViews: 400, conversions: 0 },
      { date: "2026-11-21", platform: "google_ads" as const, campaignId: "c1", creativeId: "ad1", spend: 40, currency: "AED", impressions: 1000, clicks: 1, videoViews: 100, conversions: 0 },
    ]);
  });
  afterAll(() => close());

  const run = (name: string, input: unknown) => {
    const tool = dataTools(db).find((t) => t.name === name)!;
    const parsed = tool.schema.safeParse(input);
    if (!parsed.success) throw new Error(parsed.error.message);
    return tool.run(parsed.data) as Promise<Record<string, unknown>>;
  };

  it("returns the same totals and ratios the pages show", async () => {
    const s = await run("get_period_summary", { from: "2026-11-20", to: "2026-11-21" });
    expect(s.currency).toBe("AED");
    expect(s.paid).toMatchObject({ spend: 100, clicks: 4, impressions: 2000, videoViews: 500, cpc: 25, ctr: 0.002, cpm: 50, costPerView: 0.2 });
    const [c] = (await run("get_campaigns", { from: "2026-11-20", to: "2026-11-21" })) as unknown as Record<string, unknown>[];
    expect(c).toMatchObject({ campaignId: "c1", name: "Finance video", spend: 100, previous: { spend: 0, clicks: 0 } });
    const rows = (await run("get_ad_rows", { from: "2026-11-21", to: "2026-11-21" })) as { totalRows: number; rows: Record<string, unknown>[] };
    expect(rows.totalRows).toBe(1);
    expect(rows.rows[0]).toMatchObject({ date: "2026-11-21", spend: 40, clicks: 1 });
  });

  it("rejects bad periods", () => {
    const tool = dataTools(db).find((t) => t.name === "get_daily")!;
    expect(tool.schema.safeParse({ from: "2026-11-22", to: "2026-11-01" }).success).toBe(false);
    expect(tool.schema.safeParse({ from: "2020-01-01", to: "2026-11-01" }).success).toBe(false);
    expect(tool.schema.safeParse({ from: "yesterday", to: "2026-11-01" }).success).toBe(false);
  });
});
