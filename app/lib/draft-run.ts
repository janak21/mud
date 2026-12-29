// A run's new version of a Company Draft, written by the same rule as engine.py drafts: human work wins.
import type { DraftQa } from "@/lib/draft-qa";
import type { DraftStore, StoredDraft } from "@/lib/drafts";
import { draftWriteAction } from "@/lib/recipe";

export type RunOutcome = "replaced" | "suggested" | "unchanged";
type Next = { subject: string | null; body: string; proof_id: string | null };

export async function applyRunDraft(store: DraftStore, d: StoredDraft, next: Next, qa: DraftQa, recipeHash: string, author: string,
                                    now = new Date()): Promise<{ outcome: RunOutcome } | { error: string }> {
  const action = draftWriteAction(d, next.subject, next.body, next.proof_id);
  const suggestion = { suggested_subject: next.subject, suggested_body: next.body, suggested_proof_id: next.proof_id, suggested_at: now.toISOString(),
                       suggested_recipe_hash: recipeHash };
  const suggest = async (): Promise<{ outcome: RunOutcome } | { error: string }> => {
    const r = await store.update([d.draft_id], suggestion);
    return r.error ? { error: r.error } : { outcome: "suggested" };
  };
  // d was read before a model call that can take minutes: every write to it checks it is still what was read,
  // and if a person changed it meanwhile, the run's version goes beside theirs as a suggestion.
  if (action === "same") {
    const r = await store.updateIfUnchanged(d, { recipe_hash: recipeHash, qa_passed: qa.errors.length === 0, qa_errors: qa.errors, word_count: qa.words }, false);
    if ("error" in r) return r;
    return r.ids.length ? { outcome: "unchanged" } : suggest();
  }
  if (action === "suggest") return suggest();
  if (action === "insert") return { error: "No draft for this step yet: run stage 5 in Claude Code." };
  // shortcut: not one transaction, as in drafts.ts write(); a failed second write leaves copies on the old text and a re-run fixes it.
  const shared = { ...next, qa_passed: qa.errors.length === 0, qa_errors: qa.errors, word_count: qa.words, recipe_hash: recipeHash };
  const a = await store.updateIfUnchanged(d, shared, true);
  if ("error" in a) return a;
  if (!a.ids.length) return suggest();
  const copies = await store.followingCopies(d);
  let followed: string[] = [];
  if (copies.length) {
    const b = await store.updateFollowing(copies.map((c) => c.draft_id), shared);
    if ("error" in b) return { error: b.error };
    followed = b.ids;
  }
  const s = await store.suggestOnCopies(d, suggestion);
  if (s.error) return { error: s.error };
  const r = await store.addRevisions([d.draft_id, ...followed].map((id) => ({ draft_id: id, subject: next.subject, body: next.body, kind: "engine" as const, author })));
  return r.error ? { error: r.error } : { outcome: "replaced" };
}
