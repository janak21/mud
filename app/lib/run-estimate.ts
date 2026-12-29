import type { Price } from "@/lib/llm-core";

// Before a run: the real prompt for the first company, measured, times the rows, plus a typical reply, plus 30% for the
// QA retries (one trim pass or one regeneration). The real cost comes back with each reply and is what the cap checks.
export const OUTPUT_TOKENS = 400;
export const RETRY_FACTOR = 1.3;
const CHARS_PER_TOKEN = 4;

export function estimateUsd(promptChars: number, rows: number, price: Price | undefined): number | null {
  const ok = (n: number) => Number.isFinite(n) && n >= 0; // router models list -1; a bad price must not become "$NaN"
  if (!price || !ok(price.prompt) || !ok(price.completion)) return null;
  return rows * ((promptChars / CHARS_PER_TOKEN) * price.prompt + OUTPUT_TOKENS * price.completion) * RETRY_FACTOR;
}

export const formatUsd = (n: number | null) =>
  n === null ? "price unknown" : n < 0.01 ? "under $0.01" : `about $${n.toFixed(2)}`;
