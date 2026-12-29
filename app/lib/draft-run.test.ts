import { describe, expect, it } from "vitest";
import { applyRunDraft } from "@/lib/draft-run";
import type { DraftPatch, DraftStore, NewRevision, StoredDraft } from "@/lib/drafts";

const draft = (over: Partial<StoredDraft> = {}): StoredDraft => ({
  draft_id: "d1", campaign_id: "c", company_id: "co", contact_id: null, step: 1, channel: "email", subject: "Old", body: "Old body.",
  proof_id: "p", human_edited: false, suggested_subject: null, suggested_body: null, suggested_proof_id: null, suggested_recipe_hash: null, ...over,
});

// changed: a person edited the draft while the model was writing, so the conditional write finds no row
function memStore(copies: StoredDraft[] = [], changed = false) {
  const updates: { ids: string[]; patch: DraftPatch }[] = [], suggested: DraftPatch[] = [], revisions: NewRevision[] = [];
  const store: DraftStore = {
    getDraft: async () => null,
    followingCopies: async () => copies.filter((c) => !c.human_edited),
    update: async (ids, patch) => { updates.push({ ids, patch }); return {}; },
    updateFollowing: async (ids, patch) => { updates.push({ ids, patch }); return { ids }; },
    updateIfUnchanged: async (d, patch) => { if (changed) return { ids: [] }; updates.push({ ids: [d.draft_id], patch }); return { ids: [d.draft_id] }; },
    addRevisions: async (rows) => { revisions.push(...rows); return {}; },
    suggestOnCopies: async (_d, patch) => { suggested.push(patch); return {}; },
  };
  return { store, updates, suggested, revisions };
}
const qa = { errors: [], words: 3, blocking: [] };
const next = { subject: "New", body: "New body.", proof_id: "p" };

describe("applyRunDraft", () => {
  it("replaces an untouched draft, its following copies, and records engine revisions", async () => {
    const m = memStore([draft({ draft_id: "k1", contact_id: "x" }), draft({ draft_id: "k2", contact_id: "y", human_edited: true })]);
    expect(await applyRunDraft(m.store, draft(), next, qa, "h1", "run:model")).toEqual({ outcome: "replaced" });
    expect(m.updates[0]).toMatchObject({ ids: ["d1"], patch: { subject: "New", body: "New body.", recipe_hash: "h1", qa_passed: true } });
    expect(m.updates[1].ids).toEqual(["k1"]);
    expect(m.suggested[0]).toMatchObject({ suggested_body: "New body.", suggested_recipe_hash: "h1" }); // the edited copy keeps its text
    expect(m.revisions.map((r) => [r.draft_id, r.kind, r.author])).toEqual([["d1", "engine", "run:model"], ["k1", "engine", "run:model"]]);
  });
  it("writes a suggestion beside a draft a person edited", async () => {
    const m = memStore();
    expect(await applyRunDraft(m.store, draft({ human_edited: true }), next, qa, "h1", "run:model")).toEqual({ outcome: "suggested" });
    expect(m.updates[0].patch).toMatchObject({ suggested_subject: "New", suggested_body: "New body.", suggested_proof_id: "p", suggested_recipe_hash: "h1" });
    expect(m.updates[0].patch.body).toBeUndefined();
    expect(m.revisions).toEqual([]);
  });
  it("same text: only stamps the settings", async () => {
    const m = memStore();
    expect(await applyRunDraft(m.store, draft(), { subject: "Old", body: "Old body.", proof_id: "p" }, qa, "h2", "run:model")).toEqual({ outcome: "unchanged" });
    expect(m.updates).toEqual([{ ids: ["d1"], patch: { recipe_hash: "h2", qa_passed: true, qa_errors: [], word_count: 3 } }]);
  });
  it("a draft changed while the model wrote keeps its text and gets the new version as a suggestion", async () => {
    const m = memStore([draft({ draft_id: "k1", contact_id: "x" })], true);
    expect(await applyRunDraft(m.store, draft(), next, qa, "h1", "run:model")).toEqual({ outcome: "suggested" });
    expect(m.updates).toEqual([{ ids: ["d1"], patch: expect.objectContaining({ suggested_body: "New body.", suggested_recipe_hash: "h1" }) }]);
    expect(m.updates[0].patch.body).toBeUndefined();
    expect(m.revisions).toEqual([]); // no copy followed a replace that did not happen
  });
  it("same text, but changed meanwhile: no stamp over the new text, the run's version is a suggestion", async () => {
    const m = memStore([], true);
    expect(await applyRunDraft(m.store, draft(), { subject: "Old", body: "Old body.", proof_id: "p" }, qa, "h2", "run:model")).toEqual({ outcome: "suggested" });
    expect(m.updates[0].patch).not.toHaveProperty("recipe_hash");
  });
  it("passes a store error up", async () => {
    const m = memStore();
    m.store.updateIfUnchanged = async () => ({ error: "boom" });
    expect(await applyRunDraft(m.store, draft(), next, qa, "h1", "run:model")).toEqual({ error: "boom" });
    m.store.update = async () => ({ error: "bang" });
    expect(await applyRunDraft(m.store, draft({ human_edited: true }), next, qa, "h1", "run:model")).toEqual({ error: "bang" });
  });
});
