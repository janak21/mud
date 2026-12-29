import { describe, expect, it } from "vitest";
import { evidenceItems, pageOf, panelDrafts, personaLabel, quoteLines, safeUrl, sentences, statusLabel, type RawDraft } from "@/lib/panel";

describe("a quote as it is read", () => {
  it("keeps every word of a scraped table, on its own line", () => {
    expect(quoteLines("Standard\n$12/seat\n  i\n\nbilled once a year.")).toEqual(["Standard", "$12/seat", "i", "billed once a year."]);
  });
  it("leaves a plain sentence whole", () => {
    expect(quoteLines("Significant discounts at scale")).toEqual(["Significant discounts at scale"]);
  });
  it("names the page, not just the site", () => {
    expect(pageOf("https://www.example.com/pricing/")).toBe("example.com/pricing");
    expect(pageOf("https://www.linkedin.com/jobs/view/1234567890/?ref=x")).toBe("linkedin.com/jobs/view/1234567890");
    expect(pageOf("https://example.com")).toBe("example.com");
    expect(pageOf("not a link")).toBe("not a link");
  });
});

const raw = (over: Partial<RawDraft>): RawDraft => ({
  draft_id: "d1", contact_id: null, step: 1, channel: "email", subject: "Hi", body: "Body", proof_id: null, human_edited: false,
 qa_errors: [], suggested_subject: null, suggested_body: null, suggested_proof_id: null, ...over,
});

describe("panelDrafts", () => {
  it("orders by step, puts the history newest first, and shows a suggestion only when there is one", () => {
    const out = panelDrafts([raw({ draft_id: "d2", step: 2, subject: null }), raw({ suggested_body: "New", suggested_subject: "S", suggested_proof_id: "p" })], [
      { draft_id: "d1", subject: "Hi", body: "Old", kind: "engine", author: "engine", created_at: "2026-10-01T10:00:00Z" },
      { draft_id: "d1", subject: "Hi", body: "Body", kind: "human", author: "ed@x.io", created_at: "2026-10-02T09:30:00Z" },
    ]);
    expect(out.map((d) => d.draftId)).toEqual(["d1", "d2"]);
    expect(out[0].suggestion).toEqual({ subject: "S", body: "New", proofId: "p" });
    expect(out[1].suggestion).toBeNull();
    expect(out[0].history.map((h) => [h.kind, h.at])).toEqual([["human", "2026-10-02 09:30 UTC"], ["engine", "2026-10-01 10:00 UTC"]]);
  });
});

describe("evidenceItems", () => {
  it("names pain and signal, marks what the score counted, and lists counted, then strong, first", () => {
    const out = evidenceItems([
      { evidence_id: "e1", pain_id: 2, signal_id: "p2_s1", weight: "weak", quote: "q1", url: "https://a.io", validated: true, validation_note: null },
      { evidence_id: "e2", pain_id: 1, signal_id: "p1_s1", weight: "strong", quote: "q2", url: "https://b.io", validated: true, validation_note: null },
      { evidence_id: "e3", pain_id: 1, signal_id: "p1_s2", weight: "strong", quote: "q3", url: "javascript:alert(1)", validated: false, validation_note: "not found" },
    ], ["e1"], new Map([[1, "Alert noise"], [2, "Silent outages"]]), new Map([["p1_s1", "Many monitors"]]));
    expect(out.map((e) => [e.id, e.counted])).toEqual([["e1", true], ["e2", false], ["e3", false]]);
    expect(out[1]).toMatchObject({ pain: "Alert noise", signal: "Many monitors" });
    expect(out[2]).toMatchObject({ signal: "p1_s2", url: null, validated: false, note: "not found" });
  });
});

describe("safeUrl", () => {
  it("keeps only web links", () => {
    expect(safeUrl("https://x.io/p")).toBe("https://x.io/p");
    expect(safeUrl("http://x.io")).toBe("http://x.io");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl(null)).toBeNull();
  });
});

describe("labels", () => {
  it("writes statuses and personas as plain words", () => {
    expect(statusLabel("READY_TO_SEND")).toBe("Ready to send");
    expect(statusLabel("SOMETHING_NEW")).toBe("SOMETHING_NEW");
    expect(personaLabel("FOUNDER_CEO")).toBe("Founder / CEO");
    expect(personaLabel("ENGINEERING")).toBe("Engineering");
    expect(personaLabel(null)).toBe("None");
  });
  it("splits a rationale into sentences without breaking names like Umbra.io", () => {
    expect(sentences("Acme adds monitors. Every monitor pages someone. Umbra.io posts updates.")).toEqual(
      ["Acme adds monitors.", "Every monitor pages someone.", "Umbra.io posts updates."]);
    expect(sentences(null)).toEqual([]);
  });
});
