import { AuthFrame } from "@/components/auth-frame";
import { Button } from "@/components/ui/button";
import { isDemo, REPO_URL } from "@/lib/demo";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic"; // MUD_DEMO is read when the page is asked for, not when the image is built

export default function LoginPage() {
  if (isDemo()) return (
    <AuthFrame title="See Mud at work" note="An outbound engine that has to prove what it says. This demo runs on invented companies and people, and nothing you do here is saved.">
      <Button asChild size="lg" className="w-full"><a href="/demo">Open the demo</a></Button>
      <p className="mt-4 text-muted-foreground">No account needed. <a href={REPO_URL} className="underline underline-offset-2 hover:text-foreground">Read the code on GitHub</a></p>
    </AuthFrame>
  );
  return (
    <AuthFrame title="Welcome back">
      <LoginForm />
    </AuthFrame>
  );
}
