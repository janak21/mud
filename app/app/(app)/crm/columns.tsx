"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import type { ColDef } from "ag-grid-community";
import { DataTable, dropdown } from "@/components/data-table";
import { HubspotSheet, hubspotAction } from "@/components/hubspot-sheet";
import type { Scope } from "@/lib/push";
import { usePanelLink } from "@/components/panel/panel-sheet";
import { LinkedInIcon } from "@/components/icons";
import { PersonName } from "@/components/panel/profile";
import { badgeVariants } from "@/components/ui/badge";
import { CompanyName, EmailCheck, emailCheckLabel, EmailCheckMark, PersonaBadge, StatusBadge, TierBadge } from "@/components/status";
import type { CampaignRef, CrmCompanyRow, CrmPersonRow } from "@/lib/crm";
import { personaLabel, STATUSES, statusLabel } from "@/lib/panel";
import { EMAIL_CHECKS, FORK, PERSONAS, TIERS } from "@/lib/cells";
import { editCompanyCellAction, editContactCellAction } from "@/app/(app)/cell-actions";
import { cn, shortDate } from "@/lib/utils";
import type { SavedView } from "@/lib/views";

// Each campaign a row belongs to, newest first, as a teal tag that links into that campaign.
function Campaigns({ data }: { data?: { campaigns: CampaignRef[] } }) {
  return (
    <span className="flex min-w-0 gap-1 overflow-hidden">
      {data?.campaigns.map((c) => (
        <Link key={c.id} href={`/c/${c.id}/companies`} title={`Open ${c.name}`}
              className={cn(badgeVariants({ variant: "teal" }), "min-w-0 shrink transition-opacity duration-(--fast) hover:opacity-85")}>
          <span className="truncate">{c.name}</span>
        </Link>
      ))}
    </span>
  );
}

const added: ColDef<{ added: string }> = { field: "added", headerName: "Added", width: 120, sort: "desc", valueFormatter: (p) => (p.value ? shortDate(p.value) : ""),
  cellClass: "num text-muted-foreground" };
const campaigns: ColDef<{ campaignNames: string }> = { field: "campaignNames", headerName: "Campaigns", flex: 1, minWidth: 220, cellRenderer: Campaigns,
  tooltip: (p) => p.value ?? null };

const NameCell = (p: { value: string; data?: { domain: string } }) => <CompanyName name={p.value} domain={p.data?.domain} />;
const PersonCell = (p: { value: string }) => <PersonName name={p.value} />;
const CheckCell = (p: { value: string | null }) => <EmailCheckMark value={p.value} />;
// The link as its mark, so a column of profiles is not a column of URLs. The address is in the hover and the export.
function LinkedInCell(p: { value: string | null }) {
  if (!p.value) return null;
  return (
    <a href={p.value.startsWith("http") ? p.value : `https://${p.value}`} target="_blank" rel="noreferrer" aria-label="Open the LinkedIn profile"
       title={p.value.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
       className="grid size-7 place-items-center rounded-md text-muted-foreground transition-colors duration-(--fast) hover:bg-hover hover:text-foreground">
      <LinkedInIcon className="size-4" />
    </a>
  );
}

export function CrmCompaniesTable({ rows, pains, isOwner, header, views = [] }: { rows: CrmCompanyRow[]; pains: string[]; isOwner: boolean; header?: React.ReactNode; views?: SavedView[] }) {
  const openPanel = usePanelLink();
  const diagnosed = (p: { data?: CrmCompanyRow }) => !!p.data?.tier; // tier and pain live on the newest campaign's diagnosis
  const [toHubspot, setToHubspot] = useState<Scope | null>(null);
  const actions = useMemo(() => [hubspotAction<CrmCompanyRow>((rs) => ({ companyIds: rs.map((r) => r.companyId) }), setToHubspot)], []);
  const columns: ColDef<CrmCompanyRow>[] = [
    { field: "name", headerName: "Company", pinned: "left", width: 200, cellClass: "font-[550] cell-fill", cellRenderer: NameCell },
    { field: "domain", headerName: "Domain", width: 170, cellClass: "text-muted-foreground" },
    campaigns as ColDef<CrmCompanyRow>,
    { field: "tier", headerName: "Tier", width: 84, headerTooltip: "In the newest campaign",
      ...dropdown<CrmCompanyRow>(TIERS, diagnosed, (v) => <TierBadge tier={v} />) },
    { field: "status", headerName: "Status", width: 216, headerTooltip: "In the newest campaign",
      ...dropdown<CrmCompanyRow>(STATUSES, (p) => isOwner && p.data?.status !== "SENT", (v) => <StatusBadge status={v ?? ""} />),
      valueFormatter: (p) => statusLabel(p.value ?? ""),
      filterValueGetter: (p) => statusLabel(p.data?.status ?? ""), getQuickFilterText: (p) => statusLabel(p.value) },
    { field: "people", headerName: "People", width: 100, type: "rightAligned",
      cellRenderer: (p: { value: number; data: CrmCompanyRow }) => (
        <Link className={cn("num underline decoration-border underline-offset-4 hover:decoration-foreground", !p.value && "text-faint no-underline")}
              href={`/crm/people?company=${encodeURIComponent(p.data.domain)}`}>{p.value}</Link>
      ) },
    { field: "pain", headerName: "Pain", width: 220, headerTooltip: "In the newest campaign", tooltip: (p) => p.value ?? null,
      ...dropdown<CrmCompanyRow>([...pains, FORK], diagnosed) },
    { field: "country", headerName: "Country", width: 120, editable: true, cellEditorParams: { maxLength: 80 } },
    added as ColDef<CrmCompanyRow>,
  ];
  return (
    <>
      <DataTable header={header} columns={columns} data={rows} rowId={(r) => r.companyId} exportName="crm companies" actions={actions} views={{ table: "crm-companies", saved: views }}
        onRowClick={(r) => openPanel(r.companyId)} panelField="name"
        onCellEdit={(r, field, value) => editCompanyCellAction({ campaign: r.campaign, companyId: r.companyId, field, value })} />
      <HubspotSheet scope={toHubspot} onClose={() => setToHubspot(null)} />
    </>
  );
}

export function CrmPeopleTable({ rows, search, header, views = [] }: { rows: CrmPersonRow[]; search: string; header?: React.ReactNode; views?: SavedView[] }) {
  const openPanel = usePanelLink();
  const [toHubspot, setToHubspot] = useState<Scope | null>(null);
  // a row is one person in every campaign they were in: all their copies go
  const actions = useMemo(() => [hubspotAction<CrmPersonRow>((rs) => ({ contactIds: rs.flatMap((r) => r.contactIds) }), setToHubspot)], []);
  const columns: ColDef<CrmPersonRow>[] = [
    { field: "name", headerName: "Name", pinned: "left", width: 196, cellClass: "font-[550] cell-fill", cellRenderer: PersonCell },
    { field: "title", headerName: "Title", width: 210, tooltip: (p) => p.value ?? null, editable: true, cellEditorParams: { maxLength: 200 } },
    { field: "company", headerName: "Company", width: 170, cellClass: "cell-fill", cellRenderer: NameCell },
    { field: "email", headerName: "Email", width: 230, editable: true, cellEditorParams: { maxLength: 320 } },
    { field: "emailStatus", headerName: "Email check", width: 128, valueFormatter: (p) => emailCheckLabel(p.value),
      ...dropdown<CrmPersonRow>(["", ...EMAIL_CHECKS], true, (v) => <EmailCheck value={v} />), cellRenderer: CheckCell },
    { field: "linkedin", headerName: "LinkedIn", width: 108, editable: true, cellEditorParams: { maxLength: 300 }, cellRenderer: LinkedInCell },
    { field: "persona", headerName: "Persona", width: 150, valueFormatter: (p) => personaLabel(p.value ?? null),
      getQuickFilterText: (p) => personaLabel(p.value), ...dropdown<CrmPersonRow>(["", ...PERSONAS], true, (v) => <PersonaBadge value={v} />) },
    campaigns as ColDef<CrmPersonRow>,
    { field: "domain", headerName: "Domain", initialHide: true, width: 150, cellClass: "text-muted-foreground" },
    added as ColDef<CrmPersonRow>,
  ];
  return (
    <>
      <DataTable header={header} columns={columns} data={rows} rowId={(r) => r.contactId} exportName="crm people" initialSearch={search} actions={actions} views={{ table: "crm-people", saved: views }}
        onRowClick={(r) => openPanel(r.contactId)} panelField="name"
        onCellEdit={(r, field, value) => editContactCellAction({ contactIds: r.contactIds, field, value })} />
      <HubspotSheet scope={toHubspot} onClose={() => setToHubspot(null)} />
    </>
  );
}
