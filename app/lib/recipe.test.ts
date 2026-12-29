import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { draftWriteAction, recipeHash, type ExistingDraft, type StepSettings } from "@/lib/recipe";

// The contract the engine (scripts/engine.py) and the runs migration also pass.
const cases = JSON.parse(readFileSync(path.resolve(__dirname, "../../tests/run_cases.json"), "utf8")) as {
  recipe_hash: { name: string; step: StepSettings; expect: string }[];
  draft_write: { name: string; existing: ExistingDraft | null; subject: string | null; body: string; proof_id: string | null; expect: string }[];
};

describe("recipeHash", () => {
  for (const c of cases.recipe_hash) it(c.name, () => expect(recipeHash(c.step)).toBe(c.expect));
  it("treats a missing step as empty settings", () => expect(recipeHash(undefined)).toBe(recipeHash({ structure: "", word_cap: null })));
});

describe("draftWriteAction", () => {
  for (const c of cases.draft_write) it(c.name, () => expect(draftWriteAction(c.existing, c.subject, c.body, c.proof_id)).toBe(c.expect));
});
