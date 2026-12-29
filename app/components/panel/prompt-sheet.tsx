"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CopyIcon, ShowIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { showPromptAction, type PromptResult } from "@/app/(app)/c/[campaign]/prompt-actions";

const LABEL: Record<string, string> = { system: "System", user: "User" };

export function PromptButton({ campaign, companyId, step, note }: { campaign: string; companyId: string; step: number; note?: string }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<PromptResult | null>(null);
  const [pending, start] = useTransition();
  const show = () => start(async () => {
    setResult(null);
    try { setResult(await showPromptAction({ campaign, companyId, step })); }
    catch { setResult({ error: "Could not reach the app. Reload the page or sign in again." }); }
    setOpen(true);
  });
  const copy = () => {
    if (!result || "error" in result) return;
    navigator.clipboard.writeText(result.messages.map((m) => `${LABEL[m.role] ?? m.role}\n${m.content}`).join("\n\n"))
      .then(() => toast.success("Copied the prompt"), () => toast.error("Could not copy. Select the text instead."));
  };
  return (
    <>
      <Button size="icon-sm" variant="ghost" disabled={pending} onClick={show} aria-label="Show prompt" title="Show prompt"><ShowIcon /></Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>
          <SheetHeader className="pr-12">
            <SheetTitle>Prompt for Email {step}</SheetTitle>
            <SheetDescription>
              {result && !("error" in result) ? `What a run sends now, with the current settings. Model: ${result.model ?? "none set"}.` : "What a run sends now, with the current settings."}
              {note ? ` ${note}` : null}
            </SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
            {!result ? null : "error" in result ? <p role="alert" className="text-sm text-destructive">{result.error}</p> : (
              <>
                <Button size="sm" variant="outline" onClick={copy}><CopyIcon />Copy</Button>
                {result.messages.map((m, i) => (
                  <section key={i} className="space-y-1.5">
                    <h3 className="text-xs font-semibold text-muted-foreground">{LABEL[m.role] ?? m.role}</h3>
                    <pre className="max-h-[60vh] overflow-auto rounded-lg bg-surface-3 p-3 font-mono text-xs leading-5 whitespace-pre-wrap shadow-2">{m.content}</pre>
                  </section>
                ))}
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
