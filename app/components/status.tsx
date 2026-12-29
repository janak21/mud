import { CompanyLogo } from "@/components/company-logo";
import { PassIcon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { personaLabel, statusLabel } from "@/lib/panel";
import { cn } from "@/lib/utils";

type Hue = "green" | "blue" | "amber" | "red" | "violet" | "grey";

// Tier as a soft square letter: A green (strong evidence), B blue (some evidence), C grey (no pain asserted).
const GREY_TIER = "bg-(--tag-grey) text-(--tag-grey-ink) shadow-[inset_0_0_0_1px_var(--tag-grey-line)]";
const TIER: Record<string, string> = {
  A: "bg-(--tag-green) text-(--tag-green-ink) shadow-[inset_0_0_0_1px_var(--tag-green-line)]",
  B: "bg-(--tag-blue) text-(--tag-blue-ink) shadow-[inset_0_0_0_1px_var(--tag-blue-line)]", C: GREY_TIER,
};
export function TierBadge({ tier, className }: { tier: string | null; className?: string }) {
  if (!tier) return <span className="text-faint">–</span>;
  return <span title={`Tier ${tier}`} className={cn("inline-grid size-5 place-items-center rounded-md text-[0.6875rem] font-semibold", TIER[tier] ?? GREY_TIER, className)}>{tier}</span>;
}

// The tier beside how much evidence earned it: a filled segment per point, up to five, so a column of them scans.
const METER: Record<string, string> = { A: "bg-(--tag-green-ink)", B: "bg-(--tag-blue-ink)" };
export function FitMeter({ tier, points }: { tier: string | null; points: number | null }) {
  if (!tier) return <span className="text-faint">–</span>;
  return (
    <span className="flex items-center gap-2" title={`Tier ${tier}, ${points ?? 0} points`}>
      <TierBadge tier={tier} />
      <span aria-hidden className="flex gap-0.5">
        {[0, 1, 2, 3, 4].map((i) => <span key={i} className={cn("h-1 w-2.5 rounded-full", i < (points ?? 0) ? METER[tier] ?? "bg-(--tag-grey-ink)" : "bg-active")} />)}
      </span>
    </span>
  );
}

// A company's logo beside its name, so a column of names scans by shape before it is read.
export function CompanyName({ name, domain }: { name: string; domain?: string | null }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <CompanyLogo name={name} domain={domain} />
      <span className="truncate">{name}</span>
    </span>
  );
}

const HUE: Record<string, Hue> = {
  READY_TO_SEND: "green", SENT: "blue", READY_FOR_CONTACTS: "amber",
  EXCLUDED: "grey", DUPLICATE: "grey", NO_CONTACTS: "grey",
};
// Ready (green), sent (blue), waiting for contacts (amber), stopped (grey), failed (red); every other stage is the
// pipeline at work (violet).
export const statusHue = (s: string): Hue => (s.endsWith("_FAILED") ? "red" : HUE[s] ?? "violet");

// A pipeline status in words, as a pastel badge. Pass `hue` and `label` for a state that is not a pipeline status.
export function StatusBadge({ status = "", hue, label }: { status?: string; hue?: Hue; label?: string }) {
  return <Badge variant={hue ?? statusHue(status)} className="max-w-full justify-start"><span className="truncate">{label ?? statusLabel(status)}</span></Badge>;
}

// A persona as a pastel tag, one hue each, so a column of people reads at a glance. Red stays for failures.
const PERSONA_HUE: Record<string, "blue" | "violet" | "green" | "amber" | "orange" | "teal"> = {
  ENGINEERING: "blue", PRODUCT: "violet", FINANCE: "green", FOUNDER_CEO: "amber", REVENUE_GTM: "orange", OPERATIONS: "teal",
};
export function PersonaBadge({ value }: { value: string | null }) {
  if (!value) return <span className="text-faint">None</span>;
  return <Badge variant={PERSONA_HUE[value] ?? "grey"}>{personaLabel(value)}</Badge>;
}

// An email check in plain words, as a pastel badge: green when the address is safe to send to.
const CHECK: Record<string, string> = { valid: "Valid", catch_all: "Catch-all", risky: "Risky", invalid: "Invalid", unknown: "Unknown" };
const CHECK_HUE: Record<string, "green" | "amber" | "orange" | "red" | "grey"> = { valid: "green", catch_all: "amber", risky: "orange", invalid: "red", unknown: "grey" };
export const emailCheckLabel = (v: string | null | undefined) => (v ? CHECK[v] ?? v : "Not checked");
export function EmailCheck({ value }: { value: string | null }) {
  if (!value) return <span className="text-faint">Not checked</span>;
  return <Badge variant={CHECK_HUE[value] ?? "grey"}>{emailCheckLabel(value)}</Badge>;
}
// In a table a good address is a tick, so only the ones that need a look carry a word.
export function EmailCheckMark({ value }: { value: string | null }) {
  if (value !== "valid") return <EmailCheck value={value} />;
  return <span role="img" aria-label="Valid" title="Valid" className="flex text-success"><PassIcon className="size-4" /></span>;
}
