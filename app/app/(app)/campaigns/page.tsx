import { CampaignList } from "@/components/campaign-list";
import { PageHeader } from "@/components/page-header";

export default function CampaignsPage() {
  return (
    <>
      <PageHeader title="Campaigns" />
      <CampaignList heading={false} />
    </>
  );
}
