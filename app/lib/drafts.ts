// Edits to Drafts from the app, and the Owner's answer to an engine suggestion. Pure rules over a DraftStore, so the
// tests need no Supabase. The same rules as the engine (draft_write_action in scripts/engine.py): human work wins.
import { normalizeText, type DraftQa, type DraftText } from "@/lib/draft-qa";
import type { AppUser } from "@/lib/users";

type Result = { error?: string };
export type StoredDraft = {
  draft_id: string; campaign_id: string; company_id: string; contact_id: string | null; step: number; channel: "email" | "linkedin_dm";
  subject: string | null; body: string; proof_id: string | null; human_edited: boolean;
  suggested_subject: string | null; suggested_body: string | null; suggested_proof_id: string | null;
  suggested_recipe_hash: string | null; // the settings that wrote the suggestion
};
export type DraftPatch = Partial<Pick<StoredDraft, "subject" | "body" | "proof_id" | "human_edited" | "suggested_subject"
  | "suggested_body" | "suggested_proof_id" | "suggested_recipe_hash">> & {
  qa_passed?: boolean; qa_errors?: string[]; word_count?: number; suggested_at?: string | null;
  recipe_hash?: string;
};
export type NewRevision = { draft_id: string; subject: string | null; body: string; kind: "human" | "suggestion_accepted" | "engine"; author: string };
export type DraftStore = {
  getDraft(id: string): Promise<StoredDraft | null>;
  // The Contact copies of a Company Draft that still follow it: same step and channel, not edited.
  followingCopies(d: StoredDraft): Promise<StoredDraft[]>;
  update(ids: string[], patch: DraftPatch): Promise<Result>;
  // Writes only the copies that still follow (not edited) at write time; returns the ones it wrote.
  updateFollowing(ids: string[], patch: DraftPatch): Promise<{ ids: string[] } | { error: string }>;
  // Writes d only while its text and proof are still what was read, and (following) it is still not edited;
  // returns the ids it wrote. A run reads a Draft before a model call that can take minutes.
  updateIfUnchanged(d: StoredDraft, patch: DraftPatch, following: boolean): Promise<{ ids: string[] } | { error: string }>;
  addRevisions(rows: NewRevision[]): Promise<Result>;
  // The Contact copies of a Company Draft that a person edited: they keep their text and get the new
  // version as a suggestion (as cmd_drafts does).
  suggestOnCopies(d: StoredDraft, patch: DraftPatch): Promise<Result>;
};
export type Qa = (d: DraftText) => DraftQa;

const MAX_BODY = 5000;
const MAX_SUBJECT = 300;
const qaFields = (q: DraftQa) => ({ qa_passed: q.errors.length === 0, qa_errors: q.errors, word_count: q.words });
const NO_SUGGESTION = { suggested_subject: null, suggested_body: null, suggested_proof_id: null, suggested_at: null, suggested_recipe_hash: null } as const;

async function find(store: DraftStore, campaign: string, draftId: string): Promise<StoredDraft | null> {
  const d = await store.getDraft(draftId);
  return d && d.campaign_id === campaign ? d : null;
}

// One text change: this Draft, plus (for a Company Draft) the copies that follow it, each with one revision.
// shortcut: not one database transaction; if the second update fails the copies keep the old text, and saving again fixes it.
async function write(store: DraftStore, d: StoredDraft, copies: StoredDraft[], own: DraftPatch, shared: DraftPatch,
                     text: { subject: string | null; body: string }, kind: NewRevision["kind"], author: string) {
  const a = await store.update([d.draft_id], { ...shared, ...own });
  if (a.error) return a;
  let followed: string[] = [];
  if (copies.length) {
    const b = await store.updateFollowing(copies.map((c) => c.draft_id), shared);
    if ("error" in b) return b;
    followed = b.ids; // a copy someone edited meanwhile is left alone
  }
  const r = await store.addRevisions([d.draft_id, ...followed].map((id) => ({ draft_id: id, ...text, kind, author })));
  return r.error ? r : { updated: 1 + followed.length };
}

export async function saveDraft(store: DraftStore, qa: Qa, actor: AppUser,
                                input: { campaign: string; draftId: string; subject: string | null; body: string; base?: { subject: string | null; body: string } }): Promise<Result & { updated?: number }> {
  const d = await find(store, input.campaign, input.draftId);
  if (!d) return { error: "This email is not in this campaign." };
  if (input.base && (normalizeText(input.base.body) !== normalizeText(d.body) || (input.base.subject === null ? null : normalizeText(input.base.subject).trim() || null) !== d.subject)) {
    return { error: "Someone changed this email while you were editing. Your text is still here: copy it, reload, and save again." };
  }
  const body = normalizeText(input.body);
  const subject = input.subject === null ? null : normalizeText(input.subject).trim() || null;
  if (!body.trim()) return { error: "The email is empty." };
  if (body.length > MAX_BODY) return { error: `Keep the email under ${MAX_BODY} characters.` };
  if (subject && subject.length > MAX_SUBJECT) return { error: `Keep the subject under ${MAX_SUBJECT} characters.` };
  if (body === d.body && subject === d.subject) return { updated: 0 };
  const shared = { subject, body, ...qaFields(qa({ step: d.step, channel: d.channel, subject, body, proof_id: d.proof_id })) };
  const copies = d.contact_id ? [] : await store.followingCopies(d);
  return write(store, d, copies, { human_edited: true }, shared, { subject, body }, "human", actor.email);
}

export async function acceptSuggestion(store: DraftStore, qa: Qa, actor: AppUser,
                                       input: { campaign: string; draftId: string; seen?: string }): Promise<Result & { updated?: number }> {
  if (actor.role !== "owner") return { error: "Only an Owner can do this." };
  const d = await find(store, input.campaign, input.draftId);
  if (!d) return { error: "This email is not in this campaign." };
  if (d.suggested_body === null) return { error: "There is no suggestion on this email." };
  if (input.seen !== undefined && input.seen !== d.suggested_body) return { error: "The engine wrote a newer version meanwhile. Reload to see it." };
  const text = { subject: d.suggested_subject, body: d.suggested_body };
  // the suggestion's settings come with it, so the Draft is current under them; an older suggestion with none keeps the Draft's
  const shared = { ...text, proof_id: d.suggested_proof_id, ...(d.suggested_recipe_hash ? { recipe_hash: d.suggested_recipe_hash } : {}),
    ...qaFields(qa({ step: d.step, channel: d.channel, ...text, proof_id: d.suggested_proof_id })) };
  const copies = d.contact_id ? [] : await store.followingCopies(d);
  // The Draft follows the engine again, so a later engine re-run updates it directly.
  return write(store, d, copies, { ...NO_SUGGESTION, human_edited: false }, shared, text, "suggestion_accepted", actor.email);
}

export async function rejectSuggestion(store: DraftStore, actor: AppUser, input: { campaign: string; draftId: string }): Promise<Result> {
  if (actor.role !== "owner") return { error: "Only an Owner can do this." };
  const d = await find(store, input.campaign, input.draftId);
  if (!d) return { error: "This email is not in this campaign." };
  if (d.suggested_body === null) return { error: "There is no suggestion on this email." };
  return store.update([d.draft_id], NO_SUGGESTION);
}
