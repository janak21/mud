import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { blocking, qaCheck, type VoiceRules } from "@/lib/qa";

const repo = (p: string) => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const rules = parse(readFileSync(repo("tests/voice_rules.fixture.yaml"), "utf8")) as VoiceRules;
type Case = {
  name: string; body: string; subject?: string; step: number; channel: "email" | "linkedin_dm"; word_cap: number;
  proof_line?: string; proof_ok?: boolean; expect_errors: string[]; expect_words: number; expect_blocking: string[];
};
const cases = JSON.parse(readFileSync(repo("tests/qa_cases.json"), "utf8")) as Case[];

describe("qaCheck matches the engine on every shared case", () => {
  it.each(cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const r = qaCheck(c.body, c.step, c.channel, c.word_cap, rules, c.proof_line ?? null, c.proof_ok ?? true, c.subject ?? null);
    expect(r.errors).toEqual(c.expect_errors);
    expect(r.words).toBe(c.expect_words);
    expect(blocking(r.errors)).toEqual(c.expect_blocking);
  });
});
