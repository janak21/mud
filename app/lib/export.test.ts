import { describe, expect, it } from "vitest";
import {
  fullCsv, htmlBody, INSTANTLY_HEADERS, instantlyCsv, linkedinKey, planExport, splitName,
  type ExportCandidate, type ExportRow, type Touch,
} from "@/lib/export";
import type { Qa } from "@/lib/drafts";

const NOW = new Date("2026-10-10T12:00:00Z");
const draft = (step: number, over: Record<string, unknown> = {}) => ({
  draftId: `d${step}`, step, subject: step === 1 ? "Hi" : null, body: `Email ${step}.`, proofId: null, ...over,
});
const cand = (over: Partial<ExportCandidate>): ExportCandidate => ({
  contactId: "k1", companyId: "c1", name: "Ana Maria Old", title: "CTO", persona: "ENGINEERING", email: "ana@acme.io", emailStatus: "valid",
  linkedin: "https://www.linkedin.com/in/ana-old/", removed: false, pushedTo: [], company: "Acme", domain: "acme.io",
  companyStatus: "READY_TO_SEND", tier: "A", pain: "Alert noise", points: 4, leadPersona: "ENGINEERING", evidenceLinks: ["https://acme.io/pricing"],
  drafts: [draft(1), draft(2), draft(3)], ...over,
});
const qa: Qa = (d) => {
  const errors = d.body.includes("Soylent") ? ["banned customer 'Soylent'"] : d.body.includes("love") ? ["banned word 'love'"] : [];
  return { errors, words: 2, blocking: errors.filter((e) => e.startsWith("banned customer")) };
};

describe("planExport", () => {
  it("exports a verified, ready contact with all three emails and its style warnings", () => {
    const p = planExport([cand({ drafts: [draft(1), draft(2, { body: "I love it." }), draft(3)] })], [], qa, 45, NOW);
    expect(p.leftOut).toEqual([]);
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0]).toMatchObject({ email: "ana@acme.io", subject1: "Hi", body1: "Email 1.", body2: "I love it.", body3: "Email 3.",
      qaWarnings: ["Email 2: banned word 'love'"], draftIds: ["d1", "d2", "d3"] });
  });
  it("counts contacts without emails and already sent to this sequencer, without listing them", () => {
    const p = planExport([cand({ drafts: [] }), cand({ contactId: "k2", pushedTo: ["instantly"] })], [], qa, 45, NOW);
    expect(p).toMatchObject({ rows: [], leftOut: [], noEmails: 1, alreadyExported: 1 });
  });
  it("for OutFlo: needs a LinkedIn URL, not a verified email or clean copy, and skips only people already sent to OutFlo", () => {
    const p = planExport([
      cand({ contactId: "a", emailStatus: "risky", pushedTo: ["instantly"], drafts: [draft(1, { body: "Like Soylent." })] }),
      cand({ contactId: "b", name: "B", linkedin: null }),
      cand({ contactId: "c", pushedTo: ["outflo"] }),
      cand({ contactId: "d", email: null, emailStatus: null, drafts: [] }),
    ], [], qa, 45, NOW, "outflo");
    expect(p.rows.map((r) => r.contactId)).toEqual(["a", "d"]);
    expect(p.leftOut.map((x) => [x.contactId, x.reason])).toEqual([["b", "no LinkedIn URL"]]);
    expect(p).toMatchObject({ alreadyExported: 1, noEmails: 0 });
    expect(p.rows[1].email).toBe("");
  });
  it("leaves out, with a reason: removed, unverified email, company not ready, and a blocking QA error", () => {
    const p = planExport([
      cand({ contactId: "a", name: "A", removed: true }),
      cand({ contactId: "b", name: "B", emailStatus: "risky" }),
      cand({ contactId: "c", name: "C", companyStatus: "EXCLUDED" }),
      cand({ contactId: "d", name: "D", drafts: [draft(1, { body: "Like Soylent." })] }),
    ], [], qa, 45, NOW);
    expect(p.rows).toEqual([]);
    expect(p.leftOut.map((x) => [x.contactId, x.reason])).toEqual([
      ["a", "removed"], ["b", "email not verified (risky)"], ["c", "company is EXCLUDED"], ["d", "email 1 blocks export: banned customer 'Soylent'"],
    ]);
  });
  it("leaves out a person touched inside the cooldown by email, and keeps one touched before it", () => {
    const touches: Touch[] = [
      { email: "ANA@acme.io", linkedin: null, campaign: "Pat - Spring list", at: "2026-10-01T09:00:00Z" },
      { email: "bo@acme.io", linkedin: null, campaign: "Old", at: "2026-07-01T09:00:00Z" },
    ];
    const p = planExport([cand({}), cand({ contactId: "k2", name: "Bo", email: "bo@acme.io", linkedin: null })], touches, qa, 45, NOW);
    expect(p.leftOut).toEqual([{ contactId: "k1", name: "Ana Maria Old", company: "Acme", reason: "contacted on 2026-10-01 in Pat - Spring list (45-day cooldown)" }]);
    expect(p.rows.map((r) => r.contactId)).toEqual(["k2"]);
  });
  it("matches a LinkedIn URL in another form", () => {
    const p = planExport([cand({ email: "new@acme.io" })], [{ email: null, linkedin: "http://linkedin.com/in/Ana-Old?trk=x", campaign: "LinkedIn run", at: "2026-10-05T00:00:00Z" }], qa, 45, NOW);
    expect(p.leftOut[0]?.reason).toBe("contacted on 2026-10-05 in LinkedIn run (45-day cooldown)");
  });
});

describe("helpers", () => {
  it("linkedinKey ignores scheme, www, case, query and trailing slash", () => {
    expect(linkedinKey("https://www.linkedin.com/in/Ana-Old/")).toBe("linkedin.com/in/ana-old");
    expect(linkedinKey("linkedin.com/in/ana-old?x=1")).toBe("linkedin.com/in/ana-old");
    expect(linkedinKey(null)).toBeNull();
    // country subdomains are the same profile as www (the history stores www)
    expect(linkedinKey("https://ke.linkedin.com/in/Ana-Old/")).toBe("linkedin.com/in/ana-old");
    expect(linkedinKey("http://tr.linkedin.com/in/ana-old#top")).toBe("linkedin.com/in/ana-old");
  });
  it("splitName keeps everything after the first word as the last name", () => {
    expect(splitName("Ana Maria Old")).toEqual({ first: "Ana", last: "Maria Old" });
    expect(splitName("  Cher ")).toEqual({ first: "Cher", last: "" });
  });
  it("escapes HTML and writes <br> for line breaks", () => {
    expect(htmlBody("Rates < $1 & up.\nNext line.")).toBe("Rates &lt; $1 &amp; up.<br>Next line.");
    expect(htmlBody(null)).toBe("");
  });
});

const row = (over: Partial<ExportRow> = {}): ExportRow => ({
  contactId: "k1", company: "Acme", domain: "acme.io", tier: "A", pain: "Alert noise", points: 4, leadPersona: "ENGINEERING",
  name: "Ana Old", title: "CTO", persona: "ENGINEERING", email: "ana@acme.io", linkedin: "https://www.linkedin.com/in/ana-old/",
  subject1: "Hi", body1: "Line one.\nLine \"two\".", subject2: null, body2: "Two.", subject3: null, body3: "Three.",
  qaWarnings: [], evidenceLinks: ["https://acme.io/pricing"], draftIds: ["d1"], ...over,
});

describe("CSV files", () => {
  it("Instantly CSV: exact headers, quoted fields, CRLF, no byte order mark, <br> bodies", () => {
    const out = instantlyCsv([row()]);
    const [head, line] = out.split("\r\n");
    expect(out.charCodeAt(0)).not.toBe(0xfeff);
    expect(head).toBe(INSTANTLY_HEADERS.map((h) => `"${h}"`).join(","));
    expect(INSTANTLY_HEADERS).toEqual(["email", "first_name", "last_name", "company_name", "job_title", "website", "linkedin",
      "subject_1", "body_1", "subject_2", "body_2", "subject_3", "body_3"]);
    expect(line).toBe('"ana@acme.io","Ana","Old","Acme","CTO","https://acme.io","https://www.linkedin.com/in/ana-old/","Hi","Line one.<br>Line ""two"".","","Two.","","Three."');
  });
  it("guards a formula: a leading ' in name fields, a leading space in emails", () => {
    const line = instantlyCsv([row({ name: "=HYPERLINK(1) X", title: "@cmd", body1: "-5% off" })]).split("\r\n")[1];
    expect(line).toContain('"\'=HYPERLINK(1)","X"');
    expect(line).toContain('"\'@cmd"');
    expect(line).toContain('" -5% off"');
  });
  it("full CSV: byte order mark, every column, real line breaks inside quotes, guarded cells", () => {
    const out = fullCsv([row({ company: "+Acme", qaWarnings: ["Email 2: banned word 'love'"] })]);
    expect(out.charCodeAt(0)).toBe(0xfeff);
    expect(out).toContain('"Line one.\nLine ""two""."');
    expect(out).toContain('"\'+Acme"');
    expect(out).toContain('"Email 2: banned word \'love\'"');
    expect(out.split("\r\n")[0]).toContain('"evidence_links"');
  });
});
