"use client";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { live } from "@/lib/live";
import { CheckIcon, CopyIcon, OpenLinkIcon } from "@/components/icons";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { editContactCellAction } from "@/app/(app)/cell-actions";
import { cn } from "@/lib/utils";

// A person icon (Phosphor's User, regular, MIT; inlined: one icon is not worth a second icon package) on a pastel
// square. The hue comes from the name, so a person keeps the same colour everywhere.
// No photos: fetching one would send the contact to a third party.
const HUES = ["green", "blue", "amber", "violet", "teal", "orange", "red"] as const;
const AVATAR: Record<(typeof HUES)[number], string> = {
  green: "bg-(--tag-green) text-(--tag-green-ink)", blue: "bg-(--tag-blue) text-(--tag-blue-ink)", amber: "bg-(--tag-amber) text-(--tag-amber-ink)",
  violet: "bg-(--tag-violet) text-(--tag-violet-ink)", teal: "bg-(--tag-teal) text-(--tag-teal-ink)", orange: "bg-(--tag-orange) text-(--tag-orange-ink)",
  red: "bg-(--tag-red) text-(--tag-red-ink)",
};
const hueOf = (name: string) => HUES[[...name].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7) % HUES.length];

export function UserIcon({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width={size} height={size} fill="currentColor" aria-hidden className={className}>
      <path d="M230.92,212c-15.23-26.33-38.7-45.21-66.09-54.16a72,72,0,1,0-73.66,0C63.78,166.78,40.31,185.66,25.08,212a8,8,0,1,0,13.85,8c18.84-32.56,52.14-52,89.07-52s70.23,19.44,89.07,52a8,8,0,1,0,13.85-8ZM72,96a56,56,0,1,1,56,56A56.06,56.06,0,0,1,72,96Z" />
    </svg>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-12 shrink-0 place-items-center rounded-xl", AVATAR[hueOf(name)], className)}>
      <UserIcon size={32} />
    </span>
  );
}

// A person in a table: a round tile in their own hue, so people never read as companies (those are square, with a logo).
export function PersonName({ name }: { name: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-full text-[0.625rem] font-semibold uppercase", AVATAR[hueOf(name)])}>{name[0]}</span>
      <span className="truncate">{name}</span>
    </span>
  );
}

// One labelled row: icon and label on the left, the value on the right, a hairline between rows.
export function FieldRow({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-12 grid-cols-[7rem_1fr] sm:grid-cols-[9.5rem_1fr] items-center gap-3 border-b py-1.5 last:border-b-0">
      <span className="flex items-center gap-2.5 text-muted-foreground [&>svg]:size-4 [&>svg]:shrink-0">{icon}{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

type Edit = { contactId: string; field: string };

async function save(e: Edit, value: string) {
  let r: { error?: string; ok?: string };
  try { r = await editContactCellAction({ contactIds: [e.contactId], field: e.field, value }); }
  catch { r = { error: "Could not reach the app. Reload the page or sign in again, then edit once more." }; }
  if (r.error) toast.error(r.error); else { toast.success("Saved."); live.changed(); }
  return !r.error;
}

// A value that turns into a text box on click: Enter or leaving the box saves, Esc cancels. Same rules as the table cell.
export function EditableText({ edit, value, placeholder, maxLength, display }: {
  edit: Edit; value: string | null; placeholder: string; maxLength: number; display?: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  const [pending, run] = useTransition();
  const done = useRef(false);
  const commit = () => {
    if (done.current) return;
    done.current = true;
    setEditing(false);
    if (draft.trim() === (value ?? "")) return;
    run(async () => { if (!(await save(edit, draft.trim()))) setDraft(value ?? ""); });
  };
  if (editing) {
    return (
      <input autoFocus value={draft} maxLength={maxLength} onChange={(e) => setDraft(e.target.value)} onBlur={commit} aria-label={placeholder}
             onKeyDown={(e) => {
               if (e.key === "Enter") commit();
               if (e.key === "Escape") { e.stopPropagation(); done.current = true; setDraft(value ?? ""); setEditing(false); }
             }}
             className="-ml-2 h-8 w-full rounded-lg bg-surface-3 px-2 shadow-[inset_0_0_0_1px_var(--ring),0_0_0_3px_color-mix(in_oklab,var(--ring)_22%,transparent)] outline-none" />
    );
  }
  return (
    <button type="button" disabled={pending} title="Click to edit"
            onClick={() => { done.current = false; setDraft(value ?? ""); setEditing(true); }}
            className={cn("-ml-2 flex h-8 w-full min-w-0 items-center rounded-lg px-2 text-left transition-colors duration-(--fast)",
              "hover:bg-hover", pending && "opacity-60")}>
      {pending ? <span className="truncate">{draft}</span> : value ? (display ?? <span className="truncate">{value}</span>) : <span className="text-faint">{placeholder}</span>}
    </button>
  );
}

// A value from a fixed list, as a tag that opens its choices.
export function EditableChoice({ edit, value, options, render, placeholder }: {
  edit: Edit; value: string | null; options: [string, string][]; render: (v: string) => React.ReactNode; placeholder: string;
}) {
  const [pending, run] = useTransition();
  const [shown, setShown] = useState(value ?? "");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={pending} title="Click to change"
                           className={cn("-ml-2 flex h-8 items-center rounded-lg px-2 outline-none transition-colors duration-(--fast) focus-visible:ring-2 focus-visible:ring-ring",
                             "hover:bg-hover", pending && "opacity-60")}>
        {shown ? render(shown) : <span className="text-faint">{placeholder}</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52">
        <DropdownMenuRadioGroup value={shown} onValueChange={(v) => {
          const before = shown;
          setShown(v);
          run(async () => { if (!(await save(edit, v))) setShown(before); });
        }}>
          {options.map(([v, text]) => <DropdownMenuRadioItem key={v || "none"} value={v}>{text}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Copies a value (an email address) and confirms in place for a moment.
export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" aria-label={label} title={label}
            onClick={() => navigator.clipboard.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1200); }, () => toast.error("Could not copy."))}
            className="grid size-7 shrink-0 place-items-center rounded-md text-faint transition-colors duration-(--fast) hover:bg-hover hover:text-foreground">
      {copied ? <CheckIcon className="size-3.5 text-success" /> : <CopyIcon className="size-3.5" />}
    </button>
  );
}

// "https://www.linkedin.com/in/ana/" -> "linkedin.com/in/ana": the part a person recognises.
export const shortUrl = (u: string) => u.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");

export function OpenLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()}
       className="inline-flex min-w-0 items-center gap-1 underline decoration-border underline-offset-4 hover:decoration-foreground">
      <span className="truncate">{children}</span><OpenLinkIcon className="size-3 shrink-0 text-faint" />
    </a>
  );
}
