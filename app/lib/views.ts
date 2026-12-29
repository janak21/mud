import type { ColumnState, FilterModel } from "ag-grid-community";

export const VIEW_TABLES = ["companies", "contacts", "crm-companies", "crm-people"] as const;
export type ViewTable = (typeof VIEW_TABLES)[number];
// What a view brings back. A built-in view has filters only, so it leaves the columns as the person set them.
export type ViewState = { filters: FilterModel; columns?: ColumnState[] };
export type SavedView = { id: string; name: string; state: ViewState };
export type View = SavedView & { builtIn?: boolean; count?: number };
export type Views = { table: ViewTable; saved: SavedView[]; builtIn?: View[] };

export const ALL_VIEW: View = { id: "all", name: "All", builtIn: true, state: { filters: {} } };

// A built-in tab: one column narrowed to some values, in the words the values filter uses (a column's valueFormatter).
export const valuesView = (id: string, name: string, column: string, values: string[], count: number): View =>
  ({ id, name, count, builtIn: true, state: { filters: { [column]: { values, off: [] } } } });

// A built-in tab that exists only while it has rows, so a clean table stays quiet.
export const someView = (...tab: Parameters<typeof valuesView>): View[] => (tab[4] ? [valuesView(...tab)] : []);

// The same for the rows where a count is not zero.
export function countView<T>(id: string, name: string, rows: T[], field: keyof T & string): View[] {
  const hits = rows.filter((r) => r[field]);
  return someView(id, name, field, [...new Set(hits.map((r) => String(r[field])))], hits.length);
}

// Two filters are the same when they let the same rows through: `off` only words the chip, and order means nothing.
const filterKey = (m: FilterModel) => JSON.stringify(Object.entries(m).sort(([a], [b]) => a.localeCompare(b))
  .map(([id, f]) => [id, Array.isArray(f.values) ? [...f.values].sort() : f]));
export const sameFilters = (a: FilterModel, b: FilterModel) => filterKey(a) === filterKey(b);

// The tab to light up: the one picked while its filters still hold, else any tab those filters match, else none.
export const activeView = (views: View[], id: string, filters: FilterModel) =>
  views.find((v) => v.id === id && sameFilters(v.state.filters, filters)) ?? views.find((v) => sameFilters(v.state.filters, filters)) ?? null;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const MAX_STATE = 20_000; // characters of JSON: far more than any table's filters and columns need

// The checks for what a browser sends or has stored; null when it is not a view's state.
export function cleanState(v: unknown): ViewState | null {
  if (!isRecord(v) || !isRecord(v.filters) || !(v.columns === undefined || Array.isArray(v.columns))) return null;
  if (JSON.stringify(v).length > MAX_STATE) return null;
  return { filters: v.filters as FilterModel, ...(v.columns ? { columns: v.columns as ColumnState[] } : {}) };
}

export const cleanViewName = (v: unknown) => {
  const name = typeof v === "string" ? v.trim() : "";
  return name.length >= 1 && name.length <= 40 ? name : null;
};

export const isViewTable = (v: unknown): v is ViewTable => VIEW_TABLES.includes(v as ViewTable);

// The table as this person left it, per page and per browser, so a reload changes nothing and nobody moves a teammate's columns.
export type TableMemory = ViewState & { view: string };
const memoryKey = (path: string) => `mud:table2:${path}`; // 2: widths saved before the app's 110% scale would keep the old, narrower columns

export function readMemory(path: string): TableMemory | null {
  try {
    const m: unknown = JSON.parse(localStorage.getItem(memoryKey(path)) ?? "null");
    const state = cleanState(m);
    return state ? { ...state, view: String((m as { view?: unknown }).view ?? ALL_VIEW.id) } : null;
  } catch { return null; } // storage can be blocked or hold something else: the table then opens as it always did
}

export function writeMemory(path: string, m: TableMemory) {
  try { localStorage.setItem(memoryKey(path), JSON.stringify(m)); } catch { /* blocked or full: nothing to lose but the convenience */ }
}
