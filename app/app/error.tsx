"use client";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { sendBrowserError } from "@/components/error-reporter";

// Last resort for an error no page handled: say what to do, without technical detail.
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // a server error (it has a digest) is already on the Errors page from onRequestError; a browser one is sent here
  useEffect(() => { if (!error.digest) sendBrowserError(error.message, error.stack); }, [error]);
  return (
    <div className="mx-auto max-w-[24rem] space-y-3 px-6 pt-[18vh]">
      <h1 className="text-xl font-bold tracking-[-0.02em]">This page could not load</h1>
      <p className="text-muted-foreground">Reload the page. If it happens again, sign out and sign in, or tell the person who runs Claude Code.</p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
