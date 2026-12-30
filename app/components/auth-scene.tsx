import Image from "next/image";
import { CompanyLogo } from "@/components/company-logo";
import { ColumnLabel } from "@/components/icons";
import { FitMeter, StatusBadge } from "@/components/status";

// The sign-in page is public, so this table is invented: it must never read a client's names or rows.
const ROWS = [
  { name: "Northvane", tier: "A", points: 5, status: "READY_TO_SEND" },
  { name: "Halden Labs", tier: "A", points: 4, status: "READY_TO_SEND" },
  { name: "Tessera", tier: "B", points: 3, status: "DRAFTED" },
  { name: "Orbitline", tier: "B", points: 2, status: "DRAFTED" },
  { name: "Fieldnote", tier: "C", points: 1, status: "DIAGNOSED" },
  { name: "Quillon", tier: "A", points: 4, status: "READY_TO_SEND" },
  { name: "Marlowe", tier: "B", points: 3, status: "DIAGNOSED" },
  { name: "Ashgrove", tier: "B", points: 2, status: "DRAFTED" },
  { name: "Lumen Rail", tier: "C", points: 1, status: "DIAGNOSED" },
  { name: "Brightwell", tier: "A", points: 4, status: "READY_TO_SEND" },
  { name: "Cinderlane", tier: "B", points: 3, status: "DRAFTED" },
  { name: "Pallas", tier: "C", points: 1, status: "DIAGNOSED" },
  { name: "Redfern", tier: "B", points: 2, status: "DRAFTED" },
  { name: "Stillwater", tier: "A", points: 5, status: "READY_TO_SEND" },
  { name: "Thornbury", tier: "B", points: 3, status: "DIAGNOSED" },
  { name: "Vantage Row", tier: "C", points: 1, status: "DRAFTED" },
];
const COLUMNS = "grid grid-cols-[10rem_7.5rem_8rem_1fr] items-center gap-3 px-4";

// Mud's own table in the clay world, in the reader's theme. It always runs off the right and the foot: ending at an edge reads as an accident.
export function AuthScene() {
  return (
    <div aria-hidden className="pointer-events-none relative hidden overflow-hidden bg-(--auth-ground) select-none lg:block">
      <Image src="/auth/scene.webp" alt="" fill sizes="50vw" className="object-cover object-top" />
      <div className="absolute top-[44%] right-0 bottom-0 left-[9%] min-w-[46rem] overflow-hidden rounded-tl-xl bg-surface-3 text-sm text-foreground shadow-5">
        <div className="flex h-12 items-center gap-3 border-b border-hairline px-4">
          <span className="font-semibold">Q4 outbound</span>
          <span className="flex items-center gap-0.5 rounded-lg bg-surface-2 p-0.5 text-muted-foreground max-xl:hidden">
            <span className="flex h-6 items-center rounded-md bg-surface-3 px-2 font-[550] text-foreground shadow-1">All</span>
            <span className="flex h-6 items-center gap-1.5 px-2">Ready to send <span className="num text-xs">47</span></span>
          </span>
        </div>
        <div className={`${COLUMNS} h-8 border-b border-hairline text-xs font-medium text-muted-foreground`}>
          <ColumnLabel displayName="Company" /><ColumnLabel displayName="Tier" /><ColumnLabel displayName="Status" /><ColumnLabel displayName="Contacts" />
        </div>
        {ROWS.map((r, i) => (
          <div key={r.name} className={`${COLUMNS} h-10 border-b border-hairline`}>
            <span className="flex min-w-0 items-center gap-2 font-[550]"><CompanyLogo name={r.name} /><span className="truncate">{r.name}</span></span>
            <FitMeter tier={r.tier} points={r.points} />
            <StatusBadge status={r.status} />
            <span className="num text-muted-foreground">{(i % 3) + 1}</span>
          </div>
        ))}
      </div>
      <div className="absolute top-[calc(44%-2.25rem)] right-6 flex w-64 items-center gap-2.5 rounded-xl bg-surface-5 p-3 text-sm text-foreground shadow-5">
        <CompanyLogo name="Northvane" className="size-8 text-sm" />
        <span className="min-w-0">
          <span className="block font-[550]">Northvane</span>
          <span className="block truncate text-xs text-muted-foreground">Raised a Series B last week</span>
        </span>
      </div>
    </div>
  );
}
