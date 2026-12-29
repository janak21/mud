import { describe, expect, it } from "vitest";
import {
  campaignSections, characterName, knowledgeEntry, learningSections, messagingSections, personaLeads, playSections, proofGroups, proofTag, ruleSections, sourceLink, voiceStructure,
  type KnowledgeProof,
} from "./knowledge";

describe("messagingSections", () => {
  const pain = (pain_id: number, name: string) => ({ pain_id, name, angle: `${name} angle`, mechanism: `${name} fix`, product_objects: ["status_page"] });
  const dx = (company_id: string, pain_id: number | null, tier: string, score: number) => ({ campaign_id: "c", company_id, pain_id, tier, score, companies: { name: company_id, domain: `${company_id}.test` } });
  const draft = (company_id: string, qa_passed: boolean, proof_id: string | null = null) => ({ campaign_id: "c", company_id, subject: `To ${company_id}`, body: `Hello ${company_id}`, proof_id, qa_passed });
  const out = messagingSections({
    campaigns: [{ campaign_id: "c", name: "Pilot", sender: null, config: { sequence: [{ step: 1, word_cap: 80, structure: "Fact, pain, fix" }] } }],
    pains: [pain(1, "Small"), pain(2, "Big"), pain(3, "Idle")],
    diagnoses: [dx("a", 1, "B", 2), dx("b", 2, "A", 6), dx("c", 2, "A", 4), dx("d", 2, "B", 3), dx("e", null, "C", 0)],
    drafts: [draft("a", true), draft("b", false), draft("c", true, "line-1"), draft("d", true), draft("e", true)],
    proofs: [{ proof_id: "line-1", line: "Acme cut night pages in half" }],
  });

  it("opens with the sequence, then the pains in use, most companies first", () => {
    expect(out.map((s) => s.heading)).toEqual(["The sequence in Pilot", "Big", "Small", "No clear pain", "Not used yet"]);
    expect(out[0].items).toEqual([{ label: "Email 1 · 80 words", text: "Fact, pain, fix" }]);
    expect(out[1].note).toBe("3 companies");
    expect(out[2].note).toBe("1 company");
  });
  it("shows the best-scored company whose draft passed QA, and that draft's own proof", () => {
    const big = out[1];
    expect(big.example?.company).toBe("c"); // b scored higher, but its draft failed QA
    expect(big.items.find((i) => i.label === "Proof")?.text).toBe("Acme cut night pages in half");
    expect(big.items.find((i) => i.label === "Used on")?.tags?.map((t) => t.label)).toEqual(["Tier A · 2", "Tier B · 1"]);
  });
  it("gives a pain with no draft to show no example, and says nothing about a proof it did not use", () => {
    const [s] = messagingSections({ campaigns: [], pains: [pain(1, "Small")], diagnoses: [dx("a", 1, "B", 2)], drafts: [draft("a", false)], proofs: [] });
    expect(s.example).toBeUndefined();
    expect(s.items.some((i) => i.label === "Proof")).toBe(false);
  });
  it("folds pains nobody has yet into one line", () => {
    expect(out.at(-1)?.items).toEqual([{ label: "Pains", tags: [{ label: "Idle" }] }]);
  });
});

describe("playSections", () => {
  const campaign = {
    campaign_id: "pilot", name: "Pilot", sender: "Pat",
    config: {
      status: "pilot", list_source: "Companies like Acme", review_gate: 5, dedupe: { cooldown_days: 60 }, personas: { route_by: "diagnosed_pain" }, data_provider: { primary: "treg" },
      offer: { type: "audit", close: "book_a_call" }, scope: { company_count: 30, contacts_per_company: 3 }, sequence: [{ step: 1, channel: "email", word_cap: 80 }],
    },
  };
  const row = (status: string) => ({ campaign_id: "pilot", status });
  const statuses = [row("READY_TO_SEND"), row("READY_TO_SEND"), row("SCRAPE_FAILED"), row("NO_CONTACTS"), row("EXCLUDED"), row("DUPLICATE"), row("DIAGNOSED"), { campaign_id: "other", status: "READY_TO_SEND" }];
  const [s] = playSections([campaign], { statuses, tiers: [{ campaign_id: "pilot", tier: "A" }, { campaign_id: "pilot", tier: "C" }], people: { pilot: 4 } });
  const item = (label: string) => s.items.find((i) => i.label === label);

  it("reads the play from the campaign's config, in the order it runs", () => {
    expect(s.items.map((i) => i.label)).toEqual(["Who", "Screen", "Research", "Diagnose", "Message", "Reach", "Sequence", "Offer", "Send"]);
    expect(s.note).toBe("Pilot");
    expect(item("Who")?.tags?.map((t) => t.label)).toEqual(["Goal 30 companies", "3 contacts each"]);
    expect(item("Offer")?.text).toBe("Audit, Book a call");
    expect(item("Send")?.text).toContain("From Pat. First 5 reviewed.");
  });
  it("opens the same rows each count counts, for this campaign only", () => {
    expect(item("Send")?.tags).toEqual([
      { label: "2 Ready to send", variant: "green", href: "/c/pilot/companies?view=ready" },
      { label: "2 Needs attention", variant: "red", href: "/c/pilot/companies?view=attention" },
    ]);
    expect(item("Screen")?.tags?.[0].label).toBe("2 left out");
    expect(item("Reach")?.tags?.[0]).toEqual({ label: "4 people", href: "/c/pilot/contacts" });
  });
  it("leaves out what a config does not say", () => {
    const [bare] = playSections([{ campaign_id: "x", name: null, sender: null, config: null }], { statuses: [], tiers: [], people: {} });
    expect(bare.heading).toBe("x");
    expect(bare.items.find((i) => i.label === "Send")?.tags).toEqual([]);
    expect(bare.items.find((i) => i.label === "Offer")?.text).toBeUndefined();
  });
});

const proof = (over: Partial<KnowledgeProof>): KnowledgeProof => ({
  proof_id: "p", kind: "customer", customer: "Acme", status: "approved", line: "A line.", scope: null, pains: [], is_fallback: false, reply_only: false, source: "s", ...over,
});

describe("knowledgeEntry", () => {
  it("finds a page shown here, and neither a page that lives elsewhere nor an unknown one", () => {
    expect(knowledgeEntry("icp")?.title).toBe("ICP");
    expect(knowledgeEntry("pains")).toBeUndefined();
    expect(knowledgeEntry("nope")).toBeUndefined();
  });
});

describe("sourceLink", () => {
  it("links a page and shortens it", () => {
    expect(sourceLink("https://example.com/pricing")).toEqual({ label: "example.com/pricing", href: "https://example.com/pricing" });
    expect(sourceLink("https://example.com")).toEqual({ label: "example.com", href: "https://example.com" });
  });
  it("names a repo file without a link", () => {
    expect(sourceLink("clients/acme/config/pain_library.yaml")).toEqual({ label: "pain_library.yaml", href: null });
  });
});

describe("proofTag", () => {
  const campaigns = [{ name: "Spring launch", approved: ["p2"] }];
  it("says who may use a line", () => {
    expect(proofTag(proof({}), campaigns).label).toBe("Approved");
    expect(proofTag(proof({ proof_id: "p2", status: "per_campaign_approval" }), campaigns)).toMatchObject({ label: "Spring launch", variant: "teal" });
    expect(proofTag(proof({ proof_id: "p3", status: "per_campaign_approval" }), campaigns)).toMatchObject({ label: "Needs approval", variant: "amber" });
    expect(proofTag(proof({ status: "scoped", scope: ["spring-list"] }), campaigns)).toMatchObject({ label: "Scoped", title: "Only in spring-list" });
  });
});

describe("proofGroups", () => {
  it("groups by customer, most approved lines first, with each logo's domain", () => {
    const groups = proofGroups([
      proof({ proof_id: "a", customer: "Beta", status: "per_campaign_approval" }),
      proof({ proof_id: "b", customer: "Acme" }),
      proof({ proof_id: "c", customer: "Beta", status: "per_campaign_approval" }),
    ], new Map([["acme", "acme.com"]]));
    expect(groups.map((g) => [g.customer, g.domain, g.proofs.length])).toEqual([["Acme", "acme.com", 1], ["Beta", undefined, 2]]);
  });
});

describe("personaLeads", () => {
  it("lists the pains each persona leads on", () => {
    expect(personaLeads([{ name: "Alert noise", lead_personas: ["ENGINEERING"] }, { name: "Runbook drift", lead_personas: ["ENGINEERING", "PRODUCT"] }]))
      .toEqual({ ENGINEERING: ["Alert noise", "Runbook drift"], PRODUCT: ["Runbook drift"] });
  });
});

describe("learningSections", () => {
  it("groups learnings by scope in plain words", () => {
    const out = learningSections([
      { learning_id: "L1", scope: "offer", learning: "One" }, { learning_id: "L2", scope: "list", learning: "Two" }, { learning_id: "L3", scope: "offer", learning: "Three" },
    ]);
    expect(out.map((s) => [s.heading, s.items.map((i) => i.text)])).toEqual([["Offer", ["One", "Three"]], ["List", ["Two"]]]);
  });
});

describe("campaignSections", () => {
  it("reads a campaign's offer, scope and steps in plain words", () => {
    const [s] = campaignSections([{
      campaign_id: "spring-launch", name: "Spring launch campaign", sender: "Pat",
      config: { offer: { type: "audit", close: "book_a_call" }, scope: { company_count: 30, contacts_per_company: 3 }, sequence: [{ step: 1, channel: "email", word_cap: 80, structure: "Observed fact" }] },
    }]);
    expect(s.heading).toBe("In Spring launch campaign");
    expect(s.items).toEqual([
      { label: "Offer", text: "Audit" }, { label: "Close", text: "Book a call" }, { label: "Sender", text: "Pat" },
      { label: "Scope", text: "30 companies, 3 contacts each" }, { label: "Email 1 · 80 words", text: "Observed fact" },
    ]);
  });
  it("leaves out what a campaign has not set", () => {
    expect(campaignSections([{ campaign_id: "x", name: null, sender: null, config: null }])[0].items).toEqual([]);
  });
});

describe("voiceStructure", () => {
  it("turns the rules into plain lines", () => {
    expect(voiceStructure({ email_1_openers: ["I saw", "I noticed"], max_questions_per_email: 1, one_sentence_per_line: true, linkedin_case: "lower", linkedin_keep_case: ["Umbra.io"] })).toEqual([
      "One sentence per line", "Email 1 opens with I saw or I noticed", "One question per email at most", "LinkedIn DMs in lowercase, except Umbra.io",
    ]);
  });
});

describe("characterName", () => {
  it("names a character nobody can read as a tag", () => {
    expect(characterName("—")).toBe("Em dash");
    expect(characterName("!")).toBe("Exclamation point");
    expect(characterName("~")).toBe("~");
  });
});

describe("ruleSections", () => {
  it("reads a client's rules file as sections, without its markup", () => {
    const out = ruleSections("# Acme: client rules\n\nIntro line.\n\n## Proof rules\n\n- **Never** say X.\n- Write Y.\n\n## Voice rules\n\n- Short.\n");
    expect(out).toEqual([
      { items: [{ text: "Intro line." }] },
      { heading: "Proof rules", items: [{ text: "Never say X." }, { text: "Write Y." }] },
      { heading: "Voice rules", items: [{ text: "Short." }] },
    ]);
  });
});
