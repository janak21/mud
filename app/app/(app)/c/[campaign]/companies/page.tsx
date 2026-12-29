import { PageHeader } from "@/components/page-header";
import { PanelHost } from "@/components/panel/panel-host";
import { getAppUser } from "@/lib/auth";
import { asOf, listPainNames, loadCompanies, loadRunView, loadTableViews, renderId } from "@/lib/data";
import { llmKey } from "@/lib/llm";
import { configuredModels } from "@/lib/llm-core";
import { CompaniesTable } from "./columns";

export default async function CompaniesPage({ params }: { params: Promise<{ campaign: string }> }) {
  const { campaign } = await params;
  const loadedAt = asOf(); // before the reads: the first "changed since" overlaps them
  const [rows, pains, me, runView, views] = await Promise.all([loadCompanies(campaign), listPainNames(), getAppUser(), loadRunView(campaign), loadTableViews("companies")]);
  return (
    <>
      <CompaniesTable header={<PageHeader campaign={campaign} />} rows={rows} loadedAt={loadedAt} campaign={campaign} pains={pains} isOwner={me?.role === "owner"}
                     views={views} runView={runView} models={configuredModels()} llmReady={!!llmKey()} />
      <PanelHost kind="company" campaign={campaign} version={renderId()} />
    </>
  );
}
