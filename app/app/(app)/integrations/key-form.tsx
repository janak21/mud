"use client";
// Paste a sequencer's API key. The field is masked, never filled from the server (a saved key is not sent back), and
// cleared after the save.
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/password-input";
import { removeSequencerKeyAction, saveSequencerKeyAction } from "./actions";

const Msg = ({ s }: { s: { error?: string; ok?: string } }) =>
  s.error ? <p className="text-sm text-destructive" role="alert">{s.error}</p> : s.ok ? <p className="text-sm text-success" role="status">{s.ok}</p> : null;

export function KeyForm({ dest, label, saved }: { dest: "instantly" | "outflo"; label: string; saved: boolean }) {
  const [state, action, pending] = useActionState(saveSequencerKeyAction, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="dest" value={dest} />
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-full max-w-sm">
          <PasswordInput name="key" required autoComplete="off" spellCheck={false} aria-label={`${label} API key`}
            placeholder={saved ? "Paste a new key to replace it" : `Paste the ${label} API key`} />
        </div>
        <Button size="sm" variant={saved ? "outline" : "default"} disabled={pending}>{pending ? `Checking with ${label}…` : saved ? "Replace key" : "Save key"}</Button>
      </div>
      <Msg s={state} />
    </form>
  );
}

export function RemoveKeyButton({ dest }: { dest: "instantly" | "outflo" }) {
  const [state, action, pending] = useActionState(removeSequencerKeyAction, {});
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="dest" value={dest} />
      <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={pending}>Remove key</Button>
      <Msg s={state} />
    </form>
  );
}
