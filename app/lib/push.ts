// Push to sequencer: the chosen contacts go to Instantly (each contact's own subjects and emails) or OutFlo (the contact
// only), always into a new draft campaign Mud creates. Nothing here starts a campaign: people do that in the sequencer.
// Pure apart from the Http it is given, so the tests need no network.
import type { Qa } from "@/lib/drafts";
import { htmlBody, instantlyCsv, planExport, splitName, type Destination, type ExportRow, type ExportStore, type LeftOut, type PushResult } from "@/lib/export";
import type { AppUser } from "@/lib/users";

// "instantly-csv" is the Instantly CSV download: it uses up contacts for Instantly exactly like a push.
export type PushMode = Destination | "instantly-csv";
export const destinationOf = (m: PushMode): Destination => (m === "outflo" ? "outflo" : "instantly");
export const SEQUENCER: Record<Destination, string> = { instantly: "Instantly", outflo: "OutFlo" };

export type Scope = { contactIds?: string[]; companyIds?: string[] };
export type PushPlan = { rows: ExportRow[]; leftOut: LeftOut[]; alreadyPushed: number; noEmails: number; steps: number };
export type PushPreview = Omit<PushPlan, "rows"> & { contactIds: string[] };

// Instantly sends every step of the campaign to every lead, so a contact missing one of its emails would get a blank one.
// The campaign has as many steps as the longest sequence; contacts without all of them are left out.
export function fitSteps(rows: ExportRow[], dest: Destination): { rows: ExportRow[]; leftOut: LeftOut[]; steps: number } {
  if (dest !== "instantly") return { rows, leftOut: [], steps: 0 };
  const has = (r: ExportRow, n: number) => !!(r as Record<string, unknown>)[`body${n}`];
  const steps = Math.max(0, ...rows.map((r) => [1, 2, 3].filter((n) => has(r, n)).pop() ?? 0));
  const leftOut: LeftOut[] = [];
  const keep = rows.filter((r) => {
    const missing = [1, 2, 3].find((n) => n <= steps && !has(r, n));
    if (missing) leftOut.push({ contactId: r.contactId, name: r.name, company: r.company, reason: `no Email ${missing}` });
    return !missing;
  });
  return { rows: keep, leftOut, steps };
}

async function plan(store: ExportStore, qa: Qa, campaign: string, scope: Scope, dest: Destination, now: Date): Promise<PushPlan> {
  const ids = new Set(scope.contactIds ?? []), cos = new Set(scope.companyIds ?? []);
  const [all, days] = await Promise.all([store.candidates(campaign), store.cooldownDays(campaign)]);
  const cands = all.filter((c) => ids.has(c.contactId) || cos.has(c.companyId));
  const since = new Date(now.getTime() - days * 86_400_000).toISOString();
  const touches = await store.touches(campaign, cands.map((c) => c.email).filter((e): e is string => !!e),
    cands.map((c) => c.linkedin).filter((l): l is string => !!l), since);
  const p = planExport(cands, touches, qa, days, now, dest);
  const fit = fitSteps(p.rows, dest);
  return { rows: fit.rows, leftOut: [...p.leftOut, ...fit.leftOut], alreadyPushed: p.alreadyExported, noEmails: p.noEmails, steps: fit.steps };
}

// What the confirm dialog shows: who goes, who is left out and why.
export async function previewPush(store: ExportStore, qa: Qa, input: { campaign: string; mode: PushMode; scope: Scope; now: Date }): Promise<PushPreview> {
  const { rows, ...rest } = await plan(store, qa, input.campaign, input.scope, destinationOf(input.mode), input.now);
  return { ...rest, contactIds: rows.map((r) => r.contactId) };
}

// --- HTTP: one JSON call. A 429 waits and tries again (twice); any other failure throws with the sequencer's own words.
export type Http = (method: "GET" | "POST" | "PATCH", path: string, body?: unknown) => Promise<unknown>;

export function makeHttp(base: string, headers: Record<string, string>, f: typeof fetch = fetch, wait = (ms: number) => new Promise((r) => setTimeout(r, ms))): Http {
  return async (method, path, body) => {
    for (let attempt = 0; ; attempt++) {
      const res = await f(base + path, {
        method, body: body === undefined ? undefined : JSON.stringify(body),
        // Instantly answers 403 to a request without a real User-Agent
        headers: { ...headers, "Content-Type": "application/json", "User-Agent": "mud-gtm/1.0" },
      });
      if (res.status === 429 && attempt < 2) { await wait(2000 * (attempt + 1)); continue; }
      const text = await res.text();
      let json: unknown = null;
      try { json = text ? JSON.parse(text) : null; } catch { /* not JSON: the text is the message */ }
      if (!res.ok) {
        const j = json as { message?: unknown; error?: unknown } | null;
        const msg = typeof j?.message === "string" ? j.message : typeof j?.error === "string" ? j.error : j?.error ? JSON.stringify(j.error) : text.slice(0, 300);
        throw new Error(`${res.status} ${msg || res.statusText}`);
      }
      return json;
    }
  };
}

// The sequencer's API as the holder of `key`. The key stays on the server.
export const sequencerHttp = (dest: Destination, key: string, f: typeof fetch = fetch): Http => dest === "instantly"
  ? makeHttp("https://api.instantly.ai", { Authorization: `Bearer ${key}` }, f)
  : makeHttp("https://api.outflo.io/api/public", { "x-api-key": key }, f);

// Before an Owner's key is saved: one read-only call proves it works, and says which workspace it belongs to (a key from
// the wrong workspace would put the drafts there). An OutFlo key must be able to create campaigns and list senders.
export const OUTFLO_SCOPES = ["campaigns.write", "leads.write", "accounts.read"];
export type KeyCheck = { accountId: string; accountName: string } | { error: string };

export async function checkSequencerKey(dest: Destination, http: Http): Promise<KeyCheck> {
  if (dest === "instantly") {
    try {
      const w = await http("GET", "/api/v2/workspaces/current") as { id?: string; name?: string };
      if (w?.id) return { accountId: w.id, accountName: w.name || w.id };
    } catch (e) { if (/^401\b/.test(message(e))) return { error: "Instantly refused this key. Copy it again from Instantly: Settings, Integrations, API keys." }; }
    try { await http("GET", "/api/v2/campaigns?limit=1"); return { accountId: "instantly", accountName: "Instantly workspace" }; } // a key without workspace access
    catch (e) { return { error: `Instantly refused this key: ${message(e)}` }; }
  }
  let ping: { data?: { orgId?: string; scopes?: string[] } };
  try { ping = await http("GET", "/ping") as typeof ping; } catch (e) { return { error: `OutFlo refused this key: ${message(e)}` }; }
  const missing = OUTFLO_SCOPES.filter((x) => !ping?.data?.scopes?.includes(x));
  if (!ping?.data?.orgId || missing.length) return { error: `This OutFlo key cannot create campaigns: it lacks ${missing.join(", ") || "an organization"}. Make a key with those scopes in OutFlo.` };
  let name = ping.data.orgId;
  try {
    const c = await http("GET", "/context") as { data?: { organization?: { name?: string }; current_workspace?: { name?: string } } };
    name = [c?.data?.organization?.name, c?.data?.current_workspace?.name].filter(Boolean).join(" · ") || name;
  } catch { /* the name is a courtesy; the key works */ }
  return { accountId: ping.data.orgId, accountName: name };
}

// --- Instantly (API v2)
// A draft with placeholder settings: no sending accounts, so it cannot send until someone adds them and starts it.
// Steps use each lead's own copy through custom variables. A step whose contacts have no subject goes out as a reply
// in the same thread (blank subject).
export function instantlyCampaign(name: string, rows: ExportRow[], steps: number) {
  const hasSubject = (n: number) => rows.some((r) => !!(r as Record<string, unknown>)[`subject${n}`]);
  return {
    name,
    campaign_schedule: { schedules: [{
      name: "Weekdays (set before starting)", timing: { from: "09:00", to: "17:00" },
      days: { 0: false, 1: true, 2: true, 3: true, 4: true, 5: true, 6: false },
      timezone: "America/Detroit", // US Eastern: Instantly takes a fixed list of zones and has no America/New_York
    }] },
    sequences: [{ steps: Array.from({ length: steps }, (_, i) => ({
      type: "email", delay: 3, delay_unit: "days",
      variants: [{ subject: hasSubject(i + 1) ? `{{subject_${i + 1}}}` : "", body: `{{body_${i + 1}}}` }],
    })) }],
    stop_on_reply: true, link_tracking: false, open_tracking: false,
  };
}

export function instantlyLead(r: ExportRow, steps: number) {
  const n = splitName(r.name), row = r as Record<string, unknown>;
  const vars: Record<string, string> = { mud_contact_id: r.contactId };
  for (let i = 1; i <= steps; i++) {
    vars[`subject_${i}`] = String(row[`subject${i}`] ?? "");
    vars[`body_${i}`] = htmlBody(row[`body${i}`] as string | null);
  }
  return { email: r.email, first_name: n.first, last_name: n.last, company_name: r.company, job_title: r.title ?? "", website: r.domain, custom_variables: vars };
}

const chunks = <T,>(xs: T[], size: number) => Array.from({ length: Math.ceil(xs.length / size) }, (_, i) => xs.slice(i * size, i * size + size));
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Pushed = { targetId: string; results: PushResult[] };

export async function pushInstantly(http: Http, name: string, rows: ExportRow[], steps: number): Promise<Pushed> {
  const c = await http("POST", "/api/v2/campaigns", instantlyCampaign(name, rows, steps)) as { id?: string };
  if (!c?.id) throw new Error("Instantly did not return the new campaign's id.");
  const vars = ["mud_contact_id", ...Array.from({ length: steps }, (_, i) => [`subject_${i + 1}`, `body_${i + 1}`]).flat()];
  await http("POST", `/api/v2/campaigns/${c.id}/variables`, { variables: vars });
  const results: PushResult[] = [];
  for (const chunk of chunks(rows, 1000)) { // Instantly's limit per call
    try {
      const r = await http("POST", "/api/v2/leads/add", { campaign_id: c.id, skip_if_in_campaign: true, leads: chunk.map((x) => instantlyLead(x, steps)) }) as
        { created_leads?: { index: number; id: string }[] };
      const made = new Map((r?.created_leads ?? []).map((l) => [l.index, l.id]));
      chunk.forEach((x, i) => results.push({ contactId: x.contactId, remoteId: made.get(i) ?? null,
        error: made.has(i) ? null : "Instantly did not add this lead (blocklisted, invalid email or a duplicate)." }));
    } catch (e) {
      chunk.forEach((x) => results.push({ contactId: x.contactId, remoteId: null, error: `Instantly: ${message(e)}` }));
    }
  }
  return { targetId: c.id, results };
}

// --- OutFlo (public API)
export type Sender = { id: string; name: string; status: string };

export async function outfloSenders(http: Http): Promise<Sender[]> {
  const r = await http("GET", "/accounts") as { data?: { items?: { id: string; firstName?: string; lastName?: string; connectionStatus?: string }[] } };
  return (r?.data?.items ?? []).map((a) => ({ id: a.id, name: [a.firstName, a.lastName].filter(Boolean).join(" ") || a.id, status: a.connectionStatus ?? "" }));
}

export function outfloLead(r: ExportRow) {
  const n = splitName(r.name);
  // every extra key becomes a template variable in OutFlo, so only the person's facts go
  return { linkedinUrl: r.linkedin, firstName: n.first, lastName: n.last, company: r.company, ...(r.title && { title: r.title }), ...(r.email && { email: r.email }) };
}

// A draft with no sequence: the person writes it in OutFlo. Leads are added one call each (OutFlo has no bulk call into a
// campaign), so a few hundred take a few minutes while the dialog waits.
// shortcut: one at a time; if pushes grow past ~1,000 contacts, load a lead list instead once the test push shows a
// list given at create brings its people in.
export async function pushOutflo(http: Http, name: string, rows: ExportRow[], senderId: string): Promise<Pushed> {
  const c = await http("POST", "/campaigns", { name, senderAccountIds: [senderId] }) as { data?: Record<string, unknown> };
  const d = c?.data ?? {};
  const id = [d.id, d.campaignId, (d.campaign as { id?: unknown } | undefined)?.id].find((x): x is string => typeof x === "string");
  if (!id) throw new Error("OutFlo did not return the new campaign's id.");
  const results: PushResult[] = [];
  for (const r of rows) {
    try {
      const a = await http("POST", `/campaign/addleadtoactivecampaign/${id}`, outfloLead(r)) as { data?: { leadId?: string; message?: string } };
      const blocked = /do not contact/i.test(a?.data?.message ?? "");
      results.push({ contactId: r.contactId, remoteId: a?.data?.leadId ?? null, error: blocked ? "On OutFlo's Do Not Contact list." : null });
    } catch (e) {
      results.push({ contactId: r.contactId, remoteId: null, error: `OutFlo: ${message(e)}` });
    }
  }
  return { targetId: id, results };
}

// --- the push
export type PushInput = { campaign: string; mode: PushMode; scope: Scope; expect: string[]; name: string; senderId?: string; now: Date };
export type PushOutcome = { error?: string; ok?: string; csv?: string; failed?: string[] };

export async function push(store: ExportStore, qa: Qa, http: Http | null, actor: AppUser, input: PushInput): Promise<PushOutcome> {
  const dest = destinationOf(input.mode), name = input.name.trim().slice(0, 200);
  if (input.mode !== "instantly-csv" && !name) return { error: "Give the new campaign a name." };
  if (input.mode === "outflo" && !input.senderId) return { error: "Pick the LinkedIn account that sends." };
  if (input.mode !== "instantly-csv" && !http) return { error: `No ${SEQUENCER[dest]} key yet. An Owner saves one on the Integrations page.` };
  const p = await plan(store, qa, input.campaign, input.scope, dest, input.now);
  // the dialog showed a list; push exactly that list or nothing
  const same = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
  if (!same(p.rows.map((r) => r.contactId), input.expect)) return { error: "Some contacts changed since you opened this. Close it and open it again to review." };
  if (!p.rows.length) return { error: "Nobody to send." };
  const saved = await store.saveBatch({ campaign: input.campaign, by: actor.email, leftOut: p.leftOut, destination: dest, status: input.mode === "instantly-csv" ? "done" : "pushing" }, p.rows);
  if ("error" in saved) return saved;
  if (input.mode === "instantly-csv") return { ok: `Downloaded ${p.rows.length} contacts for Instantly.`, csv: instantlyCsv(p.rows) };

  // shortcut: if the app stops mid-push the batch stays "pushing" and its contacts count as sent (safe: no double send);
  // free them by hand in Supabase. Add a sweep on boot if it ever happens.
  let out: Pushed;
  try {
    out = input.mode === "instantly" ? await pushInstantly(http!, name, p.rows, p.steps) : await pushOutflo(http!, name, p.rows, input.senderId!);
  } catch (e) {
    // the campaign was not made: nobody went, so every contact stays free to push again
    await store.finishBatch(saved.batchId, { id: null, name }, p.rows.map((r) => ({ contactId: r.contactId, remoteId: null, error: message(e) })));
    return { error: `${SEQUENCER[dest]} refused the new campaign: ${message(e)}` };
  }
  await store.finishBatch(saved.batchId, { id: out.targetId, name }, out.results);
  const failed = out.results.filter((r) => r.error);
  const names = new Map(p.rows.map((r) => [r.contactId, r.name]));
  const where = `${SEQUENCER[dest]}, in the draft campaign "${name}"`;
  if (failed.length === out.results.length) return { error: `${SEQUENCER[dest]} took none of the ${failed.length} contacts: ${failed[0].error}`, failed: failed.map((f) => `${names.get(f.contactId)}: ${f.error}`) };
  return {
    ok: failed.length ? `Pushed ${out.results.length - failed.length} of ${out.results.length} contacts to ${where}. ${failed.length} failed and can be pushed again.`
      : `Pushed ${out.results.length} contacts to ${where}. Nothing sends until someone starts it in ${SEQUENCER[dest]}.`,
    failed: failed.map((f) => `${names.get(f.contactId)}: ${f.error}`),
  };
}
