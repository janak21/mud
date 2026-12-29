"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePanelLink } from "@/components/panel/panel-sheet";
import { live } from "@/lib/live";
import { excludeCompanyAction, removeContactAction } from "@/app/(app)/c/[campaign]/mark-actions";

type Res = { error?: string; ok?: string };

function useAction() {
  const [msg, setMsg] = useState<Res>({});
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Res>, after?: () => void) => start(async () => {
    let r: Res;
    try { r = await fn(); } catch { r = { error: "Could not reach the app. Your text is still here: reload the page or sign in again, then try once more." }; } // a thrown action must not lose unsaved text
    setMsg(r.error ? r : {}); // the success message is the toast; an error also stays here
    if (r.error) toast.error(r.error); else if (r.ok) toast.success(r.ok);
    if (!r.error) { after?.(); live.changed(); }
  });
  return { msg, pending, run };
}

const Msg = ({ s }: { s: Res }) =>
  s.error ? <p role="alert" className="text-xs text-destructive">{s.error}</p> : s.ok ? <p className="text-xs text-success">{s.ok}</p> : null;

export function RemoveContactForm({ campaign, contactId }: { campaign: string; contactId: string }) {
  const [reason, setReason] = useState("");
  const { msg, pending, run } = useAction();
  const close = usePanelLink();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input aria-label="Reason" placeholder="Why remove this person? (for example: left the company)" value={reason}
             onChange={(e) => setReason(e.target.value)} className="max-w-sm flex-1" />
      <Button size="sm" variant="destructive" disabled={pending || !reason.trim()}
              onClick={() => run(() => removeContactAction({ campaign, contactId, reason }), () => close(null))}>Remove this contact</Button>
      <Msg s={msg} />
    </div>
  );
}

export function ExcludeCompanyForm({ campaign, companyId }: { campaign: string; companyId: string }) {
  const [reason, setReason] = useState("");
  const { msg, pending, run } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input aria-label="Reason" placeholder="Why exclude this company?" value={reason} onChange={(e) => setReason(e.target.value)} className="max-w-sm flex-1" />
      <Button size="sm" variant="destructive" disabled={pending || !reason.trim()}
              onClick={() => run(() => excludeCompanyAction({ campaign, companyId, reason }), () => setReason(""))}>Exclude this company</Button>
      <Msg s={msg} />
    </div>
  );
}
