import { expect, it } from "vitest";
import { filterChips } from "@/lib/filter-chips";

const chip = (m: object) => filterChips({ status: m }, () => "Status")[0];

it("names the first value ticked and counts the rest", () => {
  expect(chip({ values: ["Ready to send"] })).toEqual({ id: "status", name: "Status", value: "Ready to send" });
  expect(chip({ values: ["Ready to send", "Excluded", "Diagnosed"] }).value).toBe("Ready to send +2");
});

it("names what was taken out when that is the shorter side", () => {
  expect(chip({ values: ["A", "B", "C"], off: ["D"] }).value).toBe("Not D");
  expect(chip({ values: ["A", "B", "C"], off: ["D", "E"] }).value).toBe("Not D +1");
  expect(chip({ values: ["A"], off: ["B", "C"] }).value).toBe("A"); // one ticked of three still reads as what is shown
  expect(chip({ values: ["A"], off: ["B"] }).value).toBe("A");
});

it("says None when every value is unticked", () => expect(chip({ values: [], off: ["A"] }).value).toBe("None"));

it("reads a text filter the way it filters", () => {
  expect(chip({ type: "contains", filter: "rate" }).value).toBe("rate");
  expect(chip({ type: "notContains", filter: "rate" }).value).toBe("Not rate");
  expect(chip({ type: "notBlank" }).value).toBe("Not blank");
  expect(chip({ operator: "AND", conditions: [{}, {}] }).value).toBe("2 conditions");
});

it("gives every filtered column its own chip", () => {
  expect(filterChips({ a: { values: ["x"] }, b: { values: ["y"] } }, (id) => id.toUpperCase()).map((c) => c.name)).toEqual(["A", "B"]);
});
