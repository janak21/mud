// Every failure the app can see goes to app_errors (the Errors page) as well as the server log (Railway's log viewer).
// Reporting never throws: a failed report must not turn one error into two.
import "server-only";
import { adminClient } from "@/lib/supabase/admin";

export type ErrorSource = "server" | "action" | "route" | "worker" | "browser";
export type ErrorReport = { source: ErrorSource; message: string; detail?: string | null; path?: string | null; user?: string | null };

export async function reportError(r: ErrorReport): Promise<void> {
  console.error(`[${r.source}] ${r.path ? r.path + ": " : ""}${r.message}${r.detail ? "\n" + r.detail : ""}`);
  try {
    const { error } = await adminClient().rpc("log_app_error", {
      p_source: r.source, p_message: r.message || "(no message)", p_detail: r.detail ?? null as never, p_path: r.path ?? null as never, p_user: r.user ?? null as never,
    });
    if (error) console.error(`error not logged: ${error.message}`);
  } catch (e) { console.error(`error not logged: ${(e as Error).message}`); }
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
export const stackOf = (e: unknown) => (e instanceof Error ? e.stack ?? null : null);
