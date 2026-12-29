// Selecting columns by their headers, as in Clay: a click picks one column (a second click on the only picked column
// clears it), Shift+click adds every column from the last click to this one and keeps what was picked, Cmd/Ctrl+click
// adds or drops one. `order` is the columns as shown, left to right.
export type Pick = { cols: string[]; anchor: string | null };

export function pickColumn(order: string[], cur: Pick, clicked: string, mode: "one" | "range" | "toggle"): Pick {
  if (mode === "range" && cur.anchor && order.includes(cur.anchor)) {
    const [a, b] = [order.indexOf(cur.anchor), order.indexOf(clicked)].sort((x, y) => x - y);
    const run = order.slice(a, b + 1);
    return { cols: order.filter((c) => cur.cols.includes(c) || run.includes(c)), anchor: cur.anchor };
  }
  if (mode === "toggle") {
    const has = cur.cols.includes(clicked);
    return { cols: order.filter((c) => (c === clicked ? !has : cur.cols.includes(c))), anchor: clicked };
  }
  if (cur.cols.length === 1 && cur.cols[0] === clicked) return { cols: [], anchor: null };
  return { cols: [clicked], anchor: clicked };
}

// The columns with nothing in any row: no value or an empty one. A 0 is a value. No rows says nothing, so none are empty.
export const emptyColumns = <R,>(ids: string[], rows: R[], read: (row: R, id: string) => unknown) =>
  !rows.length ? [] : ids.filter((id) => rows.every((r) => { const v = read(r, id); return v == null || v === ""; }));
