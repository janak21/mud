import { expect, test } from "vitest";
import { emptyColumns, pickColumn } from "@/lib/column-pick";

const order = ["name", "domain", "tier", "status", "pain"];
const none = { cols: [], anchor: null };

test("a click picks one column; clicking it again clears", () => {
  const one = pickColumn(order, none, "tier", "one");
  expect(one).toEqual({ cols: ["tier"], anchor: "tier" });
  expect(pickColumn(order, one, "tier", "one")).toEqual(none);
  expect(pickColumn(order, one, "pain", "one")).toEqual({ cols: ["pain"], anchor: "pain" });
});

test("Shift+click adds to what is picked: picking Tier..Pain, then Shift+click Name, keeps Tier..Pain", () => {
  const run = pickColumn(order, pickColumn(order, none, "tier", "one"), "pain", "range");
  expect(run.cols).toEqual(["tier", "status", "pain"]);
  expect(pickColumn(order, run, "name", "range").cols).toEqual(order);
  const two = pickColumn(order, pickColumn(order, none, "name", "one"), "pain", "toggle"); // name and pain, anchor pain
  expect(pickColumn(order, two, "status", "range").cols).toEqual(["name", "status", "pain"]);
});

test("Shift+click picks the run between the last click and this one, either direction", () => {
  const one = pickColumn(order, none, "domain", "one");
  expect(pickColumn(order, one, "status", "range").cols).toEqual(["domain", "tier", "status"]);
  expect(pickColumn(order, pickColumn(order, none, "pain", "one"), "tier", "range").cols).toEqual(["tier", "status", "pain"]);
  expect(pickColumn(order, none, "tier", "range").cols).toEqual(["tier"]); // no anchor yet: a plain pick
});

test("Cmd/Ctrl+click adds or drops one column and keeps the shown order", () => {
  let p = pickColumn(order, none, "pain", "one");
  p = pickColumn(order, p, "name", "toggle");
  expect(p.cols).toEqual(["name", "pain"]);
  expect(pickColumn(order, p, "pain", "toggle").cols).toEqual(["name"]);
});

test("a column is empty only when no row has a value; a 0 is a value, and no rows says nothing", () => {
  const rows = [{ a: "", b: 0, c: null, d: "x" }, { a: null, b: null, c: undefined, d: "" }];
  const read = (r: (typeof rows)[number], id: string) => r[id as keyof typeof r];
  expect(emptyColumns(["a", "b", "c", "d"], rows, read)).toEqual(["a", "c"]);
  expect(emptyColumns(["a"], [], read)).toEqual([]);
});
