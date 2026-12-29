import { createHash } from "node:crypto";

// An email step's settings, as in campaigns.config.sequence[] (clients/<client>/config/campaigns/<slug>.yaml).
export type StepSettings = { step: number; channel?: string; structure: string; word_cap: number | null; model?: string | null };

// The settings that wrote a Draft: md5 of structure|word_cap|model. scripts/engine.py (recipe_hash) and the runs migration's
// backfill compute the same; tests/run_cases.json is the contract. A Draft whose hash differs from its step's is out of date.
export const recipeHash = (s: Partial<StepSettings> | undefined): string =>
  createHash("md5").update(`${s?.structure ?? ""}|${s?.word_cap ?? ""}|${s?.model ?? ""}`).digest("hex");

export type WriteAction = "insert" | "same" | "update" | "suggest";
export type ExistingDraft = { subject: string | null; body: string; proof_id: string | null; human_edited: boolean };

// Same as draft_write_action in scripts/engine.py: human work wins. A Draft a person edited is never replaced;
// the new version goes beside it as a suggestion.
export function draftWriteAction(existing: ExistingDraft | null, subject: string | null, body: string, proofId: string | null): WriteAction {
  if (!existing) return "insert";
  if (existing.subject === subject && existing.body === body && existing.proof_id === proofId) return "same";
  return existing.human_edited ? "suggest" : "update";
}
