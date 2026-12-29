import { PageHeader } from "@/components/page-header";
import { CrmPanelHost } from "@/components/panel/panel-host";
import { getAppUser } from "@/lib/auth";
import { listPainNames, loadCrmCompanies, loadTableViews, renderId } from "@/lib/data";
import { CrmCompaniesTable } from "../columns";

export default async function CrmCompaniesPage() {
  const [rows, pains, me, views] = await Promise.all([loadCrmCompanies(), listPainNames(), getAppUser(), loadTableViews("crm-companies")]);
  return (
    <>
      <CrmCompaniesTable header={<PageHeader title="Companies" />} rows={rows} pains={pains} isOwner={me?.role === "owner"} views={views} />
      <CrmPanelHost kind="company" campaigns={Object.fromEntries(rows.map((r) => [r.companyId, r.campaign]))} version={renderId()} />
    </>
  );
}
