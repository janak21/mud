"use server";
import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth";
import { planPainSave, readSources, type PainForm } from "@/lib/pain-edit";
import { loadClientConfig } from "@/lib/rules";
import { adminClient } from "@/lib/supabase/admin";
import { DEMO_NOTE, isDemo } from "@/lib/demo";

// Saving a pain writes Supabase only, in one transaction (save_pain_from_app), and marks the pain "waiting to pull".
// The next Claude Code session pulls it into the client's pain_library.yaml (app/scripts/pull-pains.ts); until then the seed
// refuses to run, so the older YAML can't overwrite it. Works wherever the app runs, deployed or local.
export async function savePainAction(form: PainForm): Promise<{ error?: string; ok?: string }> {
  if (isDemo()) return { error: DEMO_NOTE };
  const me = await requireOwner();
  const db = adminClient();
  const [pains, signals, proofs, client] = await Promise.all([
    db.from("pain_library").select("pain_id, slug"),
    db.from("pain_signals").select("signal_id, pain_id"),
    db.from("proof_bank").select("proof_id, status, reply_only"),
    loadClientConfig(),
  ]);
  const failed = pains.error ?? signals.error ?? proofs.error;
  if (failed) return { error: `Could not read the pain library: ${failed.message}` };
  const plan = planPainSave(form, {
    pains: pains.data ?? [], signals: signals.data ?? [], sources: readSources(client.painText),
    proofs: (proofs.data ?? []).filter((p) => p.status !== "retired" && !p.reply_only).map((p) => p.proof_id), // never a retired or reply-only line
  });
  if ("error" in plan) return plan;
  const { error } = await db.rpc("save_pain_from_app", { p_by: me.email, p_pain: plan.payload });
  if (error) return { error: `Not saved: ${error.message}` };
  revalidatePath("/", "layout");
  return { ok: "Saved. Claude Code adds it to pain_library.yaml at the start of its next session." };
}
