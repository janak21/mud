"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { AgGridReact } from "ag-grid-react";
import { CloseIcon, ColumnLabel, ColumnsIcon, CopyIcon, DownIcon, DownloadIcon, EditIcon, HideIcon, SearchIcon, SortDownIcon, SortUpIcon } from "@/components/icons";
import { emptyColumns, pickColumn, type Pick } from "@/lib/column-pick";
import { filterChips } from "@/lib/filter-chips";
import { activeView, ALL_VIEW, readMemory, writeMemory, type SavedView, type View, type Views, type ViewState } from "@/lib/views";
import { ViewTabs } from "@/components/view-tabs";
import { deleteViewAction, saveViewAction, updateViewAction } from "@/app/(app)/view-actions";
import { eachRow, tally } from "@/lib/bulk";
import {
  CellApiModule, CellStyleModule, ClientSideRowModelApiModule, CsvExportModule, CustomEditorModule, CustomFilterModule, ClientSideRowModelModule, ColumnApiModule, ScrollApiModule, LargeTextEditorModule, ModuleRegistry, RowApiModule, NumberFilterModule, QuickFilterModule,
  RenderApiModule, RowStyleModule, RowSelectionModule, TextEditorModule,
  TextFilterModule, TooltipModule, ValidationModule, themeQuartz, type ColDef, type FilterModel, type GridApi, type IRowNode,
} from "ag-grid-community";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
  DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ListEditor } from "@/components/list-editor";
import { ValuesFilter } from "@/components/values-filter";
import { panelRows } from "@/components/panel/panel-sheet";
import { opensPanelOnKey } from "@/lib/rows";
import { EditHistory, type CellEdit } from "@/lib/undo";
import { live } from "@/lib/live";
import { cn } from "@/lib/utils";

// Community modules only. Never install ag-grid-enterprise: it shows a licence watermark.
// Sorting, column drag, resize and pinning are part of the core and need no module.
ModuleRegistry.registerModules([
  ClientSideRowModelModule, ClientSideRowModelApiModule, ScrollApiModule, TextFilterModule, NumberFilterModule, QuickFilterModule, ColumnApiModule, RowApiModule, TooltipModule, CellStyleModule, RowStyleModule,
  RowSelectionModule, TextEditorModule, LargeTextEditorModule, // row checkboxes (free),  double-click editing (free modules)
  CsvExportModule, // the Export button (free)
  RenderApiModule, // row numbers follow the sort and filter (free)
  CustomFilterModule, CellApiModule, CustomEditorModule, // the values filter (reads cells as shown) and dropdown cells (free)
  ...(process.env.NODE_ENV === "production" ? [] : [ValidationModule]), // names any missing module in the console during dev
]);

// The grid takes numbers, not rem, so its sizes carry the app's scale themselves (font-size on <html>, globals.css).
const SCALE = 1.1;
const scaled = <T,>(c: ColDef<T>): ColDef<T> => ({
  ...c, ...(c.width && { width: Math.round(c.width * SCALE) }), ...(c.minWidth && { minWidth: Math.round(c.minWidth * SCALE) }), ...(c.maxWidth && { maxWidth: Math.round(c.maxWidth * SCALE) }),
});

// The grid reads the app's tokens (CSS variables), so it follows light and dark with the rest of the page.
const theme = themeQuartz.withParams({
  browserColorScheme: "inherit", fontFamily: "inherit", fontSize: 13 * SCALE, headerFontSize: 12 * SCALE, headerFontWeight: 500,
  backgroundColor: "var(--surface-3)", foregroundColor: "var(--foreground)", chromeBackgroundColor: "var(--surface-3)",
  headerTextColor: "var(--muted-foreground)", borderColor: "var(--hairline)", accentColor: "var(--ring)",
  rowHoverColor: "var(--hover)", selectedRowBackgroundColor: "var(--selected)",
  wrapperBorder: false, wrapperBorderRadius: 9, columnBorder: true, headerColumnBorder: true, headerColumnBorderHeight: "100%", // a line between every column, as in a spreadsheet
  headerHeight: 38 * SCALE, rowHeight: 40 * SCALE, cellHorizontalPadding: 12 * SCALE, iconSize: 14 * SCALE, spacing: 6 * SCALE,
  headerColumnResizeHandleColor: "transparent", headerCellHoverBackgroundColor: "var(--hover)",
  checkboxBorderRadius: 4, checkboxCheckedBackgroundColor: "var(--primary)", checkboxCheckedShapeColor: "var(--primary-foreground)",
  checkboxUncheckedBorderColor: "var(--input)", checkboxIndeterminateBackgroundColor: "var(--primary)",
  menuBackgroundColor: "var(--popover)", popupShadow: "var(--sh-5)", cardShadow: "var(--sh-3)",
  inputBackgroundColor: "var(--surface-3)", inputBorder: { color: "var(--input)" }, inputFocusBorder: { color: "var(--ring)" },
  focusShadow: { radius: 0, spread: 2, color: "color-mix(in oklab, var(--ring) 35%, transparent)" },
  pinnedColumnBorder: { color: "var(--border)" }, headerRowBorder: { color: "var(--border)" },
});

type EditResult = { error?: string; ok?: string };
// A column that shows words for a code (valueFormatter: SCRAPE_FAILED shows "Fetch failed") sorts by the
// words, so A→Z reads A→Z on screen. Blanks go last.
const byWords = <T,>(c: ColDef<T>): ColDef<T> => {
  const f = c.valueFormatter;
  if (typeof f !== "function" || c.comparator) return c;
  const text = (value: unknown, data: unknown) => String(f({ value, data } as never) ?? "");
  return { ...c, comparator: (a, b, na, nb) => {
    const x = text(a, na?.data), y = text(b, nb?.data);
    return !x || !y ? (x ? -1 : y ? 1 : 0) : x.localeCompare(y, undefined, { numeric: true });
  } };
};
// With the panel open, J and K step through rows, so the grid must not take them: on a focused editable cell they would
// start an edit that replaces the text with that letter, and the step away would save it. Enter still edits.
export const panelStepKey = ({ editing, event: e }: { editing: boolean; event: KeyboardEvent }) =>
  !editing && !!document.documentElement.dataset.panel && (e.key === "j" || e.key === "k") && !e.metaKey && !e.ctrlKey && !e.altKey;

// The grid recreates every column when defaultColDef, columnDefs or the selection settings change by reference, which
// resets widths a person dragged; so these stay the same object across renders.
const DEFAULT_COL: ColDef = { sortable: true, resizable: true, filter: ValuesFilter, minWidth: 90 * SCALE, suppressKeyboardEvent: panelStepKey, headerComponentParams: { innerHeaderComponent: ColumnLabel } };
const MULTI_ROW = { mode: "multiRow", checkboxes: true, headerCheckbox: true, selectAll: "filtered", enableClickSelection: false } as const;
const OWN_EMPTY_STATE: ["noRows", "noMatchingRows"] = ["noRows", "noMatchingRows"]; // the table's own, with a way out
const reach = async <R,>(f: () => Promise<R>): Promise<R | { error: string }> => {
  try { return await f(); } catch { return { error: "Could not reach the app. Reload the page or sign in again, then try once more." }; }
};
// An action in the selection bar. With `reason`, the bar first asks why (its placeholder) and passes the answer on.
export type BulkAction<T> = { label: string; run: (rows: T[], reason: string) => Promise<EditResult>; reason?: string; danger?: boolean };
// An item in the Actions menu, after Export CSV. It gets the ticked rows, or every row the search and filters show.
export type MenuAction<T> = { label: string; icon?: React.ReactNode; run: (rows: T[]) => void };

// The first column: the row's number, and its checkbox on hover, focus or once any row is ticked (as in a spreadsheet).
const ROW_NUMBER = (p: { node: { rowIndex: number | null } }) => <span className="row-num num">{(p.node.rowIndex ?? 0) + 1}</span>;
const SELECTION_COL: ColDef = { pinned: "left", width: 56 * SCALE, resizable: false, suppressMovable: true, cellRenderer: ROW_NUMBER, cellClass: "cell-select", headerClass: "cell-select" };

// A cell that takes one value from a list opens its list on the first click, as a spreadsheet's dropdown cell does.
// `render` draws a value (a coloured tag): the cell and every option in its list use it, so the colour shows before the pick.
export const dropdown = <T,>(values: string[], editable: ColDef<T>["editable"] = true, render?: (v: string | null) => React.ReactNode): Partial<ColDef<T>> => ({
  editable, singleClickEdit: true, cellEditor: ListEditor, cellEditorPopup: true, cellEditorParams: { values, render }, cellClass: "cell-dropdown",
  ...(render && { cellRenderer: (p: { value: string | null }) => render(p.value) }),
});

// Esc cancels a cell edit here, on window capture, ahead of the open panel's dialog: the dialog listens on document capture
// and marks the key handled, and the grid ignores handled keys, so the editor would stay open.
export function cancelEditOnEscape(api: { getEditingCells(): unknown[]; stopEditing(cancel?: boolean): void }) {
  return (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !api.getEditingCells().length) return;
    e.stopPropagation();
    api.stopEditing(true);
  };
}

const stateOf = <T,>(a: GridApi<T>): ViewState => ({ filters: a.getFilterModel(), columns: a.getColumnState().filter((c) => c.colId !== "ag-Grid-SelectionColumn") });

export function DataTable<T>({ columns, data, rowId, panelId = rowId, exportName, initialSearch = "", rowHeight, onRowClick, panelField, onCellEdit, bulkActions, actions, sheets, status, header, views }: {
  columns: ColDef<T>[]; data: T[]; rowId: (row: T) => string; initialSearch?: string; rowHeight?: number;
  views?: Views; // the table's view tabs. Without them (logs) nothing is remembered between visits either
  // the id the side panel opens (?panel=); when several rows share one (a company in many runs), J/K steps by it once each
  panelId?: (row: T) => string;
  // The name column opens the row's side panel; every other cell is the spreadsheet's (select, edit, copy).
  onRowClick?: (row: T) => void; panelField?: string;
  exportName: string; // the CSV file's name, e.g. "spring-launchs companies"
  sheets?: React.ReactNode; // a workbook's sheet tabs, at the start of the bottom bar
  status?: React.ReactNode; // what the table is doing right now (a run's progress), beside the row count
  header?: React.ReactNode; // the page's title: Columns and Actions share its row; the search sits in the tray below
  // Saves a double-click edit; the grid shows the result and reloads the rows from the server either way.
  onCellEdit?: (row: T, field: string, value: string, oldValue: string | null) => Promise<EditResult>;
  bulkActions?: BulkAction<T>[]; // the table's own actions; Edit (every dropdown column) and Export are always there
  actions?: MenuAction<T>[]; // the Actions menu's own items (push to a sequencer); Export CSV is always first
}) {
  const router = useRouter();
  const [search, setSearch] = useState(initialSearch);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(columns.filter((c) => c.initialHide).map((c) => String(c.field))));
  const [api, setApi] = useState<GridApi<T> | null>(null);
  const [selected, setSelected] = useState<T[]>([]);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<BulkAction<T> | null>(null); // an action waiting for its reason
  const [reason, setReason] = useState("");
  const [picked, setPicked] = useState<Pick>({ cols: [], anchor: null }); // columns picked by their headers
  const [count, setCount] = useState(data.length);
  const [empty, setEmpty] = useState<string[]>([]); // shown columns with nothing in them, checked when the Columns menu opens
  const [filters, setFilters] = useState<FilterModel>({});
  const searchBox = useRef<HTMLInputElement>(null);
  const clearAll = () => { setSearch(""); api?.setFilterModel(null); };
  const [saved, setSaved] = useState<SavedView[]>(views?.saved ?? []);
  const [viewId, setViewId] = useState(ALL_VIEW.id);
  const openView = useRef(ALL_VIEW.id); // read by the grid's events, which can fire before a new viewId has rendered
  const tabs: View[] = views ? [ALL_VIEW, ...(views.builtIn ?? []), ...saved] : [];
  // A count's tab lives only while it has rows. When it goes, here or between visits, its filter goes too, or the table sits empty with no tab to explain why.
  const tabGone = !!views && !tabs.some((v) => v.id === viewId);
  useEffect(() => {
    if (!tabGone || !api) return;
    openView.current = ALL_VIEW.id;
    api.setFilterModel(null);
    // written here too: the grid reports no change for a remembered filter it never finished applying
    writeMemory(window.location.pathname, { view: ALL_VIEW.id, ...stateOf(api), filters: {} });
  }, [tabGone, api]);
  const current = activeView(tabs, tabGone ? ALL_VIEW.id : viewId, filters);
  // a built-in tab's name already says what it filters; a saved view's chips show what is inside it
  const chips = current?.builtIn ? [] : filterChips(filters, (id) => columns.find((c) => String(c.field) === id)?.headerName ?? id);
  const choose = (id: string) => { openView.current = id; setViewId(id); };
  const remember =(a: GridApi<T>) => { if (views) writeMemory(window.location.pathname, { view: openView.current, ...stateOf(a) }); };
  const syncHidden = (a: GridApi<T>) => setHidden(new Set((a.getColumns() ?? []).filter((c) => !c.isVisible()).map((c) => c.getColId())));
  const show = (a: GridApi<T>, s: ViewState, reset = false) => {
    if (reset) a.resetColumnState();
    if (s.columns) a.applyColumnState({ state: s.columns, applyOrder: true });
    a.setFilterModel(s.filters);
    syncHidden(a);
  };
  // A saved view brings its own columns, so leaving one for a filters-only tab puts the table's own columns back.
  const pickView = (v: View) => {
    if (!api) return;
    choose(v.id);
    show(api, v.state, !!current?.state.columns && !v.state.columns);
  };
  const saveView = async (name: string, state: ViewState) => {
    if (!views) return false;
    const r = await reach(() => saveViewAction({ table: views.table, name, state }));
    if ("error" in r) { toast.error(r.error); return false; }
    setSaved((list) => [...list, r.view]);
    choose(r.view.id);
    toast.success(`Saved ${r.view.name}.`);
    return true;
  };
  const updateView = async (v: View) => {
    if (!api) return;
    const r = await reach(() => updateViewAction({ id: v.id, state: stateOf(api) }));
    if ("error" in r) { toast.error(r.error); return; }
    setSaved((list) => list.map((x) => (x.id === r.view.id ? r.view : x)));
    toast.success(`Updated ${r.view.name}.`);
  };
  const deleteView = async (v: View) => {
    const r = await reach(() => deleteViewAction({ id: v.id }));
    if ("error" in r) { toast.error(r.error); return; }
    setSaved((list) => list.filter((x) => x.id !== v.id));
    if (current?.id === v.id) pickView(ALL_VIEW);
    toast(`Deleted ${v.name}.`, { action: { label: "Undo", onClick: () => void saveView(v.name, v.state) } });
  };
  const columnDefs = useMemo(() => columns.map((c) => ({ ...scaled(byWords(c)), ...(c.field === panelField && { cellClass: [c.cellClass as string, "cell-open"].filter(Boolean) }) })), [columns, panelField]);

  // The open row is marked in the grid, kept in view while the panel steps through rows, and gets keyboard focus back
  // when the panel closes, so arrow keys carry on from where the reader was.
  const openId = useSearchParams().get("panel");
  const lastOpen = useRef<string | null>(null);
  // read through a ref: callers pass a new function each render, and the effect below must run only when the open row changes
  const keyOf = useRef(panelId);
  useEffect(() => { keyOf.current = panelId; });
  useEffect(() => {
    if (!api) return;
    const prev = lastOpen.current;
    lastOpen.current = openId;
    const rowsOf = (id: string | null) => {
      const out: IRowNode<T>[] = [];
      if (id) api.forEachNodeAfterFilterAndSort((n) => { if (n.data && keyOf.current(n.data) === id) out.push(n); });
      return out;
    };
    api.redrawRows({ rowNodes: [...rowsOf(prev), ...rowsOf(openId)] });
    const node = rowsOf(openId)[0];
    if (node) api.ensureNodeVisible(node);
    if (!openId && prev) {
      const back = rowsOf(prev)[0];
      const col = api.getAllDisplayedColumns().find((c) => c.getColId() !== "ag-Grid-SelectionColumn");
      if (back?.rowIndex != null && col) requestAnimationFrame(() => api.setFocusedCell(back.rowIndex!, col));
    }
  }, [api, openId]);

  useEffect(() => {
    if (!api) return;
    const onKey = cancelEditOnEscape(api);
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [api]);

  // Esc clears picked columns when nothing else (an editor, a menu, the panel) is taking it.
  useEffect(() => {
    if (!picked.cols.length) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target as HTMLElement).closest("input, textarea, [role=dialog], [role=menu], [role=listbox]")) setPicked({ cols: [], anchor: null });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked.cols.length]);

  // "/" jumps to search, as in most tools people already know.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || t.closest("input, textarea, [contenteditable=true], [role=dialog]")) return;
      e.preventDefault();
      searchBox.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Ctrl/Cmd+Z undoes the last saved cell edit, Ctrl/Cmd+Shift+Z or Ctrl+Y redoes it, through the same save and rules
  // as the edit. Text fields (a cell editor, search, the panel) keep their own undo.
  const history = useRef(new EditHistory());
  const replaying = useRef(false); // one undo or redo at a time: the next waits for this save
  useEffect(() => {
    if (!api || !onCellEdit) return;
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (!(e.metaKey || e.ctrlKey) || (k !== "z" && k !== "y") || e.altKey) return;
      if ((e.target as HTMLElement).closest("input, textarea, [contenteditable=true], [role=dialog], [role=listbox]") || api.getEditingCells().length) return;
      e.preventDefault();
      if (replaying.current) return;
      const redo = k === "y" || e.shiftKey;
      const edit: CellEdit | null = redo ? history.current.nextRedo() : history.current.nextUndo();
      if (!edit) { toast(redo ? "Nothing to redo." : "Nothing to undo."); return; }
      const node = api.getRowNode(edit.rowId);
      if (!node) { toast.error("That row is not in this table any more."); return; }
      replaying.current = true;
      // fires onCellValueChanged with this source, which saves it and moves the entry
      if (!node.setDataValue(edit.field, redo ? edit.after : edit.before ?? "", redo ? "redo" : "undo")) replaying.current = false;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [api, onCellEdit]);

  const toggle = (id: string, show: boolean) => {
    api?.setColumnsVisible([id], show);
  };
  // Export is what the reader sees: this view, the search, the sort, the shown columns. Ticked rows narrow it to those,
  // picked columns to those. Cells export their plain text (a column's valueFormatter), never a status code or true/false.
  const cols = picked.cols.filter((c) => !hidden.has(c));
  const exportCsv = () => {
    const day = new Date().toISOString().slice(0, 10);
    const file = `${exportName} ${day}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    api?.exportDataAsCsv({ fileName: `${file}.csv`, onlySelected: selected.length > 0, columnKeys: cols.length ? cols : undefined });
  };
  const clearPick = () => setPicked({ cols: [], anchor: null });
  const findEmpty = () => {
    if (!api) return;
    const nodes: IRowNode<T>[] = [];
    api.forEachNodeAfterFilterAndSort((n) => { if (n.data) nodes.push(n); });
    setEmpty(emptyColumns(columns.map((c) => String(c.field)).filter((id) => !hidden.has(id)), nodes, (n, id) => api.getCellValue({ rowNode: n, colKey: id })));
  };
  const shownRows = () => {
    if (selected.length) return selected;
    const out: T[] = [];
    api?.forEachNodeAfterFilterAndSort((n) => { if (n.data) out.push(n.data); });
    return out;
  };
  // Copy puts the picked columns (ticked rows, or every row shown) on the clipboard as a sheet, ready to paste.
  const copyCols = async () => {
    if (!api) return;
    const heads = cols.map((c) => api.getColumn(c)?.getColDef().headerName ?? c);
    const lines = [heads.join("\t")];
    api.forEachNodeAfterFilterAndSort((n) => {
      if (selected.length && !n.isSelected()) return;
      lines.push(cols.map((c) => String(api.getCellValue({ rowNode: n, colKey: c, useFormatter: true }) ?? "").replace(/\s+/g, " ")).join("\t"));
    });
    try { await navigator.clipboard.writeText(lines.join("\n")); toast.success(`Copied ${lines.length - 1} rows of ${cols.length} ${cols.length === 1 ? "column" : "columns"}.`); }
    catch { toast.error("The browser did not allow the copy. Use Export instead."); }
  };
  const sortBy = (dir: "asc" | "desc") => api?.applyColumnState({ state: [{ colId: cols[0], sort: dir }], defaultState: { sort: null } });
  // A header click picks its column instead of sorting (sorting is in the selection bar). It is caught before the grid
  // sees it; the filter button, the resize edge and the select-all box keep their own clicks.
  const onHeaderClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement, cell = t.closest<HTMLElement>(".ag-header-cell");
    const id = cell?.getAttribute("col-id");
    if (!api || !id || id === "ag-Grid-SelectionColumn" || t.closest(".ag-header-cell-filter-button, .ag-header-cell-resize, .ag-checkbox, button")) return;
    e.stopPropagation(); e.preventDefault();
    const order = api.getAllDisplayedColumns().map((c) => c.getColId()).filter((c) => c !== "ag-Grid-SelectionColumn");
    setPicked((cur) => pickColumn(order, cur, id, e.shiftKey ? "range" : e.metaKey || e.ctrlKey ? "toggle" : "one"));
  };
  const runBulk = async (label: string, run: () => Promise<EditResult>) => {
    setBusy(true);
    const t = toast.loading(`${label}…`);
    let r: EditResult;
    try { r = await run(); } catch { r = { error: "Could not reach the app. Reload the page or sign in again." }; }
    if (r.error) toast.error(r.error, { id: t }); else toast.success(r.ok ?? "Done.", { id: t });
    setBusy(false); setAsking(null); setReason("");
    api?.deselectAll();
    live.changed(); // the changed rows only, on a campaign sheet; the whole page elsewhere
  };
  // Edit sets one dropdown column on every ticked row, through the same save and rules as a cell edit. Rows the reader
  // may not change there (not an Owner, not diagnosed yet) are skipped and counted.
  const editable = onCellEdit ? columns.filter((c) => c.cellEditor === ListEditor && c.editable !== false && c.field) : [];
  const setAll = (c: ColDef<T>, value: string) => runBulk(`Changing ${c.headerName}`, async () => {
    const field = String(c.field), col = api?.getColumn(field);
    const nodes = api?.getSelectedNodes() ?? [];
    const open = nodes.filter((n) => n.data && col?.isCellEditable(n));
    const { done, errors } = await eachRow(open, (n) => {
      const old = (n.data as Record<string, unknown>)[field];
      return old === value || (old == null && !value) ? Promise.resolve({}) : onCellEdit!(n.data!, field, value, old == null ? null : String(old));
    });
    const locked = nodes.length - open.length;
    return tally("Changed", done, [...errors, ...Array(locked).fill(`${locked} cannot be changed here.`)]);
  });

  return (
    <div data-sheet className="group/table flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-11 shrink-0 items-center gap-2 pr-0.5 max-md:flex-wrap">
        <div className="min-w-0 flex-1">{header}</div>
        <DropdownMenu onOpenChange={(open) => { if (open) findEmpty(); }}>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm"><ColumnsIcon />Columns{hidden.size ? <span className="num text-xs text-muted-foreground">{columns.length - hidden.size}/{columns.length}</span> : null}</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuLabel>Show or hide. Drag a header to move it.</DropdownMenuLabel>
            {empty.length ? (
              <DropdownMenuItem onSelect={() => empty.forEach((id) => toggle(id, false))}><HideIcon />Hide {empty.length} empty {empty.length === 1 ? "column" : "columns"}</DropdownMenuItem>
            ) : null}
            {views ? <DropdownMenuItem onSelect={() => { if (!api) return; api.resetColumnState(); syncHidden(api); remember(api); }}><ColumnsIcon />Reset columns</DropdownMenuItem> : null}
            <DropdownMenuSeparator />
            {columns.map((c) => {
              const id = String(c.field);
              return (
                <DropdownMenuCheckboxItem key={id} checked={!hidden.has(id)} onCheckedChange={(v) => toggle(id, !!v)} onSelect={(e) => e.preventDefault()}>
                  {c.headerName ?? id}{empty.includes(id) ? <span className="ml-auto text-xs text-faint">Empty</span> : null}
                </DropdownMenuCheckboxItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" disabled={!api || !count}>
              Actions{selected.length ? <span className="num text-xs opacity-70">{selected.length}</span> : null}<DownIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuLabel>{selected.length ? `The ${selected.length} ticked ${selected.length === 1 ? "row" : "rows"}` : `The ${count} ${count === 1 ? "row" : "rows"} shown`}</DropdownMenuLabel>
            <DropdownMenuItem onSelect={exportCsv}><DownloadIcon />Export CSV</DropdownMenuItem>
            {actions?.length ? <DropdownMenuSeparator /> : null}
            {actions?.map((a) => <DropdownMenuItem key={a.label} onSelect={() => a.run(shownRows())}>{a.icon}{a.label}</DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="flex min-h-0 flex-1 flex-col rounded-xl bg-surface-2 px-1">
        <div className="flex shrink-0 items-center gap-2 max-md:flex-wrap max-md:gap-0">
        {views ? (
          <ViewTabs views={tabs} active={current} onPick={pickView} onUpdate={(v) => void updateView(v)} onDelete={(v) => void deleteView(v)}
                    onSave={(name) => (api ? saveView(name, stateOf(api)) : Promise.resolve(false))} />
        ) : null}
        <label className={cn("relative block py-1", views ? "ml-auto min-w-40 flex-1 md:max-w-72" : "flex-1")}>
          <span className="sr-only">Search every column</span>
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input ref={searchBox} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search"
                 onKeyDown={(e) => { if (e.key === "Escape") { setSearch(""); e.currentTarget.blur(); } }}
                 className="h-8 w-full rounded-lg bg-transparent pr-8 pl-8 text-sm outline-none transition-[background-color,box-shadow] duration-(--fast) ease-spring placeholder:text-muted-foreground hover:bg-hover focus:bg-surface-3 focus:shadow-1" />
          {search ? (
            <button type="button" onClick={() => setSearch("")} aria-label="Clear search"
                    className="absolute top-1/2 right-1.5 grid size-5 -translate-y-1/2 place-items-center rounded text-faint hover:text-foreground"><CloseIcon className="size-3.5" /></button>
          ) : <kbd className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded px-1 font-mono text-[0.6875rem] text-muted-foreground shadow-[inset_0_0_0_1px_var(--border)] max-md:hidden">/</kbd>}
        </label>
        </div>
        {chips.length ? (
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-1 pb-1.5 text-xs">
            {chips.map((c) => (
              <span key={c.id} className="inline-flex h-6 max-w-72 items-center rounded-md bg-surface-3 text-muted-foreground shadow-1">
                <button type="button" onClick={() => api?.showColumnFilter(c.id)} title="Change this filter" className="flex h-full min-w-0 items-center gap-1.5 rounded-l-md pr-1 pl-2 hover:bg-hover">
                  <ColumnLabel displayName={c.name} /><span className="truncate font-[550] text-foreground">{c.value}</span>
                </button>
                <button type="button" onClick={() => void api?.setColumnFilterModel(c.id, null).then(() => api.onFilterChanged())} aria-label={`Remove the ${c.name} filter`} title={`Remove the ${c.name} filter`}
                        className="grid h-full w-6 shrink-0 place-items-center rounded-r-md hover:bg-hover hover:text-foreground"><CloseIcon className="size-3" /></button>
              </span>
            ))}
            <button type="button" onClick={() => api?.setFilterModel(null)} className="h-6 rounded-md px-1.5 text-muted-foreground hover:text-foreground">Clear filters</button>
          </div>
        ) : null}

      <div className={cn("ag-theme-gtm relative min-h-0 flex-1 rounded-[9px] shadow-1", selected.length && "has-selection")} onClickCapture={onHeaderClick}>
        {cols.length ? <style>{cols.map((c) => `.ag-theme-gtm [col-id="${CSS.escape(c)}"]`).join(",") + "{background-color:var(--col-picked)}"}</style> : null}
        <AgGridReact<T>
          theme={theme}
          rowData={data}
          columnDefs={columnDefs}
          defaultColDef={DEFAULT_COL}
          maintainColumnOrder // a column a person dragged stays where they put it when the columns update
          getRowId={(p) => rowId(p.data)}
          quickFilterText={search}
          rowSelection={MULTI_ROW}
          selectionColumnDef={SELECTION_COL}
          onSelectionChanged={(e) => setSelected(e.api.getSelectedRows())}
          enableCellTextSelection
          ensureDomOrder
          rowClassRules={{ "row-open": (p) => !!p.data && panelId(p.data) === lastOpen.current }}
          onCellClicked={(e) => {
            if (e.colDef.field !== panelField) return; // only the name opens the panel; other cells are for editing
            // a link or button inside a cell does its own thing, and selecting text to copy is not a click
            if ((e.event?.target as HTMLElement | null)?.closest("a, button") || window.getSelection()?.toString()) return;
            if (e.data && onRowClick) onRowClick(e.data);
          }}
          // double-click edits an editable cell; on a read-only one (an email a run is writing) it opens the panel to read it in full
          onCellDoubleClicked={(e) => {
            if (!e.data || !onRowClick || e.column.isCellEditable(e.node)) return;
            if ((e.event?.target as HTMLElement | null)?.closest("a, button")) return;
            onRowClick(e.data);
          }}
          onCellKeyDown={(e) => {
            if (!("column" in e)) return; // a full-width row has no cells to open from
            const key = (e.event as KeyboardEvent | null | undefined)?.key ?? "";
            if (e.data && onRowClick && e.colDef.field === panelField && opensPanelOnKey(key, e.column.isCellEditable(e.node))) onRowClick(e.data);
          }}
          stopEditingWhenCellsLoseFocus
          onCellValueChanged={async (e) => {
            if (!onCellEdit || !e.data || !e.colDef.field || e.newValue === e.oldValue) return;
            const field = String(e.colDef.field), after = String(e.newValue ?? ""), before = e.oldValue == null ? null : String(e.oldValue);
            const how = e.source === "undo" || e.source === "redo" ? e.source : null;
            const saving = toast.loading(how === "undo" ? "Undoing…" : how === "redo" ? "Redoing…" : "Saving…");
            let r: EditResult;
            try { r = await onCellEdit(e.data, field, after, before); }
            catch { r = { error: "Could not reach the app. Reload the page or sign in again, then edit once more." }; }
            replaying.current = false;
            if (r.error) { toast.error(r.error, { id: saving }); router.refresh(); return; } // put the stored text back in the cell
            if (how === "undo") history.current.undid(); else if (how === "redo") history.current.redid();
            else history.current.record({ rowId: rowId(e.data), field, before, after });
            live.changed(); // other cells of the row (a status, a count) and an open panel catch up
            const name = e.colDef.headerName ?? field;
            toast.success(how === "undo" ? `Undid the change to ${name}.` : how === "redo" ? `Redid the change to ${name}.` : r.ok ?? "Saved.", { id: saving });
          }}
          rowHeight={rowHeight}
          onGridReady={(e) => {
            setApi(e.api);
            const url = new URL(window.location.href);
            const m = views ? readMemory(url.pathname) : null;
            const linked = tabs.find((v) => v.id === url.searchParams.get("view")); // Home opens the rows it counted
            if (linked) {
              choose(linked.id);
              show(e.api, { ...m, ...linked.state }); // a built-in tab has no columns of its own: the person's stay
              url.searchParams.delete("view"); // from here the table is remembered, so a reload follows what the person did next
              window.history.replaceState(null, "", url);
              return;
            }
            if (!m) return;
            choose(m.view);
            show(e.api, initialSearch ? { ...m, filters: {} } : m); // a link that searches for one company is not narrowed further
          }}
          onSortChanged={(e) => remember(e.api)}
          onColumnMoved={(e) => { if (e.finished) remember(e.api); }}
          onColumnResized={(e) => { if (e.finished) remember(e.api); }}
          onColumnVisible={(e) => { syncHidden(e.api); remember(e.api); }}
          onModelUpdated={(e) => {
            setCount(e.api.getDisplayedRowCount());
            e.api.refreshCells({ columns: ["ag-Grid-SelectionColumn"], force: true }); // row numbers follow the sort and filter
            const order: string[] = [];
            e.api.forEachNodeAfterFilterAndSort((n) => { if (n.data) order.push(panelId(n.data)); });
            panelRows.order = [...new Set(order)]; // the panel's previous and next follow what the reader sees
          }}
          onFilterChanged={(e) => { setFilters(e.api.getFilterModel()); remember(e.api); }}
          suppressOverlays={OWN_EMPTY_STATE}
        />
        {count === 0 ? (
          <div className="pointer-events-none absolute inset-x-0 top-[2.375rem] bottom-0 z-1 grid place-items-center">
            {data.length ? (
              <div className="pointer-events-auto flex flex-col items-center gap-3">
                <p className="text-muted-foreground">No rows match</p>
                <Button variant="outline" size="sm" onClick={clearAll}><CloseIcon />Clear search and filters</Button>
              </div>
            ) : <p className="text-muted-foreground">Nothing here yet</p>}
          </div>
        ) : null}
      </div>

      <footer className="flex h-9 shrink-0 items-center gap-4 pr-2 text-xs text-muted-foreground">
        {sheets}
        <span className={cn("flex min-w-0 items-center gap-4", sheets ? "ml-auto" : "pl-2")}>
          {status}
          <span className="num shrink-0">{count === data.length ? `${count} rows` : `${count} of ${data.length} rows`}</span>
        </span>
      </footer>
      </div>

      {selected.length || cols.length ? (
        <div role="toolbar" aria-label="Selected rows"
             className="selection-bar fixed inset-x-0 bottom-6 z-40 mx-auto flex w-fit max-w-[calc(100vw-2rem)] items-center gap-1 rounded-xl p-1 pl-3 animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-6 duration-(--moderate) ease-spring motion-reduce:animate-none">
          <span key={`${selected.length}:${cols.length}`} className="num mr-2 inline-block shrink-0 text-sm font-[550] animate-in zoom-in-90 fade-in-60 duration-(--fast) ease-spring motion-reduce:animate-none">
            {[selected.length && `${selected.length} ${selected.length === 1 ? "row" : "rows"}`, cols.length && `${cols.length} ${cols.length === 1 ? "column" : "columns"}`].filter(Boolean).join(" · ")} selected
          </span>
          {asking ? (
            <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); if (reason.trim()) runBulk(asking.label, () => asking.run(selected, reason.trim())); }}>
              <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder={asking.reason} maxLength={500}
                     onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setAsking(null); setReason(""); } }}
                     className="h-7 w-72 min-w-0 rounded-lg bg-surface-3 px-2.5 text-sm shadow-[inset_0_0_0_1px_var(--input)] outline-none placeholder:text-faint focus:shadow-[inset_0_0_0_1px_var(--ring)]" />
              <Button type="submit" size="sm" variant={asking.danger ? "destructive" : "default"} disabled={busy || !reason.trim()}>{asking.label}</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => { setAsking(null); setReason(""); }}>Cancel</Button>
            </form>
          ) : (
            <>
              {cols.length === 1 ? (<>
                <Button size="sm" variant="ghost" onClick={() => sortBy("asc")}><SortUpIcon />Sort A→Z</Button>
                <Button size="sm" variant="ghost" onClick={() => sortBy("desc")}><SortDownIcon />Sort Z→A</Button>
              </>) : null}
              {cols.length ? (<>
                <Button size="sm" variant="ghost" onClick={copyCols}><CopyIcon />Copy</Button>
                <Button size="sm" variant="ghost" onClick={() => { cols.forEach((c) => toggle(c, false)); clearPick(); }}><HideIcon />Hide</Button>
              </>) : null}
              {selected.length ? (bulkActions ?? []).filter((a) => !a.reason).map((a, i) => (
                <Button key={a.label} size="sm" variant={i === 0 ? "default" : "ghost"} disabled={busy} onClick={() => runBulk(a.label, () => a.run(selected, ""))}>{a.label}</Button>
              )) : null}
              {selected.length && editable.length ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button size="sm" variant="ghost" disabled={busy}><EditIcon />Edit</Button></DropdownMenuTrigger>
                  <DropdownMenuContent align="center" side="top" className="w-52">
                    <DropdownMenuLabel>Set on every selected row</DropdownMenuLabel>
                    {editable.map((c) => {
                      const { values, render } = c.cellEditorParams as { values: string[]; render?: (v: string | null) => React.ReactNode };
                      return (
                        <DropdownMenuSub key={String(c.field)}>
                          <DropdownMenuSubTrigger>{c.headerName}</DropdownMenuSubTrigger>
                          <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
                            {values.map((v) => (
                              <DropdownMenuItem key={v} onSelect={() => setAll(c, v)}>
                                {render ? render(v) : <span className={cn("truncate", !v && "text-muted-foreground")}>{v || "None"}</span>}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuSubContent>
                        </DropdownMenuSub>
                      );
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              <Button size="sm" variant="ghost" onClick={exportCsv}><DownloadIcon />Export</Button>
              {selected.length ? (bulkActions ?? []).filter((a) => a.reason).map((a) => (
                <Button key={a.label} size="sm" variant="ghost" disabled={busy} onClick={() => setAsking(a)}
                        className={cn(a.danger && "text-destructive hover:text-destructive")}>{a.label}</Button>
              )) : null}
            </>
          )}
          <span className="mx-1 h-4 w-px shrink-0 bg-current opacity-20" />
          <Button size="icon-sm" variant="ghost" aria-label="Clear the selection" onClick={() => { api?.deselectAll(); clearPick(); setAsking(null); setReason(""); }}><CloseIcon /></Button>
        </div>
      ) : null}
    </div>
  );
}
