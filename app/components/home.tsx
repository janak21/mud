"use client";
import { useSyncExternalStore } from "react";
import { openPalette } from "@/components/command-palette";
import { SearchIcon } from "@/components/icons";

const never = () => () => {};
export const partOfDay = (hour: number) => (hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");

// The hour is the reader's, so it comes from the browser: the server says Hello and has no time zone to get wrong.
export function Greeting({ name }: { name: string | null }) {
  const greeting = useSyncExternalStore(never, () => partOfDay(new Date().getHours()), () => "Hello");
  const first = name?.trim().split(/\s+/)[0];
  return <p className="text-base text-muted-foreground">{greeting}{first ? `, ${first}` : ""}</p>;
}

// Mud is the frontend and Claude Code does the work, so Home's box finds things and never takes instructions: it is ⌘K.
export function HomeSearch() {
  return (
    <div className="relative mx-auto -mt-10 max-w-[43.75rem] rounded-2xl bg-surface-2 p-1.5 shadow-5">
      <button type="button" onClick={openPalette}
              className="flex h-14 w-full cursor-text items-center gap-2.5 rounded-xl bg-card px-3.5 text-left text-base text-muted-foreground shadow-1 transition-colors duration-(--fast) hover:text-foreground">
        <SearchIcon className="size-5 shrink-0" />
        <span className="min-w-0 truncate max-sm:hidden">Find a company, campaign or page</span>
        <span className="sm:hidden">Search</span>
        <kbd className="ml-auto rounded-md bg-selected px-1.5 font-sans text-xs leading-5 text-muted-foreground max-sm:hidden">⌘K</kbd>
      </button>
    </div>
  );
}
