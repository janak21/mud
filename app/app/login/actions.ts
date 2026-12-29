"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DEMO_COOKIE, isDemo } from "@/lib/demo";
import { createClient } from "@/lib/supabase/server";
import { signInMessage } from "@/lib/users";

export async function signIn(_prev: { error?: string; email?: string }, form: FormData): Promise<{ error?: string; email?: string }> {
  if (isDemo()) redirect("/demo");
  const supabase = await createClient();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const { error } = await supabase.auth.signInWithPassword({ email, password: String(form.get("password") ?? "") });
  if (error) return { error: signInMessage(error.message), email }; // React clears the form after an action: the email comes back, the password never does
  redirect("/");
}

export async function signOut() {
  if (isDemo()) { (await cookies()).delete(DEMO_COOKIE); redirect("/login"); }
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
