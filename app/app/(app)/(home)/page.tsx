import Image from "next/image";
import Link from "next/link";
import { CatchUp } from "@/components/catch-up";
import { Greeting, HomeSearch } from "@/components/home";
import { RecentCampaigns } from "@/components/recent-campaigns";
import { getAppUser } from "@/lib/auth";
import { asOf, loadCampaignList, loadRecentLists } from "@/lib/data";

const RECENT = 6;

// Where everyone lands after sign-in. Mud is the frontend, so Home is a way in, not a to-do list: search, the doors to what
// Mud does, and the campaigns. Each suggestion is something a person can do here today. All of it loads at once.
export default async function Home() {
  const [me, campaigns, lists] = await Promise.all([getAppUser(), loadCampaignList(), loadRecentLists(RECENT)]);
  const newest = campaigns[0];
  const suggestions = [
    ...(newest ? [{ href: `/c/${newest.id}/companies`, art: "campaign", title: "Open campaign", text: newest.name }] : []),
    { href: "/crm/companies", art: "find", title: "Find a company", text: "Every company, in one list" },
    ...(newest ? [{ href: `/c/${newest.id}/contacts`, art: "export", title: "Export data", text: "CSV or Instantly" }] : []),
    { href: "/analytics", art: "results", title: "See results", text: "Replies by campaign" },
    { href: "/knowledge", art: "knowledge", title: "Knowledge", text: "What Claude knows" },
  ];
  return (
    <>
      <CatchUp at={asOf()} />
      <div className="relative h-[18.75rem] shrink-0 overflow-hidden max-md:h-72">
        <Image src="/home/banner.webp" alt="" fill priority unoptimized sizes="100vw" className="object-cover" />
        <div className="relative px-6 pt-14 text-center max-md:pt-8">
          <Greeting name={me?.name ?? null} />
          <h1 className="mt-1 text-[1.75rem] leading-9 font-semibold tracking-[-0.02em] max-md:text-xl">What are we working on today?</h1>
        </div>
      </div>
      <div className="relative -mt-16 flex-1 rounded-t-[1.75rem] bg-card px-6 pb-10 shadow-1 max-md:px-3">
        <HomeSearch />
        <div className="mx-auto mt-6 max-w-5xl">
          <h2 className="mb-2 text-sm font-[550]">Suggestions</h2>
          <nav aria-label="Suggestions" className="grid gap-px overflow-hidden rounded-xl bg-border shadow-1 lg:auto-cols-fr lg:grid-flow-col">
            {suggestions.map((s) => (
              <Link key={s.title} href={s.href} className="block bg-card p-4 transition-colors duration-(--fast) hover:bg-surface-1 max-lg:flex max-lg:items-center max-lg:gap-3 max-lg:py-2.5">
                <Image src={`/home/${s.art}.webp`} alt="" width={56} height={56} unoptimized className="-ml-1.5 size-14 shrink-0 lg:mb-1" />
                <span className="block min-w-0">
                  <span className="block text-base font-semibold tracking-[-0.01em]">{s.title}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">{s.text}</span>
                </span>
              </Link>
            ))}
          </nav>
          <RecentCampaigns campaigns={campaigns} lists={lists} limit={RECENT} />
        </div>
      </div>
    </>
  );
}
