import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { COLUMN_ICONS } from "@/components/icons";

// Every table's labels live in a columns.tsx, so a new column can't quietly ship with a bare header.
it("every column label has an icon", () => {
  const dir = join(process.cwd(), "app");
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith("columns.tsx"));
  const labels = files.flatMap((f) => [...readFileSync(join(dir, f), "utf8").matchAll(/headerName: "([^"]+)"/g)].map((m) => m[1]));
  expect(labels.length).toBeGreaterThan(30);
  expect(labels.filter((l) => !COLUMN_ICONS[l])).toEqual([]);
});
