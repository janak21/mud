"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { live } from "@/lib/live";
import { EditIcon, PassIcon, SuggestionIcon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { History, QaList } from "@/components/panel/sections";
import { PromptButton } from "@/components/panel/prompt-sheet";
import { runLine as lineFor, type RunLineInput } from "@/lib/run-line";
import { cn } from "@/lib/utils";
import { capFor, draftQa, type QaContext } from "@/lib/draft-qa";
import type { PanelDraft } from "@/lib/panel";
import { acceptSuggestionAction, rejectSuggestionAction, saveDraftAction } from "@/app/(app)/c/[campaign]/actions";

export function DraftBadges({ draft }: { draft: PanelDraft }) {
  return (
    <>
      {draft.contactId
        ? draft.humanEdited ? <Badge variant="info">Edited for this contact</Badge> : <Badge variant="grey">Follows the company email</Badge>
        : draft.humanEdited ? <Badge variant="info">Edited</Badge> : null}
      {draft.suggestion ? <Badge variant="warning"><SuggestionIcon />Engine suggestion</Badge> : null}
    </>
  );
}

// Words used against the campaign's cap, as a short bar: the number is exact, the bar shows how close it is at a glance.
function WordMeter({ words, cap }: { words: number; cap: number | null }) {
  const over = cap !== null && words > cap;
  return (
    <span className={cn("num flex items-center gap-2 text-xs", over ? "text-warning" : "text-muted-foreground")} title={cap ? `${words} of ${cap} words` : `${words} words`}>
      {cap ? (
        <span className="h-1 w-12 overflow-hidden rounded-full bg-active">
          <span className={cn("block h-full rounded-full transition-[width] duration-(--moderate) ease-spring", over ? "bg-warning" : "bg-foreground/40")}
                style={{ width: `${Math.min(100, (words / cap) * 100)}%` }} />
        </span>
      ) : null}
      {words}{cap ? `/${cap}` : ""}
    </span>
  );
}

type Res = { error?: string; ok?: string };

export function DraftCard({ draft, qa, campaign, isOwner, followers = 0, companyId, promptNote, runLine }: {
  draft: PanelDraft; qa: QaContext; campaign: string; isOwner: boolean; followers?: number;
  companyId?: string; promptNote?: string; // email cards: the prompt button (a contact card passes its company)
  runLine?: RunLineInput; // company email cards only
}) {
  const [editing, setEditing] = useState(false);
  const [subject, setSubject] = useState(draft.subject ?? "");
  const [body, setBody] = useState(draft.body);
  const [msg, setMsg] = useState<Res>({});
  const [pending, start] = useTransition();
  const hasSubject = draft.channel === "email" && (draft.subject !== null || draft.step === 1); // LinkedIn messages have no subject
  const text = editing ? { subject: hasSubject ? subject || null : null, body } : { subject: draft.subject, body: draft.body };
  const result = draftQa({ step: draft.step, channel: draft.channel, proof_id: draft.proofId, ...text }, qa); // live while typing
  const cap = capFor(draft.step, draft.channel, qa);
  const run = (fn: () => Promise<Res>, after?: () => void) => start(async () => {
    let r: Res;
    try { r = await fn(); } catch { r = { error: "Could not reach the app. Your text is still here: reload the page or sign in again, then try once more." }; } // a thrown action must not lose unsaved text
    setMsg(r.error ? r : {}); // the success message is the toast; an error also stays here
    if (r.error) toast.error(r.error); else if (r.ok) toast.success(r.ok);
    if (!r.error) { after?.(); live.changed(); }
  });
  const edit = () => { setSubject(draft.subject ?? ""); setBody(draft.body); setMsg({}); setEditing(true); };
  return (
    <article className={cn("rounded-xl bg-surface-3 shadow-2 transition-shadow duration-(--fast)", editing && "shadow-[0_0_0_1px_var(--ring),var(--sh-3)]")}>
      <header className="flex flex-wrap items-center gap-1.5 px-4 pt-3">
        <span className="mr-1 text-xs font-semibold" title={runLine !== undefined ? lineFor(runLine) : undefined}>{draft.channel === "email" ? `Email ${draft.step}` : `Message ${draft.step}`}</span>
        <DraftBadges draft={draft} />
        <span className="ml-auto flex items-center gap-2">
          <WordMeter words={result.words} cap={cap ?? null} />
          {!result.errors.length ? <span role="img" aria-label="QA passed" title="QA passed" className="flex text-success"><PassIcon className="size-3.5" /></span> : null}
        </span>
      </header>
      <div className="px-4 pt-3 pb-3">
        {editing ? (
          <div className="space-y-2">
            {hasSubject ? <Input aria-label="Subject" placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} className="font-[550]" /> : null}
            <Textarea aria-label={`Email ${draft.step}`} value={body} onChange={(e) => setBody(e.target.value)} autoFocus />
          </div>
        ) : (
          <>
            {draft.subject ? <p className="mb-2 text-base font-semibold tracking-[-0.005em]">{draft.subject}</p> : null}
            <p className="max-w-[68ch] whitespace-pre-line leading-[1.375rem]">{draft.body}</p>
          </>
        )}
      </div>
      {result.errors.length || msg.error ? (
        <div className="space-y-2 px-4 pb-3">
          <QaList errors={result.errors} blocking={result.blocking} />
          {msg.error ? <p role="alert" className="text-xs text-destructive">{msg.error}</p> : null}
        </div>
      ) : null}
      <footer className="flex flex-wrap items-center gap-2 border-t px-4 py-2.5">
        {editing ? (
          <>
            <Button size="sm" disabled={pending}
                    onClick={() => run(() => saveDraftAction({ campaign, draftId: draft.draftId, subject: hasSubject ? subject : null, body, base: { subject: draft.subject, body: draft.body } }), () => setEditing(false))}>
              {draft.contactId ? "Save for this contact only" : followers ? `Save for the company and ${followers} contacts that follow it` : "Save for the company"}
            </Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => { setEditing(false); setMsg({}); }}>Cancel</Button>
          </>
        ) : <Button size="sm" variant="outline" onClick={edit}><EditIcon />Edit</Button>}
        <div className="ml-auto flex items-center gap-1">
          {companyId ? <PromptButton campaign={campaign} companyId={companyId} step={draft.step} note={promptNote} /> : null}
          <History items={draft.history} />
        </div>
      </footer>
      {draft.suggestion ? (
        <div className="space-y-2 border-t bg-warning/6 px-4 py-3">
          <p className="flex items-center gap-1.5 text-xs font-[550] text-warning">
            <SuggestionIcon className="size-3.5" />The engine wrote a new version{draft.suggestion.proofId !== draft.proofId ? " with a different proof line" : ""}
          </p>
          {draft.suggestion.subject ? <p className="font-semibold">{draft.suggestion.subject}</p> : null}
          <p className="max-w-[68ch] whitespace-pre-line leading-[1.375rem]">{draft.suggestion.body}</p>
          {isOwner ? (
            <div className="flex flex-wrap gap-2 pt-1">
              <Button size="sm" disabled={pending} onClick={() => run(() => acceptSuggestionAction({ campaign, draftId: draft.draftId, seen: draft.suggestion!.body }))}>Use the engine version</Button>
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => rejectSuggestionAction({ campaign, draftId: draft.draftId }))}>Keep the current text</Button>
            </div>
          ) : <p className="text-xs text-muted-foreground">An Owner can accept or reject this.</p>}
        </div>
      ) : null}
    </article>
  );
}
