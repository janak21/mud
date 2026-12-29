import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repo = (p: string) => path.resolve(__dirname, "../..", p);

describe("drafting rules file", () => {
  it("exists and holds the rules both writers follow", () => {
    const t = readFileSync(repo("prompts/drafting.md"), "utf8");
    for (const s of ["word cap", "I saw", "Tier C", "word for word"]) expect(t).toContain(s);
  });
  it("is what pass-b reads", () => expect(readFileSync(repo(".claude/agents/pass-b.md"), "utf8")).toContain("prompts/drafting.md"));
  it("goes into the Docker image", () => {
    const d = readFileSync(repo("app/Dockerfile"), "utf8");
    expect(d).toContain("prompts/");
  });
});
