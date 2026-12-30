import { AuthFrame } from "@/components/auth-frame";
import { Button } from "@/components/ui/button";
import { isDemo, REPO_URL } from "@/lib/demo";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic"; // MUD_DEMO is read when the page is asked for, not when the image is built

export default function LoginPage() {
  if (isDemo()) return (
    <AuthFrame title="Mud demo" note="All companies and people here are invented.">
      <Button asChild size="lg" className="w-full"><a href="/demo">Open the demo</a></Button>
      <p className="mt-4 text-muted-foreground"><a href={REPO_URL} className="underline underline-offset-2 hover:text-foreground">Code on GitHub</a></p>
    </AuthFrame>
  );
  return (
    <AuthFrame title="Sign in">
      <LoginForm />
    </AuthFrame>
  );
}
