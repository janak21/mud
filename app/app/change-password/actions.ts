"use server";
import { redirect } from "next/navigation";
import { getAppUser } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { checkPassword } from "@/lib/users";
import { isDemo } from "@/lib/demo";

export async function changePassword(_prev: { error?: string }, form: FormData): Promise<{ error?: string }> {
  if (isDemo()) redirect("/");
  const me = await getAppUser();
  if (!me) redirect("/login");
  const password = String(form.get("password") ?? "");
  if (password !== String(form.get("confirm") ?? "")) return { error: "The two passwords are not the same." };
  const weak = checkPassword(password);
  if (weak) return { error: weak };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return { error: error.code === "same_password" ? "Choose a password different from the first one."
      : "The password could not be set. Try again, or ask an Owner to set a new first password." };
  }
  const { error: saveError } = await adminClient().from("app_users").update({ must_change_password: false }).eq("user_id", me.userId);
  if (saveError) return { error: "The password is set, but the app could not record it. Sign in again with your new password." };
  redirect("/");
}
