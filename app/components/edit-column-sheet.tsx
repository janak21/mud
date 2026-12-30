"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Help } from "@/components/help";
import { useRuns } from "@/components/run-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { waitingTitle } from "@/lib/run-pick";
import { utc } from "@/lib/panel";
import { replacesMost, SCOPES, type Scope } from "@/lib/run-scope";
import { saveColumnAction, stepHistoryAction, type StepVersion } from "@/app/(app)/c/[campaign]/run-actions";

const DEFAULT = "__default"; // the Select needs a value for "no model of its own"; saved as null
type FieldName = "structure" | "wordCap" | "model" | "form";
// the action names the field in its message; anything else shows above the buttons
const fieldOf = (e: string): FieldName => (/instructions/i.test(e) ? "structure" : /word cap/i.test(e) ? "wordCap" : /model/i.test(e) ? "model" : "form");

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-[550]">{label}</span>
      {children}
      {error ? <span role="alert" className="block text-xs text-destructive">{error}</span> : null}
    </label>
  );
}

// Edit column: one step's instructions, word cap and model. Saving changes settings only; nothing runs until a person runs it.
export function EditColumnSheet() {
  const { editing, editorOpen, closeEditor } = useRuns();
  return (
    <Sheet open={editorOpen} onOpenChange={(o) => { if (!o) closeEditor(); }}>
      {/* a new key per opening starts the form from the saved settings */}
      {editing ? <ColumnForm key={editing.opened} /> : null}
    </Sheet>
  );
}

function ColumnForm() {
  const { view, models, llmReady, campaign, editing, closeEditor, runScope, refresh } = useRuns();
  const { step, api, focusedId } = editing!;
  const saved = view.steps.find((s) => s.step === step);
  const start = { structure: saved?.structure ?? "", wordCap: saved?.word_cap == null ? "" : String(saved.word_cap), model: saved?.model || DEFAULT };
  const [f, setF] = useState(start);
  const scopes = SCOPES.filter((s) => s !== "This row" || focusedId);
  const [scope, setScope] = useState<Scope>("First 10 rows in the view");
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [pending, setPending] = useState(false);
  // a save that drops most of the saved instructions waits here for a second click (andRun as first asked)
  const [replacing, setReplacing] = useState<boolean | null>(null);
  const [versions, setVersions] = useState<StepVersion[] | null>(null);
  useEffect(() => {
    let live = true;
    stepHistoryAction({ campaign, step }).then((r) => { if (live) setVersions(r.versions ?? []); }, () => { if (live) setVersions([]); });
    return () => { live = false; };
  }, [campaign, step]);
  const dirty = JSON.stringify(f) !== JSON.stringify(start);
  // what the server would store: surrounding spaces alone are no change
  const norm = (v: typeof f) => [v.structure.trim(), v.wordCap.trim(), v.model];
  const changed = JSON.stringify(norm(f)) !== JSON.stringify(norm(start));
  // the default is the first model; a model saved on the step but no longer listed still shows, so it is not changed by accident
  const options = [...models.slice(1), ...(saved?.model && !models.slice(1).includes(saved.model) ? [saved.model] : [])];

  const save = async (andRun: boolean, sure = false) => {
    // nothing to save: no settings write, so no "waiting for Claude Code" mark
    if (!changed) {
      if (!andRun) toast.success("No change to save.");
      closeEditor();
      if (andRun) void runScope(step, scope, api, focusedId);
      return;
    }
    if (!sure && replacesMost(start.structure, f.structure)) { setReplacing(andRun); return; }
    setReplacing(null);
    setPending(true);
    setErrors({});
    let r: { error?: string; ok?: string };
    try { r = await saveColumnAction({ campaign, step, structure: f.structure, wordCap: f.wordCap.trim() ? Number(f.wordCap) : null, model: f.model === DEFAULT ? null : f.model }); }
    catch { r = { error: "Couldn't reach Mud. Try again." }; }
    setPending(false);
    if (r.error) { setErrors({ [fieldOf(r.error)]: r.error }); toast.error(r.error); return; }
    toast.success(r.ok ?? "Saved.");
    void refresh(); // the header's waiting mark shows without a reload
    closeEditor();
    if (andRun) void runScope(step, scope, api, focusedId);
  };

  return (
    <SheetContent aria-describedby={undefined} className="gap-0" onInteractOutside={(e) => { if (dirty) e.preventDefault(); }}>
      <div className="flex items-center gap-1.5 border-b py-4 pr-14 pl-6">
        <SheetTitle>{step === 1 ? "Edit subject and Email 1" : `Edit Email ${step}`}</SheetTitle>
        <Help text="Every run also follows the voice, proof and tier rules." />
        {view.waiting ? <Badge variant="amber" title={waitingTitle(view.waiting.by)}>Sync pending</Badge> : null}
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
        <Field label="Instructions" error={errors.structure}>
          <Textarea data-autofocus rows={8} maxLength={2000} value={f.structure} aria-invalid={!!errors.structure}
                    onChange={(e) => { setF({ ...f, structure: e.target.value }); setReplacing(null); }} />
        </Field>
        <div className="grid grid-cols-[8rem_1fr] gap-3 max-sm:grid-cols-1">
          <Field label="Word cap" error={errors.wordCap}>
            <Input type="number" min={10} max={300} step={1} value={f.wordCap} aria-invalid={!!errors.wordCap} placeholder="Default"
                   onChange={(e) => setF({ ...f, wordCap: e.target.value })} />
          </Field>
          <Field label="Model" error={errors.model}>
            {models.length ? (
              <Select value={f.model} onValueChange={(model) => setF({ ...f, model })}>
                <SelectTrigger className="w-full" aria-invalid={!!errors.model}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={DEFAULT}>{models[0]} (default)</SelectItem>
                  {options.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : <p className="flex h-8 items-center text-sm text-muted-foreground">No AI model is set up</p>}
          </Field>
        </div>
        {versions?.length ? (
          <section className="space-y-1.5 border-t pt-4">
            <h3 className="text-xs font-[550]">Earlier versions</h3>
              <ul className="divide-y">
                {versions.map((v) => (
                  <li key={v.editedAt} className="space-y-1.5 py-2.5">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="min-w-0 flex-1 truncate">{v.editedBy}</span><span className="num shrink-0">{utc(v.editedAt)}</span>
                      <Button size="sm" variant="ghost" title="Nothing changes until you save"
                              onClick={() => { setF({ structure: v.structure, wordCap: v.wordCap == null ? "" : String(v.wordCap), model: v.model || DEFAULT }); setReplacing(null); }}>
                        Use this version
                      </Button>
                    </div>
                    <p className="line-clamp-4 text-sm whitespace-pre-line text-foreground/85">{v.structure || <span className="text-faint">No instructions</span>}</p>
                  </li>
                ))}
              </ul>
          </section>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t px-6 py-3">
        {errors.form ? <p role="alert" className="w-full text-xs text-destructive">{errors.form}</p> : null}
        {replacing !== null ? (
          <div role="alert" className="flex w-full flex-wrap items-center gap-2 rounded-lg bg-(--tag-amber) px-3 py-2 text-xs text-(--tag-amber-ink)">
            <p className="min-w-0 flex-1">This replaces most of the saved instructions.</p>
            <Button size="sm" variant="outline" disabled={pending} onClick={() => save(replacing, true)}>{replacing ? "Replace and run" : "Replace instructions"}</Button>
          </div>
        ) : null}
        <Button variant="outline" size="sm" disabled={pending} onClick={() => save(false)}>Save settings</Button>
        <div className="ml-auto flex items-center gap-2">
          {llmReady ? (
            <Select value={scope} onValueChange={(s) => setScope(s as Scope)}>
              <SelectTrigger size="sm" aria-label="Rows to run"><SelectValue /></SelectTrigger>
              <SelectContent>{scopes.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
            </Select>
          ) : <span className="text-xs text-muted-foreground">No AI key is set up</span>}
          <Button size="sm" disabled={pending || !llmReady} onClick={() => save(true)}>Save and run</Button>
        </div>
      </div>
    </SheetContent>
  );
}
