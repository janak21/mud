import { CatchUp } from "@/components/catch-up";
import { Help } from "@/components/help";
import { asOf, listCampaigns } from "@/lib/data";

// Every page starts the same way: its name, an explanation in a tooltip if it needs one, and its actions on the right. Above a table
// (DataTable's data-sheet) it is one short row beside the controls, so the rows get the height.
// No title with a campaign: the page is that campaign's workbook, so its name is the title (as a spreadsheet's file name).
export async function PageHeader({ campaign, title, help, children }: {
  campaign?: string; title?: string; help?: string; children?: React.ReactNode;
}) {
  const found = campaign ? (await listCampaigns()).find((c) => c.campaign_id === campaign)?.name || campaign : null;
  title ??= found ?? "";
  return (
    <header className="flex shrink-0 flex-wrap items-baseline gap-x-3 gap-y-1 px-6 pt-6 pb-4 group-data-[sheet]/table:h-11 group-data-[sheet]/table:flex-nowrap group-data-[sheet]/table:items-center group-data-[sheet]/table:px-3 group-data-[sheet]/table:py-0">
      <CatchUp at={asOf()} />
      <div className="flex min-w-0 items-center gap-1.5">
        <h1 className="truncate text-lg font-semibold tracking-[-0.015em] group-data-[sheet]/table:text-sm group-data-[sheet]/table:font-[550] group-data-[sheet]/table:tracking-normal">{title}</h1>
        {help ? <Help text={help} /> : null}
      </div>
      {children ? <div className="ml-auto flex flex-wrap items-end gap-x-8 gap-y-3 self-end">{children}</div> : null}
    </header>
  );
}
