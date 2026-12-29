import { describe, expect, it } from "vitest";
import type { CrmCompanyRow, CrmPersonRow } from "@/lib/crm";
import { authorizeUrl, fillBlanks, hubspotSettings, noteHtml, planHubspot, pushHubspot, resultLine, seal, tokenCall, unseal, type Findings, type Kind, type Link, type LinkStore } from "@/lib/hubspot";
import type { Http } from "@/lib/push";

const co = (id: string, domain: string, tier: string | null = "A"): CrmCompanyRow => ({
  companyId: id, name: domain.split(".")[0], domain, country: null, campaigns: [], campaignNames: "Spring launch", campaign: "spring-launch",
  tier, pain: tier ? "Pages that wake everyone" : null, status: "READY_TO_SEND", people: 1, added: "2026-10-01",
});
const person = (id: string, companyId: string, email: string | null, more: Partial<CrmPersonRow> = {}): CrmPersonRow => ({
  contactId: id, campaign: "spring-launch", contactIds: [id], name: `Jane ${id}`, title: "CTO", persona: null, email, emailStatus: "valid",
  linkedin: `https://linkedin.com/in/${id}`, company: "Acme", companyId, domain: "acme.io", campaigns: [], campaignNames: "Spring launch", added: "2026-10-01", ...more,
});

const COMPANIES = [co("c1", "acme.io"), co("c2", "beta.io"), co("c3", "gamma.io")];
const PEOPLE = [
  person("p1", "c1", "Jane@Acme.io"), person("p2", "c1", null), person("p3", "c2", "bob@beta.io", { emailStatus: "invalid" }),
  person("p4", "c1", "jane@acme.io", { contactIds: ["p4"] }), // the same email as p1: one HubSpot contact
];

describe("planHubspot", () => {
  it("takes a company's people and every chosen person's company, once per email", () => {
    const p = planHubspot(COMPANIES, PEOPLE, { companyIds: ["c1"] });
    expect(p.companies.map((c) => c.key)).toEqual(["c1"]);
    expect(p.contacts.map((c) => c.key)).toEqual(["jane@acme.io"]);
    expect(p.leftOut).toEqual([{ contactId: "p2", name: "Jane p2", company: "Acme", reason: "no email" }]);
  });

  it("brings a chosen person's company along and leaves out an invalid email", () => {
    const p = planHubspot(COMPANIES, PEOPLE, { contactIds: ["p1", "p3"] });
    expect(p.companies.map((c) => c.key)).toEqual(["c1"]);
    expect(p.leftOut.map((l) => l.reason)).toEqual(["email check: invalid"]);
    expect(p.contacts[0]).toMatchObject({ companyKey: "c1", props: { email: "jane@acme.io", firstname: "Jane", lastname: "p1", jobtitle: "CTO" },
      mud: { mud_tier: "A", mud_pain: "Pages that wake everyone", mud_linkedin_url: "https://linkedin.com/in/p1" } });
  });

  it("fingerprints what would be sent: the same data gives the same hash, a changed tier a new one", () => {
    const a = planHubspot(COMPANIES, PEOPLE, { companyIds: ["c1"] }).companies[0];
    expect(planHubspot(COMPANIES, PEOPLE, { companyIds: ["c1"] }).companies[0].hash).toBe(a.hash);
    expect(planHubspot([co("c1", "acme.io", "B")], PEOPLE, { companyIds: ["c1"] }).companies[0].hash).not.toBe(a.hash);
  });
});

describe("fillBlanks", () => {
  it("sends standard fields only where HubSpot has none, and Mud's fields always", () => {
    const it0 = planHubspot(COMPANIES, PEOPLE, { contactIds: ["p1"] }).contacts[0];
    expect(fillBlanks({ email: "jane@acme.io", firstname: "Janet", jobtitle: " ", lastname: null }, it0)).toEqual({
      lastname: "p1", jobtitle: "CTO", company: "Acme", ...it0.mud,
    });
  });
});

// A HubSpot that keeps records in memory and answers the calls the push makes.
function fakeHubspot(opts: { refuse?: string[]; associationFails?: boolean } = {}) {
  const records: Record<"companies" | "contacts" | "notes", Map<string, Record<string, string>>> = { companies: new Map(), contacts: new Map(), notes: new Map() };
  const calls: string[] = [];
  const noteLinks: { note: string; company: string; type: number }[] = [];
  let next = 100;
  const http: Http = async (method, path, body) => {
    calls.push(path);
    if (path === "/crm/v3/objects/notes") {
      const nb = body as { properties: Record<string, string>; associations: { to: { id: string }; types: { associationTypeId: number }[] }[] };
      const id = String(next++);
      records.notes.set(id, nb.properties);
      noteLinks.push({ note: id, company: nb.associations[0].to.id, type: nb.associations[0].types[0].associationTypeId });
      return { id };
    }
    const nm = path.match(/^\/crm\/v3\/objects\/notes\/(\w+)$/);
    if (nm && method === "PATCH") {
      if (!records.notes.has(nm[1])) throw new Error("404 Object not found");
      records.notes.set(nm[1], { ...records.notes.get(nm[1]), ...(body as { properties: Record<string, string> }).properties });
      return { id: nm[1] };
    }
    const b = body as { inputs: { id?: string; properties?: Record<string, string> }[]; filterGroups?: { filters: { values: string[] }[] }[] };
    if (path.endsWith("/companies/search")) {
      const vals = b.filterGroups![0].filters[0].values;
      return { results: [...records.companies].filter(([, p]) => vals.includes(p.domain)).map(([id, p]) => ({ id, properties: { domain: p.domain } })) };
    }
    if (path === "/crm/v3/objects/companies/batch/read") return { results: b.inputs.filter((i) => records.companies.has(i.id!)).map((i) => ({ id: i.id, properties: records.companies.get(i.id!) })) };
    if (path === "/crm/v3/objects/contacts/batch/read") return { results: [...records.contacts].filter(([, p]) => b.inputs.some((i) => i.id === p.email)).map(([id, p]) => ({ id, properties: p })) };
    const m = path.match(/objects\/(companies|contacts)\/batch\/(create|update)$/);
    if (m) {
      const store = records[m[1] as "companies" | "contacts"];
      if (m[2] === "create") {
        if (b.inputs.some((i) => opts.refuse?.includes(i.properties!.name ?? i.properties!.email))) throw new Error("400 Property values were not valid");
        return { results: b.inputs.map((i) => { const id = String(next++); store.set(id, { ...i.properties }); return { id, properties: { ...i.properties } }; }) };
      }
      return { results: b.inputs.map((i) => { store.set(i.id!, { ...store.get(i.id!), ...i.properties }); return { id: i.id }; }) };
    }
    if (path.includes("/associations/")) { if (opts.associationFails) throw new Error("500 try later"); return {}; }
    throw new Error(`unexpected ${path}`);
  };
  return { http, records, calls, noteLinks };
}

function memoryLinks(): LinkStore & { all: Map<string, Link> } {
  const all = new Map<string, Link>();
  return {
    all,
    async links(kind: Kind, keys: string[]) { return new Map(keys.filter((k) => all.has(`${kind}:${k}`)).map((k) => [k, all.get(`${kind}:${k}`)!])); },
    async save(kind: Kind, rows) { for (const r of rows) all.set(`${kind}:${r.key}`, { hubspotId: r.hubspotId, hash: r.hash }); },
  };
}

describe("pushHubspot", () => {
  it("creates what HubSpot lacks, links each person to their company, then sends nothing when nothing changed", async () => {
    const hs = fakeHubspot(), links = memoryLinks(), plan = planHubspot(COMPANIES, PEOPLE, { companyIds: ["c1"] });
    const r = await pushHubspot(hs.http, links, plan);
    expect(r).toEqual({ company: { created: 1, updated: 0, unchanged: 0 }, contact: { created: 1, updated: 0, unchanged: 0 },
      note: { created: 0, updated: 0, unchanged: 0 }, failed: [] });
    expect([...hs.records.companies.values()][0]).toMatchObject({ name: "acme", domain: "acme.io", mud_company_id: "c1", mud_tier: "A" });
    expect(hs.calls).toContain("/crm/v4/associations/contact/company/batch/associate/default");

    hs.calls.length = 0;
    const again = await pushHubspot(hs.http, links, plan);
    expect(again.company.unchanged + again.contact.unchanged).toBe(2);
    expect(hs.calls).toEqual([]); // the same data is never sent twice
  });

  it("adopts a company HubSpot already has under the domain, filling only its empty fields", async () => {
    const hs = fakeHubspot(), links = memoryLinks();
    hs.records.companies.set("77", { name: "ACME Inc (our name)", domain: "acme.io" });
    const r = await pushHubspot(hs.http, links, planHubspot(COMPANIES, [], { companyIds: ["c1"] }));
    expect(r.company).toEqual({ created: 0, updated: 1, unchanged: 0 });
    expect(hs.records.companies.get("77")).toMatchObject({ name: "ACME Inc (our name)", mud_company_id: "c1", mud_tier: "A" });
    expect(links.all.get("company:c1")?.hubspotId).toBe("77");
  });

  it("updates, never re-creates, a record whose data changed since the last push", async () => {
    const hs = fakeHubspot(), links = memoryLinks();
    await pushHubspot(hs.http, links, planHubspot(COMPANIES, PEOPLE, { contactIds: ["p1"] }));
    const r = await pushHubspot(hs.http, links, planHubspot([co("c1", "acme.io", "B")], PEOPLE, { contactIds: ["p1"] }));
    expect(r.company).toEqual({ created: 0, updated: 1, unchanged: 0 });
    expect(r.contact).toEqual({ created: 0, updated: 1, unchanged: 0 }); // the person carries the company's tier
    expect(hs.records.companies.size).toBe(1);
    expect([...hs.records.contacts.values()][0].mud_tier).toBe("B");
  });

  it("tries a refused batch one by one, so one bad record does not sink the rest, and the bad one goes again next time", async () => {
    const hs = fakeHubspot({ refuse: ["beta"] }), links = memoryLinks();
    const r = await pushHubspot(hs.http, links, planHubspot(COMPANIES, [], { companyIds: ["c1", "c2", "c3"] }));
    expect(r.company.created).toBe(2);
    expect(r.failed).toEqual(["beta: 400 Property values were not valid"]);
    expect(links.all.has("company:c2")).toBe(false);
  });

  it("keeps a person it could not link to their company due for the next push", async () => {
    const hs = fakeHubspot({ associationFails: true }), links = memoryLinks();
    const r = await pushHubspot(hs.http, links, planHubspot(COMPANIES, PEOPLE, { contactIds: ["p1"] }));
    expect(r.failed[0]).toMatch(/^Jane p1: saved, but not linked to their company/);
    expect(links.all.get("contact:jane@acme.io")?.hash).toBe("");
  });
});

const FINDINGS: Findings = {
  score: 4, rationale: "Acme runs three monitoring tools & keeps adding alerts.", unmatched: null,
  signals: [
    { pain: "Alert noise", signal: "Many monitoring tools", weight: "strong", quote: "We page 12 people / alert", url: "https://acme.example/pricing", scored: true },
    { pain: "Alert noise", signal: "New alerts often", weight: "strong", quote: "New: <script>x</script>", url: "https://acme.example/blog", scored: true },
    { pain: "Handover gaps", signal: "Shifts", weight: "weak", quote: "Ask in chat", url: "javascript:alert(1)", scored: false },
  ],
};

describe("Mud score, signals and note", () => {
  it("puts the score and signal count on the company and its people, and plans one note per company with findings", () => {
    const p = planHubspot(COMPANIES, PEOPLE, { companyIds: ["c1", "c2"] }, new Map([["c1", FINDINGS]]));
    expect(p.companies.find((c) => c.key === "c1")!.mud).toMatchObject({ mud_score: "4", mud_signals: "3" });
    expect(p.companies.find((c) => c.key === "c2")!.mud).toMatchObject({ mud_score: "", mud_signals: "" });
    expect(p.contacts[0].mud).toMatchObject({ mud_score: "4", mud_signals: "3" });
    expect(p.notes.map((n) => n.key)).toEqual(["c1"]);
  });

  it("writes the diagnosis, why, then the other signals; escapes scraped text and links only http(s) sources", () => {
    const html = noteHtml(co("c1", "acme.io"), FINDINGS);
    expect(html).toContain("<strong>Mud diagnosis · Tier A · Pages that wake everyone · 4 points</strong>");
    expect(html).toContain("three monitoring tools &amp; keeps");
    expect(html.indexOf("Why this pain (2)")).toBeLessThan(html.indexOf("Other signals found (1)"));
    expect(html).toContain('“We page 12 people / alert” <a href="https://acme.example/pricing">source</a>');
    expect(html).toContain("&lt;script&gt;x&lt;/script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("javascript:");
  });

  it("writes the note once on the company's timeline, skips it when unchanged, updates it in place, and writes it again if deleted", async () => {
    const hs = fakeHubspot(), links = memoryLinks(), plan = (f: Findings) => planHubspot(COMPANIES, [], { companyIds: ["c1"] }, new Map([["c1", f]]));
    const first = await pushHubspot(hs.http, links, plan(FINDINGS));
    expect(first.note).toEqual({ created: 1, updated: 0, unchanged: 0 });
    const [company] = hs.records.companies.keys();
    expect(hs.noteLinks).toEqual([{ note: links.all.get("note:c1")!.hubspotId, company, type: 190 }]);

    hs.calls.length = 0;
    expect((await pushHubspot(hs.http, links, plan(FINDINGS))).note.unchanged).toBe(1);
    expect(hs.calls).toEqual([]);

    const changedFindings = { ...FINDINGS, score: 5 };
    expect((await pushHubspot(hs.http, links, plan(changedFindings))).note).toEqual({ created: 0, updated: 1, unchanged: 0 });
    expect(hs.records.notes.size).toBe(1);
    expect([...hs.records.notes.values()][0].hs_note_body).toContain("5 points");

    hs.records.notes.clear(); // someone deleted it in HubSpot
    expect((await pushHubspot(hs.http, links, plan({ ...FINDINGS, score: 6 }))).note).toEqual({ created: 1, updated: 0, unchanged: 0 });
    expect(hs.records.notes.size).toBe(1);
  });
});

describe("resultLine", () => {
  const r = (cc: number, cu: number, pc: number, pu: number, nc = 0) =>
    ({ company: { created: cc, updated: cu, unchanged: 0 }, contact: { created: pc, updated: pu, unchanged: 0 }, note: { created: nc, updated: 0, unchanged: 0 }, failed: [] });
  it("names companies and people apart, so the count is not a mystery", () => {
    expect(resultLine(r(4, 0, 7, 0))).toBe("Created 4 companies and 7 people in HubSpot.");
    expect(resultLine(r(0, 1, 1, 2))).toBe("Created 1 person; updated 1 company and 2 people in HubSpot.");
    expect(resultLine(r(0, 0, 0, 0))).toBe("");
    expect(resultLine(r(4, 0, 0, 0, 4))).toBe("Created 4 companies in HubSpot. Wrote 4 Mud notes on company timelines.");
  });
});

describe("OAuth pieces", () => {
  const s = { clientId: "id", clientSecret: "secret", redirectUri: "https://mud.example/integrations/hubspot/callback", tokenKey: "k" };

  it("needs all four settings", () => {
    expect(hubspotSettings({ HUBSPOT_CLIENT_ID: "id", HUBSPOT_CLIENT_SECRET: "x", HUBSPOT_REDIRECT_URI: "https://a" })).toBeNull();
    expect(hubspotSettings({ HUBSPOT_CLIENT_ID: "id", HUBSPOT_CLIENT_SECRET: "x", HUBSPOT_REDIRECT_URI: "https://a", HUBSPOT_TOKEN_KEY: "k" })).not.toBeNull();
  });

  it("asks for the CRM scopes and carries the state", () => {
    const u = new URL(authorizeUrl(s, "abc"));
    expect(u.origin + u.pathname).toBe("https://app.hubspot.com/oauth/authorize");
    expect(u.searchParams.get("state")).toBe("abc");
    expect(u.searchParams.get("scope")).toContain("crm.objects.companies.write");
  });

  it("seals the refresh token so only the same key opens it", () => {
    const sealed = seal("refresh-123", "key one");
    expect(sealed).not.toContain("refresh-123");
    expect(unseal(sealed, "key one")).toBe("refresh-123");
    expect(() => unseal(sealed, "key two")).toThrow();
  });

  it("says plainly when HubSpot no longer accepts the connection", async () => {
    const f = (async () => new Response(JSON.stringify({ error: "invalid_grant", status: "BAD_REFRESH_TOKEN" }), { status: 400 })) as typeof fetch;
    await expect(tokenCall(s, { refresh_token: "r" }, f)).rejects.toThrow(/reconnects HubSpot on the Integrations page/);
  });
});
