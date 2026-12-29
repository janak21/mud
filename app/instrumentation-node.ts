// Node only (instrumentation.ts imports it when NEXT_RUNTIME is nodejs): the Edge build never sees process.exit.
// Opens the shared Supabase connection when the server starts, so the first click does not wait for it (lib/supabase/fetch.ts).
import { supabaseFetch } from "@/lib/supabase/fetch";
import { reportError } from "@/lib/app-errors";

export async function startNode() {
  if (!process.env.SUPABASE_URL) return;
  supabaseFetch(`${process.env.SUPABASE_URL}/auth/v1/health`).then((r) => r.body?.cancel()).catch(() => {});
  // Runs: items left running by a stopped server go back to the queue, then the queue is worked again.
  if (process.env.LLM_KEY?.trim()) {
    const [{ supabaseRunStore }, { worker }] = await Promise.all([import("@/lib/run-store"), import("@/lib/run-worker-instance")]);
    const requeue = (minutes: number) => () => supabaseRunStore().requeueStale(minutes).then(() => worker().kick())
      .then(() => { (globalThis as { runHeartbeatAt?: number }).runHeartbeatAt = Date.now(); }) // read by /health
      .catch((e) => reportError({ source: "worker", message: `runs not resumed: ${e.message}` }));
    requeue(5)(); // boot: nothing of ours is still running, so 5 minutes is plenty
    // Heartbeat: one item can legitimately run for minutes (120 s per call, retries with backoff, up to 3 calls), so only
    // items stuck far longer than that go back. Kept on globalThis so a dev reload does not stack intervals.
    const g = globalThis as { runHeartbeat?: ReturnType<typeof setInterval> };
    g.runHeartbeat ??= setInterval(requeue(30), 60_000);
    g.runHeartbeat.unref();
  }
}
