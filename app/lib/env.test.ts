import { describe, expect, it } from "vitest";
import { requireEnv, resolveEngineRoot, stampProblem } from "@/lib/env";

describe("requireEnv", () => {
  it("returns the value, trimmed", () => expect(requireEnv("A", { A: " x " })).toBe("x"));
  it("names the missing setting and says where to set it", () =>
    expect(() => requireEnv("SUPABASE_SECRET_KEY", {})).toThrow(/SUPABASE_SECRET_KEY is not set.*setup_client\.py/));
  it("treats a blank value as missing", () => expect(() => requireEnv("A", { A: "   " })).toThrow(/A is not set/));
});

describe("resolveEngineRoot", () => {
  it("keeps an absolute path (the Docker image uses /engine)", () => expect(resolveEngineRoot({ ENGINE_ROOT: "/engine" }, "/app")).toBe("/engine"));
  it("resolves a relative path from the working directory", () => expect(resolveEngineRoot({ ENGINE_ROOT: ".." }, "/repo/app")).toBe("/repo"));
  it("defaults to the parent of the working directory (npm run local from app/)", () => expect(resolveEngineRoot({}, "/repo/app")).toBe("/repo"));
});

describe("stampProblem", () => {
  it("passes this client's stamp and a new database", () => {
    expect(stampProblem("product: Acme", "Acme")).toBeNull();
    expect(stampProblem(null, "Acme")).toBeNull();
  });
  it("names both products on a mismatch", () =>
    expect(stampProblem("product: Acme", "Globex")).toMatch(/"Acme", not "Globex"/));
});
