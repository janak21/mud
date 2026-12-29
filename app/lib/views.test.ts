// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { activeView, ALL_VIEW, cleanState, cleanViewName, isViewTable, readMemory, sameFilters, valuesView, writeMemory } from "@/lib/views";

const ready = valuesView("ready", "Ready to send", "status", ["Ready to send"], 47);
const custom = { id: "v1", name: "Same as ready", state: ready.state };
afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

it("treats filters as the same when they pass the same rows", () => {
  expect(sameFilters({ s: { values: ["a", "b"], off: ["c"] } }, { s: { values: ["b", "a"], off: [] } })).toBe(true);
  expect(sameFilters({ a: { values: ["x"] }, b: { filter: "y" } }, { b: { filter: "y" }, a: { values: ["x"] } })).toBe(true);
  expect(sameFilters({ s: { values: ["a"] } }, { s: { values: ["a", "b"] } })).toBe(false);
  expect(sameFilters({}, { s: { values: ["a"] } })).toBe(false);
});

it("lights the picked tab while its filters hold, and follows the filters otherwise", () => {
  const tabs = [ALL_VIEW, ready, custom];
  expect(activeView(tabs, "v1", ready.state.filters)?.id).toBe("v1"); // two tabs match: the one picked wins
  expect(activeView(tabs, "all", ready.state.filters)?.id).toBe("ready"); // filtered by hand into a tab's filters
  expect(activeView(tabs, "ready", {})?.id).toBe("all"); // Clear filters leaves the Ready tab
  expect(activeView(tabs, "ready", { fit: { values: ["A"] } })).toBeNull(); // a filter no tab has lights nothing
});

it("accepts a view's state and refuses anything else", () => {
  expect(cleanState({ filters: {} })).toEqual({ filters: {} });
  expect(cleanState({ filters: { a: 1 }, columns: [{ colId: "x" }] })).toEqual({ filters: { a: 1 }, columns: [{ colId: "x" }] });
  for (const bad of [null, "x", [], {}, { filters: [] }, { filters: {}, columns: {} }]) expect(cleanState(bad)).toBeNull();
  expect(cleanState({ filters: { a: "x".repeat(20_001) } })).toBeNull();
});

it("checks a view's name and table", () => {
  expect(cleanViewName("  Tier A  ")).toBe("Tier A");
  for (const bad of ["", "   ", "x".repeat(41), 3, null]) expect(cleanViewName(bad)).toBeNull();
  expect(isViewTable("crm-people")).toBe(true);
  expect(isViewTable("users")).toBe(false);
});

it("remembers a table per page", () => {
  const memory = { view: "ready", filters: { status: { values: ["x"] } }, columns: [{ colId: "name", width: 300 }] };
  writeMemory("/c/a/companies", memory);
  expect(readMemory("/c/a/companies")).toEqual(memory);
  expect(readMemory("/c/b/companies")).toBeNull();
});

it("opens as normal when storage holds nonsense or is blocked", () => {
  localStorage.setItem("mud:table2:/x", "{not json");
  expect(readMemory("/x")).toBeNull();
  localStorage.setItem("mud:table2:/y", JSON.stringify({ filters: "nope" }));
  expect(readMemory("/y")).toBeNull();
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
  expect(readMemory("/z")).toBeNull();
  expect(() => writeMemory("/z", { view: "all", filters: {} })).not.toThrow();
});
