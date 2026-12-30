"use client";
// Push to sequencer: the confirm step. It shows who goes and who is left out and why, then pushes exactly that list
// into a new draft campaign (or downloads the Instantly CSV). Nothing leaves the app before the person says so here.
import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Help } from "@/components/help";
import { DownloadIcon, LinkedInIcon, SendIcon } from "@/components/icons";
import type { MenuAction } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { previewPushAction, pushAction, type PushSetup } from "@/app/(app)/c/[campaign]/push-actions";
import type { PushMode, Scope } from "@/lib/push";

export type PushRequest = { mode: PushMode; scope: Scope };

// The Actions menu's items for a campaign table; `scope` says which contacts the chosen rows stand for.
export function pushActions<T>(scope: (rows: T[]) => Scope, open: (r: PushRequest) => void): MenuAction<T>[] {
  return [
    { label: "Export Instantly CSV", icon: <DownloadIcon />, run: (rows) => open({ mode: "instantly-csv", scope: scope(rows) }) },
    { label: "Push to Instantly…", icon: <SendIcon />, run: (rows) => open({ mode: "instantly", scope: scope(rows) }) },
    { label: "Push to OutFlo…", icon: <LinkedInIcon />, run: (rows) => open({ mode: "outflo", scope: scope(rows) }) },
  ];
}

const WHAT: Record<PushMode, { verb: string; where: string; how: string }> = {
  instantly: { verb: "Push", where: "Instantly", how: "Creates a draft campaign. Nothing sends until someone starts it in Instantly." },
  outflo: { verb: "Push", where: "OutFlo", how: "Creates a draft campaign with these contacts. Write the messages in OutFlo." },
  "instantly-csv": { verb: "Export", where: "an Instantly CSV", how: "Later pushes to Instantly skip these contacts." },
};

// Closing unmounts it, so every open starts fresh.
export function PushSheet({ campaign, request, onClose }: { campaign: string; request: PushRequest | null; onClose: () => void }) {
  return request ? <PushDialog campaign={campaign} request={request} onClose={onClose} /> : null;
}

function PushDialog({ campaign, request, onClose }: { campaign: string; request: PushRequest; onClose: () => void }) {
  const [setup, setSetup] = useState<PushSetup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(() => `Mud ${campaign} ${new Date().toISOString().slice(0, 10)}`);
  const [sender, setSender] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    previewPushAction({ campaign, mode: request.mode, scope: request.scope })
      .then((r) => { if (live) { if ("error" in r) setError(r.error); else { setSetup(r); if (r.senders?.length === 1) setSender(r.senders[0].id); } } })
      .catch(() => { if (live) setError("Couldn't reach Mud. Try again."); });
    return () => { live = false; };
  }, [request, campaign]);

  const w = WHAT[request.mode], n = setup?.contactIds.length ?? 0;
  const csv = request.mode === "instantly-csv", outflo = request.mode === "outflo";
  const ready = !!setup && n > 0 && setup.keyReady && (csv || !!name.trim()) && (!outflo || !!sender) && !failed.length;

  const go = async () => {
    if (!setup) return;
    setBusy(true);
    const t = toast.loading(csv ? "Exporting…" : outflo ? "Pushing to OutFlo…" : "Pushing to Instantly…");
    let r: Awaited<ReturnType<typeof pushAction>>;
    try { r = await pushAction({ campaign, mode: request.mode, scope: request.scope, expect: setup.contactIds, name, senderId: sender || undefined }); }
    catch { r = { error: "Couldn't reach Mud. Check whether the campaign is there before pushing again." }; }
    setBusy(false);
    if (r.csv) {
      const url = URL.createObjectURL(new Blob([r.csv], { type: "text/csv" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: `${campaign}-instantly-${new Date().toISOString().slice(0, 10)}.csv` });
      a.click(); URL.revokeObjectURL(url);
    }
    if (r.error) toast.error(r.error, { id: t }); else toast.success(r.ok ?? "Done.", { id: t });
    if (r.failed?.length) setFailed(r.failed); else if (!r.error) onClose();
  };

  return (
    <Sheet open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <SheetContent aria-describedby={undefined} className="gap-0" onInteractOutside={(e) => { if (busy) e.preventDefault(); }} onEscapeKeyDown={(e) => { if (busy) e.preventDefault(); }}>
        <div className="flex items-center gap-1.5 border-b py-4 pr-14 pl-6">
          <SheetTitle>{n ? `${w.verb} ${n} ${n === 1 ? "contact" : "contacts"} to ${w.where}?` : `${w.verb} to ${w.where}`}</SheetTitle>
          <Help text={w.how} />
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p>
            : !setup ? <p className="text-sm text-faint">Loading…</p>
            : (<>
              {!setup.keyReady ? (
                <p role="alert" className="rounded-lg bg-(--tag-amber) px-3 py-2 text-xs text-(--tag-amber-ink)">
                  An Owner must add an {w.where} key in <Link href="/integrations" className="underline underline-offset-2">Integrations</Link>.
                </p>
              ) : null}
              {!csv ? (
                <label className="block space-y-1.5">
                  <span className="text-xs font-[550]">Campaign name</span>
                  <Input value={name} maxLength={200} onChange={(e) => setName(e.target.value)} disabled={busy} />
                </label>
              ) : null}
              {outflo && setup.keyReady ? (
                <div className="space-y-1.5">
                  <span className="text-xs font-[550]">LinkedIn account</span>
                  {setup.senders?.length ? (
                    <Select value={sender} onValueChange={setSender} disabled={busy}>
                      <SelectTrigger className="w-full" aria-label="LinkedIn account"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {setup.senders.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}{s.status ? <span className="ml-2 text-muted-foreground">{s.status.toLowerCase()}</span> : null}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  ) : <p className="text-sm text-muted-foreground">Connect a LinkedIn account in OutFlo first.</p>}
                </div>
              ) : null}

              {setup.alreadyPushed || setup.noEmails ? (
                <ul className="space-y-1 text-sm text-muted-foreground">
                  {setup.alreadyPushed ? <li>{setup.alreadyPushed} skipped, already pushed</li> : null}
                  {setup.noEmails ? <li>{setup.noEmails} skipped, no emails</li> : null}
                </ul>
              ) : null}

              {failed.length ? (
                <section className="space-y-1.5 border-t pt-4">
                  <h3 className="text-xs font-[550] text-destructive">{failed.length} not pushed</h3>
                  <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">{failed.map((f) => <li key={f}>{f}</li>)}</ul>
                </section>
              ) : setup.leftOut.length ? (
                <section className="space-y-1.5 border-t pt-4">
                  <h3 className="text-xs font-[550]">{setup.leftOut.length} left out</h3>
                  <ul className="max-h-64 divide-y overflow-y-auto">
                    {setup.leftOut.map((l) => (
                      <li key={l.contactId} className="flex gap-3 py-1.5 text-sm">
                        <span className="min-w-0 flex-1 truncate">{l.name}<span className="ml-2 text-muted-foreground">{l.company}</span></span>
                        <span className="shrink-0 text-muted-foreground">{l.reason}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </>)}
        </div>

        <div className="flex items-center justify-end gap-2 border-t px-6 py-3">
          {/* focus starts on Cancel, so Enter alone never pushes */}
          <Button variant="outline" size="sm" data-autofocus disabled={busy} onClick={onClose}>{failed.length ? "Close" : "Cancel"}</Button>
          {!failed.length ? (
            <Button size="sm" disabled={!ready || busy} onClick={go}>
              {busy ? (csv ? "Exporting…" : "Pushing…") : n ? `${w.verb} ${n} ${n === 1 ? "contact" : "contacts"}` : `${w.verb} contacts`}
            </Button>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
