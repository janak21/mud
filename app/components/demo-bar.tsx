import Link from "next/link";
import { REPO_URL } from "@/lib/demo";

const LINK = "shrink-0 underline underline-offset-2 transition-colors duration-(--fast) hover:text-foreground";

// Over every page of the live demo: what this is, and the way to the engine's own output and the code. The links sit beside the
// text, not at the far end, where an open side panel would cover them.
export function DemoBar() {
  return (
    <aside aria-label="About this demo" className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-0.5 rounded-lg bg-surface-2 px-3 py-1.5 text-xs text-muted-foreground">
      <span className="min-w-0 max-sm:basis-full">Demo: everything here is invented, and nothing is saved.</span>
      <Link href="/engine" className={LINK}>See the engine run</Link>
      <a href={REPO_URL} className={LINK}>Code<span className="max-sm:hidden"> on GitHub</span></a>
    </aside>
  );
}
