import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { applyPainForm, planPainSave, readPainForms, readSources, type PainForm, type SaveState } from "@/lib/pain-edit";

const text = readFileSync(path.join(__dirname, "../../examples/clients/rotabell/config/pain_library.yaml"), "utf8");
const sources = readSources(text);
const forms = () => readPainForms(text);
const slug = (id: number) => parse(text).pains.find((p: { id: number }) => p.id === id)?.slug ?? "new";
const pull = (t: string, f: PainForm) => { const r = applyPainForm(t, f, slug(f.id!), sources); if ("error" in r) throw new Error(r.error); return r.text; };
const changed = (a: string, b: string) => { const x = a.split("\n"); return b.split("\n").filter((l, i) => l !== x[i]); };
const state = (): SaveState => ({
  pains: forms().map((p) => ({ pain_id: p.id!, slug: slug(p.id!) })),
  signals: forms().flatMap((p) => p.signals.map((s) => ({ signal_id: s.id!, pain_id: p.id! }))),
  sources, proofs: ["named_customers", "northwind_quiet_nights", "initech_one_page"],
});
const plan = (f: PainForm) => { const r = planPainSave(f, state()); if ("error" in r) throw new Error(r.error); return r.payload; };

describe("pull into the YAML (delta only)", () => {
  it("pulling every pain as the file already has it leaves the file byte for byte", () => {
    let t = text;
    for (const p of forms()) t = pull(t, p);
    expect(t).toBe(text);
  });

  it("an edited pain changes only its own lines and keeps comments and quoting", () => {
    const p2 = forms().find((p) => p.id === 2)!;
    const out = pull(text, { ...p2, name: "Silent outages v2", signals: p2.signals.map((s) => (s.id === "p2_s2" ? { ...s, active: false } : s)) });
    expect(changed(text, out)).toEqual(["    name: Silent outages v2",
      '      - {id: p2_s2, signal: "Forum thread asking whether the service is down", source: reviews_community, method: provider_data, weight: strong, active: false}']);
    expect(out).toContain("# p2_s1 weak and p2_s3 off: Robin 2026-10-08");
  });

  it("a pain or signal the file lacks is added with the ids from Supabase; nothing is removed", () => {
    const p1 = forms()[0];
    const out = pull(text, { ...p1, signals: [p1.signals[0], { id: "p1_s9", signal: "New one", source: "docs", weight: "weak", active: true, requires: [] }] });
    const y = parse(out).pains[0];
    expect(y.signals.map((s: { id: string }) => s.id)).toEqual(["p1_s1", "p1_s2", "p1_s3", "p1_s4", "p1_s5", "p1_s9"]);
    expect(y.signals.at(-1)).toMatchObject({ method: "web", weight: "weak" });
    const added = parse(pull(text, { ...p1, id: 7, name: "Tool overlap" })).pains.at(-1);
    expect(added).toMatchObject({ id: 7, slug: "new", name: "Tool overlap" });
  });
});

describe("app save plan", () => {
  const blank: PainForm = { id: null, name: "Tool overlap", definition: "Two tools send the same page.", severity: 2, angle: "Two pagers for one fault",
    mechanism: "One alert group for both tools.", objects: [" alert group ", ""], leadPersonas: ["FINANCE"], secondaryPersonas: [], proofs: ["named_customers"],
    signals: [{ id: null, signal: "Two pager tools in the docs", source: "docs", weight: "weak", active: true, requires: ["p1_s1"] }] };

  it("a new pain gets the next id, a unique slug and signal ids; the method follows the source", () => {
    expect(plan(blank)).toMatchObject({ is_new: true, pain_id: 7, slug: "tool_overlap", product_objects: ["alert group"],
      signals: [{ signal_id: "p7_s1", method: "web", requires: ["p1_s1"] }] });
    expect(plan({ ...blank, name: "Alert noise" }).slug).toBe("alert_noise_2");
  });

  it("an existing pain keeps its id and slug; a new signal gets the next number", () => {
    const p1 = forms()[0];
    const r = plan({ ...p1, signals: [...p1.signals, { ...blank.signals[0], requires: [] }] });
    expect(r).toMatchObject({ is_new: false, pain_id: 1, slug: "alert_noise" });
    expect(r.signals.at(-1)!.signal_id).toBe("p1_s6");
  });

  it("refuses a dropped signal, a foreign signal, an unknown persona, proof or required signal", () => {
    const p1 = forms()[0];
    const err = (f: PainForm) => (planPainSave(f, state()) as { error?: string }).error;
    expect(err({ ...p1, signals: p1.signals.slice(1) })).toBe("Signal p1_s1 is missing. Turn a signal off instead of removing it.");
    expect(err({ ...p1, signals: [...p1.signals, { ...p1.signals[0], id: "p2_s1" }] })).toBe("Signal p2_s1 is not on this pain. Reload the page.");
    expect(err({ ...blank, leadPersonas: ["CMO"] })).toBe("Unknown persona: CMO.");
    expect(err({ ...blank, proofs: ["soylent"] })).toMatch(/not in the proof bank/);
    expect(err({ ...blank, signals: [{ ...blank.signals[0], requires: ["p9_s9"] }] })).toBe("Signal 1 needs p9_s9, which is not in the library.");
    expect(err({ ...blank, name: " " })).toBe("Name is empty.");
  });
});
