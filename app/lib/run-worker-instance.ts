import "server-only";
import { createWorker } from "@/lib/run-worker";
import { runItem } from "@/lib/run-item";
import { itemDepsFor, recordCall, supabaseRunStore } from "@/lib/run-store";
import { reportError } from "@/lib/app-errors";

// One worker per server process (kept on globalThis so a dev reload does not start a second loop).
const g = globalThis as { runWorker?: ReturnType<typeof createWorker> };
export const worker = () => (g.runWorker ??= createWorker({
  store: supabaseRunStore(),
  runOne: (run, companyId) => runItem(itemDepsFor(run, companyId), run.model),
  afterItem: recordCall,
  concurrency: Number(process.env.LLM_CONCURRENCY) || 4,
  maxUsd: Number(process.env.LLM_RUN_MAX_USD) || 5,
  log: (m) => void reportError({ source: "worker", message: m }), // a claim, record or ledger failure; item failures show on Runs
}));
