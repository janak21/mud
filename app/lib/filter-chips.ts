import type { FilterModel } from "ag-grid-community";

export type FilterChip = { id: string; name: string; value: string };

const NOT_CONTAINS: Record<string, string> = { notContains: "Not ", notEqual: "Not ", equals: "Is ", startsWith: "Starts ", endsWith: "Ends " };
const NO_TEXT: Record<string, string> = { blank: "Blank", notBlank: "Not blank" };

const first = (list: unknown[]) => `${list[0]}${list.length > 1 ? ` +${list.length - 1}` : ""}`;

// A filter in a chip's words: what was typed in a text filter, or the shorter side of a values filter, so unticking one
// value of seven reads as what was taken out rather than one of the six left.
function valueOf(m: Record<string, unknown>) {
  if (Array.isArray(m.values)) {
    const off = Array.isArray(m.off) ? m.off : [];
    if (off.length && off.length < m.values.length) return `Not ${first(off)}`;
    return m.values.length ? first(m.values) : "None";
  }
  if (Array.isArray(m.conditions)) return `${m.conditions.length} conditions`;
  const type = String(m.type ?? "");
  return NO_TEXT[type] ?? `${NOT_CONTAINS[type] ?? ""}${m.filter ?? ""}`;
}

export const filterChips = (model: FilterModel, name: (id: string) => string): FilterChip[] =>
  Object.entries(model).map(([id, m]) => ({ id, name: name(id), value: valueOf(m as Record<string, unknown>) }));
