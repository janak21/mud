// The pain library as the GTM team sees it: read only, with points and the companies each signal found.
type RawPain = { pain_id: number; name: string; definition: string; severity: number; mechanism: string; active: boolean };
type RawSignal = { signal_id: string; pain_id: number; signal: string; source: string; weight: string; requires: string[]; active: boolean };
type RawHit = { signal_id: string; company_id: string; validated: boolean | null };

export type Scoring = { strong: number; weak: number; tier_a_min: number; tier_b_min: number };
export type SignalView = {
  signalId: string; signal: string; source: string; weight: string; points: number; requires: string[]; active: boolean; companies: string[];
};
export type PainView = { painId: number; name: string; definition: string; severity: number; mechanism: string; active: boolean; signals: SignalView[] };

// Same as signal_points in scripts/engine.py: the scoring weight, or 0 for a signal that is turned off.
export function painLibraryView(pains: RawPain[], signals: RawSignal[], hits: RawHit[], companies: Map<string, string>, scoring: Scoring): PainView[] {
  const points = (s: RawSignal) => (s.active ? (s.weight === "strong" ? scoring.strong : s.weight === "weak" ? scoring.weak : 0) : 0);
  const found = new Map<string, Set<string>>();
  for (const h of hits) {
    if (!h.validated) continue; // only validated evidence counts
    if (!found.has(h.signal_id)) found.set(h.signal_id, new Set());
    found.get(h.signal_id)!.add(h.company_id);
  }
  return [...pains].sort((a, b) => a.pain_id - b.pain_id).map((p) => ({
    painId: p.pain_id, name: p.name, definition: p.definition, severity: p.severity, mechanism: p.mechanism, active: p.active,
    signals: signals.filter((s) => s.pain_id === p.pain_id).sort((a, b) => a.signal_id.localeCompare(b.signal_id)).map((s) => ({
      signalId: s.signal_id, signal: s.signal, source: s.source, weight: s.weight, points: points(s), requires: s.requires ?? [], active: s.active,
      companies: [...(found.get(s.signal_id) ?? [])].map((id) => companies.get(id) ?? id).sort(),
    })),
  }));
}
