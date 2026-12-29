// Which companies a run may touch, and the settings form. Pure.
export const RUNNABLE = new Set(["DRAFTED", "READY_FOR_CONTACTS", "READY_TO_SEND", "QA_FAILED"]);
export const SCOPES = ["This row", "First 10 rows in the view", "All rows in the view", "Rows that are out of date", "Rows that failed"] as const;
// the bulk toolbar adds "Selected rows"
export const RUN_LABELS = [...SCOPES, "Selected rows"] as const;
export type Scope = (typeof SCOPES)[number];

export function skipReason(c: { status: string; tier: string | null; hasDraft: boolean; busy?: boolean }): string | null {
  if (c.status === "EXCLUDED") return "excluded";
  if (c.status === "SENT") return "already sent";
  if (!c.tier) return "no diagnosis";
  if (!RUNNABLE.has(c.status)) return "not drafted yet";
  if (!c.hasDraft) return "no draft for this step";
  if (c.busy) return "already queued or running"; // a second run would pay for the same row twice
  return null;
}

export function summarizeSkips(reasons: (string | null)[]): string {
  const counts = new Map<string, number>();
  for (const r of reasons) if (r) counts.set(r, (counts.get(r) ?? 0) + 1);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return total ? `${total} skipped: ${[...counts].map(([r, n]) => `${n} ${r}`).join(", ")}` : "";
}

// models: LLM_MODELS, plus the step's current model, so a step saved with a model since dropped from the list can keep it.
// An empty word cap is null: the channel's default cap.
export function parseColumnForm(input: { structure: unknown; wordCap: unknown; model: unknown }, models: string[], current: string | null = null):
  { ok: { structure: string; wordCap: number | null; model: string | null } } | { error: string } {
  const structure = typeof input.structure === "string" ? input.structure.trim() : "";
  if (!structure) return { error: "Write the instructions for this step." };
  if (structure.length > 2000) return { error: "Keep the instructions under 2000 characters." };
  const empty = input.wordCap == null || (typeof input.wordCap === "string" && !input.wordCap.trim());
  const cap = empty ? null : Number(input.wordCap);
  if (cap !== null && (!Number.isInteger(cap) || cap < 10 || cap > 300)) return { error: "The word cap is a whole number from 10 to 300, or empty for the default." };
  const model = typeof input.model === "string" && input.model.trim() ? input.model.trim() : null;
  if (model && !models.includes(model) && model !== current) return { error: "Pick a model from the list." };
  return { ok: { structure, wordCap: cap, model } };
}

// True when new instructions drop most of the saved ones (under half of their words kept): the sheet asks before such a
// save, since a one-line "add line breaks" once replaced a whole email recipe. Adding to or rewording them is not this.
export function replacesMost(saved: string, next: string): boolean {
  const words = (s: string) => s.toLowerCase().match(/[a-z0-9']{3,}/g) ?? [];
  const old = [...new Set(words(saved))];
  if (old.length < 5) return false;
  const kept = new Set(words(next));
  return old.filter((w) => kept.has(w)).length / old.length < 0.5;
}
