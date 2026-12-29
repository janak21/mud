import { describe, expect, it } from "vitest";
import { acceptSuggestion, rejectSuggestion, saveDraft, type DraftStore, type Qa, type StoredDraft } from "@/lib/drafts";

const base: StoredDraft = {
  draft_id: "co1", campaign_id: "camp", company_id: "c", contact_id: null, step: 1, channel: "email", subject: "Hi", body: "I saw x.",
  proof_id: null, human_edited: false, suggested_subject: null, suggested_body: null, suggested_proof_id: null, suggested_recipe_hash: null,
};
const draft = (over: Partial<StoredDraft>): StoredDraft => ({ ...base, ...over });

function fakeStore(drafts: StoredDraft[]) {
  const rows = drafts.map((d) => ({ ...d } as StoredDraft & Record<string, unknown>));
  const revisions: { draft_id: string; subject: string | null; body: string; kind: string; author: string }[] = [];
  const updates: string[][] = [];
  const store: DraftStore = {
    async getDraft(id) { return rows.find((r) => r.draft_id === id) ?? null; },
    async followingCopies(d) {
      return rows.filter((r) => r.campaign_id === d.campaign_id && r.company_id === d.company_id && r.step === d.step
        && r.channel === d.channel && r.contact_id !== null && !r.human_edited);
    },
    async update(ids, patch) { updates.push(ids); for (const r of rows) if (ids.includes(r.draft_id)) Object.assign(r, patch); return {}; },
    async updateFollowing(ids, patch) {
      updates.push(ids);
      const hit = rows.filter((r) => ids.includes(r.draft_id) && !r.human_edited); // re-checked at write time
      for (const r of hit) Object.assign(r, patch);
      return { ids: hit.map((r) => r.draft_id) };
    },
    async addRevisions(list) { revisions.push(...list); return {}; },
    async updateIfUnchanged() { return { ids: [] }; }, // only runs use it
    async suggestOnCopies() { return {}; },
  };
  return { store, rows, revisions, updates, get: (id: string) => rows.find((r) => r.draft_id === id)! };
}
const qa: Qa = (d) => ({ errors: d.body.includes("love") ? ["banned word 'love'"] : [], words: d.body.split(/\s+/).length, blocking: [] });
const editor = { userId: "u1", email: "ed@x.io", name: null, role: "editor" as const, mustChangePassword: false };
const owner = { ...editor, email: "own@x.io", role: "owner" as const };
const company = () => [
  draft({}),
  draft({ draft_id: "k1", contact_id: "p1" }),                                    // follows the company email
  draft({ draft_id: "k2", contact_id: "p2", human_edited: true, body: "Own text." }), // edited for this contact
  draft({ draft_id: "k4", contact_id: "p4", step: 2, subject: null }),             // another step
];

describe("saveDraft", () => {
  it("a company edit updates the company email and the copies that follow it", async () => {
    const f = fakeStore(company());
    expect(await saveDraft(f.store, qa, editor, { campaign: "camp", draftId: "co1", subject: "Hi", body: "I saw y." })).toEqual({ updated: 2 });
    expect(f.get("co1")).toMatchObject({ body: "I saw y.", human_edited: true, qa_passed: true, qa_errors: [], word_count: 3 });
    expect(f.get("k1")).toMatchObject({ body: "I saw y.", human_edited: false });
    expect(f.revisions.map((r) => [r.draft_id, r.kind, r.author])).toEqual([["co1", "human", "ed@x.io"], ["k1", "human", "ed@x.io"]]);
  });
  it("keeps a copy a person changed, and other steps", async () => {
    const f = fakeStore(company());
    await saveDraft(f.store, qa, editor, { campaign: "camp", draftId: "co1", subject: "Hi", body: "I saw y." });
    expect(f.get("k2").body).toBe("Own text.");
    expect(f.get("k4").body).toBe("I saw x.");
  });
  it("a copy someone edited after the copies were read keeps its text", async () => {
    const f = fakeStore(company());
    const read = f.store.followingCopies;
    f.store.followingCopies = async (d) => { const out = await read(d); f.get("k1").human_edited = true; f.get("k1").body = "Edited meanwhile."; return out; };
    expect(await saveDraft(f.store, qa, editor, { campaign: "camp", draftId: "co1", subject: "Hi", body: "I saw y." })).toEqual({ updated: 1 });
    expect(f.get("k1").body).toBe("Edited meanwhile.");
    expect(f.revisions.map((r) => r.draft_id)).toEqual(["co1"]);
  });
  it("refuses a subject longer than 300 characters", async () => {
    const f = fakeStore(company());
    expect((await saveDraft(f.store, qa, editor, { campaign: "camp", draftId: "co1", subject: "x".repeat(301), body: "I saw y." })).error).toMatch(/subject/i);
    expect(f.updates).toEqual([]);
  });
  it("a contact edit changes only that copy and marks it", async () => {
    const f = fakeStore(company());
    expect(await saveDraft(f.store, qa, editor, { campaign: "camp", draftId: "k1", subject: "Hi", body: "I saw z, love it." })).toEqual({ updated: 1 });
    expect(f.get("k1")).toMatchObject({ body: "I saw z, love it.", human_edited: true,
      qa_passed: false, qa_errors: ["banned word 'love'"] });
    expect(f.get("co1").body).toBe("I saw x.");
  });
  it("stores \\n line ends and an empty subject as null", async () => {
    const f = fakeStore(company());
    await saveDraft(f.store, qa, editor, { campaign: "camp", draftId: "k4", subject: "  ", body: "Where does it live?\r\nToday?\r\n" });
    expect(f.get("k4")).toMatchObject({ subject: null, body: "Where does it live?\nToday?" });
  });
  it("an unchanged save writes nothing", async () => {
    const f = fakeStore(company());
    expect(await saveDraft(f.store, qa, editor, { campaign: "camp", draftId: "co1", subject: "Hi", body: "I saw x.\r\n" })).toEqual({ updated: 0 });
    expect(f.updates).toEqual([]);
    expect(f.revisions).toEqual([]);
  });
  it("refuses an email from another campaign and an empty email", async () => {
    const f = fakeStore(company());
    expect((await saveDraft(f.store, qa, editor, { campaign: "other", draftId: "co1", subject: "Hi", body: "x" })).error).toMatch(/not in this campaign/);
    expect((await saveDraft(f.store, qa, editor, { campaign: "camp", draftId: "nope", subject: "Hi", body: "x" })).error).toMatch(/not in this campaign/);
    expect((await saveDraft(f.store, qa, editor, { campaign: "camp", draftId: "co1", subject: "Hi", body: " \r\n " })).error).toMatch(/empty/);
    expect(f.updates).toEqual([]);
  });
  it("refuses an edit based on old text, so a newer save is not overwritten", async () => {
    const f = fakeStore(company());
    const r = await saveDraft(f.store, qa, editor, { campaign: "camp", draftId: "co1", subject: "Hi", body: "Mine.", base: { subject: "Hi", body: "Old text." } });
    expect(r.error).toMatch(/changed this email/);
    expect(f.updates).toEqual([]);
    expect(await saveDraft(f.store, qa, editor, { campaign: "camp", draftId: "co1", subject: "Hi", body: "Mine.", base: { subject: "Hi", body: "I saw x.\r\n" } }))
      .toEqual({ updated: 2 });
  });
  it("a stored engine body with a trailing line break still matches the text the editor opened", async () => {
    const f = fakeStore([draft({ draft_id: "co1", body: "I saw x.\n" })]);
    expect((await saveDraft(f.store, qa, editor, { campaign: "camp", draftId: "co1", subject: "Hi", body: "Mine.", base: { subject: "Hi", body: "I saw x.\n" } })).error)
      .toBeUndefined();
  });
});

describe("engine suggestions", () => {
  const suggested = () => company().map((d) => d.draft_id === "co1"
    ? { ...d, human_edited: true, body: "Person text.", recipe_hash: "old", suggested_subject: "New", suggested_body: "Engine text.", suggested_proof_id: "p9",
        suggested_recipe_hash: "h2" } : d);
  it("only an Owner accepts or rejects", async () => {
    const f = fakeStore(suggested());
    expect((await acceptSuggestion(f.store, qa, editor, { campaign: "camp", draftId: "co1" })).error).toMatch(/Owner/);
    expect((await rejectSuggestion(f.store, editor, { campaign: "camp", draftId: "co1" })).error).toMatch(/Owner/);
    expect(f.updates).toEqual([]);
  });
  it("accepting adopts the engine version, clears the suggestion, and the following copies take it too", async () => {
    const f = fakeStore(suggested());
    expect(await acceptSuggestion(f.store, qa, owner, { campaign: "camp", draftId: "co1" })).toEqual({ updated: 2 });
    expect(f.get("co1")).toMatchObject({ subject: "New", body: "Engine text.", proof_id: "p9", human_edited: false,
      suggested_body: null, suggested_subject: null, suggested_proof_id: null, suggested_at: null, recipe_hash: "h2", suggested_recipe_hash: null });
    expect(f.get("k1")).toMatchObject({ body: "Engine text.", proof_id: "p9", recipe_hash: "h2" });
    expect(f.get("k2").body).toBe("Own text.");
    expect(f.revisions.map((r) => [r.draft_id, r.kind])).toEqual([["co1", "suggestion_accepted"], ["k1", "suggestion_accepted"]]);
  });
  it("rejecting keeps the text and clears the suggestion", async () => {
    const f = fakeStore(suggested());
    expect(await rejectSuggestion(f.store, owner, { campaign: "camp", draftId: "co1" })).toEqual({});
    expect(f.get("co1")).toMatchObject({ body: "Person text.", suggested_body: null, suggested_recipe_hash: null, recipe_hash: "old" });
    expect(f.revisions).toEqual([]);
  });
  it("accepting an older suggestion with no settings hash keeps the draft's hash", async () => {
    const f = fakeStore(suggested().map((d) => (d.draft_id === "co1" ? { ...d, suggested_recipe_hash: null } : d)));
    await acceptSuggestion(f.store, qa, owner, { campaign: "camp", draftId: "co1" });
    expect(f.get("co1")).toMatchObject({ body: "Engine text.", recipe_hash: "old" });
  });
  it("refuses when there is no suggestion", async () => {
    const f = fakeStore(company());
    expect((await acceptSuggestion(f.store, qa, owner, { campaign: "camp", draftId: "co1" })).error).toMatch(/no suggestion/);
  });
  it("refuses to accept when the engine wrote a newer suggestion than the one the Owner saw", async () => {
    const f = fakeStore(suggested());
    expect((await acceptSuggestion(f.store, qa, owner, { campaign: "camp", draftId: "co1", seen: "An older engine text." })).error).toMatch(/newer/);
    expect(f.updates).toEqual([]);
  });
});
