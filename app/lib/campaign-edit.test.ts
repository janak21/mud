import { describe, expect, it } from "vitest";
import { applyStepEdits } from "@/lib/campaign-edit";

const yaml = `slug: spring-launch
# the sequence
sequence:
  - step: 1
    channel: email
    word_cap: 90
    structure: "Old one" # keep me
  - step: 2
    channel: email
    word_cap: 40
    structure: "Ask"
`;

describe("applyStepEdits", () => {
  it("writes only what differs and keeps comments", () => {
    const r = applyStepEdits(yaml, [{ step: 1, structure: "New one", word_cap: 90, model: null }]);
    expect("text" in r && r.text).toContain("New one");
    expect("text" in r && r.text).not.toContain("Old one");
    expect("text" in r && r.text).toContain("# the sequence");
    expect("text" in r && r.changed).toBe(1);
  });
  it("adds a model and removes it again", () => {
    const a = applyStepEdits(yaml, [{ step: 2, structure: "Ask", word_cap: 40, model: "anthropic/claude-haiku-5.5" }]);
    expect("text" in a && a.text).toContain("model: anthropic/claude-haiku-5.5");
    const b = applyStepEdits("text" in a ? a.text : "", [{ step: 2, structure: "Ask", word_cap: 40, model: null }]);
    expect("text" in b && b.text).not.toContain("model:");
  });
  it("nothing to change", () => expect(applyStepEdits(yaml, [{ step: 2, structure: "Ask", word_cap: 40, model: null }])).toEqual({ text: yaml, changed: 0 }));
  it("a step missing from the file is an error, the file untouched", () =>
    expect(applyStepEdits(yaml, [{ step: 9, structure: "x", word_cap: 10, model: null }])).toEqual({ error: "step 9 is not in the campaign file" }));
  it("a step with no word_cap and a null edit changes nothing", () => {
    const y = "sequence:\n  - step: 1\n    structure: A\n";
    expect(applyStepEdits(y, [{ step: 1, structure: "A", word_cap: null, model: null }])).toEqual({ text: y, changed: 0 });
  });
  it("invalid YAML is an error", () =>
    expect(applyStepEdits("sequence: [\n", [{ step: 1, structure: "A", word_cap: 1, model: null }])).toEqual({ error: "the campaign file is not valid YAML" }));
});
