import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth-frame";
import { getAppUser } from "@/lib/auth";
import { PasswordForm } from "./password-form";

export default async function ChangePasswordPage() {
  if (!(await getAppUser())) redirect("/login");
  return (
    <AuthFrame title="Set your password" note="Replace your temporary password.">
      <PasswordForm />
    </AuthFrame>
  );
}
