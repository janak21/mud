"use server";
import { requireMember } from "@/lib/auth";
import { draftQa } from "@/lib/draft-qa";
import { supabaseDraftStore } from "@/lib/draft-store";
import { acceptSuggestion, rejectSuggestion, saveDraft, type Qa } from "@/lib/drafts";
import { loadQaContext } from "@/lib/qa-context";
import { DEMO_NOTE, isDemo } from "@/lib/demo";

type ActionResult = { error?: string; ok?: string };
const str = (v: unknown) => (typeof v === "string" ? v : "");

async function qaFor(campaign: string): Promise<Qa> {
  const ctx = await loadQaContext(campaign);
  return (d) => draftQa(d, ctx);
}

// The caller says live.changed(): the open sheet and panel reload what changed (lib/live.ts), not the whole page.
function done(r: { error?: string }, ok: string): ActionResult {
  if (r.error) return { error: r.error };
  return { ok };
}

const baseOf = (v: unknown) => {
  const b = v as { subject?: unknown; body?: unknown } | undefined;
  return b && typeof b.body === "string" ? { subject: typeof b.subject === "string" ? b.subject : null, body: b.body } : undefined;
};

export async function saveDraftAction(input: { campaign: string; draftId: string; subject: string | null; body: string; base?: { subject: string | null; body: string } }): Promise<ActionResult> {
  if (isDemo()) return { error: DEMO_NOTE };
  const me = await requireMember();
  const campaign = str(input?.campaign);
  const r = await saveDraft(supabaseDraftStore(), await qaFor(campaign), me,
    { campaign, draftId: str(input?.draftId), subject: typeof input?.subject === "string" ? input.subject : null, body: str(input?.body), base: baseOf(input?.base) });
  const n = r.updated ?? 0;
  return done(r, n === 0 ? "No change to save." : n > 1 ? `Saved for the company and ${n - 1} contacts that follow it.` : "Saved.");
}

export async function acceptSuggestionAction(input: { campaign: string; draftId: string; seen?: string }): Promise<ActionResult> {
  if (isDemo()) return { error: DEMO_NOTE };
  const me = await requireMember();
  const campaign = str(input?.campaign);
  const r = await acceptSuggestion(supabaseDraftStore(), await qaFor(campaign), me, { campaign, draftId: str(input?.draftId), seen: typeof input?.seen === "string" ? input.seen : undefined });
  return done(r, "The engine version is now the email.");
}

export async function rejectSuggestionAction(input: { campaign: string; draftId: string }): Promise<ActionResult> {
  if (isDemo()) return { error: DEMO_NOTE };
  const me = await requireMember();
  const campaign = str(input?.campaign);
  return done(await rejectSuggestion(supabaseDraftStore(), me, { campaign, draftId: str(input?.draftId) }), "Kept the current text.");
}
