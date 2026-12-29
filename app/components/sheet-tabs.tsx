import Link from "next/link";
import { CompaniesIcon, PeopleIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

const SHEETS = [["companies", "Companies", CompaniesIcon], ["contacts", "Contacts", PeopleIcon]] as const;

// A campaign is one workbook with a sheet per table, switched from tabs along the bottom edge, as in a spreadsheet.
// The open tab is raised out of the tray onto the table's surface, so it reads as the sheet on screen.
export function SheetTabs({ campaign, current }: { campaign: string; current: (typeof SHEETS)[number][0] }) {
  return (
    <nav aria-label="Sheets" className="flex items-center gap-0.5">
      {SHEETS.map(([id, text, Icon]) => {
        const on = id === current;
        return (
          <Link key={id} href={`/c/${campaign}/${id}`} aria-current={on ? "page" : undefined}
                className={cn("flex h-7 items-center gap-1.5 rounded-md px-2.5 text-sm transition-colors duration-(--fast)",
                  on ? "bg-surface-3 font-[550] text-foreground shadow-1" : "text-muted-foreground hover:bg-hover hover:text-foreground")}>
            <Icon className="size-3.5 shrink-0 max-md:hidden" />{text}
          </Link>
        );
      })}
    </nav>
  );
}
