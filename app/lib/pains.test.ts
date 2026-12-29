import { describe, expect, it } from "vitest";
import { painLibraryView } from "@/lib/pains";

const scoring = { strong: 2, weak: 1, tier_a_min: 4, tier_b_min: 2 };

describe("painLibraryView", () => {
  it("lists each pain with its signals, points, and the companies whose validated evidence hit each signal", () => {
    const view = painLibraryView(
      [{ pain_id: 2, name: "Silent outages", definition: "d2", severity: 2, mechanism: "m2", active: true },
       { pain_id: 1, name: "Alert noise", definition: "d1", severity: 3, mechanism: "m1", active: true }],
      [{ signal_id: "p1_s1", pain_id: 1, signal: "Many monitors", source: "pricing_page", weight: "strong", requires: [], active: true },
       { signal_id: "p1_s2", pain_id: 1, signal: "Old alert", source: "page_history", weight: "weak", requires: ["p1_s1"], active: false },
       { signal_id: "p1_s3", pain_id: 1, signal: "Contact sales", source: "pricing_page", weight: "weak", requires: [], active: true }],
      [{ signal_id: "p1_s1", company_id: "a", validated: true }, { signal_id: "p1_s1", company_id: "a", validated: true },
       { signal_id: "p1_s1", company_id: "b", validated: false }],
      new Map([["a", "Acme"], ["b", "Beta"]]),
      scoring,
    );
    expect(view.map((p) => p.painId)).toEqual([1, 2]);
    expect(view[0].signals).toEqual([
      { signalId: "p1_s1", signal: "Many monitors", source: "pricing_page", weight: "strong", points: 2, requires: [], active: true, companies: ["Acme"] },
      { signalId: "p1_s2", signal: "Old alert", source: "page_history", weight: "weak", points: 0, requires: ["p1_s1"], active: false, companies: [] },
      { signalId: "p1_s3", signal: "Contact sales", source: "pricing_page", weight: "weak", points: 1, requires: [], active: true, companies: [] },
    ]);
    expect(view[1].signals).toEqual([]);
  });
});
