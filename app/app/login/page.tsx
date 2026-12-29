import { AuthFrame } from "@/components/auth-frame";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <AuthFrame title="Welcome back">
      <LoginForm />
    </AuthFrame>
  );
}
