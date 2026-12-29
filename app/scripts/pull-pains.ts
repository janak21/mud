// Pulls edits made in the app into the client's YAML: pain library edits into clients/<client>/config/pain_library.yaml, and
// email step settings into clients/<client>/config/campaigns/<campaign>.yaml. Delta only: it reads just what is marked
// "waiting to pull" (pain_library.app_edited_at, campaigns.config_edited_at), writes just the values that differ, and removes
// nothing from a pain file. Then it clears each mark, unless that row was edited again during the pull (the next pull takes it).
//
//   cd app && npx jiti scripts/pull-pains.ts --client <client>      # the SessionStart hook runs this for each client
//
// The client comes from --client, else MUD_CLIENT; there is no default. Keys come from the client's app key file
// (clients/<client>/.env.app), or app/.env.local when it serves the same client, and are never printed. The database
// must carry this client's stamp before anything is read or written.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { stampProblem } from "../lib/env";
import { applyStepEdits, type StepEdit } from "../lib/campaign-edit";
import { applyPainForm, painFormsFromDb, readSources, type PainRow, type SignalRow } from "../lib/pain-edit";

const stop = (msg: string, code = 1): never => { console.log(`pull-pains: ${msg}`); process.exit(code); };
const app = path.resolve(import.meta.dirname, "..");
const root = path.resolve(app, process.env.ENGINE_ROOT?.trim() || "..");
const arg = process.argv.indexOf("--client");
const name = ((arg > 0 ? process.argv[arg + 1] : process.env.MUD_CLIENT) ?? "").trim();
if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(name)) stop("give the client: --client <name> (a folder in clients/).");
const file = path.join(root, "clients", name, "config", "pain_library.yaml");
if (!existsSync(file)) stop(`clients/${name}/config/pain_library.yaml does not exist.`);

const keyFile = path.join(root, "clients", name, ".env.app");
if (existsSync(keyFile)) process.loadEnvFile(keyFile);
else {
  try { process.loadEnvFile(path.join(app, ".env.local")); } catch { /* none */ }
  if (process.env.MUD_CLIENT?.trim() !== name) stop(`no keys for ${name}: run python3 scripts/setup_client.py --client ${name}.`, 2);
}
const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
if (!url || !key) stop(`no keys for ${name}: run python3 scripts/setup_client.py --client ${name}.`, 2);
const db = createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });

const before = readFileSync(file, "utf8");
const product = (before.match(/^product:\s*([^#\n]+)/m)?.[1] ?? "").trim();
const stamp = await db.rpc("client_product");
if (stamp.error) stop(`could not read ${name}'s database: ${stamp.error.message}`);
const wrong = stampProblem((stamp.data as string | null) ?? null, product);
if (wrong) stop(`stopped, nothing pulled: ${wrong}`);

const { data: pains, error } = await db.from("pain_library")
  .select("pain_id, slug, name, definition, severity, angle, mechanism, lead_personas, secondary_personas, product_objects, proof, app_edited_at, app_edited_by")
  .not("app_edited_at", "is", null).order("pain_id");
if (error || !pains) stop(`could not read Supabase: ${error?.message}`);

let signals: SignalRow[] = [];
if (pains!.length) {
  const r = await db.from("pain_signals").select("signal_id, pain_id, signal, source, weight, requires, active").in("pain_id", pains!.map((p) => p.pain_id));
  if (r.error || !r.data) stop(`could not read Supabase: ${r.error?.message}`);
  signals = r.data as SignalRow[];
}

const sources = readSources(before);
let text = before;
for (const form of painFormsFromDb(pains as PainRow[], signals)) {
  const r = applyPainForm(text, form, pains!.find((p) => p.pain_id === form.id)!.slug, sources);
  if ("error" in r) stop(`stopped, the file is unchanged: ${r.error}`);
  else text = r.text;
}
if (text !== before) writeFileSync(file, text);

const cleared: string[] = [];
for (const p of pains!) {
  const { data } = await db.from("pain_library").update({ app_edited_at: null, app_edited_by: null })
    .eq("pain_id", p.pain_id).eq("app_edited_at", p.app_edited_at).select("pain_id");
  cleared.push(`pain ${p.pain_id} ${p.name} (by ${p.app_edited_by ?? "the app"})${data?.length ? "" : " [edited again during the pull: pull once more]"}`);
}

// Email step settings: one campaign file each. A missing file keeps its mark, so nothing is lost.
const { data: camps, error: e3 } = await db.from("campaigns").select("campaign_id, config, config_edited_at, config_edited_by")
  .not("config_edited_at", "is", null).order("campaign_id");
if (e3 || !camps) stop(`could not read Supabase: ${e3?.message}`);
const pulled: string[] = [];
let campaignFileChanged = false;
for (const c of camps!) {
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(c.campaign_id)) { pulled.push(`campaign ${c.campaign_id}: not a campaign slug, left waiting`); continue; }
  const f = path.join(root, "clients", name, "config", "campaigns", `${c.campaign_id}.yaml`);
  if (!existsSync(f)) { pulled.push(`campaign ${c.campaign_id}: clients/${name}/config/campaigns/${c.campaign_id}.yaml does not exist, left waiting`); continue; }
  const seq = ((c.config as { sequence?: { step: number; channel?: string; structure: string; word_cap?: number | null; model?: string | null }[] } | null)?.sequence ?? []);
  const edits: StepEdit[] = seq.filter((s) => (s.channel ?? "email") === "email")
    .map((s) => ({ step: s.step, structure: s.structure, word_cap: s.word_cap ?? null, model: s.model ?? null }));
  const old = readFileSync(f, "utf8");
  const r = applyStepEdits(old, edits);
  if ("error" in r) { pulled.push(`campaign ${c.campaign_id}: ${r.error}, left waiting`); continue; }
  if (r.changed) { writeFileSync(f, r.text); campaignFileChanged = true; }
  const { data } = await db.from("campaigns").update({ config_edited_at: null, config_edited_by: null })
    .eq("campaign_id", c.campaign_id).eq("config_edited_at", c.config_edited_at).select("campaign_id");
  pulled.push(`campaign ${c.campaign_id} (by ${c.config_edited_by ?? "the app"})${data?.length ? "" : " [edited again during the pull: pull once more]"}`);
}

if (!pains!.length && !camps!.length) stop(`${name}: nothing to pull.`, 0);
const parts = [
  pains!.length ? `${pains!.length} pain edit(s) into clients/${name}/config/pain_library.yaml: ${cleared.join("; ")}` : "",
  pulled.length ? `step settings: ${pulled.join("; ")}` : "",
].filter(Boolean);
console.log(`pull-pains: pulled ${parts.join(". ")}.` + (text !== before || campaignFileChanged ? " Review the diff and commit it." : " The files already had these values."));
