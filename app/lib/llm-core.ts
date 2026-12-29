// What a run needs from a language model, with no I/O: the OpenRouter client (lib/llm.ts) implements Complete, and the
// tests pass a fake one.
export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
export type Completion = { text: string; costUsd: number; inputTokens: number; outputTokens: number };
export type Complete = (model: string, messages: ChatMessage[]) => Promise<Completion>;
export type Price = { prompt: number; completion: number }; // USD per token, as OpenRouter lists them

// The system message is the same for every row of a run. Claude and Gemini cache it only when it carries a cache marker;
// OpenAI caches a repeated start on its own. OpenRouter passes the marker through.
export function withCache(model: string, messages: ChatMessage[]) {
  if (!/^(anthropic|google)\//.test(model)) return messages;
  return messages.map((m) => (m.role === "system" ? { role: m.role, content: [{ type: "text", text: m.content, cache_control: { type: "ephemeral" } }] } : m));
}

// retryable: a rate limit, a server error or a dropped connection; the same call may work a little later.
export class LlmError extends Error {
  constructor(message: string, readonly retryable: boolean) { super(message); }
}

// OpenRouter can answer 200 with an error object; its code is then the status that counts (429 rate limit, 5xx provider down).
export const retryableStatus = (status: number, errorCode?: unknown) => {
  const code = status >= 200 && status < 300 ? Number(errorCode) : status;
  return code === 429 || code >= 500;
};

// LLM_MODELS: comma list of OpenRouter ids; the first is the default for a step with no model of its own.
export const configuredModels = (env: Record<string, string | undefined> = process.env): string[] =>
  (env.LLM_MODELS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
