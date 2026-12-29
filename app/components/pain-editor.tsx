"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AddIcon, CheckIcon, EditIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PERSONAS } from "@/lib/cells";
import { personaLabel } from "@/lib/panel";
import type { PainForm, SignalForm, SourceOption } from "@/lib/pain-edit";
import { savePainAction } from "@/app/(app)/pains/actions";
import { cn } from "@/lib/utils";

type Proof = { id: string; customer: string; line: string };

const BLANK: PainForm = { id: null, name: "", definition: "", severity: 2, angle: "", mechanism: "", objects: [], leadPersonas: [], secondaryPersonas: [], proofs: [], signals: [] };
const newSignal = (source: string): SignalForm => ({ id: null, signal: "", source, weight: "weak", active: true, requires: [] });
const toggled = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

// A labelled field. The hint says what the engine does with the value, so nobody has to open the YAML to know.
function Field({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="block text-xs font-[550]">{label}</span>
      {children}
      {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

// A small set of choices, one or many, as pressable chips.
function Chips({ options, value, onChange, label }: { options: [string, string][]; value: string[]; onChange: (v: string[]) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map(([id, text]) => {
        const on = value.includes(id);
        return (
          <button key={id} type="button" aria-pressed={on} onClick={() => onChange(toggled(value, id))}
                  className={cn("h-7 rounded-lg px-2.5 text-xs transition-[background-color,box-shadow,color] duration-(--fast) ease-spring",
                    on ? "bg-primary text-primary-foreground" : "text-muted-foreground shadow-[inset_0_0_0_1px_var(--input)] hover:text-foreground")}>
            {text}
          </button>
        );
      })}
    </div>
  );
}

const select = "h-8 w-full rounded-lg bg-surface-3 px-2 text-sm shadow-[inset_0_0_0_1px_var(--input)] outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--ring),0_0_0_3px_color-mix(in_oklab,var(--ring)_22%,transparent)]";

function SignalRow({ s, n, others, sources, onChange }: {
  s: SignalForm; n: number; others: SignalForm[]; sources: SourceOption[]; onChange: (s: SignalForm) => void;
}) {
  const named = others.filter((o) => o.id); // a signal can only need one that is saved (it has an id to point at)
  return (
    <li className={cn("space-y-2.5 rounded-xl bg-surface-3 p-3 shadow-2", !s.active && "opacity-70")}>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="num font-mono">{s.id ?? "New"}</span>
        <span className="ml-auto flex items-center gap-2">
          {s.active ? "On" : "Off"}
          <button type="button" role="switch" aria-checked={s.active} aria-label={`Signal ${n} on`} onClick={() => onChange({ ...s, active: !s.active })}
                  className={cn("relative h-4 w-7 rounded-full transition-colors duration-(--fast)", s.active ? "bg-primary" : "bg-active")}>
            <span className={cn("absolute top-0.5 left-0.5 size-3 rounded-full bg-background shadow-2 transition-transform duration-(--moderate) ease-spring", s.active && "translate-x-3")} />
          </button>
        </span>
      </div>
      <Textarea aria-label={`Signal ${n}`} rows={2} maxLength={300} value={s.signal} placeholder="What the engine looks for, in a few words"
                onChange={(e) => onChange({ ...s, signal: e.target.value })} />
      <div className="grid grid-cols-[1fr_auto_auto] items-center gap-2">
        <select aria-label={`Signal ${n} source`} className={select} value={s.source} onChange={(e) => onChange({ ...s, source: e.target.value })}>
          {sources.map((o) => <option key={o.id} value={o.id}>{o.description}</option>)}
        </select>
        <div role="radiogroup" aria-label={`Signal ${n} weight`} className="flex h-8 rounded-lg p-0.5 shadow-[inset_0_0_0_1px_var(--input)]">
          {(["strong", "weak"] as const).map((w) => (
            <button key={w} type="button" role="radio" aria-checked={s.weight === w} onClick={() => onChange({ ...s, weight: w })}
                    className={cn("rounded-md px-2.5 text-xs transition-colors duration-(--fast)", s.weight === w ? "bg-active font-[550] text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {w === "strong" ? "Strong" : "Weak"}
            </button>
          ))}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild disabled={!named.length}>
            <Button type="button" variant="outline" size="sm" title="Count this signal only when the signals it needs are also found">
              Needs{s.requires.length ? <span className="num text-xs text-muted-foreground">{s.requires.length}</span> : null}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuLabel>Counts only when these are also found</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {named.map((o) => (
              <DropdownMenuCheckboxItem key={o.id} checked={s.requires.includes(o.id!)} onSelect={(e) => e.preventDefault()}
                                        onCheckedChange={() => onChange({ ...s, requires: toggled(s.requires, o.id!) })}>
                <span className="line-clamp-2">{o.signal}</span>
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

// Edits one pain, or adds a new one, in a side sheet. Saving writes Supabase; the next Claude Code session pulls it into the YAML.
export function PainEditor({ pain, sources, proofs, product }: { pain: PainForm | null; sources: SourceOption[]; proofs: Proof[]; product: string }) {
  const start = pain ?? BLANK;
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<PainForm>(start);
  const [objects, setObjects] = useState(start.objects.join(", "));
  const [error, setError] = useState("");
  const [pending, run] = useTransition();
  const dirty = JSON.stringify({ ...f, objects }) !== JSON.stringify({ ...start, objects: start.objects.join(", ") });
  const set = <K extends keyof PainForm>(k: K, v: PainForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const setSignal = (i: number, s: SignalForm) => set("signals", f.signals.map((x, j) => (j === i ? s : x)));
  const personas = PERSONAS.map((p) => [p, personaLabel(p)] as [string, string]);

  const onOpen = (o: boolean) => {
    if (o) { setF(start); setObjects(start.objects.join(", ")); setError(""); }
    setOpen(o);
  };
  const save = () => run(async () => {
    let r: { error?: string; ok?: string };
    try { r = await savePainAction({ ...f, objects: objects.split(",").map((o) => o.trim()).filter(Boolean) }); }
    catch { r = { error: "Could not reach the app. Your changes are still here: reload or sign in again, then save once more." }; }
    if (r.error) { setError(r.error); toast.error(r.error); return; }
    toast.success(r.ok ?? "Saved.");
    setOpen(false);
  });

  return (
    <Sheet open={open} onOpenChange={onOpen}>
      <SheetTrigger asChild>
        {pain ? <Button variant="ghost" size="sm"><EditIcon />Edit</Button> : <Button size="sm"><AddIcon />New pain</Button>}
      </SheetTrigger>
      <SheetContent className="gap-0" onInteractOutside={(e) => { if (dirty) e.preventDefault(); }}>
        <div className="border-b px-6 pt-5 pb-4">
          <p className="mb-1 text-xs text-muted-foreground">Pain library{pain ? ` · Pain ${pain.id}` : ""}</p>
          <SheetTitle>{pain ? pain.name : "New pain"}</SheetTitle>
          <SheetDescription className="mt-1">Saves to Supabase now. Claude Code adds it to pain_library.yaml at the start of its next session, before any campaign runs.</SheetDescription>
        </div>

        <div className="min-h-0 flex-1 space-y-7 overflow-y-auto px-6 py-5">
          <section className="space-y-4">
            <div className="grid grid-cols-[1fr_auto] gap-3">
              <Field label="Name"><Input value={f.name} maxLength={80} onChange={(e) => set("name", e.target.value)} placeholder="Alert noise" /></Field>
              <Field label="Severity">
                <div role="radiogroup" aria-label="Severity" className="flex h-8 rounded-lg p-0.5 shadow-[inset_0_0_0_1px_var(--input)]">
                  {[1, 2, 3].map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={f.severity === n} onClick={() => set("severity", n)}
                            className={cn("num w-8 rounded-md text-xs transition-colors duration-(--fast)", f.severity === n ? "bg-active font-[550] text-foreground" : "text-muted-foreground hover:text-foreground")}>{n}</button>
                  ))}
                </div>
              </Field>
            </div>
            <Field label="Definition" hint="What goes wrong for the company, in one or two sentences.">
              <Textarea rows={3} maxLength={600} value={f.definition} onChange={(e) => set("definition", e.target.value)} />
            </Field>
            <Field label="Angle" hint="The short line the email leads with.">
              <Input maxLength={120} value={f.angle} onChange={(e) => set("angle", e.target.value)} placeholder="Pages that wake everyone" />
            </Field>
            <Field label={`How ${product} fixes it`} hint="The mechanism line. It must answer the pain line.">
              <Textarea rows={3} maxLength={600} value={f.mechanism} onChange={(e) => set("mechanism", e.target.value)} />
            </Field>
            <Field label={`${product} objects`} hint="Comma-separated: the exact objects the email names, for example charge, plan.">
              <Input value={objects} onChange={(e) => setObjects(e.target.value)} placeholder="alert group, rota" />
            </Field>
          </section>

          <section className="space-y-4">
            <div className="space-y-1.5"><p className="text-xs font-[550]">Lead personas</p><Chips label="Lead personas" options={personas} value={f.leadPersonas} onChange={(v) => set("leadPersonas", v)} /></div>
            <div className="space-y-1.5"><p className="text-xs font-[550]">Other personas</p><Chips label="Other personas" options={personas} value={f.secondaryPersonas} onChange={(v) => set("secondaryPersonas", v)} /></div>
          </section>

          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h3 className="text-sm font-semibold">Signals</h3>
              <span className="text-xs text-muted-foreground">Strong counts alone. Weak only supports.</span>
            </div>
            <ol className="space-y-2">
              {f.signals.map((s, i) => (
                <SignalRow key={s.id ?? `new-${i}`} s={s} n={i + 1} others={f.signals.filter((_, j) => j !== i)} sources={sources} onChange={(v) => setSignal(i, v)} />
              ))}
            </ol>
            <Button type="button" variant="outline" size="sm" onClick={() => set("signals", [...f.signals, newSignal(sources[0]?.id ?? "")])}><AddIcon />Add signal</Button>
          </section>

          <section className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold">Proof lines</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">Used when this pain is diagnosed. With none approved for a campaign, the email uses the named customers line.</p>
            </div>
            <ul className="space-y-1">
              {proofs.map((p) => {
                const on = f.proofs.includes(p.id);
                return (
                  <li key={p.id}>
                    <button type="button" aria-pressed={on} onClick={() => set("proofs", toggled(f.proofs, p.id))}
                            className={cn("flex w-full gap-3 rounded-lg px-2.5 py-2 text-left transition-colors duration-(--fast) hover:bg-hover", on && "bg-active")}>
                      <span aria-hidden className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-[4px] shadow-[inset_0_0_0_1px_var(--input)]", on && "bg-primary shadow-none")}>
                        {on ? <CheckIcon className="size-3 text-primary-foreground" strokeWidth={2.5} /> : null}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-[550]">{p.customer} <span className="font-mono font-normal text-faint">{p.id}</span></span>
                        <span className="line-clamp-2 text-xs text-muted-foreground">{p.line}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        <div className="flex items-center gap-2 border-t px-6 py-3">
          {error ? <p role="alert" className="mr-auto line-clamp-2 text-xs text-destructive">{error}</p> : <p className="mr-auto text-xs text-muted-foreground">{dirty ? "Unsaved changes" : "No changes"}</p>}
          <Button variant="ghost" size="sm" onClick={() => onOpen(false)}>Cancel</Button>
          <Button size="sm" disabled={pending || !dirty} onClick={save}>{pending ? "Saving…" : pain ? "Save" : "Add pain"}</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
