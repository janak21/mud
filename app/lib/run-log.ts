// The Runs page: every company of every recent run across campaigns, newest run first, with what happened to its email. Pure.
import { modelName } from "@/lib/run-pick";

export type RawRun = { run_id: string; campaign_id: string; step: number; model: string; scope_label: string; requested_by: string; created_at: string };
export type RawRunItem = { run_id: string; company_id: string; position: number; status: string; outcome: string | null; error: string | null;
                           cost_usd: number | string; companies: { name: string | null; domain: string } | null };
export type RunLogRow = { id: string; companyId: string; campaignId: string; campaign: string; at: string; by: string; step: string; model: string; scope: string;
                          company: string; domain: string; result: string; error: string; costUsd: number };

// One word per row: the item's status, and for a finished one what it did to the draft.
export function resultOf(status: string, outcome: string | null): string {
  if (status === "done") return outcome === "suggested" ? "Suggestion" : outcome === "unchanged" ? "Same text" : "Rewritten";
  return status === "failed" ? "Failed" : status === "cancelled" ? "Stopped" : status === "running" ? "Running" : "Queued";
}

export function runLogRows(runs: RawRun[], items: RawRunItem[], names: Record<string, string> = {}): RunLogRow[] {
  const byId = new Map(runs.map((r) => [r.run_id, r]));
  const order = new Map(runs.map((r, i) => [r.run_id, i])); // runs come newest first
  return items.filter((i) => byId.has(i.run_id))
    .sort((a, b) => order.get(a.run_id)! - order.get(b.run_id)! || a.position - b.position)
    .map((i) => {
      const r = byId.get(i.run_id)!;
      return {
        id: `${i.run_id}:${i.company_id}`, companyId: i.company_id, campaignId: r.campaign_id, campaign: names[r.campaign_id] || r.campaign_id, at: r.created_at, by: r.requested_by, step: `Email ${r.step}`,
        model: modelName(r.model), scope: r.scope_label, company: i.companies?.name || i.companies?.domain || "", domain: i.companies?.domain ?? "",
        result: resultOf(i.status, i.outcome), error: i.error ?? "", costUsd: Number(i.cost_usd),
      };
    });
}
