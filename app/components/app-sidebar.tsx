"use client";
import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnalyticsIcon, CompaniesIcon, CostIcon, CampaignsIcon, CrmIcon, DarkThemeIcon, HomeIcon, IntegrationsIcon, KnowledgeIcon, LightThemeIcon, NextIcon, PainsIcon, PeopleIcon, RunIcon, SearchIcon, SidebarIcon, SignOutIcon, SystemThemeIcon, TeamIcon, WarningIcon } from "@/components/icons";
import { openPalette } from "@/components/command-palette";
import { FluidHover } from "@/components/fluid-hover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { signOut } from "@/app/login/actions";
import { cn } from "@/lib/utils";


const THEMES = [["system", "System", SystemThemeIcon], ["light", "Light", LightThemeIcon], ["dark", "Dark", DarkThemeIcon]] as const;

// The pick lives in a cookie so the server paints the right theme first. No cookie means light; "system" lets the OS decide.
function setTheme(theme: string) {
  document.cookie = `theme=${theme}; path=/; max-age=31536000; samesite=lax`;
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

type Campaign = { campaign_id: string; name: string | null };

// The app's one navigation: Home, the CRM (everyone across campaigns; opens and closes), Analytics, Campaigns (with the
// open campaign's views under it), the pain library (shared by every campaign); then, at the foot, Cost, Runs, Errors, Team and
// Integrations; and the account menu (theme, sign out). It folds to icons (the choice is a cookie, so the server renders the
// same width and nothing jumps on load) and always folds on narrow screens.
export function AppSidebar({ campaigns, email, name, role, collapsed: initial, theme: initialTheme }:
  { campaigns: Campaign[]; email: string; name: string | null; role: string; collapsed: boolean; theme: string }) {
  const shown = name ?? email; // people added before names existed show their email until an Owner sets a name
  const [collapsed, setCollapsed] = useState(initial);
  const [theme, pickTheme] = useState(initialTheme);
  const path = usePathname();
  const [, section, campaign, view] = path.split("/");
  const [crmOpen, setCrmOpen] = useState(section === "crm");
  const open = section === "c" ? campaigns.find((c) => c.campaign_id === campaign) : undefined;
  const openName = open ? open.name || open.campaign_id : "";
  const toggle = () => {
    document.cookie = `sidebar=${collapsed ? "open" : "collapsed"}; path=/; max-age=31536000; samesite=lax`;
    setCollapsed(!collapsed);
  };
  const label = "truncate group-data-[collapsed=true]/sb:hidden max-md:hidden";
  return (
    <aside data-collapsed={collapsed} aria-label="Main"
           className="group/sb flex w-56 shrink-0 flex-col rounded-xl bg-surface-3 shadow-1 transition-[width] duration-(--moderate) ease-spring data-[collapsed=true]:w-14 max-md:w-14">
      <div className="flex h-14 items-center gap-2.5 px-3.5">
        <Mark />
        <Wordmark className={cn(label, "h-[1.125rem]")} />
        <button onClick={toggle} aria-label={collapsed ? "Open the sidebar" : "Fold the sidebar"} title={collapsed ? "Open the sidebar" : "Fold the sidebar"}
                className="ml-auto grid size-7 place-items-center rounded-md text-faint transition-colors duration-(--fast) hover:bg-hover hover:text-foreground group-data-[collapsed=true]/sb:hidden max-md:hidden">
          <SidebarIcon className="size-4" />
        </button>
      </div>
      <button onClick={toggle} aria-label="Open the sidebar" title="Open the sidebar"
              className="mx-auto mb-1 hidden size-7 place-items-center rounded-md text-faint hover:bg-hover hover:text-foreground group-data-[collapsed=true]/sb:grid max-md:hidden!">
        <SidebarIcon className="size-4" />
      </button>

      <div className="px-2 pb-1">
        <button type="button" onClick={openPalette} title="Search (⌘K)"
                className="flex h-8 w-full items-center gap-2.5 rounded-lg px-2 text-sm text-muted-foreground shadow-[inset_0_0_0_1px_var(--border)] transition-colors duration-(--fast) hover:bg-hover hover:text-foreground group-data-[collapsed=true]/sb:justify-center max-md:justify-center">
          <SearchIcon className="size-4 shrink-0" />
          <span className={label}>Search</span>
          <kbd className={cn(label, "ml-auto font-mono text-[0.6875rem] text-faint")}>⌘K</kbd>
        </button>
      </div>

      <nav className="flex flex-1 flex-col overflow-y-auto px-2 pb-2">
        <FluidHover className="space-y-px pt-1">
          <NavLink href="/" title="Home" current={path === "/"}><HomeIcon className="size-4 shrink-0" /><Text label={label}>Home</Text></NavLink>

          <button type="button" data-fluid-item aria-expanded={crmOpen} onClick={() => setCrmOpen(!crmOpen)} title="CRM"
                  className={cn(ITEM, section === "crm" ? "font-[550] text-foreground" : "text-muted-foreground hover:text-foreground")}>
            <CrmIcon className="size-4 shrink-0" /><Text label={label}>CRM</Text>
            <NextIcon className={cn(label, "ml-auto size-3.5 text-faint transition-transform duration-(--moderate) ease-spring", crmOpen && "rotate-90")} />
          </button>
          {crmOpen ? (
            <Nested>
              <NavLink href="/crm/companies" title="Companies (all campaigns)" current={path.startsWith("/crm/companies")}>
                <CompaniesIcon className="size-4 shrink-0" /><Text label={label}>Companies</Text>
              </NavLink>
              <NavLink href="/crm/people" title="People (all campaigns)" current={path.startsWith("/crm/people")}>
                <PeopleIcon className="size-4 shrink-0" /><Text label={label}>People</Text>
              </NavLink>
            </Nested>
          ) : null}

          <NavLink href="/analytics" title="Analytics" current={path.startsWith("/analytics")}>
            <AnalyticsIcon className="size-4 shrink-0" /><Text label={label}>Analytics</Text>
          </NavLink>

          <NavLink href="/campaigns" title="Campaigns" current={path === "/campaigns"} within={!!open}>
            <CampaignsIcon className="size-4 shrink-0" /><Text label={label}>Campaigns</Text>
            {campaigns.length ? <span className={cn(label, "num ml-auto text-xs font-normal text-faint")}>{campaigns.length}</span> : null}
          </NavLink>
          {open ? (
            // the open campaign under Campaigns: its name opens the workbook (the Companies and Contacts sheets)
            <Nested>
              <NavLink href={`/c/${open.campaign_id}/companies`} title={openName} current={view === "companies" || view === "contacts"}>
                <span className="grid size-4 shrink-0 place-items-center rounded-[4px] bg-primary text-[0.625rem] font-semibold text-primary-foreground">{openName[0]?.toUpperCase()}</span>
                <span className={label}>{openName}</span>
              </NavLink>
            </Nested>
          ) : null}

          <NavLink href="/pains" title="Pain library" current={path.startsWith("/pains")}>
            <PainsIcon className="size-4 shrink-0" /><Text label={label}>Pain library</Text>
          </NavLink>
          <NavLink href="/knowledge" title="Knowledge" current={path.startsWith("/knowledge")}>
            <KnowledgeIcon className="size-4 shrink-0" /><Text label={label}>Knowledge</Text>
          </NavLink>
        </FluidHover>
        <FluidHover className="mt-auto space-y-px pt-4">
          <NavLink href="/cost" title="Cost" current={path.startsWith("/cost")}><CostIcon className="size-4 shrink-0" /><Text label={label}>Cost</Text></NavLink>
          <NavLink href="/runs" title="Runs" current={path.startsWith("/runs")}><RunIcon className="size-4 shrink-0" /><Text label={label}>Runs</Text></NavLink>
          <NavLink href="/errors" title="Errors" current={path.startsWith("/errors")}><WarningIcon className="size-4 shrink-0" /><Text label={label}>Errors</Text></NavLink>
          {role === "owner" ? (
            <>
              <NavLink href="/users" title="Team" current={path.startsWith("/users")}><TeamIcon className="size-4 shrink-0" /><Text label={label}>Team</Text></NavLink>
              <NavLink href="/integrations" title="Integrations" current={path.startsWith("/integrations")}><IntegrationsIcon className="size-4 shrink-0" /><Text label={label}>Integrations</Text></NavLink>
            </>
          ) : null}
        </FluidHover>
      </nav>

      <div className="border-t border-hairline p-2">
        <DropdownMenu>
          <DropdownMenuTrigger className="flex h-10 w-full items-center gap-2.5 rounded-lg px-2 text-left outline-none transition-colors duration-(--fast) hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-hover">
            <span className="grid size-6 shrink-0 place-items-center rounded-md bg-active text-[0.6875rem] font-semibold uppercase text-muted-foreground">{shown[0]}</span>
            <span className={cn(label, "min-w-0 flex-1 leading-tight")}>
              <span className="block truncate text-sm">{shown}</span>
              <span className="block text-xs text-muted-foreground">{role === "owner" ? "Owner" : "Editor"}</span>
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-56">
            <DropdownMenuLabel className="leading-tight">
              <span className="block truncate">{shown}</span>
              {name ? <span className="block truncate text-xs font-normal text-muted-foreground">{email}</span> : null}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-faint">Theme</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={theme} onValueChange={(t) => { setTheme(t); pickTheme(t); }}>
              {THEMES.map(([id, text, Icon]) => (
                // Stay open so the person sees the change before choosing again.
                <DropdownMenuRadioItem key={id} value={id} onSelect={(e) => e.preventDefault()}><Icon />{text}</DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <form action={signOut}>
              <DropdownMenuItem asChild><button type="submit" className="w-full"><SignOutIcon />Sign out</button></DropdownMenuItem>
            </form>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  );
}

const ITEM = "relative flex h-8 w-full items-center gap-2.5 rounded-lg px-2 text-sm transition-colors duration-(--fast) group-data-[collapsed=true]/sb:justify-center max-md:justify-center";

// Items under a parent: indented, and flush when the sidebar folds to icons.
function Nested({ children }: { children: React.ReactNode }) {
  return <div className="space-y-px pl-3 group-data-[collapsed=true]/sb:pl-0 max-md:pl-0">{children}</div>;
}

// A label that hides when the sidebar folds, and keeps its width when it turns bold.
function Text({ label, children }: { label: string; children: string }) {
  return <span className={cn(label, "weight-stable")} data-label={children}><span>{children}</span></span>;
}

// `within`: the reader is on a page under this item (the CRM while on its Companies), so it reads as current, unfilled.
function NavLink({ href, title, current, within, children }: { href: string; title: string; current: boolean; within?: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} title={title} data-fluid-item aria-current={current ? "page" : undefined}
          className={cn(ITEM, current ? "bg-selected font-[550] text-foreground" : within ? "font-[550] text-foreground" : "text-muted-foreground hover:text-foreground")}>
      {children}
    </Link>
  );
}

// The app icon: the 3D clay mark seen three-quarter on (brand/mud-mark-3d.png), at 28px so it fits the folded sidebar.
export function Mark({ className }: { className?: string }) {
  return <Image src="/mud-mark-sm.png" alt="" width={28} height={28} loading="eager" className={cn("size-7 shrink-0", className)} />;
}

// The "mud" wordmark as a mask, so it paints in the theme's ink on light and dark.
export function Wordmark({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="Mud" className={cn("block aspect-[311/120] bg-foreground", className)}
          style={{ mask: "url(/mud-wordmark.png) center / contain no-repeat" }} />
  );
}
