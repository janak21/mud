import Link from "next/link";
import { CatchUp } from "@/components/catch-up";
import { asOf, listCampaigns } from "@/lib/data";
import { cn } from "@/lib/utils";

// Every page starts the same way: where you are, what this view is, and its numbers on the right. Above a table
// (DataTable's data-sheet) it is one short row beside the controls, so the rows get the height.
// No title with a campaign: the page is that campaign's workbook, so its name is the title (as a spreadsheet's file name).
export async function PageHeader({ campaign, title, description, children }: {
  campaign?: string; title?: string; description?: React.ReactNode; children?: React.ReactNode;
}) {
  const found = campaign ? (await listCampaigns()).find((c) => c.campaign_id === campaign)?.name || campaign : null;
  title ??= found ?? "";
  return (
    <header className="flex shrink-0 flex-wrap items-baseline gap-x-3 gap-y-1 px-6 pt-6 pb-4 group-data-[sheet]/table:h-11 group-data-[sheet]/table:flex-nowrap group-data-[sheet]/table:items-center group-data-[sheet]/table:px-3 group-data-[sheet]/table:py-0">
      <CatchUp at={asOf()} />
      <div className="flex min-w-0 items-baseline gap-2">
        {campaign ? <>
          <Link href="/campaigns" className="shrink-0 text-sm text-muted-foreground transition-colors duration-(--fast) hover:text-foreground max-sm:hidden">Campaigns</Link>
          <span aria-hidden className="text-faint max-sm:hidden">/</span>
        </> : null}
        <h1 className="truncate text-lg font-semibold tracking-[-0.015em] group-data-[sheet]/table:text-sm group-data-[sheet]/table:font-[550] group-data-[sheet]/table:tracking-normal">{title}</h1>
      </div>
      {description ? <p className="max-w-[72ch] basis-full text-muted-foreground group-data-[sheet]/table:min-w-0 group-data-[sheet]/table:basis-auto group-data-[sheet]/table:truncate max-lg:group-data-[sheet]/table:hidden">{description}</p> : null}
      {children ? <div className="ml-auto flex flex-wrap items-end gap-x-8 gap-y-3 self-end">{children}</div> : null}
    </header>
  );
}

// One number with its label. Numbers use tabular figures so a column of them lines up.
export function Stat({ label, value, tone, hint }: { label: string; value: React.ReactNode; tone?: "success" | "warning" | "destructive" | "muted"; hint?: string }) {
  return (
    <div className="min-w-0" title={hint}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("num text-lg font-semibold tracking-[-0.01em]",
        tone === "success" && "text-success", tone === "warning" && "text-warning", tone === "destructive" && "text-destructive", tone === "muted" && "text-muted-foreground")}>{value}</p>
    </div>
  );
}
