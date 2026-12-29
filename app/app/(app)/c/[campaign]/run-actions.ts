"use server";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { configuredModels } from "@/lib/llm-core";
import { defaultModel, llmKey, modelPrices } from "@/lib/llm";
import { recipeHash } from "@/lib/recipe";
import { estimateUsd, formatUsd } from "@/lib/run-estimate";
import { buildMessages } from "@/lib/run-prompt";
import { parseColumnForm, RUN_LABELS, skipReason, summarizeSkips } from "@/lib/run-scope";
import { loadItem, stepSettings } from "@/lib/run-store";
import { worker } from "@/lib/run-worker-instance";
import { adminClient } from "@/lib/supabase/admin";
import { errorText, reportError, stackOf } from "@/lib/app-errors";
import { DEMO_AI_NOTE, DEMO_NOTE, isDemo } from "@/lib/demo";

type Result = { error?: string; ok?: string };
const UUID = /^[0-9a-f-]{36}$/i;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && UUID.test(x)))].slice(0, 5000) : []);
const NO_KEY = "Add LLM_KEY to .env.app";

// A server action that throws reaches the page as "Could not reach the app", hiding the cause (and Next hides the message
// in production). The run actions return the reason instead. Sign-in redirects still throw: Next handles those.
async function reported<T>(f: () => Promise<T>): Promise<T | { error: string }> {
  try { return await f(); } catch (e) {
    unstable_rethrow(e);
    await reportError({ source: "action", message: errorText(e), detail: stackOf(e), path: "run actions" });
    return { error: `The server failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export async function saveColumnAction(input: { campaign: string; step: number; structure: string; wordCap: number | null; model: string | null }): Promise<Result> {
  if (isDemo()) return { error: DEMO_NOTE };
  return reported(() => saveColumn(input));
}
async function saveColumn(input: { campaign: string; step: number; structure: string; wordCap: number | null; model: string | null }): Promise<Result> {
  const me = await requireMember();
  const campaign = str(input?.campaign);
  const current = await stepSettings(campaign, Number(input?.step)).catch(() => null);
  const parsed = parseColumnForm({ structure: input?.structure, wordCap: input?.wordCap, model: input?.model }, configuredModels(), current?.model ?? null);
  if ("error" in parsed) return { error: parsed.error };
  const { structure, wordCap, model } = parsed.ok;
  const { error } = await adminClient().rpc("save_step_from_app", {
    p_campaign: campaign, p_step: Number(input?.step), p_structure: structure, p_word_cap: wordCap as number, p_model: model as string, p_by: me.email,
  });
  if (error) return { error: "Could not save: " + error.message };
  revalidatePath(`/c/${campaign}`, "layout");
  return { ok: "Saved. Claude Code pulls it into the campaign file at its next session." };
}

export type StepVersion = { editedBy: string; editedAt: string; structure: string; wordCap: number | null; model: string | null };

// The step's last 10 saves from the app, newest first, each with the settings it replaced: Edit column offers them back.
export async function stepHistoryAction(input: { campaign: string; step: number }): Promise<{ error?: string; versions?: StepVersion[] }> {
  return reported(async () => {
    await requireMember();
    const { data, error } = await adminClient().from("step_edits").select("before, edited_by, edited_at")
      .eq("campaign_id", str(input?.campaign)).eq("step", Number(input?.step)).order("edited_at", { ascending: false }).limit(10);
    if (error) return { error: "Could not load earlier versions: " + error.message };
    return { versions: (data ?? []).map((e) => {
      const b = e.before as { structure?: string | null; word_cap?: number | null; model?: string | null };
      return { editedBy: e.edited_by, editedAt: e.edited_at, structure: b.structure ?? "", wordCap: b.word_cap ?? null, model: b.model ?? null };
    }) };
  });
}

// Each requested company with the reason it cannot run (null when it can), in the order asked. Ids outside the campaign drop out.
async function eligibility(campaign: string, step: number, companyIds: string[]): Promise<{ companyId: string; reason: string | null }[]> {
  if (!companyIds.length) return [];
  const db = adminClient();
  // 100 ids per request keeps each URL short enough for a whole-view selection
  const chunks = Array.from({ length: Math.ceil(companyIds.length / 100) }, (_, i) => companyIds.slice(i * 100, i * 100 + 100));
  const read = async <T,>(q: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) =>
    (await Promise.all(chunks.map(async (c) => { const r = await q(c); if (r.error) throw new Error(r.error.message); return r.data ?? []; }))).flat();
  const [ccRows, dxRows, drRows, busyRows] = await Promise.all([
    read((c) => db.from("campaign_companies").select("company_id, status").eq("campaign_id", campaign).in("company_id", c)),
    read((c) => db.from("diagnoses").select("company_id, tier").eq("campaign_id", campaign).in("company_id", c)),
    read((c) => db.from("drafts").select("company_id").eq("campaign_id", campaign).eq("step", step).eq("channel", "email").is("contact_id", null).in("company_id", c)),
    // rows another run on this step still has queued or in flight (shortcut: two starts in the same instant can both pass; a unique index if that ever bites)
    read((c) => db.from("run_items").select("company_id, runs!inner(campaign_id, step)").in("status", ["queued", "running"])
      .eq("runs.campaign_id", campaign).eq("runs.step", step).in("company_id", c)),
  ]);
  const status = new Map(ccRows.map((r) => [r.company_id, r.status as string]));
  const tier = new Map(dxRows.map((r) => [r.company_id, r.tier as string | null]));
  const drafted = new Set(drRows.map((r) => r.company_id));
  const busy = new Set(busyRows.map((r) => r.company_id));
  return companyIds.filter((id) => status.has(id)).map((companyId) => ({
    companyId, reason: skipReason({ status: status.get(companyId)!, tier: tier.get(companyId) ?? null, hasDraft: drafted.has(companyId), busy: busy.has(companyId) }),
  }));
}

export async function previewRunAction(input: { campaign: string; step: number; companyIds: string[] }): Promise<{ error?: string; runnable?: number; skipped?: string; estimate?: string; model?: string }> {
  if (isDemo()) return { error: DEMO_AI_NOTE };
  return reported(() => previewRun(input));
}
async function previewRun(input: { campaign: string; step: number; companyIds: string[] }): Promise<{ error?: string; runnable?: number; skipped?: string; estimate?: string; model?: string }> {
  await requireMember();
  if (!llmKey()) return { error: NO_KEY };
  const campaign = str(input?.campaign), step = Number(input?.step);
  const settings = await stepSettings(campaign, step);
  if (!settings) return { error: "This is not an email step." };
  const model = settings.model ?? defaultModel();
  if (!model) return { error: "Set LLM_MODELS in .env.app" };
  const eligible = await eligibility(campaign, step, ids(input?.companyIds));
  const runnableIds = eligible.filter((e) => !e.reason).map((e) => e.companyId);
  const skipped = summarizeSkips(eligible.map((e) => e.reason));
  // one real prompt sizes them all; with none runnable there is nothing to price
  let chars = 0, sized = true;
  if (runnableIds.length) {
    const item = await loadItem(campaign, step, runnableIds[0]);
    if ("error" in item) sized = false; // no prompt to measure: say so rather than a near-zero number
    else chars = buildMessages(item.input).reduce((n, m) => n + m.content.length, 0);
  }
  const price = await modelPrices().then((p) => p[model], () => undefined);
  return { runnable: runnableIds.length, skipped, estimate: formatUsd(sized ? estimateUsd(chars, runnableIds.length, price) : null), model };
}

export async function startRunAction(input: { campaign: string; step: number; companyIds: string[]; scope: string }): Promise<{ error?: string; ok?: string; runId?: string }> {
  if (isDemo()) return { error: DEMO_AI_NOTE };
  return reported(() => startRun(input));
}
async function startRun(input: { campaign: string; step: number; companyIds: string[]; scope: string }): Promise<{ error?: string; ok?: string; runId?: string }> {
  const me = await requireMember();
  if (!llmKey()) return { error: NO_KEY };
  const campaign = str(input?.campaign), step = Number(input?.step);
  const settings = await stepSettings(campaign, step);
  if (!settings) return { error: "This is not an email step." };
  const model = settings.model ?? defaultModel();
  if (!model) return { error: "Set LLM_MODELS in .env.app" };
  const scope = str(input?.scope);
  if (!(RUN_LABELS as readonly string[]).includes(scope)) return { error: "Pick what to run." };
  const eligible = await eligibility(campaign, step, ids(input?.companyIds));
  const runIds = eligible.filter((e) => !e.reason).map((e) => e.companyId);
  const skipped = summarizeSkips(eligible.map((e) => e.reason));
  if (!runIds.length) return { error: "No row in this selection can run." + (skipped ? " " + skipped : "") };
  const db = adminClient();
  const { data: run, error } = await db.from("runs").insert({
    campaign_id: campaign, step, model, recipe_hash: recipeHash(settings), scope_label: scope, requested_by: me.email, total: runIds.length,
  }).select("run_id").single();
  if (error) return { error: "Could not start the run: " + error.message };
  // chunks keep one request under the size limit for a whole-view selection
  for (let i = 0; i < runIds.length; i += 500) {
    const rows = runIds.slice(i, i + 500).map((company_id, j) => ({ run_id: run.run_id, company_id, position: i + j }));
    const { error: e } = await db.from("run_items").insert(rows);
    if (e) {
      // no empty queued run left behind
      await db.rpc("stop_run", { p_run: run.run_id, p_reason: "Could not queue the rows: " + e.message });
      return { error: "Could not queue the rows: " + e.message };
    }
  }
  worker().kick(); // the page polls the run itself (run-context.tsx): no re-render of the whole page
  const n = runIds.length;
  return { ok: `Running Email ${step} on ${n} ${n === 1 ? "company" : "companies"}.` + (skipped ? ` ${skipped}.` : ""), runId: run.run_id };
}

export async function stopRunAction(input: { campaign: string; runId: string }): Promise<Result> {
  if (isDemo()) return { error: DEMO_NOTE };
  return reported(() => stopRun(input));
}
async function stopRun(input: { campaign: string; runId: string }): Promise<Result> {
  const me = await requireMember();
  const campaign = str(input?.campaign), runId = str(input?.runId);
  if (!UUID.test(runId)) return { error: "Run not found." };
  const db = adminClient();
  const { data, error } = await db.from("runs").select("run_id").eq("run_id", runId).eq("campaign_id", campaign).maybeSingle();
  if (error || !data) return { error: "Run not found." };
  const { error: e } = await db.rpc("stop_run", { p_run: runId, p_reason: `Stopped by ${me.email}` });
  if (e) return { error: "Could not stop the run: " + e.message };
  return { ok: "Stopped. Nothing more will be written." };
}
