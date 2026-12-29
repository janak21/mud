import { describe, expect, it } from "vitest";
import { LlmError, retryableStatus, withCache, type ChatMessage } from "@/lib/llm-core";
import { runItem, type ItemDeps, type LoadedItem } from "@/lib/run-item";
import type { StoredDraft } from "@/lib/drafts";
import type { DraftQa } from "@/lib/draft-qa";

const draft: StoredDraft = { draft_id: "d1", campaign_id: "c", company_id: "co", contact_id: null, step: 1, channel: "email", subject: "Old", body: "Old.",
  proof_id: "p", human_edited: false, suggested_subject: null, suggested_body: null, suggested_proof_id: null, suggested_recipe_hash: null };
const input = {
  campaign: "c", companyName: "Acme", domain: "acme.ai", step: { step: 1, structure: "S", word_cap: 90 }, offer: "o", tier: "A" as const,
  pain: null, leadPersona: null, rationale: null, evidence: [], proof: { proof_id: "p", line: "Proof." }, forkOptions: null,
  pricing: { url: null, text: "Pro $49", fetchedAt: "2026-10-10T00:00:00Z" }, step1: null, rules: { drafting: "", voice: "", client: "" },
};
const reply = (body: string) => JSON.stringify({ subject: "Rates", body });

function deps(replies: (string | Error)[], qaFor: (body: string) => string[], over: Partial<ItemDeps> = {}) {
  const calls: ChatMessage[][] = [];
  const written: string[] = [];
  const d: ItemDeps = {
    load: async (): Promise<LoadedItem> => ({ input, draft }),
    complete: async (_m, messages) => {
      calls.push(messages);
      const r = replies.shift();
      if (r instanceof Error) throw r;
      return { text: r ?? "", costUsd: 0.01, inputTokens: 100, outputTokens: 50 };
    },
    qa: (t): DraftQa => { const errors = qaFor(t.body); return { errors, words: t.body.split(/\s+/).length, blocking: [] }; },
    write: async (_d, next) => { written.push(next.body); return { outcome: "replaced" }; },
    now: () => new Date("2026-10-11T00:00:00Z"),
    sleep: async () => {},
    stopped: async () => false,
    ...over,
  };
  return { d, calls, written };
}

describe("runItem", () => {
  it("writes nothing once the run is stopped, and keeps the cost of the call already made", async () => {
    let stop = false;
    const t = deps([reply("New.")], () => [], { complete: async () => { stop = true; return { text: reply("New."), costUsd: 0.01, inputTokens: 1, outputTokens: 1 }; }, stopped: async () => stop });
    expect(await runItem(t.d, "m")).toEqual({ status: "cancelled", costUsd: 0.01 });
    expect(t.written).toEqual([]);
  });
  it("calls the model no more after a stop", async () => {
    const t = deps([reply("New.")], () => [], { stopped: async () => true });
    expect(await runItem(t.d, "m")).toEqual({ status: "cancelled", costUsd: 0 });
    expect(t.calls).toHaveLength(0);
  });
  it("writes a passing draft and adds up the cost", async () => {
    const t = deps([reply("I saw it.")], () => []);
    expect(await runItem(t.d, "m")).toEqual({ status: "done", outcome: "replaced", costUsd: 0.01 });
    expect(t.written).toEqual(["I saw it."]);
  });
  it("over the cap: one trim pass, then passes", async () => {
    const t = deps([reply("long long long"), reply("short")], (b) => (b === "short" ? [] : ["104 words, cap 90"]));
    expect((await runItem(t.d, "m")).status).toBe("done");
    expect(t.calls[1].at(-1)?.content).toContain("the cap is 90");
    expect(t.written).toEqual(["short"]);
  });
  it("still over the cap after the trim: failed after two calls", async () => {
    const t = deps([reply("long"), reply("longer")], () => ["104 words, cap 90"]);
    expect(await runItem(t.d, "m")).toMatchObject({ status: "failed", error: "QA still fails: 104 words, cap 90" });
    expect(t.calls).toHaveLength(2);
    expect(t.written).toEqual([]);
  });
  it("a channel-default cap (step word_cap null) still gets its trim", async () => {
    const t = deps([reply("long"), reply("short")], (b) => (b === "short" ? [] : ["104 words, cap 90"]),
      { load: async () => ({ input: { ...input, step: { ...input.step, word_cap: null } }, draft }) });
    expect((await runItem(t.d, "m")).status).toBe("done");
    expect(t.calls[1].at(-1)?.content).toContain("the cap is 90");
  });
  it("a banned word: one regeneration, then passes", async () => {
    const t = deps([reply("I love it."), reply("I saw it.")], (b) => (b.includes("love") ? ["banned word 'love'"] : []));
    expect((await runItem(t.d, "m")).status).toBe("done");
    expect(t.calls[1].at(-1)?.content).toContain("- banned word 'love'");
  });
  it("still failing after its retry: failed, nothing written", async () => {
    const t = deps([reply("I love it."), reply("I love it more.")], () => ["banned word 'love'"]);
    const r = await runItem(t.d, "m");
    expect(r).toMatchObject({ status: "failed", error: "QA still fails: banned word 'love'", costUsd: 0.02 });
    expect(t.written).toEqual([]);
  });
  it("a rate limit is retried with backoff", async () => {
    const t = deps([new LlmError("OpenRouter 429: slow down", true), reply("I saw it.")], () => []);
    expect((await runItem(t.d, "m")).status).toBe("done");
  });
  it("a hard model error fails the item with its message", async () => {
    const t = deps([new LlmError("OpenRouter 400: unknown model", false)], () => []);
    expect(await runItem(t.d, "m")).toMatchObject({ status: "failed", error: "OpenRouter 400: unknown model" });
  });
  it("gives up after three rate limits", async () => {
    const e = new LlmError("OpenRouter 429: slow down", true);
    const t = deps([e, e, e, e], () => []);
    expect(await runItem(t.d, "m")).toMatchObject({ status: "failed", error: "OpenRouter 429: slow down" });
    expect(t.calls).toHaveLength(4);
  });
  it("step 1 with a pricing page older than 7 days fails before any call", async () => {
    const t = deps([], () => [], { load: async () => ({ input: { ...input, pricing: { ...input.pricing, fetchedAt: "2026-09-01T00:00:00Z" } }, draft }) });
    expect(await runItem(t.d, "m")).toEqual({ status: "failed", error: "Pricing page older than 7 days: re-scrape in Claude Code.", costUsd: 0 });
    expect(t.calls).toEqual([]);
  });
  it("no draft yet fails with a plain reason", async () => {
    const t = deps([], () => [], { load: async () => ({ input, draft: null }) });
    expect((await runItem(t.d, "m")).error).toBe("No draft for this step yet: run stage 5 in Claude Code.");
  });
  it("a reply that is not JSON gets one more try", async () => {
    const t = deps(["Sorry.", reply("I saw it.")], () => []);
    expect((await runItem(t.d, "m")).status).toBe("done");
  });
  it("a loader error fails the item", async () => {
    const t = deps([], () => [], { load: async () => ({ error: "This company has no diagnosis." }) });
    expect(await runItem(t.d, "m")).toEqual({ status: "failed", error: "This company has no diagnosis.", costUsd: 0 });
  });
});

describe("withCache", () => {
  const msgs: ChatMessage[] = [{ role: "system", content: "rules" }, { role: "user", content: "acme" }];
  it("marks the system message for Claude and Gemini, leaves the rest", () => {
    for (const m of ["anthropic/claude-sonnet-5.5", "google/gemini-3.1-pro-preview"]) {
      expect(withCache(m, msgs)).toEqual([{ role: "system", content: [{ type: "text", text: "rules", cache_control: { type: "ephemeral" } }] }, msgs[1]]);
    }
  });
  it("sends OpenAI the plain messages (it caches on its own)", () => expect(withCache("openai/gpt-6.1-sol", msgs)).toBe(msgs));
});

describe("retryableStatus", () => {
  it("retries a rate limit or a server error, also when OpenRouter sends it inside a 200", () => {
    expect([429, 500, 503].map((s) => retryableStatus(s))).toEqual([true, true, true]);
    expect([400, 401, 402].map((s) => retryableStatus(s))).toEqual([false, false, false]);
    expect([429, 502, "502", 400, undefined].map((c) => retryableStatus(200, c))).toEqual([true, true, true, false, false]);
  });
});
