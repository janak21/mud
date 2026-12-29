import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import { parse } from "yaml";
import { resolveEngineRoot } from "@/lib/env";

// What Claude Code runs in this system, read from the files it reads, so the Skills page can't drift from a run. The image
// carries them (app/Dockerfile) because they are the same for every client.
export type Skill = {
  name: string; title: string; description: string; byHand: boolean; start: string | null; steps: string[]; body: string; file: string;
};

const titleOf = (name: string) => {
  const words = name.replace(/-/g, " ");
  return (words.charAt(0).toUpperCase() + words.slice(1)).replace(/ [a-z]$/, (m) => m.toUpperCase());
};

// A skill's numbered headings are its steps; an agent's headings are notes, so it has none.
const stepsOf = (body: string) => [...body.matchAll(/^## \d+\.\s*(.+)$/gm)]
  .map((m) => m[1].replace(/\s*\(stages? [^)]*\)/, "").split(",")[0].trim());

export function parseSkill(text: string, file: string): Skill {
  const [, front = "", body = text] = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
  const meta = (parse(front) ?? {}) as Record<string, unknown>;
  const name = String(meta.name ?? path.basename(path.dirname(file)));
  const hint = meta["argument-hint"] ? ` ${meta["argument-hint"]}` : "";
  return {
    name, title: titleOf(name), description: String(meta.description ?? ""), byHand: meta["disable-model-invocation"] === true,
    start: file.endsWith("SKILL.md") ? `/${name}${hint}` : null, steps: stepsOf(body), body: body.trim(), file,
  };
}

export const loadSkills = cache(async (): Promise<Skill[]> => {
  const root = resolveEngineRoot(process.env, process.cwd());
  const list = (dir: string) => readdir(path.join(/* turbopackIgnore: true */ root, dir)).catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return [] as string[];
    throw e;
  });
  const [skills, agents] = await Promise.all([list(".claude/skills"), list(".claude/agents")]);
  const files = [
    ...skills.filter((s) => !s.startsWith(".")).sort().map((s) => `.claude/skills/${s}/SKILL.md`),
    ...agents.filter((a) => a.endsWith(".md")).sort().map((a) => `.claude/agents/${a}`),
  ];
  return Promise.all(files.map(async (f) => parseSkill(await readFile(path.join(/* turbopackIgnore: true */ root, f), "utf8"), f)));
});
