import { describe, expect, it } from "vitest";
import { excludeCompany, removeContact, type MarkStore } from "@/lib/marks";

function fakeStore() {
  const status: Record<string, string> = { "camp|c1": "READY_TO_SEND", "camp|c2": "SENT" };
  const contacts: Record<string, { campaign: string; company_id: string; removed_at: string | null; locked_batch_id?: string | null; reason?: string; by?: string }> = {
    k1: { campaign: "camp", company_id: "c1", removed_at: null }, k2: { campaign: "camp", company_id: "c2", removed_at: null },
    k3: { campaign: "camp", company_id: "c1", removed_at: null, locked_batch_id: "b1" },
  };
  const statusLog: string[] = [];
  const store: MarkStore = {
    async companyStatus(campaign, companyId) { return status[`${campaign}|${companyId}`] ?? null; },
    async contactOf(campaign, contactId) { const k = contacts[contactId]; return k && k.campaign === campaign ? k : null; },
    async removeContact(contactId, patch) {
      if (contacts[contactId].removed_at) return { changed: 0 };
      Object.assign(contacts[contactId], { removed_at: patch.removed_at, reason: patch.removed_reason, by: patch.removed_by });
      return { changed: 1 };
    },
    async setStatus(campaign, companyId, from, to, detail) {
      const key = `${campaign}|${companyId}`;
      if (status[key] !== from) return { changed: 0 };
      status[key] = to; statusLog.push(`${companyId} ${from}->${to}: ${detail}`); return { changed: 1 };
    },
  };
  return { store, status, contacts, statusLog };
}
const editor = { userId: "u1", email: "ed@x.io", name: null, role: "editor" as const, mustChangePassword: false };
const owner = { ...editor, email: "own@x.io", role: "owner" as const };

describe("removeContact", () => {
  it("a second removal at the same moment is refused, keeping the first reason", async () => {
    const f = fakeStore();
    const racing: MarkStore = { ...f.store, async contactOf(c, id) { const k = await f.store.contactOf(c, id); return k ? { ...k, removed_at: null } : null; } };
    await removeContact(racing, editor, { campaign: "camp", contactId: "k1", reason: "First" });
    expect((await removeContact(racing, editor, { campaign: "camp", contactId: "k1", reason: "Second" })).error).toMatch(/already removed/);
    expect(f.contacts.k1.reason).toBe("First");
  });
  it("removes a contact that was exported before: an export no longer locks anyone", async () => {
    const f = fakeStore();
    expect((await removeContact(f.store, editor, { campaign: "camp", contactId: "k3", reason: "Left" })).error).toBeUndefined();
    expect(f.contacts.k3.removed_at).not.toBeNull();
  });
  it("an Editor removes a contact with a reason; the row is kept, marked removed", async () => {
    const f = fakeStore();
    expect(await removeContact(f.store, editor, { campaign: "camp", contactId: "k1", reason: " Left the company " })).toEqual({});
    expect(f.contacts.k1).toMatchObject({ reason: "Left the company", by: "ed@x.io" });
    expect(f.contacts.k1.removed_at).not.toBeNull();
  });
  it("needs a reason, and refuses a contact already removed or from another campaign", async () => {
    const f = fakeStore();
    expect((await removeContact(f.store, editor, { campaign: "camp", contactId: "k1", reason: "" })).error).toMatch(/why/);
    expect((await removeContact(f.store, editor, { campaign: "other", contactId: "k1", reason: "x" })).error).toMatch(/not in this campaign/);
    await removeContact(f.store, editor, { campaign: "camp", contactId: "k1", reason: "x" });
    expect((await removeContact(f.store, editor, { campaign: "camp", contactId: "k1", reason: "x" })).error).toMatch(/already removed/);
  });
});

describe("excludeCompany", () => {
  it("only an Owner excludes, with a reason, and the reason names who did it", async () => {
    const f = fakeStore();
    expect((await excludeCompany(f.store, editor, { campaign: "camp", companyId: "c1", reason: "Customer already" })).error).toMatch(/Owner/);
    expect(await excludeCompany(f.store, owner, { campaign: "camp", companyId: "c1", reason: "Customer already" })).toEqual({});
    expect(f.statusLog).toEqual(["c1 READY_TO_SEND->EXCLUDED: Customer already (excluded by own@x.io)"]);
  });
  it("refuses a SENT company (same rule as the engine), one already excluded, and an empty reason", async () => {
    const f = fakeStore();
    expect((await excludeCompany(f.store, owner, { campaign: "camp", companyId: "c2", reason: "x" })).error).toMatch(/already sent/);
    expect((await excludeCompany(f.store, owner, { campaign: "camp", companyId: "c1", reason: " " })).error).toMatch(/why/);
    await excludeCompany(f.store, owner, { campaign: "camp", companyId: "c1", reason: "x" });
    expect((await excludeCompany(f.store, owner, { campaign: "camp", companyId: "c1", reason: "x" })).error).toMatch(/already excluded/);
  });
  it("refuses when the status changed meanwhile", async () => {
    const f = fakeStore();
    const slow: MarkStore = { ...f.store, async setStatus() { return { changed: 0 }; } };
    expect((await excludeCompany(slow, owner, { campaign: "camp", companyId: "c1", reason: "x" })).error).toMatch(/changed this company meanwhile/);
  });
});
