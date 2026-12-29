import { describe, expect, it } from "vitest";
import { bestQuotes, companyRows, companyStats, contactCellEdit, contactRows, fetchAll, opensPanelOnKey, type ContactRow } from "@/lib/rows";

describe("companyRows", () => {
  const cc = [
    { company_id: "a", status: "READY_TO_SEND", status_detail: "2 of 2", priority_score: 3, companies: { domain: "a.io", name: "O'Brien AI" } },
    { company_id: "b", status: "SCRAPE_FAILED", status_detail: "no pricing page", priority_score: 0, companies: { domain: "b.io", name: "B" } },
    { company_id: "c", status: "READY_TO_SEND", status_detail: null, priority_score: 1, companies: { domain: "c.io", name: "C" } },
  ];
  const dx = [
    { company_id: "a", tier: "B", pain_id: 1, score: 2, timing_score: 3, lead_persona: "ENGINEERING" },
    { company_id: "c", tier: "A", pain_id: null, score: 4, timing_score: 0, lead_persona: "FOUNDER_CEO" },
  ];
  const rows = companyRows(cc, dx, [{ pain_id: 1, name: "Alert noise" }], { a: 2 });
  it("joins the diagnosis, the pain name and the contact count", () => {
    expect(rows.find((r) => r.domain === "a.io")).toMatchObject({ name: "O'Brien AI", tier: "B", pain: "Alert noise", score: 2, contacts: 2 });
  });
  it("keeps companies with no diagnosis, with empty fields and 0 contacts", () => {
    expect(rows.find((r) => r.domain === "b.io")).toMatchObject({ tier: null, pain: null, contacts: 0 });
  });
  it("names a Tier C or pain-less diagnosis as a fork email", () => {
    expect(rows.find((r) => r.domain === "c.io")?.pain).toBe("Fork email (no pain asserted)");
  });
  it("orders by tier, then timing, then domain; undiagnosed last", () => {
    expect(rows.map((r) => r.domain)).toEqual(["c.io", "a.io", "b.io"]);
  });
});

describe("contactRows", () => {
  it("flattens the three company drafts of a contact into columns", () => {
    const rows = contactRows([{
      contact_id: "k1", full_name: "Ana Old", title: "CTO", persona: "ENGINEERING", email: "ana@a.io", email_status: "valid",
      linkedin_url: null, company_id: "a", companies: { domain: "a.io", name: "A" },
      drafts: [
        { draft_id: "dr1", step: 2, channel: "email", subject: null, body: "Two", qa_passed: true, human_edited: false, suggested_at: null },
        { draft_id: "dr2", step: 1, channel: "email", subject: "Hi", body: "One", qa_passed: false, human_edited: false, suggested_at: null },
      ],
    }]);
    expect(rows[0]).toMatchObject({ name: "Ana Old", domain: "a.io", subject1: "Hi", body1: "One", body2: "Two", body3: null, qaOk: false });
  });
  it("uses only email drafts, so a LinkedIn message never fills an email column", () => {
    const rows = contactRows([{
      contact_id: "k2", full_name: "Bo", title: null, persona: null, email: "bo@a.io", email_status: "valid",
      linkedin_url: null, company_id: "a", companies: { domain: "a.io", name: "A" },
      drafts: [
        { draft_id: "dr3", step: 1, channel: "linkedin_dm", subject: null, body: "dm one", qa_passed: false, human_edited: false, suggested_at: null },
        { draft_id: "dr4", step: 1, channel: "email", subject: "Hi", body: "Email one", qa_passed: true, human_edited: false, suggested_at: null },
      ],
    }]);
    expect(rows[0]).toMatchObject({ body1: "Email one", qaOk: true });
  });
});

describe("companyStats", () => {
  it("counts QA warnings and engine suggestions", () => {
    const s = companyStats([
      { company_id: "a", contact_id: null, channel: "email", qa_passed: false, suggested_at: "2026-10-01T00:00:00Z" },
      { company_id: "a", contact_id: "k1", channel: "email", qa_passed: true, suggested_at: null },
      { company_id: "a", contact_id: "k2", channel: "email", qa_passed: null, suggested_at: null },
    ]);
    expect(s.a).toEqual({ warnings: 1, suggestions: 1 });
  });
  it("leaves a contact's own copy to that contact's row", () => {
    const s = companyStats([
      { company_id: "a", contact_id: "k9", channel: "email", qa_passed: false, suggested_at: "2026-10-01T00:00:00Z" },
    ]);
    expect(s.a ?? { warnings: 0, suggestions: 0 }).toEqual({ warnings: 0, suggestions: 0 });
  });
  it("gives zeros to a company without drafts", () => {
    const [row] = companyRows([{ company_id: "z", status: "NEW", status_detail: null, priority_score: 0, companies: { domain: "z.io", name: "Z" } }], [], [], {}, {});
    expect(row).toMatchObject({ warnings: 0, suggestions: 0 });
  });
});

describe("contactRows flags for the presets", () => {
  it("marks edited and suggestion waiting contacts", () => {
    const [row] = contactRows([{
      contact_id: "k1", full_name: "Ana", title: null, persona: null, email: "a@a.io", email_status: "valid", linkedin_url: null,
      company_id: "a", companies: { domain: "a.io", name: "A" },
      drafts: [
        { draft_id: "dr5", step: 1, channel: "email", subject: "Hi", body: "One", qa_passed: true, human_edited: true, suggested_at: null },
        { draft_id: "dr6", step: 2, channel: "email", subject: null, body: "Two", qa_passed: true, human_edited: false, suggested_at: "2026-10-01T00:00:00Z" },
      ],
    }]);
    expect(row).toMatchObject({ edited: true, suggestion: true });
  });
});

describe("fetchAll", () => {
  it("keeps asking for pages until a short page, so no row is silently cut off", async () => {
    const data = ["a", "b", "c", "d", "e"];
    const asked: string[] = [];
    const rows = await fetchAll(async (from, to) => { asked.push(`${from}-${to}`); return { data: data.slice(from, to + 1), error: null }; }, 2);
    expect(rows).toEqual(data);
    // after a full first page, the next pages are asked for together (one wave), not one after another
    expect(asked).toEqual(["0-1", "2-3", "4-5", "6-7", "8-9"]);
  });
  it("keeps every row in order when the rows end exactly on a page", async () => {
    const data = Array.from({ length: 12 }, (_, i) => i);
    const rows = await fetchAll(async (from, to) => ({ data: data.slice(from, to + 1), error: null }), 2);
    expect(rows).toEqual(data);
  });
  it("one page is one request", async () => {
    let n = 0;
    await fetchAll(async () => { n++; return { data: ["a"], error: null }; }, 2);
    expect(n).toBe(1);
  });
  it("fails loudly on an error, not with an empty table", async () => {
    await expect(fetchAll(async () => ({ data: null, error: { message: "permission denied" } }))).rejects.toThrow("permission denied");
  });
});

describe("contactCellEdit", () => {
  const row = { draftId1: "d1", draftId2: "d2", draftId3: null, subject1: "Hi", body1: "One", subject2: null, body2: "Two", subject3: null, body3: null } as unknown as ContactRow;
  it("turns a double-click edit into a save for that contact's email, with the text it started from", () => {
    expect(contactCellEdit(row, "subject1", "New subject", "Hi")).toEqual({ draftId: "d1", subject: "New subject", body: "One", base: { subject: "Hi", body: "One" } });
    expect(contactCellEdit(row, "body2", "Two, edited", "Two")).toEqual({ draftId: "d2", subject: null, body: "Two, edited", base: { subject: null, body: "Two" } });
  });
  it("refuses a column that is not an email cell, and an email that does not exist", () => {
    expect(contactCellEdit(row, "name", "x", "")).toBeNull();
    expect(contactCellEdit(row, "body3", "x", "")).toBeNull();
  });
});

describe("opensPanelOnKey", () => {
  it("Enter on a read-only cell opens the row", () => expect(opensPanelOnKey("Enter", false)).toBe(true));
  it("Enter on an editable cell starts editing instead", () => expect(opensPanelOnKey("Enter", true)).toBe(false));
  it("other keys do nothing", () => expect(opensPanelOnKey("ArrowDown", false)).toBe(false));
});

describe("bestQuotes", () => {
  const dx = [{ company_id: "a", pain_id: 1 }, { company_id: "b", pain_id: 2 }, { company_id: "c", pain_id: null }];
  const ev = (company_id: string, pain_id: number, weight: string, quote: string) => ({ company_id, pain_id, weight, quote });

  it("a strong quote for the diagnosed pain wins, whichever comes first", () => {
    expect(bestQuotes([ev("a", 1, "weak", "weak"), ev("a", 1, "strong", "strong"), ev("a", 1, "strong", "later")], dx)).toEqual({ a: "strong" });
  });
  it("a weak quote stands in when there is no strong one", () => {
    expect(bestQuotes([ev("b", 2, "weak", "only one")], dx)).toEqual({ b: "only one" });
  });
  it("evidence for another pain, a Tier C company or an undiagnosed one is never quoted", () => {
    expect(bestQuotes([ev("a", 9, "strong", "other pain"), ev("c", 1, "strong", "tier c"), ev("z", 1, "strong", "no diagnosis")], dx)).toEqual({});
  });
});
