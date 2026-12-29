"use client";
import { useEffect, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { ColDef } from "ag-grid-community";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/data-table";
import { usePanelLink } from "@/components/panel/panel-sheet";
import { utc } from "@/lib/panel";
import type { RunLogRow } from "@/lib/run-log";

const HUE: Record<string, "green" | "amber" | "grey" | "red" | "violet"> = {
  Rewritten: "green", Suggestion: "amber", "Same text": "grey", Failed: "red", Stopped: "grey", Queued: "violet", Running: "violet",
};
const TITLE: Record<string, string> = {
  Rewritten: "The run wrote a new email, and this company's contacts follow it",
  Suggestion: "The email was edited, so the new version waits beside it in the side panel",
  "Same text": "The model wrote the same email again",
};

// Every company of the recent runs across campaigns, newest first: what the run did to its email, or why it failed.
// The company opens its side panel, where the email shows in full with its line breaks.
export function RunLogTable({ rows, header }: { rows: RunLogRow[]; header?: React.ReactNode }) {
  const openPanel = usePanelLink();
  useLiveRows(rows);
  const columns = useMemo<ColDef<RunLogRow>[]>(() => [
    { field: "company", headerName: "Company", pinned: "left", width: 190, cellClass: "font-[550]" },
    { field: "result", headerName: "Result", width: 128, tooltip: (p) => TITLE[p.value] ?? null,
      cellRenderer: (p: { value: string }) => <Badge variant={HUE[p.value] ?? "grey"}>{p.value}</Badge> },
    { field: "error", headerName: "Error", flex: 1, minWidth: 320, tooltip: (p) => p.value || null, filter: "agTextColumnFilter" },
    { field: "campaign", headerName: "Campaign", width: 160 },
    { field: "step", headerName: "Email", width: 96 },
    { field: "at", headerName: "Started", width: 168, cellClass: "num", valueFormatter: (p) => (p.value ? utc(p.value) : "") },
    { field: "by", headerName: "Run by", width: 200 },
    { field: "model", headerName: "Model", width: 180 },
    { field: "scope", headerName: "Rows picked", width: 200 },
    { field: "costUsd", headerName: "Cost", width: 96, type: "rightAligned", cellClass: "num", valueFormatter: (p) => `$${Number(p.value ?? 0).toFixed(4)}` },
    { field: "domain", headerName: "Domain", width: 160, cellClass: "text-muted-foreground", initialHide: true },
  ], []);
  return <DataTable header={header} columns={columns} data={rows} rowId={(r) => r.id} exportName="runs" panelId={(r) => r.companyId}
                    onRowClick={(r) => openPanel(r.companyId)} panelField="company" />;
}

// While a row is queued or running, the page reloads its rows every 2 seconds (not while the tab is hidden). It waits while
// the side panel is open, so a reload never resets an email being edited there. Coming back to the tab reloads too (layout).
function useLiveRows(rows: RunLogRow[]) {
  const router = useRouter();
  const panelOpen = !!useSearchParams().get("panel");
  const live = rows.some((r) => r.result === "Queued" || r.result === "Running");
  useEffect(() => {
    if (!live || panelOpen) return;
    const t = setInterval(() => { if (!document.hidden) router.refresh(); }, 2000);
    return () => clearInterval(t);
  }, [live, panelOpen, router]);
}
