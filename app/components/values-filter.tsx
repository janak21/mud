"use client";
import { useCallback, useMemo, useState } from "react";
import { useGridFilter, type CustomFilterProps } from "ag-grid-react";
import type { IRowNode } from "ag-grid-community";
import { SearchIcon } from "@/components/icons";

type Model = { values: string[]; off: string[] } | null; // the values shown and those unticked (for the chip); null shows every row
const BLANK = "(Blanks)";

// Filter by values, as in a spreadsheet: every value the column holds, with its count, ticked to show. A value is the
// cell's words (its valueFormatter: "Ready to send", not READY_TO_SEND), so the list reads like the table.
export function ValuesFilter(props: CustomFilterProps<unknown, unknown, Model>) {
  const { model, onModelChange, api, column, getValue } = props;
  const text = useCallback((node: IRowNode) => {
    const v = api.getCellValue({ rowNode: node, colKey: column.getColId(), useFormatter: true }) ?? getValue(node);
    return v == null || v === "" ? BLANK : String(v);
  }, [api, column, getValue]);
  useGridFilter({ doesFilterPass: useCallback(({ node }: { node: IRowNode }) => !model || model.values.includes(text(node)), [model, text]) });

  // the values across every row (not only the rows other filters leave), counted once when the filter opens
  const all = useMemo(() => {
    const counts = new Map<string, number>();
    api.forEachNode((n) => { const k = text(n); counts.set(k, (counts.get(k) ?? 0) + 1); });
    const numeric = [...counts.keys()].every((k) => k === BLANK || !Number.isNaN(Number(k)));
    return [...counts].sort(([a], [b]) => (a === BLANK ? 1 : b === BLANK ? -1 : numeric ? Number(a) - Number(b) : a.localeCompare(b)));
  }, [api, text]);
  const [search, setSearch] = useState("");
  const shown = all.filter(([v]) => v.toLowerCase().includes(search.trim().toLowerCase()));
  const on = new Set(model?.values ?? all.map(([v]) => v));
  const set = (values: Set<string>) => onModelChange(values.size === all.length ? null : { values: [...values], off: all.map(([v]) => v).filter((v) => !values.has(v)) });
  const toggle = (v: string) => { const n = new Set(on); if (n.has(v)) n.delete(v); else n.add(v); set(n); };
  const everyShown = shown.every(([v]) => on.has(v));

  return (
    <div className="w-64 p-2 text-sm">
      <label className="relative block">
        <span className="sr-only">Search values</span>
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-faint" />
        <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search values"
               className="h-7 w-full rounded-md bg-surface-3 pr-2 pl-7 text-sm shadow-[inset_0_0_0_1px_var(--input)] outline-none placeholder:text-faint focus:shadow-[inset_0_0_0_1px_var(--ring)]" />
      </label>
      <div className="mt-2 flex items-center justify-between px-1 text-xs text-muted-foreground">
        <button type="button" className="hover:text-foreground" onClick={() => {
          const n = new Set(on); for (const [v] of shown) { if (everyShown) n.delete(v); else n.add(v); } set(n);
        }}>{everyShown ? "Clear" : "Select all"}{search ? " shown" : ""}</button>
        {model ? <button type="button" className="hover:text-foreground" onClick={() => onModelChange(null)}>Show every row</button> : null}
      </div>
      <ul className="mt-1 max-h-64 overflow-y-auto">
        {shown.map(([v, n]) => (
          <li key={v}>
            <label className="flex h-7 cursor-pointer items-center gap-2 rounded-md px-1 hover:bg-hover">
              <input type="checkbox" checked={on.has(v)} onChange={() => toggle(v)} className="size-3.5 accent-(--primary)" />
              <span className={v === BLANK ? "min-w-0 flex-1 truncate text-faint" : "min-w-0 flex-1 truncate"} title={v}>{v}</span>
              <span className="num text-xs text-faint">{n}</span>
            </label>
          </li>
        ))}
        {shown.length ? null : <li className="px-1 py-2 text-xs text-muted-foreground">No value matches.</li>}
      </ul>
    </div>
  );
}
