import { PageHeader } from "@/components/page-header";
import { CrmPanelHost } from "@/components/panel/panel-host";
import { loadCrmPeople, loadTableViews, renderId } from "@/lib/data";
import { CrmPeopleTable } from "../columns";

export default async function CrmPeoplePage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const [{ company = "" }, rows, views] = await Promise.all([searchParams, loadCrmPeople(), loadTableViews("crm-people")]);
  return (
    <>
      <CrmPeopleTable header={<PageHeader title="People" />} rows={rows} search={company} views={views} />
      <CrmPanelHost kind="contact" campaigns={Object.fromEntries(rows.map((r) => [r.contactId, r.campaign]))} version={renderId()} />
    </>
  );
}
