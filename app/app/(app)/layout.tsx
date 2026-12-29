import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/app-sidebar";
import { CommandPalette } from "@/components/command-palette";
import { getAppUser } from "@/lib/auth";
import { listCampaigns } from "@/lib/data";
import { RefreshOnFocus } from "@/components/refresh-on-focus";
import { ErrorReporter } from "@/components/error-reporter";
import { Tooltips } from "@/components/tooltips";
import { DemoBar } from "@/components/demo-bar";
import { isDemo } from "@/lib/demo";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // one round trip, not two: the campaign list is read as the signed-in person (row-level security), so it is empty for
  // anyone signed out, and nothing renders until the person check below passes
  const [me, campaigns, jar] = await Promise.all([getAppUser(), listCampaigns(), cookies()]);
  if (!me) redirect("/login");
  if (me.mustChangePassword) redirect("/change-password");
  return (
    <div className="flex h-dvh gap-2 overflow-hidden p-2 max-md:gap-1.5 max-md:p-1.5">
      <RefreshOnFocus />
      <ErrorReporter />
      <Tooltips />
      <CommandPalette campaigns={campaigns} role={me.role} />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-popover focus:px-3 focus:py-2 focus:shadow-5">Skip to content</a>
      <AppSidebar campaigns={campaigns} email={me.email} name={me.name} role={me.role} collapsed={jar.get("sidebar")?.value === "collapsed"}
                  theme={jar.get("theme")?.value ?? "light"} />
      {isDemo() ? (
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <DemoBar />
          <main id="main" className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">{children}</main>
        </div>
      ) : <main id="main" className="flex min-w-0 flex-1 flex-col overflow-y-auto">{children}</main>}
    </div>
  );
}
