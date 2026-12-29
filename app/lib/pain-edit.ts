import { isMap, isScalar, isSeq, parseDocument, type Document, type YAMLMap, type YAMLSeq } from "yaml";
import { PERSONAS } from "./personas"; // relative, not "@/": the pull script (scripts/pull-pains.ts) runs this file outside Next

// Pain library edits made in the app. The app saves to Supabase only (planPainSave + the save_pain_from_app function);
// the next Claude Code session pulls the edited pains into clients/<client>/config/pain_library.yaml (applyPainForm), changing only the
// values that differ, so the file keeps its comments, quoting and layout.

export type SignalForm = { id: string | null; signal: string; source: string; weight: "strong" | "weak"; active: boolean; requires: string[] };
export type PainForm = {
  id: number | null; name: string; definition: string; severity: number; angle: string; mechanism: string;
  objects: string[]; leadPersonas: string[]; secondaryPersonas: string[]; proofs: string[]; signals: SignalForm[];
};
export type SourceOption = { id: string; description: string; method: string };

export type PainRow = {
  pain_id: number; slug: string; name: string; definition: string; severity: number; angle: string; mechanism: string;
  lead_personas: string[]; secondary_personas: string[]; product_objects: string[]; proof: string[];
};
export type SignalRow = { signal_id: string; pain_id: number; signal: string; source: string; weight: string; requires: string[]; active: boolean };

const LIMITS = { name: 80, angle: 120, text: 600, signal: 300 };
const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
const signalNo = (id: string) => Number(id.split("_s")[1]) || 0;

// The sources a signal can come from (and each one's method) live only in the YAML.
export function readSources(text: string): SourceOption[] {
  const y = parseDocument(text).toJS() as { sources?: SourceOption[] };
  return (y.sources ?? []).map((s) => ({ id: s.id, description: s.description, method: s.method }));
}

// The editor's forms, from Supabase: it holds the app's edits before the YAML does.
export function painFormsFromDb(pains: PainRow[], signals: SignalRow[]): PainForm[] {
  return [...pains].sort((a, b) => a.pain_id - b.pain_id).map((p) => ({
    id: p.pain_id, name: p.name, definition: p.definition, severity: p.severity, angle: p.angle, mechanism: p.mechanism,
    objects: list(p.product_objects), leadPersonas: list(p.lead_personas), secondaryPersonas: list(p.secondary_personas), proofs: list(p.proof),
    signals: signals.filter((s) => s.pain_id === p.pain_id).sort((a, b) => signalNo(a.signal_id) - signalNo(b.signal_id)).map((s) => ({
      id: s.signal_id, signal: s.signal, source: s.source, weight: s.weight === "strong" ? "strong" : "weak", active: s.active, requires: list(s.requires),
    })),
  }));
}

export type SaveState = { pains: { pain_id: number; slug: string }[]; signals: { signal_id: string; pain_id: number }[]; sources: SourceOption[]; proofs: string[] };
export type SavePayload = {
  is_new: boolean; pain_id: number; slug: string; name: string; definition: string; severity: number; angle: string; mechanism: string;
  lead_personas: string[]; secondary_personas: string[]; product_objects: string[]; proof: string[];
  signals: { signal_id: string; signal: string; source: string; method: string; weight: string; requires: string[]; active: boolean }[];
};

const slugOf = (name: string, taken: Set<string>) => {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "pain";
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}_${n}`;
  return slug;
};

// Checks the form (it comes from the browser: untrusted) against what the database holds, and picks the ids:
// a new pain gets the next number, a new signal the next p<pain>_s<n>. Same rules as scripts/check_config.py.
export function planPainSave(f: PainForm, state: SaveState): { payload: SavePayload } | { error: string } {
  const need = (v: unknown, label: string, max: number) =>
    typeof v !== "string" || !v.trim() ? `${label} is empty.` : v.length > max ? `${label} is longer than ${max} characters.` : null;
  const err = need(f.name, "Name", LIMITS.name) ?? need(f.definition, "Definition", LIMITS.text) ?? need(f.angle, "Angle", LIMITS.angle)
    ?? need(f.mechanism, "How it fixes it", LIMITS.text);
  if (err) return { error: err };
  if (![1, 2, 3].includes(f.severity)) return { error: "Severity must be 1, 2 or 3." };
  const objects = Array.isArray(f.objects) ? f.objects.filter((o) => typeof o === "string").map((o) => o.trim()).filter(Boolean) : [];
  if (!objects.length) return { error: "Name at least one product object (for example: status page)." };
  if (!Array.isArray(f.leadPersonas) || !f.leadPersonas.length) return { error: "Pick at least one lead persona." };
  const secondary = Array.isArray(f.secondaryPersonas) ? f.secondaryPersonas : [];
  const bad = [...f.leadPersonas, ...secondary].find((p) => !PERSONAS.includes(p));
  if (bad) return { error: `Unknown persona: ${bad}.` };
  const proofs = new Set(state.proofs);
  if (!Array.isArray(f.proofs) || f.proofs.some((p) => !proofs.has(p))) return { error: "A proof line is not in the proof bank, or it is retired. Reload the page." };
  if (!Array.isArray(f.signals) || !f.signals.length) return { error: "Add at least one signal." };

  const isNew = f.id === null;
  const pain = isNew ? undefined : state.pains.find((p) => p.pain_id === f.id);
  if (!isNew && !pain) return { error: `Pain ${f.id} is not in the library. Reload the page.` };
  const id = pain?.pain_id ?? Math.max(0, ...state.pains.map((p) => p.pain_id)) + 1;
  const mine = state.signals.filter((s) => s.pain_id === id);
  const sent = new Set(f.signals.map((s) => s.id).filter(Boolean));
  const dropped = mine.find((s) => !sent.has(s.signal_id));
  if (dropped) return { error: `Signal ${dropped.signal_id} is missing. Turn a signal off instead of removing it.` };
  const known = new Set(state.signals.map((s) => s.signal_id));
  const methods = new Map(state.sources.map((s) => [s.id, s.method]));
  let next = Math.max(0, ...mine.map((s) => signalNo(s.signal_id))) + 1;
  const signals: SavePayload["signals"] = [];
  for (const [i, s] of f.signals.entries()) {
    const n = i + 1;
    const e = need(s.signal, `Signal ${n}`, LIMITS.signal);
    if (e) return { error: e };
    if (!methods.has(s.source)) return { error: `Signal ${n}: pick a source.` };
    if (s.weight !== "strong" && s.weight !== "weak") return { error: `Signal ${n}: weight must be strong or weak.` };
    if (typeof s.active !== "boolean" || !Array.isArray(s.requires)) return { error: `Signal ${n} is not valid.` };
    if (s.id && !mine.some((m) => m.signal_id === s.id)) return { error: `Signal ${s.id} is not on this pain. Reload the page.` };
    const missing = s.requires.find((r) => !known.has(r));
    if (missing) return { error: `Signal ${n} needs ${missing}, which is not in the library.` };
    signals.push({ signal_id: s.id ?? `p${id}_s${next++}`, signal: s.signal.trim(), source: s.source, method: methods.get(s.source)!,
      weight: s.weight, requires: s.requires, active: s.active });
  }
  return { payload: {
    is_new: isNew, pain_id: id, slug: pain?.slug ?? slugOf(f.name, new Set(state.pains.map((p) => p.slug))),
    name: f.name.trim(), definition: f.definition.trim(), severity: f.severity, angle: f.angle.trim(), mechanism: f.mechanism.trim(),
    lead_personas: f.leadPersonas, secondary_personas: secondary, product_objects: objects, proof: f.proofs, signals,
  } };
}

// Set a value and keep the old scalar's quoting, or a list's flow style ([a, b]). An equal value is left as it is.
function put(doc: Document, map: YAMLMap, key: string, value: unknown) {
  const old = map.get(key, true);
  if (Array.isArray(value)) {
    if (isSeq(old) && JSON.stringify(old.toJSON()) === JSON.stringify(value)) return;
    const node = doc.createNode(value) as YAMLSeq;
    node.flow = isSeq(old) ? !!old.flow : true;
    map.set(key, node);
  } else if (isScalar(old)) old.value = value;
  else map.set(key, value);
}

// The pull: writes one pain, as Supabase holds it, into the YAML text. Every id comes from Supabase. A pain or signal the
// file lacks is added; one the file has is updated value by value. Nothing in the file is removed.
export function applyPainForm(text: string, form: PainForm, slug: string, sources: SourceOption[]): { text: string } | { error: string } {
  const doc = parseDocument(text);
  const pains = doc.get("pains", true);
  if (!isSeq(pains)) return { error: "The pain library file has no pains list." };
  if (form.id === null) return { error: "A pulled pain must have an id." };
  const methods = new Map(sources.map((s) => [s.id, s.method]));
  let node = (pains.items.filter(isMap) as YAMLMap[]).find((n) => Number(n.get("id")) === form.id);
  if (!node) {
    node = doc.createNode({ id: form.id, slug }) as YAMLMap;
    node.spaceBefore = true;
    pains.items.push(node);
  }
  put(doc, node, "name", form.name);
  put(doc, node, "definition", form.definition);
  put(doc, node, "severity", form.severity);
  put(doc, node, "lead_personas", form.leadPersonas);
  put(doc, node, "secondary_personas", form.secondaryPersonas);
  put(doc, node, "angle", form.angle);
  put(doc, node, "mechanism", form.mechanism);
  put(doc, node, "product_objects", form.objects);

  const found = node.get("signals", true);
  const seq = isSeq(found) ? found : (doc.createNode([]) as YAMLSeq);
  if (!isSeq(found)) node.set("signals", seq);
  const existing = seq.items.filter(isMap) as YAMLMap[];
  for (const s of form.signals) {
    if (!s.id) return { error: `Pain ${form.id} has a signal with no id.` };
    let sig = existing.find((e) => e.get("id") === s.id);
    if (!sig) {
      sig = doc.createNode({ id: s.id }) as YAMLMap;
      sig.flow = true;
      seq.items.push(sig);
    }
    put(doc, sig, "signal", s.signal);
    put(doc, sig, "source", s.source);
    put(doc, sig, "method", methods.get(s.source) ?? s.source);
    put(doc, sig, "weight", s.weight);
    if (s.requires.length) put(doc, sig, "requires", s.requires); else sig.delete("requires");
    if (s.active) sig.delete("active"); else put(doc, sig, "active", false); // on is the default, so the file says only "off"
  }
  put(doc, node, "proof", form.proofs);
  return { text: doc.toString({ lineWidth: 0, flowCollectionPadding: false }) };
}

// The YAML's own pains as forms (the tests compare the file with what a pull would write).
export function readPainForms(text: string): PainForm[] {
  type Y = { id: number; slug: string; name: string; definition: string; severity: number; angle: string; mechanism: string;
    product_objects?: string[]; proof?: string[]; lead_personas?: string[]; secondary_personas?: string[];
    signals?: { id: string; signal: string; source: string; weight: string; active?: boolean; requires?: string[] }[] };
  const pains = ((parseDocument(text).toJS() as { pains?: Y[] }).pains ?? []);
  return painFormsFromDb(
    pains.map((p) => ({ ...p, pain_id: p.id, lead_personas: list(p.lead_personas), secondary_personas: list(p.secondary_personas),
      product_objects: list(p.product_objects), proof: list(p.proof) })),
    pains.flatMap((p) => (p.signals ?? []).map((s) => ({ signal_id: s.id, pain_id: p.id, signal: s.signal, source: s.source, weight: s.weight,
      requires: list(s.requires), active: s.active !== false }))),
  );
}
