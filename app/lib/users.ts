// Who may sign in, and the rules for changing that. Pure rules over a UserStore, so the tests need no Supabase.
export type Role = "owner" | "editor";
// name: null for people added before names existed; the app shows the email for them
export type AppUser = { userId: string; email: string; name: string | null; role: Role; mustChangePassword: boolean };
type Result = { error?: string };
type PeopleRow = { email: string; name: string | null; user_id: string; role: Role; must_change_password: boolean; disabled_at: string | null };

export type UserStore = {
  createAuthUser(email: string, password: string): Promise<{ id: string } | { error: string }>;
  deleteAuthUser(id: string): Promise<Result>;
  setAuthPassword(id: string, password: string): Promise<Result>;
  setBanned(id: string, banned: boolean): Promise<Result>; // a banned person cannot sign in or refresh a session
  findUser(email: string): Promise<PeopleRow | null>;
  insertUser(row: Omit<PeopleRow, "disabled_at"> & { created_by: string }): Promise<Result>;
  updateUser(email: string, patch: Partial<Pick<PeopleRow, "name" | "role" | "must_change_password" | "disabled_at">>): Promise<Result>;
};

export const SIGN_IN_ERROR = "Wrong email or password.";
// One message for every failure, so the sign-in page does not show who has an account.
export function signInMessage(supabaseError: string): string {
  void supabaseError; // logged nowhere on purpose: the reason (unknown email or wrong password) stays private
  return SIGN_IN_ERROR;
}

export function checkPassword(p: string): string | null {
  return p.length >= 10 ? null : "Use 10 or more characters.";
}

const norm = (email: string) => email.trim().toLowerCase();
// A name as people type it, with runs of spaces closed up; the database allows 1 to 100 characters.
const cleanName = (name: string) => name.trim().replace(/\s+/g, " ");
function checkName(name: string): string | null {
  if (!name) return "Write the person's name.";
  return name.length <= 100 ? null : "Keep the name to 100 characters or fewer.";
}
const ownersOnly = (actor: AppUser): Result | null => (actor.role === "owner" ? null : { error: "Only an Owner can do this." });

export async function addUser(store: UserStore, actor: AppUser, input: { email: string; name: string; role: Role; password: string }): Promise<Result> {
  const no = ownersOnly(actor);
  if (no) return no;
  const email = norm(input.email);
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) return { error: "Write a full email address." };
  const name = cleanName(input.name);
  const badName = checkName(name);
  if (badName) return { error: badName };
  if (input.role !== "owner" && input.role !== "editor") return { error: "Choose Owner or Editor." };
  const weak = checkPassword(input.password);
  if (weak) return { error: weak };
  if (await store.findUser(email)) return { error: "This person is already in the list." };
  const made = await store.createAuthUser(email, input.password);
  if ("error" in made) return { error: made.error };
  const saved = await store.insertUser({ email, name, user_id: made.id, role: input.role, must_change_password: true, created_by: actor.email });
  if (saved.error) {
    await store.deleteAuthUser(made.id); // no sign-in without a people row
    return { error: saved.error };
  }
  return {};
}

export async function renameUser(store: UserStore, actor: AppUser, email: string, input: string): Promise<Result> {
  const no = ownersOnly(actor);
  if (no) return no;
  const name = cleanName(input);
  const badName = checkName(name);
  if (badName) return { error: badName };
  const row = await store.findUser(norm(email));
  if (!row) return { error: "This person is not in the list." };
  return store.updateUser(row.email, { name });
}

export async function resetPassword(store: UserStore, actor: AppUser, email: string, password: string): Promise<Result> {
  const no = ownersOnly(actor);
  if (no) return no;
  const weak = checkPassword(password);
  if (weak) return { error: weak };
  const row = await store.findUser(norm(email));
  if (!row) return { error: "This person is not in the list." };
  const set = await store.setAuthPassword(row.user_id, password);
  if (set.error) return set;
  return store.updateUser(row.email, { must_change_password: true });
}

export async function setRole(store: UserStore, actor: AppUser, email: string, role: Role): Promise<Result> {
  const no = ownersOnly(actor);
  if (no) return no;
  if (norm(email) === norm(actor.email)) return { error: "You cannot change your own role." };
  if (role !== "owner" && role !== "editor") return { error: "Choose Owner or Editor." };
  if (!(await store.findUser(norm(email)))) return { error: "This person is not in the list." };
  return store.updateUser(norm(email), { role });
}

export async function disableUser(store: UserStore, actor: AppUser, email: string): Promise<Result> {
  const no = ownersOnly(actor);
  if (no) return no;
  if (norm(email) === norm(actor.email)) return { error: "You cannot turn off your own access." };
  const row = await store.findUser(norm(email));
  if (!row) return { error: "This person is not in the list." };
  const ban = await store.setBanned(row.user_id, true);
  if (ban.error) return ban;
  return store.updateUser(row.email, { disabled_at: new Date().toISOString() });
}

export async function enableUser(store: UserStore, actor: AppUser, email: string): Promise<Result> {
  const no = ownersOnly(actor);
  if (no) return no;
  const row = await store.findUser(norm(email));
  if (!row) return { error: "This person is not in the list." };
  if (!row.disabled_at) return { error: "This person is already turned on." };
  const unban = await store.setBanned(row.user_id, false);
  if (unban.error) return unban;
  return store.updateUser(row.email, { disabled_at: null });
}
