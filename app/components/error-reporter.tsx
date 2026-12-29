"use client";
import { useEffect } from "react";

// Sends a browser error to the Errors page. At most 5 per page load, so a loop of errors cannot flood the table.
let sent = 0;
export function sendBrowserError(message: string, detail?: string | null) {
  if (sent >= 5 || !message) return;
  sent++;
  void fetch("/errors/report", {
    method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
    body: JSON.stringify({ message, detail: detail ?? null, path: location.pathname + location.search }),
  }).catch(() => {});
}

// Errors a render boundary never sees: a click handler, a timer, a promise nobody awaited.
export function ErrorReporter() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => sendBrowserError(e.message, e.error instanceof Error ? e.error.stack : `${e.filename}:${e.lineno}`);
    const onRejection = (e: PromiseRejectionEvent) => {
      const r = e.reason;
      sendBrowserError(r instanceof Error ? r.message : String(r), r instanceof Error ? r.stack : null);
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => { window.removeEventListener("error", onError); window.removeEventListener("unhandledrejection", onRejection); };
  }, []);
  return null;
}
