"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CompanyPanelView } from "@/components/panel/company-panel";
import { ContactPanelView } from "@/components/panel/contact-panel";
import { PanelSheet } from "@/components/panel/panel-sheet";
import { live } from "@/lib/live";
import type { QaContext } from "@/lib/draft-qa";
import type { CompanyPanel, ContactPanel } from "@/lib/panel";

type Loaded = { panel: CompanyPanel | ContactPanel | null; qa: QaContext; isOwner: boolean; error?: string };

// Opens the side panel for ?panel=<id> at once and loads only that row's data. `version` changes whenever the page's data
// is refreshed (after a save, or when the tab gets focus), so the panel loads again and shows the saved state.
export function PanelHost({ kind, campaign, version }: { kind: "company" | "contact"; campaign: string; version: string }) {
  const id = useSearchParams().get("panel");
  const [state, setState] = useState<{ id: string; data: Loaded | null; error: string | null } | null>(null);
  // a save on a campaign sheet does not re-render the page (lib/live.ts): the panel reloads on its own signal
  const [tick, setTick] = useState(0);
  useEffect(() => live.onPanel(() => setTick((t) => t + 1)), []);
  useEffect(() => {
    if (!id) return;
    const ctrl = new AbortController();
    fetch(`/c/${encodeURIComponent(campaign)}/panel?${kind}=${encodeURIComponent(id)}`, { signal: ctrl.signal, cache: "no-store" })
      .then(async (r) => {
        const d = (await r.json()) as Loaded;
        setState({ id, data: d.panel ? d : null, error: d.error ?? (d.panel ? null : "This row is not in the campaign any more.") });
      })
      .catch((e: Error) => { if (e.name !== "AbortError") setState({ id, data: null, error: "Could not load this row. Check the connection and try again." }); });
    return () => ctrl.abort();
  }, [id, kind, campaign, version, tick]);

  if (!id) return null;
  const ready = state?.id === id ? state : null; // while a refresh loads, the row's last data stays on screen
  if (!ready) return <PanelSheet title="Loading…"><PanelSkeleton /></PanelSheet>;
  if (!ready.data) return <PanelSheet title="Not available"><p className="text-muted-foreground">{ready.error}</p></PanelSheet>;
  const { panel, qa, isOwner } = ready.data;
  return kind === "company"
    ? <CompanyPanelView panel={panel as CompanyPanel} qa={qa} campaign={campaign} isOwner={isOwner} />
    : <ContactPanelView panel={panel as ContactPanel} qa={qa} campaign={campaign} isOwner={isOwner} />;
}

function PanelSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-28 rounded-xl bg-muted" />
      <div className="h-20 rounded-xl bg-muted" />
      <div className="h-48 rounded-xl bg-muted" />
      <div className="h-48 rounded-xl bg-muted" />
    </div>
  );
}

// The CRM tables span campaigns, so each row opens its panel in its own (newest) campaign: `campaigns` maps row id to it.
export function CrmPanelHost({ kind, campaigns, version }: { kind: "company" | "contact"; campaigns: Record<string, string>; version: string }) {
  const id = useSearchParams().get("panel");
  const campaign = id ? campaigns[id] : undefined;
  if (!id) return null;
  if (!campaign) return <PanelSheet title="Not available"><p className="text-muted-foreground">This row is not in the CRM any more.</p></PanelSheet>;
  return <PanelHost kind={kind} campaign={campaign} version={version} />;
}
