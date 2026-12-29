import { describe, expect, it } from "vitest";
import { parseColumnForm, replacesMost, RUN_LABELS, SCOPES, skipReason, summarizeSkips } from "@/lib/run-scope";

describe("skipReason", () => {
  it("runs drafted, handed-off, ready and QA-failed companies", () => {
    for (const status of ["DRAFTED", "READY_FOR_CONTACTS", "READY_TO_SEND", "QA_FAILED"]) expect(skipReason({ status, tier: "A", hasDraft: true })).toBeNull();
  });
  it("names why a company is skipped", () => {
    expect(skipReason({ status: "DRAFTED", tier: null, hasDraft: true })).toBe("no diagnosis");
    expect(skipReason({ status: "EXCLUDED", tier: "A", hasDraft: true })).toBe("excluded");
    expect(skipReason({ status: "SENT", tier: "A", hasDraft: true })).toBe("already sent");
    expect(skipReason({ status: "SCRAPED", tier: "A", hasDraft: true })).toBe("not drafted yet");
    expect(skipReason({ status: "DRAFTED", tier: "B", hasDraft: false })).toBe("no draft for this step");
    expect(skipReason({ status: "DRAFTED", tier: "B", hasDraft: true, busy: true })).toBe("already queued or running");
  });
});

it("RUN_LABELS holds every scope and Selected rows", () => expect(RUN_LABELS).toEqual(expect.arrayContaining([...SCOPES, "Selected rows"])));

describe("summarizeSkips", () => {
  it("counts each reason", () => expect(summarizeSkips([null, "no diagnosis", "excluded", "no diagnosis"])).toBe("3 skipped: 2 no diagnosis, 1 excluded"));
  it("says nothing when nothing is skipped", () => expect(summarizeSkips([null, null])).toBe(""));
});

describe("parseColumnForm", () => {
  const models = ["anthropic/claude-sonnet-5.5", "anthropic/claude-haiku-5.5"];
  it("accepts good settings, trims the text, empty model means the default", () =>
    expect(parseColumnForm({ structure: "  Fact > pain  ", wordCap: "90", model: "" }, models)).toEqual({ ok: { structure: "Fact > pain", wordCap: 90, model: null } }));
  it("refuses empty instructions", () => expect(parseColumnForm({ structure: " ", wordCap: 90, model: null }, models)).toEqual({ error: "Write the instructions for this step." }));
  it("refuses a cap outside 10 to 300", () => {
    expect(parseColumnForm({ structure: "x", wordCap: 0, model: null }, models)).toEqual({ error: "The word cap is a whole number from 10 to 300, or empty for the default." });
    expect(parseColumnForm({ structure: "x", wordCap: 5000, model: null }, models)).toEqual({ error: "The word cap is a whole number from 10 to 300, or empty for the default." });
    expect(parseColumnForm({ structure: "x", wordCap: 12.5, model: null }, models)).toEqual({ error: "The word cap is a whole number from 10 to 300, or empty for the default." });
  });
  it("refuses a model not in LLM_MODELS", () => expect(parseColumnForm({ structure: "x", wordCap: 90, model: "openai/other" }, models)).toEqual({ error: "Pick a model from the list." }));
  it("keeps the step's current model even when LLM_MODELS no longer lists it", () =>
    expect(parseColumnForm({ structure: "x", wordCap: 90, model: "openai/old" }, models, "openai/old")).toEqual({ ok: { structure: "x", wordCap: 90, model: "openai/old" } }));
  it("an empty word cap means the channel default (null)", () => {
    for (const wordCap of ["", "  ", null, undefined]) expect(parseColumnForm({ structure: "x", wordCap, model: null }, models)).toEqual({ ok: { structure: "x", wordCap: null, model: null } });
  });
  it("refuses instructions over 2000 characters", () => expect(parseColumnForm({ structure: "x".repeat(2001), wordCap: 90, model: null }, models)).toEqual({ error: "Keep the instructions under 2000 characters." }));
});

describe("replacesMost", () => {
  const recipe = "Open with one confident fact from their site > name the problem in one line > say how Acme fixes it > offer a short call > close with a customer line as a PS";
  it("flags a save that throws most of the instructions away", () => {
    expect(replacesMost(recipe, "I want you to add line breaks between each sentence so it shouldn't look like a wall of text.")).toBe(true);
    expect(replacesMost(recipe, "")).toBe(true);
  });
  it("lets additions, small rewordings and short instructions through", () => {
    expect(replacesMost(recipe, recipe + " Put a blank line between paragraphs.")).toBe(false);
    expect(replacesMost(recipe, recipe.replace("confident", "sure"))).toBe(false);
    expect(replacesMost("Be short.", "Something else entirely.")).toBe(false);
  });
});
