import { PageHeader } from "@/components/page-header";
import { CrmPanelHost } from "@/components/panel/panel-host";
import { loadRunLog, renderId } from "@/lib/data";
import { RunLogTable } from "./columns";

export default async function RunsPage() {
  const rows = await loadRunLog();
  // a company opens in the campaign of its newest run (rows come newest first)
  const campaigns: Record<string, string> = {};
  for (const r of rows) campaigns[r.companyId] ??= r.campaignId;
  return (
    <>
      <RunLogTable header={<PageHeader title="Runs" description="Every email run started in the app, newest first: what it did to each company's email, or why it failed." />} rows={rows} />
      <CrmPanelHost kind="company" campaigns={campaigns} version={renderId()} />
    </>
  );
}
