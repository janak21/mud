"use client";
// Push to HubSpot: the confirm step. It says how many companies and people go, how many are skipped because HubSpot
// already has them as they are, and who is left out, then pushes exactly that. Nothing leaves the app before the person
// says so here.
import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { HubspotIcon } from "@/components/icons";
import type { MenuAction } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { previewHubspotAction, pushHubspotAction, type HubspotSetup } from "@/app/(app)/hubspot-actions";
import type { Scope } from "@/lib/push";

// The Actions menu item; `scope` says which companies and people the chosen rows stand for.
export const hubspotAction = <T,>(scope: (rows: T[]) => Scope, open: (s: Scope) => void): MenuAction<T> =>
  ({ label: "Push to HubSpot…", icon: <HubspotIcon />, run: (rows) => open(scope(rows)) });

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// Closing unmounts it, so every open starts fresh.
export function HubspotSheet({ scope, onClose }: { scope: Scope | null; onClose: () => void }) {
  return scope ? <HubspotDialog scope={scope} onClose={onClose} /> : null;
}

function HubspotDialog({ scope, onClose }: { scope: Scope; onClose: () => void }) {
  const [setup, setSetup] = useState<HubspotSetup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    previewHubspotAction({ scope })
      .then((r) => { if (live) { if ("error" in r) setError(r.error); else setSetup(r); } })
      .catch(() => { if (live) setError("Could not reach the app. Reload the page or sign in again."); });
    return () => { live = false; };
  }, [scope]);

  const co = setup?.companies.send ?? 0, ct = setup?.contacts.send ?? 0, nt = setup?.notes.send ?? 0, n = co + ct + nt;
  const what = [co ? count(co, "company", "companies") : "", ct ? count(ct, "person", "people") : "", nt ? count(nt, "Mud note", "Mud notes") : ""]
    .filter(Boolean).join(", ").replace(/, ([^,]*)$/, " and $1");
  const same = (setup?.companies.same ?? 0) + (setup?.contacts.same ?? 0) + (setup?.notes.same ?? 0);
  const ready = !!setup?.account && setup.settingsReady && n > 0 && !failed.length;
  const byCompany = !!scope.companyIds?.length; // ticked companies (else ticked people)

  const go = async () => {
    if (!setup) return;
    setBusy(true);
    const t = toast.loading("Pushing to HubSpot…");
    let r: Awaited<ReturnType<typeof pushHubspotAction>>;
    try { r = await pushHubspotAction({ scope, expect: setup.expect }); }
    catch { r = { error: "Could not reach the app. The push may still be running: open this again in a minute to see what is left." }; }
    setBusy(false);
    if (r.error) toast.error(r.error, { id: t }); else toast.success(r.ok ?? "Done.", { id: t });
    if (r.failed?.length) setFailed(r.failed); else if (!r.error) onClose();
  };

  return (
    <Sheet open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <SheetContent className="gap-0" onInteractOutside={(e) => { if (busy) e.preventDefault(); }} onEscapeKeyDown={(e) => { if (busy) e.preventDefault(); }}>
        <div className="border-b px-6 pt-5 pb-4">
          <div className="mb-1 text-xs text-muted-foreground">Push to HubSpot</div>
          <SheetTitle>{!setup ? "Push to HubSpot" : n ? `Push ${what} to HubSpot?` : "Nothing new for HubSpot"}</SheetTitle>
          <SheetDescription className="mt-1">
            Mud creates what HubSpot lacks and updates what it has. On a record already there it fills only empty fields and its own Mud fields, and never overwrites what your team typed.
          </SheetDescription>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p>
            : !setup ? <p className="text-sm text-faint">Checking what HubSpot already has…</p>
            : (<>
              {!setup.settingsReady || !setup.account ? (
                <p role="alert" className="rounded-lg bg-(--tag-amber) px-3 py-2 text-xs text-(--tag-amber-ink)">
                  {!setup.settingsReady ? "HubSpot is not set up in this app's settings yet. " : "HubSpot is not connected. "}
                  An Owner connects it on the <Link href="/integrations" className="underline underline-offset-2">Integrations</Link> page.
                </p>
              ) : <p className="text-sm">Into <span className="font-[550]">{setup.account}</span></p>}

              {n && co && ct ? (
                // the push reaches past the ticked rows, so say so where nobody misses it
                <p role="note" className="rounded-lg bg-(--tag-blue) px-3 py-2 text-sm text-(--tag-blue-ink)">
                  {byCompany
                    ? <>Companies bring their people: <span className="font-[550]">{count(co, "company", "companies")} and the {count(ct, "person", "people")} at them</span> go to HubSpot.</>
                    : <>People bring their company: <span className="font-[550]">{count(ct, "person", "people")} and {count(co, "company", "companies")}</span> go to HubSpot.</>}
                  {" "}Each person is linked to their company there.
                </p>
              ) : null}

              <section className="space-y-2 border-t pt-4">
                <h3 className="text-xs font-[550]">{n ? `What goes: ${what}` : "Nobody new to send"}</h3>
                {nt ? <p className="text-sm text-muted-foreground">A Mud note goes on each company&apos;s HubSpot timeline: tier, pain, score, why, and every signal with its exact quote and source. Mud updates the same note when the diagnosis changes.</p> : null}
                {setup.groups.length ? (
                  <ul className="max-h-80 divide-y overflow-y-auto">
                    {setup.groups.map((g, i) => (
                      <li key={i} className="py-1.5 text-sm">
                        <div className="flex gap-2">
                          <span className="min-w-0 flex-1 truncate font-[550]">{g.company}</span>
                          <span className="shrink-0 text-muted-foreground">{g.sends ? "" : "already up to date · "}{g.note ? "Mud note · " : ""}{count(g.people.length, "person", "people")}</span>
                        </div>
                        {g.people.length ? <div className="truncate text-muted-foreground" title={g.people.join(", ")}>{g.people.join(", ")}</div> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {same ? <p className="text-sm text-muted-foreground">{count(same, "record is", "records are")} already in HubSpot as they are now and {same === 1 ? "is" : "are"} skipped.</p> : null}
              </section>

              {failed.length ? (
                <section className="space-y-1.5 border-t pt-4">
                  <h3 className="text-xs font-[550] text-destructive">{failed.length} did not go</h3>
                  <p className="text-xs text-muted-foreground">They go again on the next push.</p>
                  <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">{failed.map((f) => <li key={f}>{f}</li>)}</ul>
                </section>
              ) : setup.leftOut.length ? (
                <section className="space-y-1.5 border-t pt-4">
                  <h3 className="text-xs font-[550]">{setup.leftOut.length} left out</h3>
                  <ul className="max-h-64 divide-y overflow-y-auto">
                    {setup.leftOut.map((l) => (
                      <li key={l.contactId} className="flex gap-3 py-1.5 text-sm">
                        <span className="min-w-0 flex-1 truncate">{l.name} <span className="text-muted-foreground">· {l.company}</span></span>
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
          <Button variant="outline" size="sm" autoFocus disabled={busy} onClick={onClose}>{failed.length ? "Close" : "Cancel"}</Button>
          {!failed.length ? (
            <Button size="sm" disabled={!ready || busy} onClick={go}>{busy ? "Pushing…" : n ? `Push ${count(n, "record", "records")}` : "Push"}</Button>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
