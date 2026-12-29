// One company in a run: build the prompt, call the model, check the reply with the same QA as everywhere, retry once the
// way CLAUDE.md says (over the cap: one trim pass; any other failure: one regeneration), then write. Pure over ItemDeps.
import type { DraftQa, DraftText } from "@/lib/draft-qa";
import type { StoredDraft } from "@/lib/drafts";
import type { RunOutcome } from "@/lib/draft-run";
import { LlmError, type ChatMessage, type Complete, type Completion } from "@/lib/llm-core";
import { buildMessages, fixMessage, parseReply, pricingStale, trimMessage, type PromptInput } from "@/lib/run-prompt";

type Next = { subject: string | null; body: string; proof_id: string | null };
export type LoadedItem = { input: PromptInput; draft: StoredDraft | null };
export type ItemDeps = {
  load(): Promise<LoadedItem | { error: string }>;
  complete: Complete;
  qa(d: DraftText): DraftQa;
  write(d: StoredDraft, next: Next, qa: DraftQa): Promise<{ outcome: RunOutcome } | { error: string }>;
  now(): Date;
  sleep(ms: number): Promise<void>;
  stopped(): Promise<boolean>; // the run was stopped: write nothing more, call the model no more
};
export type ItemResult = { status: "done" | "failed" | "cancelled"; outcome?: RunOutcome; error?: string; costUsd: number };

const BACKOFF_MS = [2_000, 8_000, 20_000];
const CAP_ERROR = /^\d+ words, cap \d+$/;

async function call(deps: ItemDeps, model: string, messages: ChatMessage[]): Promise<Completion> {
  for (let i = 0; ; i++) {
    try { return await deps.complete(model, [...messages]); } // a copy: the caller keeps appending
    catch (e) {
      if (!(e instanceof LlmError) || !e.retryable || i >= BACKOFF_MS.length) throw e;
      await deps.sleep(BACKOFF_MS[i]);
    }
  }
}

export async function runItem(deps: ItemDeps, model: string): Promise<ItemResult> {
  let cost = 0;
  const failed = (error: string): ItemResult => ({ status: "failed", error, costUsd: cost });
  const loaded = await deps.load();
  if ("error" in loaded) return failed(loaded.error);
  const { input, draft } = loaded;
  if (!draft) return failed("No draft for this step yet: run stage 5 in Claude Code.");
  const step = input.step.step;
  if (step === 1 && pricingStale(input.pricing?.fetchedAt ?? null, deps.now())) return failed("Pricing page older than 7 days: re-scrape in Claude Code.");

  const messages = buildMessages(input);
  const proofId = step === 1 ? input.proof.proof_id : null;
  let trimmed = false, regenerated = false;
  for (;;) {
    if (await deps.stopped()) return { status: "cancelled", costUsd: cost };
    let reply: Completion;
    try { reply = await call(deps, model, messages); }
    catch (e) { return failed(e instanceof Error ? e.message : String(e)); }
    cost += reply.costUsd;
    messages.push({ role: "assistant", content: reply.text });
    const parsed = parseReply(reply.text, step);
    if ("error" in parsed) {
      if (regenerated) return failed(parsed.error); // a reply that isn't JSON uses up the single regeneration
      regenerated = true;
      messages.push({ role: "user", content: 'Reply with only the JSON object: {"subject": ..., "body": ...}.' });
      continue;
    }
    const next = { subject: parsed.subject, body: parsed.body, proof_id: proofId };
    const qa = deps.qa({ step, channel: "email", ...next });
    if (!qa.errors.length) {
      if (await deps.stopped()) return { status: "cancelled", costUsd: cost }; // Stop came while the model was writing
      const w = await deps.write(draft, next, qa);
      return "error" in w ? failed(w.error) : { status: "done", outcome: w.outcome, costUsd: cost };
    }
    const onlyCap = qa.errors.every((e) => CAP_ERROR.test(e));
    // the cap comes from QA's own error: it may be the channel default, not the step's
    const cap = Number(/^\d+ words, cap (\d+)$/.exec(qa.errors[0])?.[1]);
    if (onlyCap && !trimmed && cap) {
      trimmed = true;
      messages.push({ role: "user", content: trimMessage(cap, qa.words) });
    } else if (!regenerated && !onlyCap) { // still over the cap after its trim: QA_FAILED
      regenerated = true;
      messages.push({ role: "user", content: fixMessage(qa.errors) });
    } else {
      return failed(`QA still fails: ${qa.errors.join("; ")}`);
    }
  }
}
