import { PageHeader } from "@/components/page-header";
import { PanelHost } from "@/components/panel/panel-host";
import { asOf, loadContacts, loadRunView, loadTableViews, renderId } from "@/lib/data";
import { llmKey } from "@/lib/llm";
import { configuredModels } from "@/lib/llm-core";
import { ContactsTable } from "./columns";

export default async function ContactsPage({ params, searchParams }: {
  params: Promise<{ campaign: string }>; searchParams: Promise<{ company?: string }>;
}) {
  const { campaign } = await params;
  const { company = "" } = await searchParams;
  const loadedAt = asOf(); // before the reads: the first "changed since" overlaps them
  const [rows, runView, views] = await Promise.all([loadContacts(campaign), loadRunView(campaign), loadTableViews("contacts")]);
  return (
    <>
      <ContactsTable header={<PageHeader campaign={campaign} />} rows={rows} loadedAt={loadedAt} search={company} campaign={campaign}
                     views={views} runView={runView} models={configuredModels()} llmReady={!!llmKey()} />
      <PanelHost kind="contact" campaign={campaign} version={renderId()} />
    </>
  );
}
