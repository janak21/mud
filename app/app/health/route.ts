import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// For Railway's health check and an uptime monitor: 200 when the app reaches its database and the run worker is keeping
// up, 503 otherwise. Signed out on purpose (lib/supabase/proxy.ts), so it says nothing about the client's data.
export async function GET() {
  const db = adminClient();
  const t = Date.now();
  const ping = await db.from("campaigns").select("campaign_id", { head: true, count: "exact" });
  const dbOk = !ping.error;
  const dbMs = Date.now() - t;
  // a run item queued for more than 10 minutes means no worker is taking items (the worker starts each one within seconds)
  const old = new Date(Date.now() - 10 * 60_000).toISOString();
  const stuck = dbOk ? await db.from("run_items").select("run_id, runs!inner(status)", { head: true, count: "exact" })
    .eq("status", "queued").lt("runs.created_at", old).in("runs.status", ["queued", "running"]) : null;
  const beat = (globalThis as { runHeartbeatAt?: number }).runHeartbeatAt;
  const workerOn = !!process.env.LLM_KEY?.trim();
  const body = {
    ok: dbOk && !stuck?.error && !stuck?.count,
    database: dbOk ? { ok: true, ms: dbMs } : { ok: false, error: ping.error?.message },
    worker: workerOn ? { on: true, lastHeartbeatSecondsAgo: beat ? Math.round((Date.now() - beat) / 1000) : null, stuckItems: stuck?.count ?? null } : { on: false },
  };
  return NextResponse.json(body, { status: body.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
