// The loop that works the runs queue: up to `concurrency` items in flight, each claimed by exactly one worker
// (claim_run_item uses for update skip locked). Pure over RunStore so the tests need no database.
import type { ItemResult } from "@/lib/run-item";

export type RunRow = { run_id: string; campaign_id: string; step: number; model: string; recipe_hash: string; status: string; cost_usd: number; requested_by: string };
export type RunStore = {
  claim(): Promise<{ runId: string; companyId: string } | null>;
  getRun(runId: string): Promise<RunRow | null>;
  finish(runId: string, companyId: string, r: ItemResult): Promise<void>;
  stop(runId: string, reason: string): Promise<void>;
};
export type WorkerDeps = {
  store: RunStore;
  runOne(run: RunRow, companyId: string): Promise<ItemResult>;
  afterItem?(run: RunRow, companyId: string, r: ItemResult): Promise<void>; // the cost ledger
  concurrency: number; maxUsd: number; log(msg: string): void;
};
export const BUDGET_STOP = "Stopped: budget cap reached";

export function createWorker(deps: WorkerDeps) {
  let lanes = 0;
  let waiters: (() => void)[] = [];
  let retry: ReturnType<typeof setTimeout> | null = null;
  const settle = () => { if (!lanes) { waiters.forEach((w) => w()); waiters = []; } };

  async function lane() {
    for (;;) {
      let claimed;
      try { claimed = await deps.store.claim(); } catch (e) {
        deps.log(`run claim failed: ${(e as Error).message}`);
        // one pending retry, not one per failing lane
        if (!retry) { retry = setTimeout(() => { retry = null; api.kick(); }, 10_000); retry.unref?.(); }
        return;
      }
      if (!claimed) return;
      try {
        const run = await deps.store.getRun(claimed.runId);
        if (!run) {
          await deps.store.finish(claimed.runId, claimed.companyId, { status: "failed", error: "Run not found.", costUsd: 0 });
          continue;
        }
        if (Number(run.cost_usd) >= deps.maxUsd) {
          await deps.store.stop(run.run_id, BUDGET_STOP);
          await deps.store.finish(run.run_id, claimed.companyId, { status: "cancelled", costUsd: 0 });
          continue;
        }
        await work(run, claimed.companyId);
      } catch (e) { deps.log(`run item ${claimed.companyId} not worked: ${(e as Error).message}`); }
    }
  }

  async function work(run: RunRow, companyId: string) {
      let r: ItemResult;
      try { r = await deps.runOne(run, companyId); }
      catch (e) { r = { status: "failed", error: (e as Error).message, costUsd: 0 }; }
      // finish first: a ledger failure must never leave the item running
      try { await deps.store.finish(run.run_id, companyId, r); }
      catch (e) { deps.log(`run item ${companyId} not recorded: ${(e as Error).message}`); }
      try { await deps.afterItem?.(run, companyId, r); }
      catch (e) { deps.log(`run item ${companyId} cost not logged: ${(e as Error).message}`); }
  }

  const api = {
    // Starts lanes up to the limit; a lane ends when the queue is empty. Safe to call on every new run.
    kick() {
      while (lanes < deps.concurrency) {
        lanes++;
        void lane().finally(() => { lanes--; settle(); });
      }
    },
    idle: () => new Promise<void>((resolve) => { if (!lanes) resolve(); else waiters.push(resolve); }),
  };
  return api;
}
