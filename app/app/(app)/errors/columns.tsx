"use client";
import { useMemo } from "react";
import type { ColDef } from "ag-grid-community";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/data-table";
import { utc } from "@/lib/panel";

export type ErrorRow = { id: string; at: string; source: string; message: string; detail: string; path: string; user: string };

const SOURCE: Record<string, { text: string; title: string }> = {
  server: { text: "Page", title: "A page failed to load on the server" },
  action: { text: "Save or action", title: "A save, run start or other button failed on the server" },
  route: { text: "Data request", title: "A request the page makes in the background failed (run progress, a side panel)" },
  worker: { text: "Run worker", title: "The background worker that writes emails could not claim, record or log an item" },
  browser: { text: "Browser", title: "Something broke in the person's browser" },
};

export function ErrorsTable({ rows, header }: { rows: ErrorRow[]; header?: React.ReactNode }) {
  const columns = useMemo<ColDef<ErrorRow>[]>(() => [
    { field: "at", headerName: "When", width: 168, pinned: "left", cellClass: "num", valueFormatter: (p) => (p.value ? utc(p.value) : "") },
    { field: "source", headerName: "Where", width: 150, valueFormatter: (p) => SOURCE[p.value]?.text ?? p.value, tooltip: (p) => SOURCE[p.value]?.title ?? null,
      cellRenderer: (p: { value: string }) => <Badge variant={p.value === "browser" ? "orange" : "red"}>{SOURCE[p.value]?.text ?? p.value}</Badge> },
    { field: "message", headerName: "Error", flex: 1, minWidth: 360, tooltip: (p) => p.value || null, filter: "agTextColumnFilter" },
    { field: "path", headerName: "Page or request", width: 240, cellClass: "text-muted-foreground", tooltip: (p) => p.value || null },
    { field: "user", headerName: "Who", width: 200 },
    { field: "detail", headerName: "Details", width: 320, initialHide: true, tooltip: (p) => p.value || null, filter: "agTextColumnFilter" },
  ], []);
  return <DataTable header={header} columns={columns} data={rows} rowId={(r) => r.id} exportName="errors" />;
}
