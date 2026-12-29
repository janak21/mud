"use client";
import { useSheetRows } from "@/components/use-sheet-rows";
import { useMemo, useState } from "react";
import Link from "next/link";
import type { ColDef, ColDefField } from "ag-grid-community";
import { DataTable, dropdown } from "@/components/data-table";
import { EditColumnSheet } from "@/components/edit-column-sheet";
import { EmailCell } from "@/components/email-cell";
import { EmailColumnHeader } from "@/components/email-column-header";
import { RunProvider, useRuns } from "@/components/run-context";
import { SheetTabs } from "@/components/sheet-tabs";
import { PushSheet, pushActions, type PushRequest } from "@/components/push-sheet";
import { HubspotSheet, hubspotAction } from "@/components/hubspot-sheet";
import type { Scope } from "@/lib/push";
import { usePanelLink } from "@/components/panel/panel-sheet";
import { CompanyName, FitMeter, PersonaBadge, StatusBadge, TierBadge } from "@/components/status";
import { RunProgress } from "@/components/run-progress";
import { personaLabel, statusLabel } from "@/lib/panel";
import type { CompanyRow } from "@/lib/rows";
import { FORK, PERSONAS, TIERS } from "@/lib/cells";
import { NEEDS_ATTENTION, STATUSES } from "@/lib/panel";
import { editCompanyCellAction } from "@/app/(app)/cell-actions";
import { excludeCompaniesAction } from "@/app/(app)/c/[campaign]/mark-actions";
import { saveDraftAction } from "@/app/(app)/c/[campaign]/actions";
import { cellText, EMAIL_FIELDS, inFlight, stepOf, type EmailField } from "@/lib/run-pick";
import type { RunView } from "@/lib/run-view";
import { cn } from "@/lib/utils";
import { countView, valuesView, type SavedView } from "@/lib/views";

// What a person has to sort out by hand: a stage that failed, or a company with nobody to write to.

// A count that needs attention shows in colour only when it is not zero, so the eye goes to the rows with work in them.
// Made once here: a renderer made on each render would remount every cell that uses it.
function WarningCount(p: { value: number }) {
  return <span className={cn("num", !p.value ? "text-faint" : "font-[550] text-warning")}>{p.value}</span>;
}

const NameCell = (p: { value: string; data?: CompanyRow }) => <CompanyName name={p.value} domain={p.data?.domain} />;
const FitCell = (p: { data?: CompanyRow }) => <FitMeter tier={p.data?.tier ?? null} points={p.data?.score ?? null} />;

// Tier, pain and lead persona live on the diagnosis: a company the engine has not diagnosed yet has none to change.
const diagnosed = (p: { data?: CompanyRow }) => !!p.data?.tier;

type Props = { rows: CompanyRow[]; loadedAt: string; campaign: string; pains: string[]; isOwner: boolean; header?: React.ReactNode; views?: SavedView[] };

// The run view (cells, active runs) lives in RunProvider so the grid's cells and headers, rendered in portals, read it live.
export function CompaniesTable({ runView, models, llmReady, ...props }: Props & { runView: RunView; models: string[]; llmReady: boolean }) {
  return (
    <RunProvider initial={runView} models={models} llmReady={llmReady} campaign={props.campaign}>
      <CompaniesGrid {...props} />
      <EditColumnSheet />
    </RunProvider>
  );
}

function CompaniesGrid({ rows: initial, loadedAt, campaign, pains, isOwner, header, views = [] }: Props) {
  const [pushing, setPushing] = useState<PushRequest | null>(null);
  // a company stands for its contacts
  const [toHubspot, setToHubspot] = useState<Scope | null>(null);
  const actions = useMemo(() => {
    const scope = (rs: CompanyRow[]) => ({ companyIds: rs.map((r) => r.companyId) });
    return [...pushActions<CompanyRow>(scope, setPushing), hubspotAction<CompanyRow>(scope, setToHubspot)];
  }, []);
  const rows = useSheetRows(initial, loadedAt, campaign, "companies", (r) => r.companyId);
  const openPanel = usePanelLink();
  const runs = useRuns();
  // The columns hold no run view: it changes every 2 seconds during a run, and new columns would reset the widths and
  // order a person set. The getter reads the latest cell through the stable cellOf; cells and headers read the context.
  const { cellOf, setCell, run } = runs;
  const painsKey = JSON.stringify(pains); // the server sends a new array on every render, with the same names
  const columns = useMemo<ColDef<CompanyRow>[]>(() => {
    // The company's draft for the step. The getter gives search, the text filter and the CSV export the same text.
    // It is edited where it shows (not while a run is writing it); the setter shows the new text until the save answers.
    const email = (field: EmailField, headerName: string, width: number, initialHide = false): ColDef<CompanyRow> => {
      const step = EMAIL_FIELDS[field], subject = field === "subject1";
      return {
        field: field as ColDefField<CompanyRow>, headerName, width, initialHide,
        valueGetter: (p) => (p.data ? cellText(cellOf(p.data.companyId, step), field) : ""),
        editable: (p) => { const c = p.data && cellOf(p.data.companyId, step); return !!c?.draftId && !inFlight(c); },
        valueSetter: (p) => {
          if (!p.data) return false;
          setCell(p.data.companyId, step, subject ? { subject: String(p.newValue ?? "") } : { body: String(p.newValue ?? "") });
          return true;
        },
        ...(subject ? { cellEditor: "agTextCellEditor", cellEditorParams: { maxLength: 300 } }
          // the default limit is 200 characters, which would cut an email
          : { cellEditor: "agLargeTextCellEditor", cellEditorPopup: true, cellEditorParams: { maxLength: 5000, rows: 14, cols: 70 } }),
        cellRenderer: EmailCell, headerComponent: EmailColumnHeader,
        filter: "agTextColumnFilter", // every email is different: search its words, not a list of values
      };
    };
    return [
      { field: "name", headerName: "Company", pinned: "left", width: 196, cellClass: "font-[550] cell-fill", cellRenderer: NameCell },
      { field: "tier", headerName: "Fit", width: 116, ...dropdown<CompanyRow>(TIERS, diagnosed, (v) => <TierBadge tier={v} />), cellRenderer: FitCell },
      { field: "status", headerName: "Status", width: 150, tooltip: (p) => p.data?.statusDetail ?? null,
        ...dropdown<CompanyRow>(STATUSES, (p) => isOwner && p.data?.status !== "SENT", (v) => <StatusBadge status={v ?? ""} />),
        valueFormatter: (p) => statusLabel(p.value ?? ""),
        filterValueGetter: (p) => statusLabel(p.data?.status ?? ""), getQuickFilterText: (p) => statusLabel(p.value) },
      // the quote that shows the pain is a hover: the row says what, the panel proves it
      { field: "pain", headerName: "Pain", flex: 1, minWidth: 200, tooltip: (p) => p.data?.quote ?? p.value ?? null,
        ...dropdown<CompanyRow>([...(JSON.parse(painsKey) as string[]), FORK], diagnosed),
        getQuickFilterText: (p) => `${p.value ?? ""} ${p.data?.quote ?? ""}` },
      email("subject1", "Subject", 218), email("email1", "Email 1", 260, true), email("email2", "Email 2", 220, true), email("email3", "Email 3", 220, true),
      { field: "score", headerName: "Points", initialHide: true, width: 96, type: "rightAligned", cellClass: "num" },
      { field: "timing", headerName: "Timing", initialHide: true, width: 98, type: "rightAligned", cellClass: "num" },
      { field: "leadPersona", headerName: "Lead persona", width: 136, valueFormatter: (p) => (p.value ? personaLabel(p.value) : ""),
        ...dropdown<CompanyRow>(["", ...PERSONAS], diagnosed, (v) => <PersonaBadge value={v} />),
        filterValueGetter: (p) => personaLabel(p.data?.leadPersona ?? null), getQuickFilterText: (p) => personaLabel(p.value) },
      { field: "domain", headerName: "Domain", initialHide: true, width: 160, cellClass: "text-muted-foreground" },
      { field: "contacts", headerName: "Contacts", width: 112, type: "rightAligned",
        cellRenderer: (p: { value: number; data: CompanyRow }) => (
          <Link className="num underline decoration-border underline-offset-4 hover:decoration-foreground"
                href={`/c/${campaign}/contacts?company=${encodeURIComponent(p.data.domain)}`}>{p.value}</Link>
        ) },
      { field: "warnings", headerName: "QA warnings", initialHide: true, width: 132, type: "rightAligned", cellRenderer: WarningCount },
      { field: "suggestions", headerName: "Suggestions", initialHide: true, width: 130, type: "rightAligned", cellRenderer: WarningCount },
    ];
  }, [campaign, painsKey, isOwner, cellOf, setCell]);
  const bulkActions = useMemo(() => [
    ...[1, 2, 3].map((step) => ({
      label: `Run Email ${step}`, run: (picked: CompanyRow[]) => run(step, picked.map((r) => r.companyId), "Selected rows"),
    })),
    ...(isOwner ? [{ label: "Exclude", danger: true, reason: "Why exclude them? (never contacted)",
      run: (rs: CompanyRow[], reason: string) => excludeCompaniesAction({ campaign, companyIds: rs.map((r) => r.companyId), reason }) }] : []),
  ], [run, isOwner, campaign]);
  return <>
    <DataTable header={header} columns={columns} data={rows} rowId={(r) => r.companyId} exportName={`${campaign} companies`}
      views={{ table: "companies", saved: views, builtIn: [
        valuesView("ready", "Ready to send", "status", [statusLabel("READY_TO_SEND")], rows.filter((r) => r.status === "READY_TO_SEND").length),
        valuesView("attention", "Needs attention", "status", NEEDS_ATTENTION.map(statusLabel), rows.filter((r) => NEEDS_ATTENTION.includes(r.status)).length),
        ...countView("suggestions", "Suggestions", rows, "suggestions"),
        ...countView("warnings", "QA warnings", rows, "warnings"),
      ] }}
      sheets={<SheetTabs campaign={campaign} current="companies" />} status={<RunProgress />}
      onRowClick={(r) => openPanel(r.companyId)} panelField="name"
      onCellEdit={(r, field, value, before) => {
        const step = stepOf(field);
        if (step === null) return editCompanyCellAction({ campaign, companyId: r.companyId, field, value });
        // the company's draft: its contacts that follow it get the new text too; base is what the person started from
        const c = cellOf(r.companyId, step);
        if (!c?.draftId) return Promise.resolve({ error: "This row has no draft to edit." });
        const body = c.body ?? "";
        return field === "subject1"
          ? saveDraftAction({ campaign, draftId: c.draftId, subject: value, body, base: { subject: before, body } })
          : saveDraftAction({ campaign, draftId: c.draftId, subject: c.subject, body: value, base: { subject: c.subject, body: before ?? "" } });
      }}
      bulkActions={bulkActions} actions={actions}
    />
    <PushSheet campaign={campaign} request={pushing} onClose={() => setPushing(null)} />
    <HubspotSheet scope={toHubspot} onClose={() => setToHubspot(null)} />
  </>;
}
