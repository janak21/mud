"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/password-input";
import { Label } from "@/components/ui/label";
import { changePassword } from "./actions";

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, {});
  return (
    <form action={action} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="password">New password (10 or more characters)</Label>
        <PasswordInput id="password" name="password" autoComplete="new-password" required minLength={10} autoFocus />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="confirm">New password again</Label>
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" required minLength={10} />
      </div>
      {state.error ? <p className="text-sm text-destructive" role="alert">{state.error}</p> : null}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>Save password</Button>
    </form>
  );
}
