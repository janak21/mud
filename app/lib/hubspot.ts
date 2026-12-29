// Push to HubSpot: companies and people from Mud into the client's HubSpot, through an OAuth connection an Owner makes.
// Each record goes once: Mud keeps HubSpot's id and a fingerprint of what it sent (hubspot_links), skips a record that has
// not changed, and updates instead of re-creating one that has. A company already in HubSpot is found by its domain, a
// person by their email. On a record that exists, Mud fills only empty standard fields and always writes its own mud_*
// fields: it never overwrites what the client's team typed.
// Pure apart from the Http and fetch it is given, so the tests need no network.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { CrmCompanyRow, CrmPersonRow } from "@/lib/crm";
import { splitName, type LeftOut } from "@/lib/export";
import type { Http, Scope } from "@/lib/push";

type Props = Record<string, string>;
export type Kind = "company" | "contact" | "note";
// A record to send: `props` are HubSpot's own fields (filled only when empty there), `mud` are Mud's (always written).
export type Item = { kind: Kind; key: string; name: string; props: Props; mud: Props; hash: string; companyKey?: string };
export type HubspotPlan = { companies: Item[]; contacts: Item[]; notes: Item[]; leftOut: LeftOut[] };
// What Mud found for a company in its newest campaign: the diagnosis and every validated signal (scored = behind the pain).
export type Signal = { pain: string | null; signal: string; weight: string; quote: string; url: string; scored: boolean };
export type Findings = { score: number | null; rationale: string | null; unmatched: string | null; signals: Signal[] };
export type Link = { hubspotId: string; hash: string };
export type LinkStore = {
  links(kind: Kind, keys: string[]): Promise<Map<string, Link>>;
  save(kind: Kind, rows: (Link & { key: string })[]): Promise<void>;
};

const fingerprint = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 32);
const item = (kind: Kind, key: string, name: string, props: Props, mud: Props, companyKey?: string): Item =>
  ({ kind, key, name, props, mud, companyKey, hash: fingerprint([props, mud, companyKey ?? null]) });

// Who goes: the chosen people, the chosen companies' people, and every company any of them belong to. A person needs an
// email (HubSpot matches people by it); one person is one HubSpot contact however many campaigns they were in.
export function planHubspot(companies: CrmCompanyRow[], people: CrmPersonRow[], scope: Scope, findings = new Map<string, Findings>()): HubspotPlan {
  const ids = new Set(scope.contactIds ?? []), cos = new Set(scope.companyIds ?? []);
  const chosen = people.filter((p) => cos.has(p.companyId) || p.contactIds.some((id) => ids.has(id)));
  const leftOut: LeftOut[] = [], byEmail = new Map<string, CrmPersonRow>();
  for (const p of chosen) {
    const email = p.email?.trim().toLowerCase();
    const reason = !email ? "no email" : p.emailStatus === "invalid" ? "email check: invalid" : null;
    if (reason) leftOut.push({ contactId: p.contactId, name: p.name, company: p.company, reason });
    else if (!byEmail.has(email!)) byEmail.set(email!, p);
  }
  const want = new Set([...cos, ...[...byEmail.values()].map((p) => p.companyId)]);
  const cs = companies.filter((c) => want.has(c.companyId));
  const company = new Map(cs.map((c) => [c.companyId, c]));
  // score and signal count travel with the tier and pain, on the company and on each of its people
  const counts = (id: string) => { const f = findings.get(id); return { mud_score: f?.score != null ? String(f.score) : "", mud_signals: f ? String(f.signals.length) : "" }; };
  return {
    companies: cs.map((c) => item("company", c.companyId, c.name, { name: c.name, domain: c.domain },
      { mud_company_id: c.companyId, mud_tier: c.tier ?? "", mud_pain: c.pain ?? "", ...counts(c.companyId), mud_campaigns: c.campaignNames })),
    contacts: [...byEmail].map(([email, p]) => {
      const n = splitName(p.name), c = company.get(p.companyId);
      return item("contact", email, p.name, { email, firstname: n.first, lastname: n.last, jobtitle: p.title ?? "", company: p.company },
        { mud_linkedin_url: p.linkedin ?? "", mud_tier: c?.tier ?? "", mud_pain: c?.pain ?? "", ...counts(p.companyId), mud_campaigns: p.campaignNames }, p.companyId);
    }),
    notes: cs.filter((c) => findings.has(c.companyId))
      .map((c) => item("note", c.companyId, `${c.name} (Mud note)`, {}, { hs_note_body: noteHtml(c, findings.get(c.companyId)!) }, c.companyId)),
    leftOut,
  };
}

// The Mud note on a company's HubSpot timeline: the diagnosis, why, and each validated signal with its exact quote and
// source. Text is escaped and only http(s) sources become links, since quotes come from scraped pages.
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const MAX_OTHER = 40; // keeps a note well under HubSpot's 65,536 characters
export function noteHtml(c: CrmCompanyRow, f: Findings): string {
  const li = (s: Signal, pain: boolean) => `<li>${s.weight === "strong" ? "Strong" : "Weak"} · ${pain && s.pain ? `${esc(s.pain)} · ` : ""}${esc(s.signal)}: “${esc(s.quote)}”`
    + `${/^https?:\/\//i.test(s.url) ? ` <a href="${esc(s.url)}">source</a>` : ""}</li>`;
  const why = f.signals.filter((s) => s.scored), other = f.signals.filter((s) => !s.scored);
  const head = [`Tier ${c.tier ?? "?"}`, c.pain ?? "no single pain (fork email)", f.score != null ? `${f.score} ${f.score === 1 ? "point" : "points"}` : ""].filter(Boolean).join(" · ");
  return [
    `<p><strong>Mud diagnosis · ${esc(head)}</strong></p>`,
    f.rationale ? `<p>${esc(f.rationale)}</p>` : "",
    f.unmatched ? `<p>Seen but not in the pain library: ${esc(f.unmatched)}</p>` : "",
    why.length ? `<p><strong>Why this pain (${why.length})</strong></p><ul>${why.map((s) => li(s, false)).join("")}</ul>` : "",
    other.length ? `<p><strong>Other signals found (${other.length})</strong></p><ul>${other.slice(0, MAX_OTHER).map((s) => li(s, true)).join("")}`
      + `${other.length > MAX_OTHER ? `<li>and ${other.length - MAX_OTHER} more in Mud</li>` : ""}</ul>` : "",
    `<p>${esc(c.campaignNames)} · written by Mud, which updates this note when the diagnosis changes.</p>`,
  ].join("");
}

// What differs from the last push to this HubSpot account: a record never pushed, or whose fingerprint changed.
export const changed = (items: Item[], links: Map<string, Link>) => items.filter((i) => links.get(i.key)?.hash !== i.hash);

// The fields to send to a record that is already in HubSpot: Mud's own, plus the standard ones HubSpot has empty.
export function fillBlanks(current: Record<string, string | null | undefined>, it: Item): Props {
  return { ...Object.fromEntries(Object.entries(it.props).filter(([k, v]) => v && !current[k]?.trim())), ...it.mud };
}
const everything = (it: Item): Props => ({ ...Object.fromEntries(Object.entries(it.props).filter(([, v]) => v)), ...it.mud });

// --- HubSpot calls (CRM v3 objects, v4 associations). Batch calls take 100 records.
type Found = { id: string; properties?: Record<string, string | null> };
type Batch = { results?: Found[] };
const chunks = <T,>(xs: T[], size = 100) => Array.from({ length: Math.ceil(xs.length / size) }, (_, i) => xs.slice(i * size, i * size + size));
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const OBJECT: Record<Kind, string> = { company: "companies", contact: "contacts", note: "notes" };
const STANDARD: Record<Kind, string[]> = { company: ["name", "domain"], contact: ["email", "firstname", "lastname", "jobtitle", "company"], note: [] };

// Companies already in HubSpot under these domains, oldest first wins.
// shortcut: matches the main `domain` only, not hs_additional_domains; add a second search if clients keep aliases there.
async function companiesByDomain(http: Http, domains: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const chunk of chunks([...new Set(domains.map((d) => d.toLowerCase()).filter((d) => d && d !== "?"))])) {
    const r = await http("POST", "/crm/v3/objects/companies/search", {
      filterGroups: [{ filters: [{ propertyName: "domain", operator: "IN", values: chunk }] }],
      properties: ["domain"], sorts: [{ propertyName: "createdate", direction: "ASCENDING" }], limit: 200,
    }) as Batch;
    for (const f of r?.results ?? []) {
      const d = f.properties?.domain?.toLowerCase();
      if (d && !out.has(d)) out.set(d, f.id);
    }
  }
  return out;
}

// The HubSpot record each item already has (id and standard fields), by Mud key. People are read by email; companies by
// the id Mud saved last time, else by domain. A saved id HubSpot no longer has (deleted there) counts as no record.
async function existing(http: Http, kind: Kind, items: Item[], links: Map<string, Link>): Promise<Map<string, Found>> {
  const out = new Map<string, Found>();
  if (kind === "contact") {
    for (const chunk of chunks(items)) {
      const r = await http("POST", "/crm/v3/objects/contacts/batch/read", { idProperty: "email", inputs: chunk.map((i) => ({ id: i.key })), properties: STANDARD.contact }) as Batch;
      for (const f of r?.results ?? []) { const e = f.properties?.email?.toLowerCase(); if (e) out.set(e, f); }
    }
    return out;
  }
  const byDomain = await companiesByDomain(http, items.filter((i) => !links.has(i.key)).map((i) => i.props.domain));
  const idOf = new Map(items.map((i) => [i.key, links.get(i.key)?.hubspotId ?? byDomain.get(i.props.domain.toLowerCase())] as const)
    .filter((x): x is [string, string] => !!x[1]));
  for (const chunk of chunks([...new Set(idOf.values())])) {
    const r = await http("POST", "/crm/v3/objects/companies/batch/read", { inputs: chunk.map((id) => ({ id })), properties: STANDARD.company }) as Batch;
    for (const f of r?.results ?? []) for (const [k, id] of idOf) if (id === f.id) out.set(k, f);
  }
  return out;
}

// Runs a batch call 100 at a time. A chunk HubSpot refuses as a whole is tried one by one, so one bad record does not sink
// the other 99. `call` answers with the Mud keys it saved and their HubSpot ids; an item it leaves out failed.
async function each(items: Item[], call: (chunk: Item[]) => Promise<Map<string, string>>,
  done: (it: Item, id: string) => void, fail: (it: Item, why: string) => void) {
  for (const chunk of chunks(items)) {
    let got: Map<string, string> | null = null, why = "HubSpot did not save it.";
    try { got = await call(chunk); } catch (e) { why = message(e); }
    for (const it of chunk) {
      const id = got?.get(it.key);
      if (id) { done(it, id); continue; }
      if (chunk.length === 1) { fail(it, why); continue; }
      try { const one = (await call([it])).get(it.key); if (one) done(it, one); else fail(it, "HubSpot did not save it."); } catch (e) { fail(it, message(e)); }
    }
  }
}

export type KindResult = { created: number; updated: number; unchanged: number };
export type HubspotResult = { company: KindResult; contact: KindResult; note: KindResult; failed: string[] };

const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
// "Created 4 companies and 7 people in HubSpot; updated 1 company." Empty when nothing was saved.
export function resultLine(r: HubspotResult): string {
  const part = (verb: string, co: number, ct: number) =>
    co || ct ? `${verb} ${[co ? n(co, "company", "companies") : "", ct ? n(ct, "person", "people") : ""].filter(Boolean).join(" and ")}` : "";
  const made = part("created", r.company.created, r.contact.created), updated = part("updated", r.company.updated, r.contact.updated);
  const notes = r.note.created + r.note.updated;
  if (!made && !updated && !notes) return "";
  const s = [made, updated].filter(Boolean).join("; ");
  const line = s ? `${s[0].toUpperCase()}${s.slice(1)} in HubSpot.` : "";
  return [line, notes ? `Wrote ${n(notes, "Mud note", "Mud notes")} on company timelines.` : ""].filter(Boolean).join(" ");
}

// Creates what HubSpot lacks, fills in what it has, and remembers both. Returns the HubSpot id of every item it knows.
async function send(http: Http, store: LinkStore, kind: Kind, items: Item[], result: HubspotResult): Promise<Map<string, string>> {
  const links = await store.links(kind, items.map((i) => i.key));
  const todo = changed(items, links);
  result[kind].unchanged = items.length - todo.length;
  const ids = new Map([...links].map(([k, l]) => [k, l.hubspotId]));
  if (!todo.length) return ids;
  const found = await existing(http, kind, todo, links);
  const saved: (Link & { key: string })[] = [];
  const done = (it: Item, id: string) => { ids.set(it.key, id); saved.push({ key: it.key, hubspotId: id, hash: it.hash }); };
  const fail = (it: Item, why: string) => result.failed.push(`${it.name}: ${why}`);
  const path = `/crm/v3/objects/${OBJECT[kind]}/batch`;
  const keyOfResult = (f: Found) => (kind === "contact" ? f.properties?.email?.toLowerCase() : f.properties?.mud_company_id) ?? "";

  await each(todo.filter((i) => found.has(i.key)), async (chunk) => {
    const r = await http("POST", `${path}/update`, { inputs: chunk.map((i) => ({ id: found.get(i.key)!.id, properties: fillBlanks(found.get(i.key)!.properties ?? {}, i) })) }) as Batch;
    const back = new Set((r?.results ?? []).map((f) => f.id));
    return new Map(chunk.filter((i) => back.has(found.get(i.key)!.id)).map((i) => [i.key, found.get(i.key)!.id]));
  }, (it, id) => { result[kind].updated++; done(it, id); }, fail);

  await each(todo.filter((i) => !found.has(i.key)), async (chunk) => {
    const r = await http("POST", `${path}/create`, { inputs: chunk.map((i) => ({ properties: everything(i) })) }) as Batch;
    return new Map((r?.results ?? []).map((f) => [keyOfResult(f), f.id]));
  }, (it, id) => { result[kind].created++; done(it, id); }, fail);

  await store.save(kind, saved);
  return ids;
}

// The push: companies first (people are linked to them), then people, then each person's company association.
export async function pushHubspot(http: Http, store: LinkStore, plan: HubspotPlan): Promise<HubspotResult> {
  const zero = () => ({ created: 0, updated: 0, unchanged: 0 });
  const result: HubspotResult = { company: zero(), contact: zero(), note: zero(), failed: [] };
  const companyIds = await send(http, store, "company", plan.companies, result);
  await sendNotes(http, store, plan.notes, companyIds, result);
  const before = await store.links("contact", plan.contacts.map((c) => c.key));
  const contactIds = await send(http, store, "contact", plan.contacts, result);
  // only the people just sent: an unchanged person was linked on an earlier push
  const sent = changed(plan.contacts, before).filter((c) => contactIds.has(c.key) && companyIds.has(c.companyKey ?? ""));
  for (const chunk of chunks(sent)) {
    try {
      await http("POST", "/crm/v4/associations/contact/company/batch/associate/default",
        { inputs: chunk.map((c) => ({ from: { id: contactIds.get(c.key)! }, to: { id: companyIds.get(c.companyKey!)! } })) });
    } catch (e) {
      // saved but not linked: an empty fingerprint makes the next push send them (and link them) again
      await store.save("contact", chunk.map((c) => ({ key: c.key, hubspotId: contactIds.get(c.key)!, hash: "" })));
      result.failed.push(...chunk.map((c) => `${c.name}: saved, but not linked to their company (${message(e)})`));
    }
  }
  return result;
}

// One Mud note per company, linked to it (HubSpot's note-to-company association, 190), updated in place when the
// diagnosis changes. A note deleted in HubSpot (404) is written again.
// shortcut: one call per note, since a batch create does not say which new note is which; batch it if pushes pass a few hundred companies.
async function sendNotes(http: Http, store: LinkStore, notes: Item[], companyIds: Map<string, string>, result: HubspotResult) {
  const mine = notes.filter((i) => companyIds.has(i.companyKey ?? ""));
  const links = await store.links("note", mine.map((i) => i.key));
  const todo = changed(mine, links);
  result.note.unchanged = mine.length - todo.length;
  const saved: (Link & { key: string })[] = [];
  for (const it of todo) {
    try {
      const was = links.get(it.key)?.hubspotId;
      if (was) {
        try {
          await http("PATCH", `/crm/v3/objects/notes/${was}`, { properties: it.mud });
          result.note.updated++; saved.push({ key: it.key, hubspotId: was, hash: it.hash });
          continue;
        } catch (e) { if (!/^404\b/.test(message(e))) throw e; }
      }
      const r = await http("POST", "/crm/v3/objects/notes", { properties: { ...it.mud, hs_timestamp: new Date().toISOString() },
        associations: [{ to: { id: companyIds.get(it.companyKey!) }, types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: 190 }] }] }) as Found;
      if (!r?.id) throw new Error("HubSpot did not return the note's id.");
      result.note.created++; saved.push({ key: it.key, hubspotId: r.id, hash: it.hash });
    } catch (e) { result.failed.push(`${it.name}: ${message(e)}`); }
  }
  await store.save("note", saved);
}

// --- Mud's fields in HubSpot: one "Mud" group on companies and contacts. Made on connect and checked before a push.
const COUNTS: [string, string, "number"][] = [["mud_score", "Mud score", "number"], ["mud_signals", "Mud signals found", "number"]];
export const MUD_FIELDS: Record<"company" | "contact", [string, string, "number"?][]> = {
  company: [["mud_company_id", "Mud company id"], ["mud_tier", "Mud tier"], ["mud_pain", "Mud pain"], ...COUNTS, ["mud_campaigns", "Mud campaigns"]],
  contact: [["mud_linkedin_url", "Mud LinkedIn URL"], ["mud_tier", "Mud tier"], ["mud_pain", "Mud pain"], ...COUNTS, ["mud_campaigns", "Mud campaigns"]],
};
const exists = (e: unknown) => /^409\b/.test(message(e));

export async function ensureMudFields(http: Http) {
  for (const kind of ["company", "contact"] as const) {
    const object = OBJECT[kind];
    try { await http("POST", `/crm/v3/properties/${object}/groups`, { name: "mud", label: "Mud", displayOrder: -1 }); } catch (e) { if (!exists(e)) throw e; }
    for (const [name, label, num] of MUD_FIELDS[kind]) {
      const type = num ? { type: "number", fieldType: "number" } : { type: "string", fieldType: "text" };
      try { await http("POST", `/crm/v3/properties/${object}`, { groupName: "mud", name, label, ...type }); } catch (e) { if (!exists(e)) throw e; }
    }
  }
}

// --- OAuth (HubSpot OAuth v3). Owners connect from the Integrations page; the refresh token is stored sealed.
export type HubspotSettings = { clientId: string; clientSecret: string; redirectUri: string; tokenKey: string };
export const SETTING_NAMES = ["HUBSPOT_CLIENT_ID", "HUBSPOT_CLIENT_SECRET", "HUBSPOT_REDIRECT_URI", "HUBSPOT_TOKEN_KEY"] as const;
export const SCOPES = ["oauth", "crm.objects.contacts.read", "crm.objects.contacts.write", "crm.objects.companies.read", "crm.objects.companies.write",
  "crm.schemas.contacts.read", "crm.schemas.contacts.write", "crm.schemas.companies.read", "crm.schemas.companies.write"];

export function hubspotSettings(env: Record<string, string | undefined> = process.env): HubspotSettings | null {
  const [clientId, clientSecret, redirectUri, tokenKey] = SETTING_NAMES.map((n) => env[n]?.trim() ?? "");
  return clientId && clientSecret && redirectUri && tokenKey ? { clientId, clientSecret, redirectUri, tokenKey } : null;
}

export function authorizeUrl(s: HubspotSettings, state: string): string {
  const q = new URLSearchParams({ client_id: s.clientId, redirect_uri: s.redirectUri, scope: SCOPES.join(" "), state });
  return `https://app.hubspot.com/oauth/authorize?${q}`;
}

export type Tokens = { access_token: string; refresh_token: string; expires_in: number; hub_id?: number };

// One call to the token endpoint. A refused refresh (the app was removed in HubSpot, or the token was revoked) says so plainly.
export async function tokenCall(s: HubspotSettings, grant: { code: string } | { refresh_token: string }, f: typeof fetch = fetch): Promise<Tokens> {
  const body = new URLSearchParams({ client_id: s.clientId, client_secret: s.clientSecret, redirect_uri: s.redirectUri,
    ...("code" in grant ? { grant_type: "authorization_code", code: grant.code } : { grant_type: "refresh_token", refresh_token: grant.refresh_token }) });
  const res = await f("https://api.hubapi.com/oauth/v3/token", { method: "POST", body, headers: { "Content-Type": "application/x-www-form-urlencoded" } });
  const j = await res.json().catch(() => null) as (Tokens & { error?: string; message?: string; error_description?: string }) | null;
  if (!res.ok || !j?.access_token) {
    if (j?.error === "invalid_grant" && "refresh_token" in grant) throw new Error("HubSpot no longer accepts Mud's connection. An Owner reconnects HubSpot on the Integrations page.");
    throw new Error(`HubSpot sign-in failed: ${j?.error_description ?? j?.message ?? res.status}`);
  }
  return j;
}

// The connected account: its hub id and name (acme.hubspot.com), each null when HubSpot does not say.
export async function introspect(s: HubspotSettings, accessToken: string, f: typeof fetch = fetch): Promise<{ hubId: string | null; domain: string | null }> {
  try {
    const body = new URLSearchParams({ client_id: s.clientId, client_secret: s.clientSecret, token_type_hint: "access_token", token: accessToken });
    const res = await f("https://api.hubapi.com/oauth/v3/token/introspect", { method: "POST", body, headers: { "Content-Type": "application/x-www-form-urlencoded" } });
    const j = await res.json() as { hub_id?: number | string; hub_domain?: string };
    return res.ok ? { hubId: j.hub_id != null ? String(j.hub_id) : null, domain: j.hub_domain ?? null } : { hubId: null, domain: null };
  } catch { return { hubId: null, domain: null }; }
}

// AES-256-GCM with a key derived from HUBSPOT_TOKEN_KEY, so a database dump alone does not hand out the client's HubSpot.
const keyOf = (secret: string) => createHash("sha256").update(secret).digest();
export function seal(text: string, secret: string): string {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", keyOf(secret), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}
export function unseal(sealed: string, secret: string): string {
  const [iv, tag, body] = sealed.split(".").map((p) => Buffer.from(p, "base64url"));
  const d = createDecipheriv("aes-256-gcm", keyOf(secret), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString("utf8");
}
