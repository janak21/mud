import { describe, expect, it } from "vitest";
import { addUser, checkPassword, disableUser, enableUser, renameUser, resetPassword, setRole, SIGN_IN_ERROR, signInMessage, type UserStore } from "@/lib/users";

type Row = { email: string; name?: string | null; user_id: string; role: "owner" | "editor"; must_change_password: boolean; disabled_at: string | null };
function fakeStore(rows: Row[] = [], fail: Partial<Record<"insert" | "create", boolean>> = {}) {
  const auth = new Map<string, string>(); // user_id -> password
  const banned = new Set<string>();
  const log: string[] = [];
  const store: UserStore = {
    async createAuthUser(email, password) {
      if (fail.create) return { error: "auth create failed" };
      const id = `u-${email}`; auth.set(id, password); log.push(`create ${email}`); return { id };
    },
    async deleteAuthUser(id) { auth.delete(id); log.push(`delete ${id}`); return {}; },
    async setAuthPassword(id, password) { auth.set(id, password); return {}; },
    async setBanned(id, ban) { if (ban) banned.add(id); else banned.delete(id); return {}; },
    async findUser(email) { const r = rows.find((x) => x.email === email); return r ? { ...r, name: r.name ?? null } : null; },
    async insertUser(row) {
      if (fail.insert || rows.some((r) => r.email === row.email)) return { error: "duplicate email" };
      rows.push({ ...row, disabled_at: null }); return {};
    },
    async updateUser(email, patch) { const r = rows.find((x) => x.email === email); if (!r) return { error: "not found" }; Object.assign(r, patch); return {}; },
  };
  return { store, rows, auth, log, banned };
}
const owner = { userId: "u-o@x.io", email: "o@x.io", name: "Olu Owner", role: "owner" as const, mustChangePassword: false };
const editor = { ...owner, userId: "u-e@x.io", email: "e@x.io", role: "editor" as const };

describe("people rules", () => {
  it("refuses a role that is not Owner or Editor", async () => {
    const f = fakeStore([{ email: "e@x.io", user_id: "u-e@x.io", role: "editor", must_change_password: false, disabled_at: null }]);
    expect((await setRole(f.store, owner, "e@x.io", "admin" as never)).error).toMatch(/Owner or Editor/);
    expect(f.rows[0].role).toBe("editor");
  });

  it("needs a password of 10 or more characters", () => {
    expect(checkPassword("short")).toMatch(/10/);
    expect(checkPassword("long-enough-1")).toBeNull();
  });
  it("lets an owner add a person who must change the first password", async () => {
    const f = fakeStore();
    expect(await addUser(f.store, owner, { email: "New@X.io ", name: "  Nia  New ", role: "editor", password: "first-pass-123" })).toEqual({});
    expect(f.rows[0]).toMatchObject({ email: "new@x.io", name: "Nia New", role: "editor", must_change_password: true });
  });
  it("needs a name of 1 to 100 characters when adding a person", async () => {
    const f = fakeStore();
    expect((await addUser(f.store, owner, { email: "n@x.io", name: "   ", role: "editor", password: "first-pass-123" })).error).toMatch(/name/i);
    expect((await addUser(f.store, owner, { email: "n@x.io", name: "x".repeat(101), role: "editor", password: "first-pass-123" })).error).toMatch(/100/);
    expect(f.log).toEqual([]);
  });
  it("lets an owner set anyone's name, their own included; an editor cannot", async () => {
    const f = fakeStore([{ email: "e@x.io", name: null, user_id: "u-e@x.io", role: "editor", must_change_password: false, disabled_at: null }]);
    expect(await renameUser(f.store, owner, "E@x.io", " Eli  Editor ")).toEqual({});
    expect(f.rows[0].name).toBe("Eli Editor");
    expect((await renameUser(f.store, editor, "e@x.io", "Someone")).error).toMatch(/owner/i);
    expect((await renameUser(f.store, owner, "e@x.io", "")).error).toMatch(/name/i);
    expect((await renameUser(f.store, owner, "nobody@x.io", "Nobody")).error).toMatch(/not in the list/);
  });
  it("refuses an editor", async () => {
    const f = fakeStore();
    expect((await addUser(f.store, editor, { email: "n@x.io", name: "Nia", role: "editor", password: "first-pass-123" })).error).toMatch(/owner/i);
    expect(f.log).toEqual([]);
  });
  it("deletes the auth user again when the people row fails", async () => {
    const f = fakeStore([], { insert: true });
    expect((await addUser(f.store, owner, { email: "n@x.io", name: "Nia", role: "editor", password: "first-pass-123" })).error).toBeTruthy();
    expect(f.log).toEqual(["create n@x.io", "delete u-n@x.io"]);
    expect(f.auth.size).toBe(0);
  });
  it("never lets an owner demote or disable themselves", async () => {
    const f = fakeStore([{ email: "o@x.io", user_id: "u-o@x.io", role: "owner", must_change_password: false, disabled_at: null }]);
    expect((await setRole(f.store, owner, "o@x.io", "editor")).error).toBeTruthy();
    expect((await disableUser(f.store, owner, "o@x.io")).error).toBeTruthy();
    expect(f.rows[0]).toMatchObject({ role: "owner", disabled_at: null });
  });
  it("resets a password and asks for a new one at next sign-in", async () => {
    const f = fakeStore([{ email: "e@x.io", user_id: "u-e@x.io", role: "editor", must_change_password: false, disabled_at: null }]);
    expect(await resetPassword(f.store, owner, "e@x.io", "temporary-pass-9")).toEqual({});
    expect(f.auth.get("u-e@x.io")).toBe("temporary-pass-9");
    expect(f.rows[0].must_change_password).toBe(true);
  });
  it("gives one message for a wrong password and an unknown email", () => {
    expect(signInMessage("Invalid login credentials")).toBe(SIGN_IN_ERROR);
    expect(signInMessage("User not found")).toBe(SIGN_IN_ERROR);
  });
  it("turning someone off also blocks their sign-in, and an Owner can turn them back on", async () => {
    const f = fakeStore([{ email: "e@x.io", user_id: "u-e@x.io", role: "editor", must_change_password: false, disabled_at: null }]);
    expect(await disableUser(f.store, owner, "e@x.io")).toEqual({});
    expect(f.rows[0].disabled_at).not.toBeNull();
    expect(f.banned.has("u-e@x.io")).toBe(true);
    expect((await enableUser(f.store, editor, "e@x.io")).error).toMatch(/owner/i);
    expect(await enableUser(f.store, owner, "e@x.io")).toEqual({});
    expect(f.rows[0].disabled_at).toBeNull();
    expect(f.banned.has("u-e@x.io")).toBe(false);
  });
  it("refuses to turn on someone who is not turned off", async () => {
    const f = fakeStore([{ email: "e@x.io", user_id: "u-e@x.io", role: "editor", must_change_password: false, disabled_at: null }]);
    expect((await enableUser(f.store, owner, "e@x.io")).error).toBeTruthy();
  });
});
