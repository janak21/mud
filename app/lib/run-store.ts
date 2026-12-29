// The Supabase side of the runs worker: the queue calls, and everything one item needs loaded with the service role
// (the worker runs outside any request, so there is no signed-in person).
import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { draftQa, type ProofRow, type QaContext } from "@/lib/draft-qa";
import { supabaseDraftStore } from "@/lib/draft-store";
import { applyRunDraft } from "@/lib/draft-run";
import type { StoredDraft } from "@/lib/drafts";
import { complete } from "@/lib/llm";
import { recipeHash, type StepSettings } from "@/lib/recipe";
import { loadClientConfig, loadDraftingRules } from "@/lib/rules";
import type { ItemDeps, ItemResult, LoadedItem } from "@/lib/run-item";
import { pickProof, type ProofChoice } from "@/lib/run-prompt";
import type { RunRow, RunStore } from "@/lib/run-worker";

type Config = { sequence?: StepSettings[]; offer?: unknown; approved_proofs?: string[] };
const DRAFT_COLS = "draft_id, campaign_id, company_id, contact_id, step, channel, subject, body, proof_id, human_edited, suggested_subject, suggested_body, suggested_proof_id, suggested_recipe_hash";
const EVIDENCE_LIMIT = 12;

export function supabaseRunStore(): RunStore & { requeueStale(minutes: number): Promise<number> } {
  const db = adminClient();
  return {
    async claim() {
      const { data, error } = await db.rpc("claim_run_item");
      if (error) throw new Error(error.message);
      const row = (data ?? [])[0];
      return row ? { runId: row.claimed_run, companyId: row.claimed_company } : null;
    },
    async getRun(runId) {
      const { data, error } = await db.from("runs").select("run_id, campaign_id, step, model, recipe_hash, status, cost_usd, requested_by").eq("run_id", runId).maybeSingle();
      if (error) throw new Error(error.message);
      return data ? { ...data, cost_usd: Number(data.cost_usd) } : null;
    },
    async finish(runId, companyId, r) {
      // absent outcome and error go in as SQL NULL: "" would break the outcome check
      const outcome = "outcome" in r ? r.outcome ?? null : null;
      const error = "error" in r ? r.error ?? null : null;
      const { error: e } = await db.rpc("finish_run_item", { p_run: runId, p_company: companyId, p_status: r.status, p_outcome: outcome as string, p_error: error as string, p_cost: r.costUsd });
      if (e) throw new Error(e.message);
    },
    async stop(runId, reason) {
      const { error } = await db.rpc("stop_run", { p_run: runId, p_reason: reason });
      if (error) throw new Error(error.message);
    },
    async requeueStale(minutes) {
      const { data, error } = await db.rpc("requeue_stale_run_items", { p_minutes: minutes });
      if (error) throw new Error(error.message);
      return data ?? 0;
    },
  };
}

// Same sources as loadQaContext (lib/qa-context.ts), read with the service role.
export async function qaContextAdmin(campaign: string): Promise<QaContext> {
  const db = adminClient();
  const [camp, proofs, client] = await Promise.all([
    db.from("campaigns").select("config").eq("campaign_id", campaign).single(),
    db.from("proof_bank").select("proof_id, status, line, scope, reply_only"),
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
}

const emailStep = (config: Config, step: number) => (config.sequence ?? []).find((s) => s.step === step && (!s.channel || s.channel === "email")) ?? null;

export async function stepSettings(campaign: string, step: number): Promise<StepSettings | null> {
  const { data, error } = await adminClient().from("campaigns").select("config").eq("campaign_id", campaign).single();
  if (error) throw new Error(error.message);
  return emailStep((data.config ?? {}) as Config, step);
}

export async function loadItem(campaign: string, step: number, companyId: string): Promise<LoadedItem | { error: string }> {
  const db = adminClient();
  const company = (cols: string) => db.from("drafts").select(cols).eq("campaign_id", campaign).eq("company_id", companyId).eq("channel", "email").is("contact_id", null);
  const [camp, co, dx, ev, snap, proofs, draft, first] = await Promise.all([
    db.from("campaigns").select("config").eq("campaign_id", campaign).single(),
    db.from("companies").select("name, domain").eq("company_id", companyId).single(),
    db.from("diagnoses").select("tier, pain_id, lead_persona, rationale").eq("campaign_id", campaign).eq("company_id", companyId).maybeSingle(),
    // strong signals first, so the limit keeps the best evidence
    db.from("evidence").select("quote, weight, pain_signals(signal, source)").eq("campaign_id", campaign).eq("company_id", companyId).eq("validated", true)
      .order("weight").order("created_at").limit(EVIDENCE_LIMIT),
    step === 1
      ? db.from("snapshots").select("url, content, fetched_at").eq("company_id", companyId).eq("source", "pricing_page").eq("ok", true).order("fetched_at", { ascending: false }).limit(1).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    db.from("proof_bank").select("proof_id, status, line, scope, reply_only, is_fallback"),
    company(DRAFT_COLS).eq("step", step).maybeSingle(),
    step > 1 ? company("subject, body").eq("step", 1).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  for (const r of [camp, co, dx, ev, snap, proofs, draft, first]) if (r.error) throw new Error(r.error.message);
  const config = (camp.data?.config ?? {}) as Config;
  const diagnosis = dx.data;
  if (!diagnosis) return { error: "This company has no diagnosis." };
  const settings = emailStep(config, step);
  if (!settings) return { error: `Step ${step} is not an email step of this campaign.` };

  const tier = diagnosis.tier as "A" | "B" | "C";
  const [pain, allPains] = await Promise.all([
    diagnosis.pain_id == null ? Promise.resolve({ data: null, error: null })
      : db.from("pain_library").select("name, definition, angle, mechanism, product_objects, proof").eq("pain_id", diagnosis.pain_id).maybeSingle(),
    tier === "C" ? db.from("pain_library").select("pain_id, name") : Promise.resolve({ data: null, error: null }),
  ]);
  if (pain.error) throw new Error(pain.error.message);
  if (allPains.error) throw new Error(allPains.error.message);

  const client = await loadClientConfig();
  const proofsById = Object.fromEntries((proofs.data ?? []).map((p) => [p.proof_id, p as ProofChoice]));
  const picked = pickProof(pain.data?.proof ?? [], proofsById, campaign, config.approved_proofs ?? [], tier);
  if (!picked && step === 1) return { error: "No usable proof line for this campaign." };

  let forkOptions: Record<string, string[]> | null = null;
  if (tier === "C") {
    const names = new Map((allPains.data ?? []).map((p) => [p.pain_id, p.name]));
    forkOptions = Object.fromEntries(Object.entries(client.forkOptions).map(([k, ids]) => [k, ids.map((id) => names.get(id) ?? `pain ${id}`)]));
  }
  const s = snap.data as { url: string | null; content: string | null; fetched_at: string } | null;
  const f = first.data as { subject: string | null; body: string } | null;
  const d = draft.data as unknown as StoredDraft | null;
  return {
    input: {
      campaign, companyName: co.data?.name ?? co.data?.domain ?? "", domain: co.data?.domain ?? "",
      step: settings, offer: config.offer ?? null, tier,
      pain: pain.data ? { name: pain.data.name, definition: pain.data.definition, angle: pain.data.angle, mechanism: pain.data.mechanism, objects: pain.data.product_objects } : null,
      leadPersona: diagnosis.lead_persona, rationale: diagnosis.rationale,
      evidence: (ev.data ?? []).map((e) => ({ quote: e.quote, weight: e.weight, signal: e.pain_signals?.signal ?? null, source: e.pain_signals?.source ?? null })),
      proof: picked ? { proof_id: picked.proof_id, line: picked.line } : { proof_id: "", line: "" },
      forkOptions,
      pricing: s ? { url: s.url, text: s.content ?? "", fetchedAt: s.fetched_at } : null,
      step1: f ? { subject: f.subject, body: f.body } : null,
      rules: { drafting: loadDraftingRules(), voice: client.voiceText, client: client.clientRules },
    },
    draft: d,
  };
}

export function itemDepsFor(run: RunRow, companyId: string): ItemDeps {
  let ctx: QaContext | null = null;
  let settings: StepSettings | null = null;
  return {
    async load() {
      const loaded = await loadItem(run.campaign_id, run.step, companyId);
      if ("error" in loaded) return loaded;
      settings = loaded.input.step;
      ctx = await qaContextAdmin(run.campaign_id);
      return loaded;
    },
    complete,
    qa: (d) => draftQa(d, ctx!),
    async write(d, next, qa) {
      const w = await applyRunDraft(supabaseDraftStore(), d, next, qa, recipeHash(settings ?? undefined), `run:${run.model}`);
      if ("outcome" in w && w.outcome !== "suggested" && !qa.errors.length) {
        const db = adminClient();
        // promote only when no other email step of this company still fails QA
        const bad = await db.from("drafts").select("draft_id", { count: "exact", head: true })
          .eq("campaign_id", run.campaign_id).eq("company_id", companyId).eq("channel", "email").is("contact_id", null).eq("qa_passed", false);
        if (bad.error) console.error(`promotion check failed: ${bad.error.message}`);
        else if (!bad.count) {
          const up = await db.from("campaign_companies").update({ status: "DRAFTED", status_detail: "Redrafted in the app" })
            .eq("campaign_id", run.campaign_id).eq("company_id", companyId).eq("status", "QA_FAILED");
          if (up.error) console.error(`promotion failed: ${up.error.message}`);
        }
      }
      return w;
    },
    now: () => new Date(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    async stopped() {
      const { data } = await adminClient().from("runs").select("status").eq("run_id", run.run_id).maybeSingle();
      return data?.status === "stopped"; // a failed read carries on: the cell then shows what was written
    },
  };
}

// The cost ledger. No row when no model call was made (the pricing and loader failures cost nothing).
export async function recordCall(run: RunRow, companyId: string, r: ItemResult): Promise<void> {
  if (r.costUsd === 0 && r.status !== "done") return;
  const { error } = await adminClient().from("provider_calls").insert({
    campaign_id: run.campaign_id, company_id: companyId, stage: "draft", provider: "openrouter", endpoint: run.model,
    cost_usd: r.costUsd, ok: r.status === "done", error: r.error ?? null,
  });
  if (error) throw new Error(error.message);
}
