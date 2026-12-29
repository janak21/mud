import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { DEMO_COOKIE, DEMO_USER, isDemo } from "@/lib/demo";
import { adminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { AppUser, Role, UserStore } from "@/lib/users";

// The signed-in person, or null when signed out, not listed, or turned off. Once per request (cache): the layout and the page
// both ask, and a server action asks again in its own request, so a turn-off or a role change still takes effect at once.
export const getAppUser = cache(async (): Promise<AppUser | null> => {
  const supabase = await createClient();
  // the demo has no accounts: everyone is Guest, and the key the app reads with says so to the database as well
  const sub = isDemo() ? ((await cookies()).has(DEMO_COOKIE) ? DEMO_USER : undefined) : (await supabase.auth.getClaims()).data?.claims?.sub;
  if (!sub) return null;
  const { data: row } = await supabase.from("app_users").select("email, name, role, must_change_password, disabled_at").eq("user_id", sub).maybeSingle();
  if (!row || row.disabled_at) return null;
  return { userId: sub, email: row.email, name: row.name, role: row.role as Role, mustChangePassword: row.must_change_password };
});

// The signed-in person for a write: listed, turned on, and past the first password.
export async function requireMember(): Promise<AppUser> {
  const me = await getAppUser();
  if (!me || me.mustChangePassword) throw new Error("sign in first");
  return me;
}

export async function requireOwner(): Promise<AppUser> {
  const me = await requireMember();
  if (me.role !== "owner") throw new Error("owners only");
  return me;
}

export function supabaseUserStore(): UserStore {
  const admin = adminClient();
  return {
    async createAuthUser(email, password) {
      const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      return error || !data.user ? { error: error?.message ?? "could not create the sign-in" } : { id: data.user.id };
    },
    async deleteAuthUser(id) {
      const { error } = await admin.auth.admin.deleteUser(id);
      return error ? { error: error.message } : {};
    },
    async setAuthPassword(id, password) {
      const { error } = await admin.auth.admin.updateUserById(id, { password });
      return error ? { error: error.message } : {};
    },
    async setBanned(id, banned) {
      // "none" lifts the ban; 100 years stands for "until an Owner turns them back on"
      const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: banned ? "876000h" : "none" });
      return error ? { error: error.message } : {};
    },
    async findUser(email) {
      const { data } = await admin.from("app_users").select("email, name, user_id, role, must_change_password, disabled_at").eq("email", email).maybeSingle();
      return data ? { ...data, user_id: data.user_id ?? "", role: data.role as Role } : null;
    },
    async insertUser(row) {
      const { error } = await admin.from("app_users").insert(row);
      return error ? { error: error.message } : {};
    },
    async updateUser(email, patch) {
      const { error } = await admin.from("app_users").update(patch).eq("email", email);
      return error ? { error: error.message } : {};
    },
  };
}
