import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { draftQa, type ProofRow, type QaContext } from "@/lib/draft-qa";
import type { VoiceRules } from "@/lib/qa";

// QA_LIVE=1 npx vitest run lib/qa-parity.live.test.ts. After `engine.py qa`, the app must give the same errors on every Draft.
describe.skipIf(!process.env.QA_LIVE)("app QA matches the engine's stored QA on live data", () => {
  it("every Draft", async () => {
    process.loadEnvFile(fileURLToPath(new URL("../.env.local", import.meta.url)));
    const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
    const rules = parse(readFileSync(path.join(process.cwd(), "..", "clients", process.env.MUD_CLIENT ?? "", "config", "voice_rules.yaml"), "utf8")) as VoiceRules;
    const proofs = (await db.from("proof_bank").select("proof_id, status, line, scope, reply_only")).data as ProofRow[];
    const camps = (await db.from("campaigns").select("campaign_id, config")).data ?? [];
    let checked = 0;
    for (const c of camps) {
      const config = (c.config ?? {}) as { sequence?: { step: number; word_cap?: number | null }[]; approved_proofs?: string[] };
      const ctx: QaContext = { campaign: c.campaign_id, rules, approved: config.approved_proofs ?? [],
        caps: Object.fromEntries((config.sequence ?? []).map((s) => [s.step, s.word_cap ?? null])),
        proofs: Object.fromEntries(proofs.map((p) => [p.proof_id, p])) };
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db.from("drafts").select("draft_id, step, channel, subject, body, proof_id, qa_errors, qa_passed")
          .eq("campaign_id", c.campaign_id).order("draft_id").range(from, from + 999);
        if (error) throw new Error(error.message);
        for (const d of data ?? []) {
          if (d.qa_passed === null) continue; // never checked by the engine
          expect([d.draft_id, draftQa(d as never, ctx).errors]).toEqual([d.draft_id, d.qa_errors]);
          checked++;
        }
        if (!data || data.length < 1000) break;
      }
    }
    expect(checked).toBeGreaterThan(0);
  }, 60_000);
});
