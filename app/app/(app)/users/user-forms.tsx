"use client";
import { useActionState, useState, useTransition } from "react";
import { toast } from "sonner";
import { AddIcon, EditIcon, MoreIcon, RunIcon, StopIcon, TeamIcon } from "@/components/icons";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { addPerson, changeRole, renamePerson, resetPerson, turnOff, turnOn } from "./actions";

type State = { error?: string; ok?: string };
type Action = (p: State, f: FormData) => Promise<State>;

// One form in a side sheet. It closes when the save works and says so in a toast; an error stays beside the fields.
function FormSheet({ title, about, submit, action, onClose, children }: {
  title: string; about: string; submit: string; action: Action; onClose: () => void; children: React.ReactNode;
}) {
  const [state, run, pending] = useActionState(async (p: State, f: FormData) => {
    const r = await action(p, f);
    if (r.ok) { toast.success(r.ok); onClose(); }
    return r;
  }, {});
  return (
    <Sheet open onOpenChange={(o) => { if (!o && !pending) onClose(); }}>
      <SheetContent className="gap-0 data-[side=right]:sm:w-[26.25rem]" onInteractOutside={(e) => e.preventDefault()}>
        <form action={run} className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b px-5 py-4 pr-12">
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription className="mt-1">{about}</SheetDescription>
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
            {children}
            {state.error ? <p className="text-sm text-destructive" role="alert">{state.error}</p> : null}
          </div>
          <div className="flex shrink-0 justify-end gap-2 border-t px-5 py-3">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={pending}>{submit}</Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

const Field = ({ id, label, children }: { id: string; label: string; children: React.ReactNode }) => (
  <div className="space-y-1"><Label htmlFor={id}>{label}</Label>{children}</div>
);

export function AddPerson() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}><AddIcon />Add person</Button>
      {open ? (
        <FormSheet title="Add a person" about="They sign in with this first password and set their own." submit="Add person" action={addPerson} onClose={() => setOpen(false)}>
          <Field id="name" label="Name"><Input id="name" name="name" autoFocus autoComplete="off" required maxLength={100} /></Field>
          <Field id="email" label="Email"><Input id="email" name="email" type="email" required /></Field>
          <Field id="role" label="Role">
            <select id="role" name="role" defaultValue="editor" className="h-8 w-full rounded-lg bg-surface-3 px-2.5 text-sm shadow-[inset_0_0_0_1px_var(--input)] outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--ring)]">
              <option value="editor">Editor</option><option value="owner">Owner</option>
            </select>
          </Field>
          <Field id="password" label="First password"><PasswordInput id="password" name="password" required minLength={10} /></Field>
        </FormSheet>
      ) : null}
    </>
  );
}

export type Person = { email: string; name: string | null; owner: boolean; off: boolean };

// Everything an Owner can do to one person, in one menu, so the row stays a plain row. The rules behind each action
// are in lib/users.ts; this only leaves out what cannot apply: nobody changes their own role or turns themselves off.
export function PersonMenu({ person, self }: { person: Person; self: boolean }) {
  const [form, setForm] = useState<"name" | "password" | null>(null);
  const [pending, start] = useTransition();
  const who = person.name ?? person.email;
  const run = (action: Action, role?: string) => start(async () => {
    const f = new FormData();
    f.set("email", person.email);
    if (role) f.set("role", role);
    const r = await action({}, f);
    if (r.error) toast.error(r.error); else toast.success(`${who}: ${r.ok}`);
  });
  const close = () => setForm(null);
  const email = <input type="hidden" name="email" value={person.email} />;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Actions for ${who}`} disabled={pending}
                             className="grid size-7 place-items-center rounded-md text-muted-foreground transition-colors duration-(--fast) hover:bg-hover hover:text-foreground disabled:opacity-50">
          <MoreIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onSelect={() => setForm("name")}><EditIcon />{person.name ? "Change name" : "Add a name"}</DropdownMenuItem>
          {person.off ? null : <DropdownMenuItem onSelect={() => setForm("password")}><EditIcon />Reset password</DropdownMenuItem>}
          {self ? null : <>
            <DropdownMenuItem onSelect={() => run(changeRole, person.owner ? "editor" : "owner")}><TeamIcon />Make {person.owner ? "Editor" : "Owner"}</DropdownMenuItem>
            <DropdownMenuSeparator />
            {person.off
              ? <DropdownMenuItem onSelect={() => run(turnOn)}><RunIcon />Turn back on</DropdownMenuItem>
              : <DropdownMenuItem variant="destructive" onSelect={() => run(turnOff)}><StopIcon />Turn off</DropdownMenuItem>}
          </>}
        </DropdownMenuContent>
      </DropdownMenu>
      {form === "name" ? (
        <FormSheet title={person.name ? "Change name" : "Add a name"} about={person.email} submit="Save name" action={renamePerson} onClose={close}>
          {email}
          <Field id="person-name" label="Name"><Input id="person-name" name="name" defaultValue={person.name ?? ""} autoFocus required maxLength={100} /></Field>
        </FormSheet>
      ) : null}
      {form === "password" ? (
        <FormSheet title="Reset password" about={`${person.email} signs in with this, then sets their own.`} submit="Set password" action={resetPerson} onClose={close}>
          {email}
          <Field id="person-password" label="New first password"><PasswordInput id="person-password" name="password" autoFocus minLength={10} required /></Field>
        </FormSheet>
      ) : null}
    </>
  );
}
