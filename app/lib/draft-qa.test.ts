import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { capFor, draftQa, normalizeText, proofUsable, type ProofRow, type QaContext } from "@/lib/draft-qa";
import type { VoiceRules } from "@/lib/qa";

const rules = parse(readFileSync(fileURLToPath(new URL("../../tests/voice_rules.fixture.yaml", import.meta.url)), "utf8")) as VoiceRules;
const proof = (p: Partial<ProofRow>): ProofRow => ({ proof_id: "p1", status: "approved", line: "Northwind moved on-call to Acme.", scope: [], reply_only: false, ...p });
const ctx = (over: Partial<QaContext> = {}): QaContext =>
  ({ campaign: "camp", rules, caps: { 1: 90, 2: 5 }, approved: ["p2"], proofs: { p1: proof({}), p2: proof({ proof_id: "p2", status: "per_campaign_approval" }) }, ...over });
const email1 = "I saw your status page lists 12 open incidents.\nRunbooks usually live in wikis.\nNorthwind moved on-call to Acme.";

describe("normalizeText", () => {
  it("turns browser line ends into \\n and drops trailing blank space", () => {
    expect(normalizeText("I saw it.\r\nThen this.\r\n\r\n")).toBe("I saw it.\nThen this.");
    expect(normalizeText("a\rb")).toBe("a\nb");
  });
});

describe("proofUsable (same as proof_usable in the engine)", () => {
  it("approved anywhere; per-campaign only when listed; scoped only in its campaigns; reply-only never", () => {
    expect(proofUsable(proof({}), "camp", [])).toBe(true);
    expect(proofUsable(proof({ status: "per_campaign_approval" }), "camp", [])).toBe(false);
    expect(proofUsable(proof({ proof_id: "p2", status: "per_campaign_approval" }), "camp", ["p2"])).toBe(true);
    expect(proofUsable(proof({ status: "scoped", scope: ["other"] }), "camp", [])).toBe(false);
    expect(proofUsable(proof({ status: "scoped", scope: ["camp"] }), "camp", [])).toBe(true);
    expect(proofUsable(proof({ reply_only: true }), "camp", [])).toBe(false);
  });
});

describe("draftQa (same inputs as engine.py qa)", () => {
  it("uses the campaign's word cap for the step, else the channel default", () => {
    expect(capFor(2, "email", ctx())).toBe(5);
    expect(capFor(3, "email", ctx())).toBe(rules.default_word_caps.email ?? null);
    expect(draftQa({ step: 2, channel: "email", subject: null, body: "Who gets the first page at night?", proof_id: null }, ctx()).errors)
      .toContain("7 words, cap 5");
  });
  it("checks the proof line word for word and blocks a proof not approved for the campaign", () => {
    expect(draftQa({ step: 1, channel: "email", subject: "x", body: email1, proof_id: "p1" }, ctx()).errors).toEqual([]);
    const changed = draftQa({ step: 1, channel: "email", subject: "x", body: email1.replace("Northwind moved", "Northwind moved all"), proof_id: "p1" }, ctx());
    expect(changed.blocking).toEqual(["proof line not used word for word"]);
    const notApproved = draftQa({ step: 1, channel: "email", subject: "x", body: email1, proof_id: "p1" },
      ctx({ proofs: { p1: proof({ status: "per_campaign_approval" }) } }));
    expect(notApproved.blocking).toEqual(["proof not approved for this campaign"]);
  });
  it("reports an unknown proof", () => {
    expect(draftQa({ step: 1, channel: "email", subject: "x", body: email1, proof_id: "gone" }, ctx()).blocking).toEqual(["unknown proof_id gone"]);
  });
});
