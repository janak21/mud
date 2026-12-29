"use client";
import { useSheetRows } from "@/components/use-sheet-rows";
import { useMemo, useState } from "react";
import type { ColDef } from "ag-grid-community";
import { WarningIcon } from "@/components/icons";
import { DataTable, dropdown } from "@/components/data-table";
import { EditColumnSheet } from "@/components/edit-column-sheet";
import { EmailColumnHeader } from "@/components/email-column-header";
import { ContactEmailCell } from "@/components/email-cell";
import { RunProvider, useRuns } from "@/components/run-context";
import { PersonName } from "@/components/panel/profile";
import { CompanyName, EmailCheck, emailCheckLabel, EmailCheckMark, PersonaBadge } from "@/components/status";
import { SheetTabs } from "@/components/sheet-tabs";
import { RunProgress } from "@/components/run-progress";
import { PushSheet, pushActions, type PushRequest } from "@/components/push-sheet";
import { HubspotSheet, hubspotAction } from "@/components/hubspot-sheet";
import type { Scope } from "@/lib/push";
import { usePanelLink } from "@/components/panel/panel-sheet";
import { personaLabel } from "@/lib/panel";
import { contactCellEdit, EDITABLE_CELLS, type ContactRow } from "@/lib/rows";
import { EMAIL_CHECKS, PERSONAS } from "@/lib/cells";
import { editContactCellAction } from "@/app/(app)/cell-actions";
import { saveDraftAction } from "@/app/(app)/c/[campaign]/actions";
import { removeContactsAction } from "@/app/(app)/c/[campaign]/mark-actions";
import type { RunView } from "@/lib/run-view";
import { someView, valuesView, type SavedView } from "@/lib/views";

// A cell is editable when it maps to an email this contact has (contactCellEdit is the one rule for that).
const canEdit = (field: string) => (p: { data?: ContactRow }) => !!p.data && contactCellEdit(p.data, field, "", null) !== null;
// The email columns' header carries the run menu, and each cell a run button: a run redrafts the company's email, and this
// company's contacts follow (a contact whose copy was edited gets a suggestion instead). The header's ⋯ opens
// the menu; a click picks the column.
const run = { headerComponent: EmailColumnHeader, cellRenderer: ContactEmailCell } as const;
const PersonCell = (p: { value: string }) => <PersonName name={p.value} />;
const CompanyCell = (p: { value: string; data?: ContactRow }) => <CompanyName name={p.value} domain={p.data?.domain} />;
const CheckCell = (p: { value: string | null }) => <EmailCheckMark value={p.value} />;
const body = (field: "body1" | "body2" | "body3", headerName: string): ColDef<ContactRow> => ({
  field, headerName, width: 360, initialHide: true, tooltip: (p) => p.value ?? null, ...run,
  filter: "agTextColumnFilter", // every email is different: search its words, not a list of values
  editable: canEdit(field), cellEditor: "agLargeTextCellEditor", cellEditorPopup: true,
  cellEditorParams: { maxLength: 5000, rows: 14, cols: 70 }, // the default limit is 200 characters, which would cut an email
});

type Props = { rows: ContactRow[]; loadedAt: string; search: string; campaign: string; header?: React.ReactNode; views?: SavedView[] };

// Same run machinery as the Companies tab (RunProvider, header menu, Edit column sheet).
export function ContactsTable({ runView, models, llmReady, ...props }: Props & { runView: RunView; models: string[]; llmReady: boolean }) {
  return (
    <RunProvider initial={runView} models={models} llmReady={llmReady} campaign={props.campaign}>
      <ContactsGrid {...props} />
      <EditColumnSheet />
    </RunProvider>
  );
}

function ContactsGrid({ rows: initial, loadedAt, search, campaign, header, views = [] }: Props) {
  const rows = useSheetRows(initial, loadedAt, campaign, "contacts", (r) => r.contactId);
  const openPanel = usePanelLink();
  const { run: runEmail } = useRuns();
  const [pushing, setPushing] = useState<PushRequest | null>(null);
  const [toHubspot, setToHubspot] = useState<Scope | null>(null);
  const actions = useMemo(() => {
    const scope = (rs: ContactRow[]) => ({ contactIds: rs.map((r) => r.contactId) });
    return [...pushActions<ContactRow>(scope, setPushing), hubspotAction<ContactRow>(scope, setToHubspot)];
  }, []);
  // Made once: this grid re-renders on every run poll, and new columns would reset the widths and order a person set.
  const columns = useMemo<ColDef<ContactRow>[]>(() => [
    { field: "name", headerName: "Contact", pinned: "left", width: 196, cellClass: "font-[550] cell-fill", cellRenderer: PersonCell },
    { field: "qaOk", headerName: "QA", initialHide: true, width: 108, valueFormatter: (p) => (p.value ? "Pass" : "Warnings"),
      cellRenderer: (p: { value: boolean }) => (p.value ? <span className="text-muted-foreground">Pass</span>
        : <span className="inline-flex items-center gap-1.5 font-[550] text-warning"><WarningIcon className="size-3.5" />Warnings</span>) },
    { field: "suggestion", headerName: "Suggestion", initialHide: true, width: 124, valueFormatter: (p) => (p.value ? "Waiting" : "None") },
    { field: "company", headerName: "Company", width: 170, cellClass: "cell-fill", cellRenderer: CompanyCell },
    { field: "title", headerName: "Title", width: 200, tooltip: (p) => p.value ?? null, editable: true, cellEditorParams: { maxLength: 200 } },
    { field: "persona", headerName: "Persona", width: 150, valueFormatter: (p) => personaLabel(p.value ?? null),
      getQuickFilterText: (p) => personaLabel(p.value), ...dropdown<ContactRow>(["", ...PERSONAS], true, (v) => <PersonaBadge value={v} />) },
    { field: "email", headerName: "Email", width: 240, editable: true, cellEditorParams: { maxLength: 320 } },
    { field: "emailStatus", headerName: "Email check", width: 128, valueFormatter: (p) => emailCheckLabel(p.value),
      ...dropdown<ContactRow>(["", ...EMAIL_CHECKS], true, (v) => <EmailCheck value={v} />), cellRenderer: CheckCell },
    { field: "domain", headerName: "Domain", initialHide: true, width: 150, cellClass: "text-muted-foreground" },
    { field: "subject1", headerName: "Subject 1", width: 240, editable: canEdit("subject1"), cellEditor: "agTextCellEditor", cellEditorParams: { maxLength: 300 }, ...run },
    body("body1", "Email 1"), body("body2", "Email 2"), body("body3", "Email 3"),
  ], []);
  // Ticked contacts run their companies, each once.
  const bulkActions = useMemo(() => [
    ...[1, 2, 3].map((step) => ({
      label: `Run Email ${step}`, run: (rs: ContactRow[]) => runEmail(step, [...new Set(rs.map((r) => r.companyId))], "Selected rows"),
    })),
    { label: "Remove", danger: true, reason: "Why remove them? (later runs skip them)",
      run: (rs: ContactRow[], reason: string) => removeContactsAction({ campaign, contactIds: rs.map((r) => r.contactId), reason }) },
  ], [campaign, runEmail]);
  // An email cell edit is a contact-only edit: the same server action, QA, history and rules as the side panel.
  // Any other cell is a fact about the person.
  const onCellEdit = async (row: ContactRow, field: string, value: string, oldValue: string | null) => {
    if (!EDITABLE_CELLS.includes(field)) return editContactCellAction({ contactIds: [row.contactId], field, value });
    const e = contactCellEdit(row, field, value, oldValue);
    if (!e) return { error: "This cell cannot be edited." };
    const r = await saveDraftAction({ campaign, draftId: e.draftId, subject: e.subject, body: e.body, base: e.base });
    return r.error ? r : { ok: `${row.name}: ${r.ok === "No change to save." ? r.ok : "saved for this contact only."}` };
  };
  return <>
    <DataTable header={header} columns={columns} data={rows} rowId={(r) => r.contactId} exportName={`${campaign} contacts`} sheets={<SheetTabs campaign={campaign} current="contacts" />} status={<RunProgress />} initialSearch={search} onRowClick={(r) => openPanel(r.contactId)} panelField="name"
      bulkActions={bulkActions} actions={actions}
      views={{ table: "contacts", saved: views, builtIn: [
        valuesView("check-email", "Email needs a look", "emailStatus", [...EMAIL_CHECKS.filter((c) => c !== "valid"), null].map(emailCheckLabel), rows.filter((r) => r.emailStatus !== "valid").length),
        ...someView("suggestions", "Suggestions", "suggestion", ["Waiting"], rows.filter((r) => r.suggestion).length),
        ...someView("warnings", "QA warnings", "qaOk", ["Warnings"], rows.filter((r) => !r.qaOk).length),
      ] }}
      onCellEdit={onCellEdit}
    />
    <PushSheet campaign={campaign} request={pushing} onClose={() => setPushing(null)} />
    <HubspotSheet scope={toHubspot} onClose={() => setToHubspot(null)} />
  </>;
}
