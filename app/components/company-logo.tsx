"use client";
import { useState } from "react";
import { cn } from "@/lib/utils";

// The address comes from the domain at render time, so nothing is stored and a company added later gets its logo on its own.
// Google's favicon service had the best coverage of the companies we list (57 of 62, most at 64px, on 2026-10-31). With no
// icon it answers with a 16px globe, so anything that small keeps the letter. The letter sits underneath: a slow or blocked
// image shows it too, and the row never waits for the image.
const logoUrl = (domain: string) => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
export const isRealLogo = (naturalWidth: number) => naturalWidth > 16;

export function CompanyLogo({ name, domain, className }: { name: string; domain?: string | null; className?: string }) {
  const [shown, setShown] = useState<string | null>(null); // by domain: J/K reuses this component for the next company
  const check = (img: HTMLImageElement | null) => { if (img?.complete && isRealLogo(img.naturalWidth)) setShown(img.dataset.domain ?? null); }; // already cached
  return (
    <span aria-hidden className={cn("relative grid size-5 shrink-0 place-items-center overflow-hidden rounded-md bg-selected text-[0.6875rem] font-semibold text-muted-foreground uppercase", className)}>
      {name[0]}
      {domain ? (
        // eslint-disable-next-line @next/next/no-img-element -- a third-party icon at a fixed small size: next/image would proxy every one through the app
        <img key={domain} src={logoUrl(domain)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" data-domain={domain} ref={check}
             onLoad={(e) => { if (isRealLogo(e.currentTarget.naturalWidth)) setShown(domain); }}
             className={cn("absolute inset-0 size-full bg-white object-contain transition-opacity duration-(--fast)", shown === domain ? "opacity-100" : "opacity-0")} />
      ) : null}
    </span>
  );
}

// A group of companies as a row of logos: who a signal was found at, without reading a list of names. Hover names them.
// Side by side, not overlapped: an overlap suits round faces, and it cuts a square logo into something unreadable.
export function CompanyStack({ companies, max = 6 }: { companies: { name: string; domain?: string | null }[]; max?: number }) {
  if (!companies.length) return <span className="text-xs text-faint">None yet</span>;
  const names = companies.map((c) => c.name).join(", ");
  return (
    <span role="img" aria-label={names} title={names} className="flex items-center gap-1">
      {companies.slice(0, max).map((c) => <CompanyLogo key={c.name} name={c.name} domain={c.domain} />)}
      {companies.length > max ? <span className="num ml-0.5 text-xs text-muted-foreground">+{companies.length - max}</span> : null}
    </span>
  );
}
