import { InfoIcon } from "@/components/icons";

// An explanation most people don't need, kept off the page: components/tooltips.tsx shows the title on hover or keyboard focus.
export function Help({ text }: { text: string }) {
  return (
    <button type="button" aria-label={text} title={text}
            className="inline-grid size-5 shrink-0 cursor-help place-items-center rounded text-faint outline-none transition-colors duration-(--fast) hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
      <InfoIcon className="size-3.5" />
    </button>
  );
}
