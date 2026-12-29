// Writes email step settings saved in the app into a campaign's YAML: only the values that differ, comments kept.
import { isMap, isSeq, parseDocument, type YAMLMap } from "yaml";

export type StepEdit = { step: number; structure: string; word_cap: number | null; model: string | null };

export function applyStepEdits(text: string, edits: StepEdit[]): { text: string; changed: number } | { error: string } {
  const doc = parseDocument(text);
  if (doc.errors.length) return { error: "the campaign file is not valid YAML" };
  const seq = doc.get("sequence");
  if (!isSeq(seq)) return { error: "the campaign file has no sequence" };
  let changed = 0;
  for (const e of edits) {
    const item = seq.items.find((i): i is YAMLMap => isMap(i) && Number(i.get("step")) === e.step);
    if (!item) return { error: `step ${e.step} is not in the campaign file` };
    const set = (k: string, v: unknown) => { if ((item.get(k) ?? null) !== v) { item.set(k, v); changed++; } };
    set("structure", e.structure);
    set("word_cap", e.word_cap);
    if (e.model) set("model", e.model);
    else if (item.has("model")) { item.delete("model"); changed++; }
  }
  // same toString options as pain-edit.ts, so a pull does not reflow long lines
  return { text: changed ? doc.toString({ lineWidth: 0, flowCollectionPadding: false }) : text, changed };
}
