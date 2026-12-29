"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { SearchIcon } from "@/components/icons";
import { commandList, companyHref, matchCommands, type Command } from "@/lib/commands";
import { cn } from "@/lib/utils";

const OPEN = "mud:palette";
export const openPalette = () => window.dispatchEvent(new Event(OPEN));

// ⌘K from anywhere: jump to a campaign, a page or a company. Pages and campaigns match at once; companies come from the
// server as you type (a short wait, so each keystroke is not a request).
export function CommandPalette({ campaigns, role }: { campaigns: { campaign_id: string; name: string | null }[]; role: string }) {
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [companies, setCompanies] = useState<Command[]>([]);
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const local = useMemo(() => commandList(campaigns, role), [campaigns, role]);
  const items = useMemo(() => [...matchCommands(local, query), ...companies], [local, query, companies]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN, onOpen);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener(OPEN, onOpen); };
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const ctrl = new AbortController();
    const wait = setTimeout(() => {
      fetch(`/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal, cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { companies: [] }))
        .then((d: { companies: { id: string; name: string; domain: string; campaigns: string[] }[] }) =>
          setCompanies(d.companies.map((c) => ({ group: "Companies", label: `${c.name} · ${c.domain}`, href: companyHref(c.id, c.campaigns, path) }))))
        .catch(() => {}); // a stale or failed search leaves the pages and campaigns, which still work
    }, 150);
    return () => { clearTimeout(wait); ctrl.abort(); };
  }, [query, path]);

  const change = (q: string) => { setQuery(q); setAt(0); if (q.trim().length < 2) setCompanies([]); };
  const toggle = (next: boolean) => { setOpen(next); if (!next) change(""); };
  const pick = (c: Command | undefined) => { if (c) { toggle(false); router.push(c.href); } };
  const move = (by: number) => {
    if (!items.length) return;
    const next = (at + by + items.length) % items.length;
    setAt(next);
    list.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" });
  };

  return (
    <Dialog.Root open={open} onOpenChange={toggle}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/15 duration-(--moderate) data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 dark:bg-black/50" />
        <Dialog.Content aria-describedby={undefined}
                        className="fixed top-[16vh] left-1/2 z-50 flex max-h-[68vh] w-[min(35rem,calc(100vw-2rem))] -translate-x-1/2 flex-col overflow-hidden rounded-xl bg-popover shadow-7 duration-(--moderate) ease-spring data-open:animate-in data-open:fade-in-0 data-open:zoom-in-98">
          <Dialog.Title className="sr-only">Search Mud</Dialog.Title>
          <div className="flex h-11 shrink-0 items-center gap-2.5 border-b px-3.5">
            <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
            <input autoFocus value={query} onChange={(e) => change(e.target.value)} placeholder="Search campaigns, pages and companies" aria-label="Search"
                   onKeyDown={(e) => {
                     if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
                     else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
                     else if (e.key === "Enter") { e.preventDefault(); pick(items[at]); }
                   }}
                   className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-faint" />
          </div>
          <div ref={list} role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {items.length ? items.map((c, i) => (
              <div key={`${c.group}:${c.href}`}>
                {c.group !== items[i - 1]?.group ? <p className="px-2 pt-2 pb-1 text-xs text-faint">{c.group}</p> : null}
                <button type="button" role="option" aria-selected={i === at} data-index={i} tabIndex={-1} onClick={() => pick(c)} onMouseMove={() => setAt(i)}
                        className={cn("flex h-8 w-full items-center rounded-lg px-2 text-left text-sm", i === at && "bg-selected")}>
                  <span className="truncate">{c.label}</span>
                </button>
              </div>
            )) : <p className="px-2 py-6 text-center text-muted-foreground">Nothing matches. Try a company name or a domain.</p>}
          </div>
          <div className="flex h-9 shrink-0 items-center gap-4 border-t border-hairline px-3.5 text-xs text-muted-foreground">
            <span>↑↓ Navigate</span><span>Enter Open</span><span className="ml-auto">Esc Close</span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
