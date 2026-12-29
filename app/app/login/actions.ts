"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signInMessage } from "@/lib/users";

export async function signIn(_prev: { error?: string; email?: string }, form: FormData): Promise<{ error?: string; email?: string }> {
  const supabase = await createClient();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const { error } = await supabase.auth.signInWithPassword({ email, password: String(form.get("password") ?? "") });
  if (error) return { error: signInMessage(error.message), email }; // React clears the form after an action: the email comes back, the password never does
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
