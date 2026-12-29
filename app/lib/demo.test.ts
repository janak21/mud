import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { isDemo } from "@/lib/demo";

const root = path.resolve(__dirname, "../app");
const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith(".ts") && readFileSync(path.join(root, f), "utf8").startsWith('"use server"'));
// Actions that only read. Every other one has to answer for itself in the demo before it does anything.
const READS = ["previewHubspotAction", "previewPushAction", "showPromptAction", "stepHistoryAction"];

test("every action that writes stops in the demo, before anything else", () => {
  const found: string[] = [], open: string[] = [];
  for (const f of files) {
    const text = readFileSync(path.join(root, f), "utf8");
    for (const m of text.matchAll(/^export async function (\w+)\([\s\S]*?\{\n([^\n]*)\n/gm)) {
      found.push(m[1]);
      if (!READS.includes(m[1]) && !/^\s+if \(isDemo\(\)\) /.test(m[2])) open.push(`${f}: ${m[1]}`);
    }
    const exported = text.match(/^export (async function|const|function) /gm)?.length ?? 0;
    expect([...text.matchAll(/^export async function /gm)]).toHaveLength(exported); // no action written another way slips past
  }
  expect(open).toEqual([]);
  expect(found.length).toBeGreaterThan(30);
});

test("off unless the setting says 1", () => {
  expect(isDemo({})).toBe(false);
  expect(isDemo({ MUD_DEMO: "0" })).toBe(false);
  expect(isDemo({ MUD_DEMO: "1" })).toBe(true);
});
