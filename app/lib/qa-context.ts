import "server-only";
import { cache } from "react";
import { loadClientConfig } from "@/lib/rules";
import { createClient } from "@/lib/supabase/server";
import type { ProofRow, QaContext } from "@/lib/draft-qa";

// Word caps and approved proofs come from the campaign's config in Supabase, proofs from proof_bank: the same
// sources `engine.py qa` reads, so the app and the engine agree on every Draft.
export const loadQaContext = cache(async (campaign: string): Promise<QaContext> => {
  const supabase = await createClient();
  const [camp, proofs, client] = await Promise.all([
    supabase.from("campaigns").select("config").eq("campaign_id", campaign).single(),
    supabase.from("proof_bank").select("proof_id, status, line, scope, reply_only"),
    loadClientConfig(),
  ]);
  if (camp.error) throw new Error(camp.error.message);
  if (proofs.error) throw new Error(proofs.error.message);
  const config = (camp.data.config ?? {}) as { sequence?: { step: number; word_cap?: number | null }[]; approved_proofs?: string[] };
  return {
    campaign,
    rules: client.voice,
    caps: Object.fromEntries((config.sequence ?? []).map((s) => [s.step, s.word_cap ?? null])),
    approved: config.approved_proofs ?? [],
    proofs: Object.fromEntries((proofs.data ?? []).map((p) => [p.proof_id, p as ProofRow])),
  };
});
