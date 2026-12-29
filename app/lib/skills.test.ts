import { describe, expect, it } from "vitest";
import { KNOWLEDGE_ICONS } from "@/components/icons";
import { KNOWLEDGE_GROUPS } from "./knowledge";
import { loadSkills, parseSkill } from "./skills";

const skill = `---
name: run-thing
description: Does the thing, then stops.
disable-model-invocation: true
argument-hint: <client> <slug>
---

Intro line.

## 0. Preflight
## 1. List and intake (stage 0)
## 2. Pass B, per company
## Stop
`;

describe("parseSkill", () => {
  it("reads a skill: how it starts, who starts it, and its numbered steps in plain words", () => {
    const s = parseSkill(skill, ".claude/skills/run-thing/SKILL.md");
    expect(s).toMatchObject({ title: "Run thing", description: "Does the thing, then stops.", byHand: true, start: "/run-thing <client> <slug>" });
    expect(s.steps).toEqual(["Preflight", "List and intake", "Pass B"]);
    expect(s.body.startsWith("Intro line.")).toBe(true);
  });

  it("reads an agent: nobody types it, and its headings are not steps", () => {
    const a = parseSkill("---\nname: pass-a\ndescription: Reads.\ntools: Read\n---\n\n## Read first\n", ".claude/agents/pass-a.md");
    expect(a).toMatchObject({ title: "Pass A", byHand: false, start: null, steps: [] });
  });
});

it("reads every real skill and agent", async () => {
  const skills = await loadSkills();
  expect(skills.length).toBeGreaterThanOrEqual(5);
  expect(skills.filter((s) => !s.description)).toEqual([]);
  expect(skills.filter((s) => s.start && !s.steps.length)).toEqual([]);
});

it("every Knowledge page has an icon", () => {
  expect(KNOWLEDGE_GROUPS.flatMap((g) => g.pages).filter((p) => !KNOWLEDGE_ICONS[p.slug])).toEqual([]);
});
