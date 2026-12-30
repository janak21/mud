import Link from "next/link";
import { FluidHover } from "@/components/fluid-hover";
import { Badge } from "@/components/ui/badge";
import { percent, rate, type recentLists } from "@/lib/analytics";
import type { loadCampaignList } from "@/lib/data";
import { shortDate } from "@/lib/utils";

const month = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const COLUMNS = "grid grid-cols-[minmax(0,1fr)_5.5rem_7.5rem_3.5rem_5.5rem] items-center gap-3 max-md:grid-cols-[minmax(0,1fr)_5.5rem]";

// Home's list: campaigns first, then the past lists they follow on from, which open Analytics because that is where they live.
export function RecentCampaigns({ campaigns, lists, limit }: {
  campaigns: Awaited<ReturnType<typeof loadCampaignList>>; lists: ReturnType<typeof recentLists>; limit: number;
}) {
  const rows = [
    ...campaigns.map((c) => ({
      key: c.id, href: `/c/${c.id}/companies`, name: c.name, own: true, tag: c.status, size: `${c.companies} ${c.companies === 1 ? "company" : "companies"}`, reply: "–", when: shortDate(c.createdAt),
    })),
    ...lists.map((l) => ({
      key: `${l.channel}/${l.name}`, href: "/analytics", name: l.name, own: false, tag: l.channel, size: `${l.contacted} people`, reply: percent(rate(l.replies, l.contacted)), when: month(l.last),
    })),
  ].slice(0, limit);
  return (
    <section aria-labelledby="recent" className="mt-8">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <h2 id="recent" className="text-sm font-[550]">Recent campaigns</h2>
        <Link href="/campaigns" className="text-sm text-muted-foreground transition-colors duration-(--fast) hover:text-foreground">View all</Link>
      </div>
      {rows.length ? (
        <FluidHover className="border-t border-border">
          {rows.map((r) => (
            <Link key={r.key} href={r.href} data-fluid-item className={`${COLUMNS} relative h-12 border-b border-hairline px-2`}>
              <span className={`min-w-0 truncate ${r.own ? "font-[550]" : ""}`}>{r.name}</span>
              <span><Badge variant={r.own ? "teal" : "grey"} className="capitalize">{r.tag}</Badge></span>
              <span className="num truncate text-muted-foreground max-md:hidden">{r.size}</span>
              <span className="num text-right text-muted-foreground max-md:hidden">{r.reply}</span>
              <span className="num text-right text-faint max-md:hidden">{r.when}</span>
            </Link>
          ))}
        </FluidHover>
      ) : (
        <p className="border-t border-border pt-4 text-muted-foreground">
          No campaigns yet. Create one in Claude Code with <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">/new-campaign</code>
        </p>
      )}
    </section>
  );
}
