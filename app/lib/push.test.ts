import { describe, expect, it } from "vitest";
import type { Qa } from "@/lib/drafts";
import type { ExportCandidate, ExportRow, ExportStore, PushResult } from "@/lib/export";
import { checkSequencerKey, fitSteps, instantlyCampaign, instantlyLead, makeHttp, outfloLead, previewPush, push, type Http } from "@/lib/push";

const NOW = new Date("2026-10-12T12:00:00Z");
const qa: Qa = () => ({ errors: [], words: 2, blocking: [] });
const me = { userId: "u1", email: "ed@x.io", name: null, role: "editor" as const, mustChangePassword: false };
const draft = (step: number) => ({ draftId: `d${step}`, step, subject: step === 1 ? "Alerts at acme" : null, body: `Email ${step}.\nLine two & more.`, proofId: null });
const cand = (over: Partial<ExportCandidate>): ExportCandidate => ({
  contactId: "k1", companyId: "c1", name: "Ana Maria Old", title: "CTO", persona: null, email: "ana@acme.io", emailStatus: "valid",
  linkedin: "https://www.linkedin.com/in/ana-old/", removed: false, pushedTo: [], company: "Acme", domain: "acme.io",
  companyStatus: "READY_TO_SEND", tier: "A", pain: null, points: 4, leadPersona: null, evidenceLinks: [], drafts: [draft(1), draft(2), draft(3)], ...over,
});
const row = (over: Partial<ExportRow>): ExportRow => ({
  contactId: "k1", company: "Acme", domain: "acme.io", tier: null, pain: null, points: null, leadPersona: null, name: "Ana Old", title: "CTO",
  persona: null, email: "ana@acme.io", linkedin: "https://www.linkedin.com/in/ana-old/", subject1: "Hi", body1: "One.", subject2: null, body2: "Two.",
  subject3: null, body3: null, qaWarnings: [], evidenceLinks: [], draftIds: [], ...over,
});

function fakeStore(cands: ExportCandidate[]) {
  const saved: { batch: Parameters<ExportStore["saveBatch"]>[0]; rows: ExportRow[] }[] = [];
  const finished: { target: { id: string | null; name: string }; results: PushResult[] }[] = [];
  const store: ExportStore = {
    async candidates() { return cands; },
    async touches() { return []; },
    async cooldownDays() { return 45; },
    async saveBatch(batch, rows) { saved.push({ batch, rows }); return { batchId: "b1" }; },
    async finishBatch(_id, target, results) { finished.push({ target, results }); },
  };
  return { store, saved, finished };
}

// A sequencer that answers from a script and records every call.
function fakeHttp(answer: (method: string, path: string, body: unknown) => unknown) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const http: Http = async (method, path, body) => { calls.push({ method, path, body }); const a = answer(method, path, body); if (a instanceof Error) throw a; return a; };
  return { http, calls };
}

describe("fitSteps", () => {
  it("makes as many steps as the longest sequence and leaves out a contact missing one", () => {
    const f = fitSteps([row({}), row({ contactId: "k2", name: "Bo", body2: null })], "instantly");
    expect(f.steps).toBe(2);
    expect(f.rows.map((r) => r.contactId)).toEqual(["k1"]);
    expect(f.leftOut).toEqual([{ contactId: "k2", name: "Bo", company: "Acme", reason: "no Email 2" }]);
  });
  it("leaves OutFlo rows alone", () => {
    expect(fitSteps([row({ body1: null })], "outflo")).toMatchObject({ steps: 0, leftOut: [] });
  });
});

describe("payloads", () => {
  it("Instantly campaign: a draft (no sending accounts), one step per email, blank subject when no contact has one", () => {
    const c = instantlyCampaign("Mud spring-launch", [row({})], 2);
    expect(c).not.toHaveProperty("email_list");
    expect(c.sequences[0].steps.map((s) => s.variants[0])).toEqual([{ subject: "{{subject_1}}", body: "{{body_1}}" }, { subject: "", body: "{{body_2}}" }]);
    expect(c.campaign_schedule.schedules[0].timezone).toBe("America/Detroit");
  });
  it("Instantly lead: names split, bodies as HTML, only the campaign's steps", () => {
    expect(instantlyLead(row({ name: "Ana Maria Old", body1: "A & b.\nC." }), 1)).toEqual({
      email: "ana@acme.io", first_name: "Ana", last_name: "Maria Old", company_name: "Acme", job_title: "CTO", website: "acme.io",
      custom_variables: { mud_contact_id: "k1", subject_1: "Hi", body_1: "A &amp; b.<br>C." },
    });
  });
  it("OutFlo lead: the person's facts only, no empty fields", () => {
    expect(outfloLead(row({ title: null, email: "" }))).toEqual({ linkedinUrl: "https://www.linkedin.com/in/ana-old/", firstName: "Ana", lastName: "Old", company: "Acme" });
  });
});

describe("makeHttp", () => {
  const res = (status: number, body: unknown) => new Response(body === undefined ? "" : JSON.stringify(body), { status });
  it("waits and retries on 429, then returns the JSON", async () => {
    const answers = [res(429, {}), res(200, { id: "x" })];
    const waits: number[] = [];
    const http = makeHttp("https://api.x", { a: "b" }, (async () => answers.shift()!) as typeof fetch, async (ms) => { waits.push(ms); });
    expect(await http("GET", "/y")).toEqual({ id: "x" });
    expect(waits).toEqual([2000]);
  });
  it("throws with the sequencer's own message", async () => {
    const http = makeHttp("https://api.x", {}, (async () => res(400, { message: "timezone is not valid" })) as typeof fetch);
    await expect(http("POST", "/y", {})).rejects.toThrow("400 timezone is not valid");
  });
});

describe("push", () => {
  const base = { campaign: "camp", scope: { contactIds: ["k1", "k2"] }, name: "Mud camp 2026-10-12", now: NOW };

  it("previews only the chosen contacts, by contact or by company", async () => {
    const f = fakeStore([cand({}), cand({ contactId: "k2", companyId: "c2" }), cand({ contactId: "k3", companyId: "c3" })]);
    expect((await previewPush(f.store, qa, { ...base, mode: "instantly", scope: { contactIds: ["k1"], companyIds: ["c2"] } })).contactIds).toEqual(["k1", "k2"]);
  });

  it("Instantly: creates a draft, registers the variables, adds the leads and records each lead id", async () => {
    const f = fakeStore([cand({}), cand({ contactId: "k2", name: "Bo", email: "bo@acme.io" })]);
    const s = fakeHttp((_m, path) => path === "/api/v2/campaigns" ? { id: "cmp1" } : path.endsWith("/variables") ? {} : { created_leads: [{ index: 0, id: "L1" }] });
    const r = await push(f.store, qa, s.http, me, { ...base, mode: "instantly", expect: ["k2", "k1"] });
    expect(s.calls.map((c) => c.path)).toEqual(["/api/v2/campaigns", "/api/v2/campaigns/cmp1/variables", "/api/v2/leads/add"]);
    expect(s.calls.some((c) => c.path.includes("activate"))).toBe(false);
    expect(f.saved[0].batch).toMatchObject({ destination: "instantly", status: "pushing", by: "ed@x.io" });
    expect(f.finished[0].target).toEqual({ id: "cmp1", name: "Mud camp 2026-10-12" });
    expect(f.finished[0].results).toEqual([
      { contactId: "k1", remoteId: "L1", error: null },
      { contactId: "k2", remoteId: null, error: expect.stringMatching(/did not add/) },
    ]);
    expect(r.ok).toMatch(/Pushed 1 of 2/);
  });

  it("pushes nothing when the list changed since the dialog opened", async () => {
    const f = fakeStore([cand({})]);
    const s = fakeHttp(() => ({}));
    expect((await push(f.store, qa, s.http, me, { ...base, mode: "instantly", expect: ["k1", "k2"] })).error).toMatch(/changed/);
    expect(s.calls).toEqual([]);
    expect(f.saved).toEqual([]);
  });

  it("frees every contact again when the sequencer refuses the campaign", async () => {
    const f = fakeStore([cand({})]);
    const s = fakeHttp(() => new Error("401 invalid key"));
    const r = await push(f.store, qa, s.http, me, { ...base, mode: "instantly", expect: ["k1"] });
    expect(r.error).toBe("Instantly refused the new campaign: 401 invalid key");
    expect(f.finished[0]).toEqual({ target: { id: null, name: "Mud camp 2026-10-12" }, results: [{ contactId: "k1", remoteId: null, error: "401 invalid key" }] });
  });

  it("OutFlo: a draft for the chosen sender, then one call per lead; never launches", async () => {
    const f = fakeStore([cand({ emailStatus: "risky" })]);
    const s = fakeHttp((_m, path) => path === "/campaigns" ? { data: { id: "of1" } } : { data: { leadId: "ol1", message: "Lead added to campaign" } });
    const r = await push(f.store, qa, s.http, me, { ...base, mode: "outflo", expect: ["k1"], senderId: "11111111-1111-1111-1111-111111111111" });
    expect(s.calls.map((c) => [c.path, c.body])).toEqual([
      ["/campaigns", { name: "Mud camp 2026-10-12", senderAccountIds: ["11111111-1111-1111-1111-111111111111"] }],
      ["/campaign/addleadtoactivecampaign/of1", { linkedinUrl: "https://www.linkedin.com/in/ana-old/", firstName: "Ana", lastName: "Maria Old", company: "Acme", title: "CTO", email: "ana@acme.io" }],
    ]);
    expect(f.saved[0].batch.destination).toBe("outflo");
    expect(f.finished[0].results).toEqual([{ contactId: "k1", remoteId: "ol1", error: null }]);
    expect(r.ok).toMatch(/Pushed 1 contacts to OutFlo/);
  });

  it("asks for what is missing before anything else", async () => {
    const f = fakeStore([cand({})]);
    expect((await push(f.store, qa, null, me, { ...base, mode: "instantly", expect: ["k1"] })).error).toBe("No Instantly key yet. An Owner saves one on the Integrations page.");
    expect((await push(f.store, qa, fakeHttp(() => ({})).http, me, { ...base, mode: "outflo", expect: ["k1"] })).error).toMatch(/LinkedIn account/);
    expect((await push(f.store, qa, fakeHttp(() => ({})).http, me, { ...base, mode: "instantly", expect: ["k1"], name: " " })).error).toMatch(/name/);
    expect(f.saved).toEqual([]);
  });

  it("the Instantly CSV records the batch as done and returns the file, with no key needed", async () => {
    const f = fakeStore([cand({})]);
    const r = await push(f.store, qa, null, me, { ...base, mode: "instantly-csv", expect: ["k1"] });
    expect(f.saved[0].batch).toMatchObject({ destination: "instantly", status: "done" });
    expect(r.csv?.split("\r\n")[0]).toContain('"subject_1"');
  });
});

describe("checkSequencerKey", () => {
  // answers by path; a string answer is thrown as the sequencer's error
  const fake = (answers: Record<string, unknown>): Http => async (_m, path) => {
    const a = answers[path];
    if (a === undefined || typeof a === "string") throw new Error(a ?? "404 Not found");
    return a;
  };
  const SCOPES = ["campaigns.read", "campaigns.write", "leads.write", "accounts.read"];

  it("names the Instantly workspace the key belongs to", async () => {
    expect(await checkSequencerKey("instantly", fake({ "/api/v2/workspaces/current": { id: "w1", name: "Acme" } }))).toEqual({ accountId: "w1", accountName: "Acme" });
  });

  it("refuses an Instantly key Instantly does not know", async () => {
    expect(await checkSequencerKey("instantly", fake({ "/api/v2/workspaces/current": "401 Unauthorized" }))).toMatchObject({ error: expect.stringMatching(/refused this key/) });
  });

  it("takes an Instantly key that cannot read the workspace but can read campaigns", async () => {
    expect(await checkSequencerKey("instantly", fake({ "/api/v2/workspaces/current": "403 Forbidden", "/api/v2/campaigns?limit=1": { items: [] } })))
      .toEqual({ accountId: "instantly", accountName: "Instantly workspace" });
  });

  it("refuses an OutFlo key that cannot create campaigns, naming what it lacks", async () => {
    const r = await checkSequencerKey("outflo", fake({ "/ping": { data: { orgId: "o1", scopes: ["campaigns.read", "accounts.read"] } } }));
    expect(r).toEqual({ error: "This OutFlo key cannot create campaigns: it lacks campaigns.write, leads.write. Make a key with those scopes in OutFlo." });
  });

  it("names the OutFlo organization and workspace", async () => {
    const r = await checkSequencerKey("outflo", fake({ "/ping": { data: { orgId: "o1", scopes: SCOPES } },
      "/context": { data: { organization: { name: "Acme" }, current_workspace: { name: "Default" } } } }));
    expect(r).toEqual({ accountId: "o1", accountName: "Acme · Default" });
  });
});
