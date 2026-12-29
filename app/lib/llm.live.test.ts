import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Same as qa-parity.live.test.ts: the key comes from the app's local env file, read in code and never printed.
// No file or no LLM_KEY: the tests skip.
try { process.loadEnvFile(fileURLToPath(new URL("../.env.local", import.meta.url))); } catch { /* skipped below */ }
const key = process.env.LLM_KEY?.trim();

describe.skipIf(!key)("OpenRouter (live)", () => {
  it("answers one short call with text and a cost", async () => {
    const { complete } = await import("@/lib/llm");
    const r = await complete("anthropic/claude-haiku-5.5", [{ role: "user", content: 'Reply with {"ok": true} only.' }]);
    expect(r.text).toContain("ok");
    expect(r.costUsd).toBeGreaterThanOrEqual(0);
  }, 60_000);
  it("lists prices for the configured models", async () => {
    const { modelPrices } = await import("@/lib/llm");
    const p = await modelPrices();
    expect(p["anthropic/claude-sonnet-5.5"]?.prompt).toBeGreaterThan(0);
  }, 30_000);
});
