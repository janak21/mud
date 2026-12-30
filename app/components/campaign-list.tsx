import Link from "next/link";
import { FluidHover } from "@/components/fluid-hover";
import { NextIcon } from "@/components/icons";
import { loadCampaignList } from "@/lib/data";
import { cn, shortDate } from "@/lib/utils";

// Every campaign, newest first, one row each. A row opens the campaign. Home and the Campaigns page both show it.
// `heading` off where the page title already says "Campaigns".
export async function CampaignList({ heading = true }: { heading?: boolean }) {
  const campaigns = await loadCampaignList();
  return (
    <section aria-labelledby="campaigns" className="max-w-5xl px-6 pb-10">
      <h2 id="campaigns" className={cn("mb-2 flex items-baseline gap-2 text-sm font-semibold", !heading && "sr-only")}>
        Campaigns<span className="num font-normal text-muted-foreground">{campaigns.length}</span>
      </h2>
      {campaigns.length ? (
        <div className="rounded-xl bg-surface-2 p-1">
          <div className="rounded-[9px] bg-surface-3 shadow-1"><FluidHover className="p-1">
            {campaigns.map((c) => (
              <Link key={c.id} href={`/c/${c.id}/companies`} data-fluid-item
                    className="group relative flex h-11 items-center gap-3 rounded-lg px-2 transition-colors duration-(--fast)">
                <span className="grid size-6 shrink-0 place-items-center rounded-md bg-selected text-xs font-semibold text-muted-foreground">{c.name[0]?.toUpperCase()}</span>
                <span className="min-w-0 flex-1 truncate font-[550]">{c.name}</span>
                {c.status !== "active" ? <span className="text-xs text-faint capitalize">{c.status}</span> : null}
                <span className="num hidden w-28 text-right text-muted-foreground sm:block">{c.companies} {c.companies === 1 ? "company" : "companies"}</span>
                <span className="num hidden w-24 text-right text-muted-foreground sm:block">{c.people} {c.people === 1 ? "person" : "people"}</span>
                <span className="num w-28 text-right text-muted-foreground max-sm:hidden">{shortDate(c.createdAt)}</span>
                <NextIcon className="size-4 text-faint transition-transform duration-(--fast) ease-spring group-hover:translate-x-0.5 group-hover:text-foreground" />
              </Link>
            ))}
          </FluidHover></div>
        </div>
      ) : (
        <p className="max-w-[60ch] pt-4 text-muted-foreground">
          No campaigns yet. Create one in Claude Code with <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">/new-campaign</code>
        </p>
      )}
    </section>
  );
}
