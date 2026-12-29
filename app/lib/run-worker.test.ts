import { describe, expect, it, vi } from "vitest";
import { BUDGET_STOP, createWorker, type RunRow, type RunStore } from "@/lib/run-worker";
import type { ItemResult } from "@/lib/run-item";

function mem(items: string[], cost = 0.01) {
  const run: RunRow = { run_id: "r1", campaign_id: "c", step: 1, model: "m", recipe_hash: "h", status: "queued", cost_usd: 0, requested_by: "a@b.c" };
  const state = new Map(items.map((c) => [c, "queued"]));
  const stops: string[] = [];
  let claims = 0;
  const store: RunStore = {
    async claim() {
      if (run.status === "stopped") return null;
      const next = [...state].find(([, s]) => s === "queued");
      if (!next) return null;
      claims++; state.set(next[0], "running"); run.status = "running";
      return { runId: "r1", companyId: next[0] };
    },
    async getRun() { return { ...run }; },
    async finish(_r, c, res) { state.set(c, res.status); run.cost_usd += res.costUsd; },
    async stop(_r, reason) { stops.push(reason); run.status = "stopped"; for (const [c, s] of state) if (s === "queued") state.set(c, "cancelled"); },
  };
  return { store, state, stops, run, claims: () => claims, cost };
}

describe("worker", () => {
  it("works every item once with at most N in flight", async () => {
    const m = mem(["a", "b", "c", "d", "e", "f", "g"]);
    let inFlight = 0, peak = 0;
    const w = createWorker({ store: m.store, concurrency: 3, maxUsd: 5, log: () => {},
      runOne: async (): Promise<ItemResult> => { inFlight++; peak = Math.max(peak, inFlight); await new Promise((r) => setTimeout(r, 5)); inFlight--; return { status: "done", outcome: "replaced", costUsd: 0.01 }; } });
    w.kick(); w.kick();
    await w.idle();
    expect([...m.state.values()].every((s) => s === "done")).toBe(true);
    expect(m.claims()).toBe(7);
    expect(peak).toBeLessThanOrEqual(3);
  });
  it("a thrown error fails that item only", async () => {
    const m = mem(["a", "b"]);
    const w = createWorker({ store: m.store, concurrency: 1, maxUsd: 5, log: () => {},
      runOne: async (_r, c) => { if (c === "a") throw new Error("boom"); return { status: "done", outcome: "replaced", costUsd: 0 }; } });
    w.kick(); await w.idle();
    expect(m.state.get("a")).toBe("failed");
    expect(m.state.get("b")).toBe("done");
  });
  it("stops the run at the budget cap and cancels the rest", async () => {
    const m = mem(["a", "b", "c", "d"]);
    const w = createWorker({ store: m.store, concurrency: 1, maxUsd: 0.02, log: () => {},
      runOne: async () => ({ status: "done", outcome: "replaced", costUsd: 0.01 }) });
    w.kick(); await w.idle();
    expect(m.stops).toEqual([BUDGET_STOP]);
    expect([...m.state.values()]).toEqual(["done", "done", "cancelled", "cancelled"]);
  });
  it("a stopped run claims nothing more", async () => {
    const m = mem(["a", "b"]);
    await m.store.stop("r1", "Stopped by a@b.c");
    const w = createWorker({ store: m.store, concurrency: 2, maxUsd: 5, log: () => {}, runOne: async () => ({ status: "done", costUsd: 0 }) });
    w.kick(); await w.idle();
    expect([...m.state.values()]).toEqual(["cancelled", "cancelled"]);
  });
  it("a throwing afterItem still finishes the item", async () => {
    const m = mem(["a"]);
    const w = createWorker({ store: m.store, concurrency: 1, maxUsd: 5, log: () => {}, afterItem: async () => { throw new Error("ledger"); },
      runOne: async () => ({ status: "done", outcome: "replaced", costUsd: 0.01 }) });
    w.kick(); await w.idle();
    expect(m.state.get("a")).toBe("done");
  });
  it("a missing run finishes the item as failed", async () => {
    const m = mem(["a"]);
    m.store.getRun = async () => null;
    const w = createWorker({ store: m.store, concurrency: 1, maxUsd: 5, log: () => {}, runOne: async () => ({ status: "done", costUsd: 0 }) });
    w.kick(); await w.idle();
    expect(m.state.get("a")).toBe("failed");
  });
  it("a claim that throws once is retried by one scheduled kick", async () => {
    vi.useFakeTimers();
    try {
      const m = mem(["a", "b"]);
      const real = m.store.claim;
      let thrown = 0;
      m.store.claim = async () => { if (thrown++ < 2) throw new Error("net"); return real(); };
      const w = createWorker({ store: m.store, concurrency: 2, maxUsd: 5, log: () => {}, runOne: async () => ({ status: "done", costUsd: 0 }) });
      w.kick(); await w.idle();
      expect([...m.state.values()]).toEqual(["queued", "queued"]);
      await vi.advanceTimersByTimeAsync(10_000);
      await w.idle();
      expect([...m.state.values()]).toEqual(["done", "done"]);
    } finally { vi.useRealTimers(); }
  });
});
