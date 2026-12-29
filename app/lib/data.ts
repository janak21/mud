import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { painLibraryView, type PainView, type Scoring } from "@/lib/pains";
import { painFormsFromDb, readSources, type PainForm, type SourceOption } from "@/lib/pain-edit";
import { loadClientConfig } from "@/lib/rules";
import { bestQuotes, companyRows, companyStats, contactRows, fetchAll, painLabel } from "@/lib/rows";
import { buildRunView, runViewDelta, type RunView, type RunViewDelta } from "@/lib/run-view";
import type { StepSettings } from "@/lib/recipe";
import type { RunLineInput } from "@/lib/run-line";
import { runLogRows, type RawRunItem, type RunLogRow } from "@/lib/run-log";
import { crmCompanies, crmPeople, type RawPerson } from "@/lib/crm";
import type { Findings } from "@/lib/hubspot";
import { evidenceItems, panelDrafts, type CompanyPanel, type ContactPanel, type RawDraft, type RawEvidence, type RawRevision } from "@/lib/panel";
import type { KnowledgeBody, KnowledgePage, PlayCounts } from "@/lib/knowledge";
import type { SavedView, ViewState, ViewTable } from "@/lib/views";
import { recentLists } from "@/lib/analytics";
import { requireMember } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";

type Db = Awaited<ReturnType<typeof createClient>>;

// Every read runs as the signed-in person: row-level security decides what comes back.
export const listCampaigns = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.from("campaigns").select("campaign_id, name").order("campaign_id");
  return data ?? [];
});

// The pain names, for the Pain dropdown.
export const listPainNames = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.from("pain_library").select("name").order("pain_id");
  return (data ?? []).map((p) => p.name);
});

// The team's saved views of a table, oldest first, so a tab keeps its place.
export const loadTableViews = cache(async (table: ViewTable): Promise<SavedView[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("table_views").select("view_id, name, state").eq("table_key", table).order("created_at");
  return (data ?? []).map((v) => ({ id: v.view_id, name: v.name, state: v.state as unknown as ViewState }));
});

// The Knowledge section, in one round trip: written pages, and the very tables the engine reads, so a page can't drift from a run.
export const loadKnowledge = cache(async () => {
  const supabase = await createClient();
  const [pages, proofs, exclusions, learnings, campaigns, pains] = await Promise.all([
    fetchAll((a, b) => supabase.from("knowledge_pages").select("slug, title, status, body, updated_at").order("slug").range(a, b)),
    fetchAll((a, b) => supabase.from("proof_bank").select("proof_id, kind, customer, status, line, scope, pains, is_fallback, reply_only, source").neq("status", "retired").order("proof_id").range(a, b)),
    fetchAll((a, b) => supabase.from("exclusions").select("domain, company, scope, reason, verified").order("company").range(a, b)),
    fetchAll((a, b) => supabase.from("learnings").select("learning_id, scope, learning").eq("status", "active").order("learning_id").range(a, b)),
    fetchAll((a, b) => supabase.from("campaigns").select("campaign_id, name, sender, config").order("created_at", { ascending: false }).range(a, b)),
    fetchAll((a, b) => supabase.from("pain_library").select("pain_id, name, lead_personas").order("pain_id").range(a, b)),
  ]);
  return {
    pages: pages.map((p): KnowledgePage => ({ slug: p.slug, title: p.title, status: p.status, body: p.body as unknown as KnowledgeBody, updatedAt: p.updated_at })),
    proofs, exclusions, learnings, campaigns, pains,
  };
});

// Knowledge, Messaging: what the emails really say, a pain at a time.
export async function loadMessaging() {
  const supabase = await createClient();
  const [pains, diagnoses, drafts] = await Promise.all([
    fetchAll((a, b) => supabase.from("pain_library").select("pain_id, name, angle, mechanism, product_objects").eq("active", true).order("pain_id").range(a, b)),
    fetchAll((a, b) => supabase.from("diagnoses").select("campaign_id, company_id, pain_id, tier, score, companies(name, domain)").order("campaign_id").order("company_id").range(a, b)),
    fetchAll((a, b) => supabase.from("drafts").select("campaign_id, company_id, subject, body, proof_id, qa_passed").eq("step", 1).is("contact_id", null).order("campaign_id").order("company_id").range(a, b)),
  ]);
  return { pains, diagnoses, drafts };
}

// Knowledge, GTM play: where each campaign stands.
export async function loadPlayCounts(): Promise<PlayCounts> {
  const supabase = await createClient();
  const [statuses, tiers, list] = await Promise.all([
    fetchAll((a, b) => supabase.from("campaign_companies").select("campaign_id, status").order("campaign_id").order("company_id").range(a, b)),
    fetchAll((a, b) => supabase.from("diagnoses").select("campaign_id, tier").order("campaign_id").order("company_id").range(a, b)),
    loadCampaignList(),
  ]);
  return { statuses, tiers, people: Object.fromEntries(list.map((c) => [c.id, c.people])) };
}

// Home: every campaign with its size, newest first.
export async function loadCampaignList() {
  const supabase = await createClient();
  // the sizes come counted inside the one query (one round trip, not one per campaign); removed people are not counted
  const { data, error } = await supabase.from("campaigns").select("campaign_id, name, status, created_at, campaign_companies(count), contacts(count)")
    .is("contacts.removed_at", null).order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((c) => ({ id: c.campaign_id, name: c.name || c.campaign_id, status: c.status, createdAt: c.created_at,
    companies: c.campaign_companies[0]?.count ?? 0, people: c.contacts[0]?.count ?? 0 }));
}

// Home: the past lists sent to last. Past outreach holds names and addresses and has no read policy, so its counts come
// with the secret key after the person is checked, as on Analytics.
export async function loadRecentLists(limit: number) {
  await requireMember();
  const { data, error } = await adminClient().from("v_outreach").select("month, campaign_name, channel, people, replied, interested");
  if (error) throw new Error(error.message);
  return recentLists(data, limit);
}

const PERSON_COLS = "contact_id, campaign_id, company_id, created_at, full_name, title, persona, email, email_status, linkedin_url, companies(domain, name)";
const campaignNames = async () => new Map((await listCampaigns()).map((c) => [c.campaign_id, c.name || c.campaign_id]));
const allPeople = (supabase: Db) => fetchAll((a, b) => supabase.from("contacts").select(PERSON_COLS)
  .is("removed_at", null).order("contact_id").range(a, b)) as Promise<RawPerson[]>;

// The CRM tables: every company and every person the signed-in person can see, across campaigns.
export async function loadCrmCompanies() {
  const supabase = await createClient();
  const [cc, dx, people, names, pains] = await Promise.all([
    fetchAll((a, b) => supabase.from("campaign_companies").select("company_id, campaign_id, status, created_at, companies(domain, name, hq_country)")
      .order("campaign_id").order("company_id").range(a, b)),
    fetchAll((a, b) => supabase.from("diagnoses").select("company_id, campaign_id, tier, pain_id").order("campaign_id").order("company_id").range(a, b)),
    allPeople(supabase), campaignNames(),
    supabase.from("pain_library").select("pain_id, name"),
  ]);
  return crmCompanies(cc as never, dx, people, names, new Map((pains.data ?? []).map((p) => [p.pain_id, p.name])));
}

export async function loadCrmPeople() {
  const supabase = await createClient();
  const [people, names] = await Promise.all([allPeople(supabase), campaignNames()]);
  return crmPeople(people, names);
}

// What Mud found for each company in the campaign the CRM shows it in (its newest), for the HubSpot note: the diagnosis and
// every validated signal, those behind the diagnosed pain first. Company ids go in pieces so the request URL stays short.
export async function loadFindings(rows: { companyId: string; campaign: string }[]): Promise<Map<string, Findings>> {
  const supabase = await createClient();
  const campaignOf = new Map(rows.map((r) => [r.companyId, r.campaign]));
  const ids = [...campaignOf.keys()], out = new Map<string, Findings>();
  if (!ids.length) return out;
  const [sig, pains] = await Promise.all([supabase.from("pain_signals").select("signal_id, signal"), supabase.from("pain_library").select("pain_id, name")]);
  const signalText = new Map((sig.data ?? []).map((x) => [x.signal_id, x.signal]));
  const painName = new Map((pains.data ?? []).map((x) => [x.pain_id, x.name]));
  for (let i = 0; i < ids.length; i += 150) {
    const part = ids.slice(i, i + 150);
    const [dx, ev] = await Promise.all([
      fetchAll((a, b) => supabase.from("diagnoses").select("company_id, campaign_id, score, rationale, unmatched_notes, evidence_ids")
        .in("company_id", part).order("company_id").order("campaign_id").range(a, b)),
      fetchAll((a, b) => supabase.from("evidence").select("evidence_id, company_id, campaign_id, pain_id, signal_id, weight, quote, url")
        .eq("validated", true).in("company_id", part).order("evidence_id").range(a, b)),
    ]);
    for (const d of dx) {
      if (campaignOf.get(d.company_id) !== d.campaign_id) continue;
      const scored = new Set(d.evidence_ids ?? []);
      const strong = (w: string) => (w === "strong" ? 0 : 1);
      const signals = ev.filter((e) => e.company_id === d.company_id && e.campaign_id === d.campaign_id)
        .map((e) => ({ pain: e.pain_id != null ? painName.get(e.pain_id) ?? null : null, signal: signalText.get(e.signal_id) ?? e.signal_id,
          weight: e.weight, quote: e.quote ?? "", url: e.url ?? "", scored: scored.has(e.evidence_id) }))
        .sort((a, b) => Number(b.scored) - Number(a.scored) || strong(a.weight) - strong(b.weight));
      out.set(d.company_id, { score: d.score, rationale: d.rationale, unmatched: d.unmatched_notes, signals });
    }
  }
  return out;
}

// A filter for "only these rows" that leaves the query's type alone (the row loaders below take an optional id list).
type Filterable = { in(column: string, values: string[]): unknown };
const onlyIds = (column: string, ids?: string[]) => <Q extends Filterable>(q: Q): Q => (ids ? (q.in(column, ids) as Q) : q);
// More changed rows than this and the page reloads whole: an id list this long would make the request URL too long.
export const MAX_CHANGED = 150;

// The Companies sheet. With `ids`, only those companies (the sheet's "changed since" reload; app/(app)/c/[campaign]/rows).
export async function loadCompanies(campaign: string, ids?: string[]) {
  const supabase = await createClient();
  const only = onlyIds("company_id", ids);
  const [cc, dx, pains, contacts, drafts, evidence] = await Promise.all([
    fetchAll((a, b) => only(supabase.from("campaign_companies").select("company_id, status, status_detail, priority_score, companies(domain, name)")
      .eq("campaign_id", campaign)).order("company_id").range(a, b)),
    fetchAll((a, b) => only(supabase.from("diagnoses").select("company_id, tier, pain_id, score, timing_score, lead_persona")
      .eq("campaign_id", campaign)).order("company_id").range(a, b)),
    fetchAll((a, b) => supabase.from("pain_library").select("pain_id, name").order("pain_id").range(a, b)),
    fetchAll((a, b) => only(supabase.from("contacts").select("company_id").eq("campaign_id", campaign).eq("email_status", "valid")
      .is("removed_at", null)).order("contact_id").range(a, b)),
    fetchAll((a, b) => only(supabase.from("drafts").select("company_id, contact_id, channel, qa_passed, suggested_at")
      .eq("campaign_id", campaign)).order("draft_id").range(a, b)),
    fetchAll((a, b) => only(supabase.from("evidence").select("company_id, pain_id, weight, quote").eq("campaign_id", campaign).eq("validated", true)).order("evidence_id").range(a, b)),
  ]);
  const counts: Record<string, number> = {};
  for (const k of contacts) counts[k.company_id] = (counts[k.company_id] ?? 0) + 1;
  return companyRows(cc as never, dx, pains, counts, companyStats(drafts), bestQuotes(evidence, dx));
}

// The Contacts sheet. With `ids`, only those contacts.
export async function loadContacts(campaign: string, ids?: string[]) {
  const supabase = await createClient();
  const only = onlyIds("contact_id", ids);
  const data = await fetchAll((a, b) => only(supabase
    .from("contacts")
    .select("contact_id, full_name, title, persona, email, email_status, linkedin_url, company_id, companies(domain, name), drafts(draft_id, step, channel, subject, body, qa_passed, human_edited, suggested_at)")
    .eq("campaign_id", campaign)
    .is("removed_at", null))
    .order("created_at").order("contact_id")
    .range(a, b));
  for (const k of data) companyOfContact.set(k.contact_id, k.company_id);
  return contactRows(data as never);
}

// Which rows of a sheet changed after `since`: every table a row is built from carries updated_at (and a new row has it set).
// Rows hard-deleted by the engine are not seen here; they go on the next full load.
export async function changedIds(campaign: string, sheet: "companies" | "contacts", since: string): Promise<string[]> {
  const supabase = await createClient();
  const ids = async (q: PromiseLike<{ data: Record<string, unknown>[] | null; error: { message: string } | null }>, col: string) => {
    const r = await q;
    if (r.error) throw new Error(r.error.message);
    return (r.data ?? []).map((x) => x[col]).filter((v): v is string => typeof v === "string");
  };
  // the cap is one past MAX_CHANGED: enough to know the page should reload whole
  const cap = MAX_CHANGED + 1;
  const lists = sheet === "companies" ? await Promise.all([
    ids(supabase.from("campaign_companies").select("company_id").eq("campaign_id", campaign).gt("updated_at", since).limit(cap), "company_id"),
    ids(supabase.from("diagnoses").select("company_id").eq("campaign_id", campaign).gt("updated_at", since).limit(cap), "company_id"),
    ids(supabase.from("drafts").select("company_id").eq("campaign_id", campaign).gt("updated_at", since).limit(cap * 4), "company_id"),
    ids(supabase.from("contacts").select("company_id").eq("campaign_id", campaign).gt("updated_at", since).limit(cap * 4), "company_id"),
    ids(supabase.from("companies").select("company_id").gt("updated_at", since).limit(cap), "company_id"),
  ]) : await Promise.all([
    ids(supabase.from("contacts").select("contact_id").eq("campaign_id", campaign).gt("updated_at", since).limit(cap), "contact_id"),
    ids(supabase.from("drafts").select("contact_id").eq("campaign_id", campaign).not("contact_id", "is", null).gt("updated_at", since).limit(cap * 4), "contact_id"),
  ]);
  return [...new Set(lists.flat())];
}

// One string literal, so supabase-js can type the result from the column list.
const DRAFT_COLS = "draft_id, contact_id, step, channel, subject, body, proof_id, human_edited, qa_errors, suggested_subject, suggested_body, suggested_proof_id";

// Everything the side panel shows for one company, read as the signed-in person. Null when it is not in the campaign.

export async function loadCompanyPanel(campaign: string, companyId: string): Promise<CompanyPanel | null> {
  return companyPanelFrom(await createClient(), campaign, companyId);
}

export async function companyPanelFrom(supabase: Db, campaign: string, companyId: string): Promise<CompanyPanel | null> {
  // one round trip: every read at once, each filtered to this company; revisions and signal names come embedded
  const [cc, dx, ev, pains, drafts, contacts, runs] = await Promise.all([
    supabase.from("campaign_companies").select("status, status_detail, companies(domain, name)")
      .eq("campaign_id", campaign).eq("company_id", companyId).maybeSingle(),
    supabase.from("diagnoses").select("tier, pain_id, score, timing_score, lead_persona, rationale, unmatched_notes, evidence_ids")
      .eq("campaign_id", campaign).eq("company_id", companyId).maybeSingle(),
    supabase.from("evidence").select("evidence_id, pain_id, signal_id, weight, quote, url, validated, validation_note, pain_signals(signal)")
      .eq("campaign_id", campaign).eq("company_id", companyId),
    supabase.from("pain_library").select("pain_id, name"),
    supabase.from("drafts").select(`${DRAFT_COLS}, draft_revisions(draft_id, subject, body, kind, author, created_at)`).eq("campaign_id", campaign).eq("company_id", companyId),
    supabase.from("contacts").select("contact_id, full_name, title, email")
      .eq("campaign_id", campaign).eq("company_id", companyId).is("removed_at", null).order("full_name"),
    supabase.from("run_items").select("status, outcome, error, cost_usd, started_at, finished_at, runs!inner(step, model, campaign_id, created_at)")
      .eq("company_id", companyId).eq("runs.campaign_id", campaign),
  ]);
  if (cc.error || !cc.data) return null;
  for (const r of [dx, ev, pains, drafts, contacts, runs]) if (r.error) throw new Error(r.error.message);
  const draftRows = (drafts.data ?? []) as (RawDraft & { draft_revisions: RawRevision[] | null })[];
  const evRows = (ev.data ?? []) as (RawEvidence & { pain_signals: { signal: string } | null })[];
  const revisions = draftRows.flatMap((d) => d.draft_revisions ?? []);
  const signalNames = new Map(evRows.filter((e) => e.pain_signals).map((e) => [e.signal_id, e.pain_signals!.signal]));
  const names = new Map((pains.data ?? []).map((p) => [p.pain_id, p.name]));
  const active = new Set((contacts.data ?? []).map((k) => k.contact_id));
  const all = panelDrafts(draftRows, revisions);
  const d = dx.data;
  // the latest run item of each step (any status)
  type RunRow = { status: string; outcome: string | null; error: string | null; cost_usd: number | string; started_at: string | null; finished_at: string | null;
    runs: { step: number; model: string; created_at: string } };
  const latest = new Map<number, { at: string; row: RunRow }>();
  for (const r of (runs.data ?? []) as unknown as RunRow[]) {
    const at = r.finished_at ?? r.started_at ?? r.runs.created_at, prev = latest.get(r.runs.step);
    if (!prev || at > prev.at) latest.set(r.runs.step, { at, row: r });
  }
  const runLines: Record<number, RunLineInput> = {};
  for (const x of draftRows) {
    if (x.contact_id !== null || x.channel !== "email") continue;
    const l = latest.get(x.step);
    runLines[x.step] = l ? { model: l.row.runs.model, at: l.at, status: l.row.status, outcome: l.row.outcome, error: l.row.error, costUsd: Number(l.row.cost_usd) } : null;
  }
  const company = cc.data.companies as { domain: string; name: string | null } | null;
  return {
    companyId, domain: company?.domain ?? "?", name: company?.name ?? company?.domain ?? "?",
    status: cc.data.status, statusDetail: cc.data.status_detail,
    tier: d?.tier ?? null, pain: d ? painLabel(d.pain_id, names) : null, score: d?.score ?? null, timing: d?.timing_score ?? 0,
    leadPersona: d?.lead_persona ?? null, rationale: d?.rationale ?? null, unmatchedNotes: d?.unmatched_notes ?? null,
    evidence: evidenceItems(evRows, d?.evidence_ids ?? [], names, signalNames),
    // copies of removed contacts stay stored but leave the review (the contacts query skips removed people)
    drafts: all.filter((x) => x.contactId === null), copies: all.filter((x) => x.contactId !== null && active.has(x.contactId)),
    contacts: (contacts.data ?? []).map((k) => ({ contactId: k.contact_id, name: k.full_name, title: k.title, email: k.email })),
    runLines,
  };
}

export async function loadContactPanel(campaign: string, contactId: string): Promise<ContactPanel | null> {
  return contactPanelFrom(await createClient(), campaign, contactId);
}

// Each contact's company, noted when the Contacts sheet loads (a contact never changes company), so opening a contact's panel
// reads the contact and its company at once: one round trip, not two. Only a guess: the contact's own row decides.
// shortcut: grows with every contact seen (tens of bytes each) until the server restarts; bound it if campaigns reach millions.
const companyOfContact = new Map<string, string>();

export async function contactPanelFrom(supabase: Db, campaign: string, contactId: string): Promise<ContactPanel | null> {
  const guess = companyOfContact.get(contactId);
  const guessed = guess ? companyPanelFrom(supabase, campaign, guess) : null;
  guessed?.catch(() => {}); // awaited below when the guess holds; a wrong guess's failure must not go unhandled
  const k = await supabase.from("contacts").select("contact_id, company_id, full_name, title, persona, email, email_status, linkedin_url, removed_at")
    .eq("campaign_id", campaign).eq("contact_id", contactId).maybeSingle();
  if (k.error || !k.data || k.data.removed_at) return null;
  companyOfContact.set(contactId, k.data.company_id);
  const company = await (guess === k.data.company_id && guessed ? guessed : companyPanelFrom(supabase, campaign, k.data.company_id));
  if (!company) return null;
  return {
    contactId, name: k.data.full_name, title: k.data.title, persona: k.data.persona, email: k.data.email, emailStatus: k.data.email_status,
    linkedin: k.data.linkedin_url, company, drafts: company.copies.filter((x) => x.contactId === contactId),
  };
}

// The pain library is shared by every campaign: "Found at" lists the companies its signals found in any of them.
export async function loadPainLibrary(): Promise<{ pains: PainView[]; domains: Map<string, string>; scoring: Scoring; product: string }> {
  const supabase = await createClient();
  const [pains, signals, hits, cos, client] = await Promise.all([
    fetchAll((a, b) => supabase.from("pain_library").select("pain_id, name, definition, severity, mechanism, active").order("pain_id").range(a, b)),
    fetchAll((a, b) => supabase.from("pain_signals").select("signal_id, pain_id, signal, source, weight, requires, active").order("signal_id").range(a, b)),
    fetchAll((a, b) => supabase.from("evidence").select("signal_id, company_id, validated").order("evidence_id").range(a, b)),
    fetchAll((a, b) => supabase.from("companies").select("company_id, name, domain").order("company_id").range(a, b)),
    loadClientConfig(),
  ]);
  const names = new Map(cos.map((c) => [c.company_id, c.name ?? c.domain] as [string, string]));
  const { scoring, product } = client;
  const domains = new Map(cos.map((c) => [c.name ?? c.domain, c.domain] as [string, string]));
  return { pains: painLibraryView(pains, signals, hits, names, scoring), domains, scoring, product };
}

// The pain editor's data, from Supabase (it holds the app's edits before the YAML does): every pain as a form, the
// sources (from the YAML), the proof lines a pain can link to, and which pains wait for Claude Code to pull them.
export async function loadPainEditor(): Promise<{
  forms: PainForm[]; sources: SourceOption[]; proofs: { id: string; customer: string; line: string }[]; waiting: Map<number, string>;
}> {
  const supabase = await createClient();
  const [pains, signals, proofs, client] = await Promise.all([
    fetchAll((a, b) => supabase.from("pain_library").select("pain_id, slug, name, definition, severity, angle, mechanism, lead_personas, secondary_personas, product_objects, proof, app_edited_by, app_edited_at").order("pain_id").range(a, b)),
    fetchAll((a, b) => supabase.from("pain_signals").select("signal_id, pain_id, signal, source, weight, requires, active").order("signal_id").range(a, b)),
    fetchAll((a, b) => supabase.from("proof_bank").select("proof_id, customer, line, status, reply_only").order("proof_id").range(a, b)),
    loadClientConfig(),
  ]);
  return {
    forms: painFormsFromDb(pains, signals), sources: readSources(client.painText),
    proofs: proofs.filter((p) => p.status !== "retired" && !p.reply_only).map((p) => ({ id: p.proof_id, customer: p.customer, line: p.line })),
    waiting: new Map(pains.filter((p) => p.app_edited_at).map((p) => [p.pain_id, p.app_edited_by ?? "the app"])),
  };
}

// A new value on every render of a table page: the side panel loads its row again when it changes (after a save or a refresh).
export const renderId = () => crypto.randomUUID();

// The email columns' state: each company's draft per step, whether it is out of date, its last run, and the runs in flight.
// An "as of" time for what a page or poll just read. It is 15 s early: a change committed while the read ran (or a clock a
// little apart from the database's) is fetched again next time instead of missed. Merging a row twice is harmless.
export const asOf = () => new Date(Date.now() - 15_000).toISOString();

// The email cells' state. With `since` (the last poll's `at`), only what changed after it: the poll every 2 s while a run
// is on, and live.changed(), stay small however big the campaign is.
export async function loadRunView(campaign: string): Promise<RunView>;
export async function loadRunView(campaign: string, since: string): Promise<RunViewDelta>;
export async function loadRunView(campaign: string, since?: string): Promise<RunView | RunViewDelta> {
  const supabase = await createClient();
  const at = asOf();
  const recentFrom = new Date(Date.now() - 10 * 60_000).toISOString();
  // the drafts (and on a full load the cell runs) need nothing from the runs read, so they go in the same round trip;
  // the no-op catch keeps an early failure of the runs read from leaving these rejections unhandled
  const draftCols = "draft_id, company_id, step, subject, body, qa_passed, suggested_at, recipe_hash";
  const draftsP = fetchAll((a, b) => {
    const q = supabase.from("drafts").select(draftCols).eq("campaign_id", campaign).eq("channel", "email").is("contact_id", null);
    return (since ? q.gt("updated_at", since) : q).order("draft_id").range(a, b);
  });
  const cellRunsP = since ? null : fetchAll((a, b) => supabase.from("v_cell_runs").select("run_id, company_id, step, status, outcome, error")
    .eq("campaign_id", campaign).order("company_id").order("step").range(a, b));
  for (const p of [draftsP, cellRunsP]) p?.catch(() => {});
  const [camp, active, recent] = await Promise.all([
    supabase.from("campaigns").select("config, config_edited_at, config_edited_by").eq("campaign_id", campaign).single(),
    supabase.from("runs").select("run_id, step, status, total, done, failed, requested_by")
      .eq("campaign_id", campaign).in("status", ["queued", "running"]).order("created_at"),
    supabase.from("runs").select("run_id, step, status, total, done, failed, stop_reason, finished_at")
      .eq("campaign_id", campaign).in("status", ["done", "stopped"]).gte("finished_at", since && since < recentFrom ? since : recentFrom).order("finished_at"),
  ]);
  if (camp.error) throw new Error(camp.error.message);
  if (active.error) throw new Error(active.error.message);
  if (recent.error) throw new Error(recent.error.message);
  const steps = (((camp.data.config ?? {}) as { sequence?: StepSettings[] }).sequence ?? []).filter((s) => (s.channel ?? "email") === "email");
  const parts = {
    steps, at,
    // the pull clears config_edited_at once Claude Code has the settings in the campaign file
    waiting: camp.data.config_edited_at ? { by: camp.data.config_edited_by ?? "the app" } : null,
    active: (active.data ?? []).map((r) => ({ runId: r.run_id, step: r.step, status: r.status, total: r.total, done: r.done, failed: r.failed, requestedBy: r.requested_by })),
    recent: (recent.data ?? []).filter((r) => (r.finished_at ?? "") >= recentFrom).map((r) => ({ runId: r.run_id, step: r.step, status: r.status, total: r.total, done: r.done, failed: r.failed,
      stopReason: r.stop_reason, finishedAt: r.finished_at ?? recentFrom })),
  };
  if (!since) {
    const [drafts, cellRuns] = await Promise.all([draftsP, cellRunsP!]);
    return buildRunView({ ...parts, drafts: drafts as never, cellRuns: cellRuns as never });
  }
  // runs whose items can have moved since the last poll: those still on, and those that ended after it
  const runIds = [...(active.data ?? []), ...(recent.data ?? []).filter((r) => (r.finished_at ?? "") > since)].map((r) => r.run_id);
  const [drafts, items] = await Promise.all([
    draftsP,
    runIds.length ? fetchAll((a, b) => supabase.from("run_items").select("run_id, company_id, status, outcome, error, runs!inner(step, created_at)")
      .in("run_id", runIds).gt("updated_at", since).order("run_id").order("company_id").range(a, b)) : Promise.resolve([]),
  ]);
  // one run per cell: the newest, as v_cell_runs picks it
  const newest = new Map<string, { run_id: string; company_id: string; step: number; status: string; outcome: string | null; error: string | null; created: string }>();
  for (const i of items as { run_id: string; company_id: string; status: string; outcome: string | null; error: string | null; runs: { step: number; created_at: string } }[]) {
    const key = `${i.company_id}:${i.runs.step}`;
    if ((newest.get(key)?.created ?? "") <= i.runs.created_at) newest.set(key, { ...i, step: i.runs.step, created: i.runs.created_at });
  }
  return runViewDelta({ ...parts, drafts: drafts as never, cellRuns: [...newest.values()] });
}

// The Runs page (account menu): the last 100 runs across campaigns, each company in them with its result and error.
export async function loadRunLog(): Promise<RunLogRow[]> {
  const supabase = await createClient();
  const [runs, names] = await Promise.all([
    supabase.from("runs").select("run_id, campaign_id, step, model, scope_label, requested_by, created_at").order("created_at", { ascending: false }).limit(100),
    listCampaigns(),
  ]);
  if (runs.error) throw new Error(runs.error.message);
  const ids = (runs.data ?? []).map((r) => r.run_id);
  if (!ids.length) return [];
  const items = await fetchAll((a, b) => supabase.from("run_items")
    .select("run_id, company_id, position, status, outcome, error, cost_usd, companies(name, domain)")
    .in("run_id", ids).order("run_id").order("company_id").range(a, b));
  return runLogRows(runs.data, items as RawRunItem[], Object.fromEntries(names.map((n) => [n.campaign_id, n.name || n.campaign_id])));
}
