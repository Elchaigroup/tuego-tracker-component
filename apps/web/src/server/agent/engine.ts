import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { env } from "@/lib/env";

// The agent loop: Claude calls our read-only tools until it has what it needs, then answers
// (or calls a submit_* tool with its structured result). Provider-specific code stays in this file,
// so another engine can be swapped in behind runAgent's signature.

export interface AgentTool<I = unknown> {
  name: string;
  description: string;
  /** JSON Schema sent to the model. */
  inputSchema: Record<string, unknown>;
  /** Validates what the model sent before the tool runs. */
  schema: z.ZodType<I>;
  run: (input: I) => Promise<unknown>;
}

export interface AgentStep {
  tool: string;
  input: unknown;
  ok: boolean;
}

export interface AgentResult {
  text: string;
  steps: AgentStep[];
  inputTokens: number;
  outputTokens: number;
  model: string;
}

export class AgentError extends Error {
  constructor(
    message: string,
    readonly steps: AgentStep[] = [],
    readonly inputTokens = 0,
    readonly outputTokens = 0,
  ) {
    super(message);
  }
}

export const agentConfigured = () => env.anthropicApiKey() !== "";

/** Tool results are capped so one large table cannot crowd out the rest of the conversation. */
const MAX_RESULT_CHARS = 60_000;

export function defineTool<I>(t: AgentTool<I>): AgentTool<unknown> {
  return t as AgentTool<unknown>;
}

export async function runAgent(opts: {
  system: string;
  prompt: string;
  tools: AgentTool<unknown>[];
  effort?: "low" | "medium" | "high" | "xhigh";
  maxTurns?: number;
  maxTokens?: number;
  model?: string;
}): Promise<AgentResult> {
  const apiKey = env.anthropicApiKey();
  if (!apiKey) throw new AgentError("ANTHROPIC_API_KEY is not set");
  const client = new Anthropic({ apiKey, maxRetries: 3, timeout: 10 * 60_000 });
  const model = opts.model ?? env.agentModel();
  const byName = new Map(opts.tools.map((t) => [t.name, t]));
  const tools: Anthropic.Tool[] = opts.tools.map((t, i) => ({
    name: t.name,
    description: t.description,
    input_schema: t.inputSchema as Anthropic.Tool.InputSchema,
    eager_input_streaming: true,
    // Cache the tool list and system prompt: they repeat on every turn of the loop.
    ...(i === opts.tools.length - 1 ? { cache_control: { type: "ephemeral" as const } } : {}),
  }));
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: opts.prompt }];
  const steps: AgentStep[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  let retries = 0;
  const fail = (msg: string) => new AgentError(msg, steps, inputTokens, outputTokens);

  for (let turn = 0; turn < (opts.maxTurns ?? 20); turn++) {
    let message: Anthropic.Message;
    try {
      message = await client.messages
        .stream({
          model,
          max_tokens: opts.maxTokens ?? 16_000,
          system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
          tools,
          messages,
          output_config: { effort: opts.effort ?? "medium" },
        })
        .finalMessage();
      retries = 0;
    } catch (err) {
      // A dropped connection or an unparseable streamed tool input is re-issued; API errors are not.
      if (err instanceof Anthropic.APIError || retries++ >= 2) throw fail(err instanceof Error ? err.message : String(err));
      turn--;
      continue;
    }
    const u = message.usage;
    inputTokens += u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    outputTokens += u.output_tokens;

    if (message.stop_reason === "refusal") throw fail("The model declined to answer.");
    const toolUses = message.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    if (message.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: message.content });
      continue;
    }
    if (toolUses.length === 0) {
      const text = message.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      if (message.stop_reason === "max_tokens") throw fail("The answer was cut off (max_tokens).");
      return { text, steps, inputTokens, outputTokens, model };
    }
    if (message.stop_reason === "max_tokens") throw fail("A tool call was cut off (max_tokens).");

    messages.push({ role: "assistant", content: message.content });
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const call of toolUses) {
      const tool = byName.get(call.name);
      const parsed = tool?.schema.safeParse(call.input);
      if (!tool || !parsed?.success) {
        steps.push({ tool: call.name, input: call.input, ok: false });
        const why = !tool ? `Unknown tool ${call.name}.` : `Invalid input: ${parsed!.error!.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`;
        results.push({ type: "tool_result", tool_use_id: call.id, is_error: true, content: why });
        continue;
      }
      try {
        const out = await tool.run(parsed.data);
        let content = typeof out === "string" ? out : JSON.stringify(out);
        if (content.length > MAX_RESULT_CHARS) content = `${content.slice(0, MAX_RESULT_CHARS)}\n[truncated: narrow the date range or filter]`;
        steps.push({ tool: call.name, input: parsed.data, ok: true });
        results.push({ type: "tool_result", tool_use_id: call.id, content });
      } catch (err) {
        steps.push({ tool: call.name, input: parsed.data, ok: false });
        results.push({ type: "tool_result", tool_use_id: call.id, is_error: true, content: `Tool failed: ${err instanceof Error ? err.message : String(err)}` });
      }
    }
    messages.push({ role: "user", content: results });
  }
  throw fail("The agent used every turn without finishing.");
}
