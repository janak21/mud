import { describe, expect, it } from "vitest";
import { editCompanyCell, editContactCell, FORK, type CellStore } from "@/lib/cells";
import type { AppUser } from "@/lib/users";

const owner = { email: "o@x.io", role: "owner" } as AppUser;
const editor = { email: "e@x.io", role: "editor" } as AppUser;

function fake(status = "DRAFTED", diagnosis: { tier: string; painId: number | null } | null = { tier: "B", painId: 1 }) {
  const writes: unknown[] = [];
  const store: CellStore = {
    companyRow: async () => ({ status, diagnosis }),
    pains: async () => [{ pain_id: 1, name: "Alert noise" }, { pain_id: 2, name: "Runbook drift" }],
    contacts: async (ids) => ids.map((id) => ({ contact_id: id, removed_at: null })),
    setStatus: async (...a) => { writes.push(["status", ...a]); return { changed: 1 }; },
    updateDiagnosis: async (_c, _id, patch) => { writes.push(["dx", patch]); return {}; },
    updateCompany: async (_id, patch) => { writes.push(["co", patch]); return {}; },
    updateContacts: async (ids, patch) => { writes.push(["k", ids, patch]); return {}; },
  };
  return { store, writes };
}
const co = (field: string, value: string) => ({ campaign: "q4", companyId: "acme", field, value });

describe("editCompanyCell", () => {
  it("status: Owners only, never off Sent, and the detail says who changed it", async () => {
    expect((await editCompanyCell(fake().store, editor, co("status", "NEW"))).error).toMatch(/Owner/);
    expect((await editCompanyCell(fake("SENT").store, owner, co("status", "NEW"))).error).toMatch(/already sent/);
    const { store, writes } = fake();
    expect(await editCompanyCell(store, owner, co("status", "NEW"))).toEqual({});
    expect(writes[0]).toEqual(["status", "q4", "acme", "DRAFTED", "NEW", "Changed from Emails written by o@x.io in the app."]);
  });
  it("pain maps the name to its id; Tier A and B keep a pain", async () => {
    const { store, writes } = fake();
    expect(await editCompanyCell(store, editor, co("pain", "Runbook drift"))).toEqual({});
    expect(writes[0]).toEqual(["dx", { pain_id: 2 }]);
    expect((await editCompanyCell(fake().store, editor, co("pain", FORK))).error).toMatch(/tier to C first/);
    expect((await editCompanyCell(fake("DRAFTED", { tier: "C", painId: null }).store, editor, co("tier", "A"))).error).toMatch(/Pick the pain first/);
    expect((await editCompanyCell(fake().store, editor, co("score", "9"))).error).toMatch(/cannot be edited/);
  });
});

describe("editContactCell", () => {
  it("checks the value and changes every copy of the person", async () => {
    const { store, writes } = fake();
    expect((await editContactCell(store, editor, { contactIds: ["k1"], field: "email", value: "not mail" })).error).toMatch(/not an email/);
    expect(await editContactCell(store, editor, { contactIds: ["k1", "k2"], field: "email", value: " Ana@Acme.io " })).toEqual({});
    expect(writes[0]).toEqual(["k", ["k1", "k2"], { email: "ana@acme.io" }]);
  });
});
