import "server-only";
import { Agent, fetch as undiciFetch } from "undici";
import { configuredModels, LlmError, retryableStatus, withCache, type Complete, type Price } from "@/lib/llm-core";

// OpenRouter: one key reaches Claude, GPT and Gemini with one request shape. One kept-open HTTP/2 connection, as for
// Supabase (lib/supabase/fetch.ts): new connections open about one a second on the operator's network.
const BASE = "https://openrouter.ai/api/v1";
const g = globalThis as { llmAgent?: Agent; llmPrices?: { at: number; byId: Record<string, Price> } };
const agent = (g.llmAgent ??= new Agent({ allowH2: true, connections: 1, pipelining: 100, keepAliveTimeout: 60_000, keepAliveMaxTimeout: 600_000 }));

export const llmKey = () => process.env.LLM_KEY?.trim() || null;
export const defaultModel = () => configuredModels()[0] ?? null;

export const complete: Complete = async (model, messages) => {
  const key = llmKey();
  if (!key) throw new LlmError("Add LLM_KEY to .env.app", false);
  let res;
  try {
    res = await undiciFetch(`${BASE}/chat/completions`, {
      method: "POST", dispatcher: agent, signal: AbortSignal.timeout(120_000),
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ model, messages: withCache(model, messages), usage: { include: true } }),
    });
  } catch (e) {
    throw new LlmError(`Could not reach OpenRouter: ${(e as Error).message}`, true);
  }
  const j = (await res.json().catch(() => null)) as {
    error?: { message?: string; code?: unknown }; choices?: { message?: { content?: unknown } }[];
    usage?: { cost?: number; prompt_tokens?: number; completion_tokens?: number };
  } | null;
  if (!res.ok || j?.error) {
    throw new LlmError(`OpenRouter ${res.status}: ${j?.error?.message ?? res.statusText}`, retryableStatus(res.status, j?.error?.code));
  }
  const text = j?.choices?.[0]?.message?.content;
  if (typeof text !== "string") throw new LlmError("The model sent no text.", true);
  return { text, costUsd: Number(j?.usage?.cost ?? 0), inputTokens: j?.usage?.prompt_tokens ?? 0, outputTokens: j?.usage?.completion_tokens ?? 0 };
};

// Live prices from OpenRouter's public model list, cached for an hour: no price is written into the code.
export async function modelPrices(): Promise<Record<string, Price>> {
  if (g.llmPrices && Date.now() - g.llmPrices.at < 3_600_000) return g.llmPrices.byId;
  try {
    const res = await undiciFetch(`${BASE}/models`, { dispatcher: agent, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(String(res.status));
    const j = (await res.json()) as { data?: { id: string; pricing?: { prompt?: string; completion?: string } }[] };
    if (!Array.isArray(j.data)) throw new Error("no data");
    const byId: Record<string, Price> = {};
    for (const m of j.data) {
      const prompt = Number(m.pricing?.prompt ?? NaN), completion = Number(m.pricing?.completion ?? NaN);
      if (Number.isFinite(prompt) && prompt >= 0 && Number.isFinite(completion) && completion >= 0) byId[m.id] = { prompt, completion };
    }
    g.llmPrices = { at: Date.now(), byId };
    return byId;
  } catch {
    if (g.llmPrices) return g.llmPrices.byId; // stale beats none
    throw new LlmError("Could not load OpenRouter prices", true);
  }
}
