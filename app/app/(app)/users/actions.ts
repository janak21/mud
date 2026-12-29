"use server";
import { revalidatePath } from "next/cache";
import { requireOwner, supabaseUserStore } from "@/lib/auth";
import { addUser, disableUser, enableUser, renameUser, resetPassword, setRole, type Role } from "@/lib/users";
import { DEMO_NOTE, isDemo } from "@/lib/demo";

type State = { error?: string; ok?: string };
const done = (r: { error?: string }, ok: string): State => {
  if (!r.error) revalidatePath("/users");
  return r.error ? { error: r.error } : { ok };
};

export async function addPerson(_p: State, f: FormData): Promise<State> {
  if (isDemo()) return { error: DEMO_NOTE };
  const me = await requireOwner();
  const email = String(f.get("email") ?? "");
  return done(await addUser(supabaseUserStore(), me, { email, name: String(f.get("name") ?? ""), role: String(f.get("role")) as Role, password: String(f.get("password") ?? "") }),
              `Added ${email}. Share the first password with them; they set their own at first sign-in.`);
}

export async function renamePerson(_p: State, f: FormData): Promise<State> {
  if (isDemo()) return { error: DEMO_NOTE };
  const me = await requireOwner();
  const r = await renameUser(supabaseUserStore(), me, String(f.get("email")), String(f.get("name") ?? ""));
  if (!r.error) revalidatePath("/", "layout"); // the account menu shows the name on every page
  return done(r, "Name saved.");
}

export async function resetPerson(_p: State, f: FormData): Promise<State> {
  if (isDemo()) return { error: DEMO_NOTE };
  const me = await requireOwner();
  return done(await resetPassword(supabaseUserStore(), me, String(f.get("email")), String(f.get("password") ?? "")), "New first password set.");
}

export async function changeRole(_p: State, f: FormData): Promise<State> {
  if (isDemo()) return { error: DEMO_NOTE };
  const me = await requireOwner();
  return done(await setRole(supabaseUserStore(), me, String(f.get("email")), String(f.get("role")) as Role), "Role changed.");
}

export async function turnOff(_p: State, f: FormData): Promise<State> {
  if (isDemo()) return { error: DEMO_NOTE };
  const me = await requireOwner();
  return done(await disableUser(supabaseUserStore(), me, String(f.get("email"))), "Turned off.");
}

export async function turnOn(_p: State, f: FormData): Promise<State> {
  if (isDemo()) return { error: DEMO_NOTE };
  const me = await requireOwner();
  return done(await enableUser(supabaseUserStore(), me, String(f.get("email"))), "Turned back on.");
}
