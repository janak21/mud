import { describe, expect, it } from "vitest";
import { callParts, clientCost, filterLines, nothingParts, pct, periodRange, previousRange, readFilter, usd } from "@/lib/cost";


describe("usd", () => {
  it("formats dollars", () => { expect(usd(1.758)).toBe("$1.76"); expect(usd(0.0971, 3)).toBe("$0.097"); });
  it("shows a dash when there is no number", () => expect(usd(null)).toBe("–"));
});

describe("clientCost", () => {
  const line = (o: Partial<import("@/lib/cost").CostLineRow>) => ({
    campaign_id: "a", day: "2026-10-05", week: "2026-10-05", stage: "scrape", provider: "treg", endpoint: "web.fetch",
    calls: 1, ok_calls: 1, cost_usd: 0, failed_cost_usd: 0, empty_calls: 0, empty_cost_usd: 0, stopped_calls: 0, stopped_cost_usd: 0, ...o,
  });

  describe("what bought nothing", () => {
    const mixed = clientCost([
      line({ endpoint: "funding", calls: 61, ok_calls: 32, cost_usd: 2.44, failed_cost_usd: 1.16, empty_calls: 29, empty_cost_usd: 1.16 }),
      line({ stage: "draft", provider: "openrouter", endpoint: "model", calls: 5, ok_calls: 1, cost_usd: 0.08, failed_cost_usd: 0.06, stopped_calls: 4, stopped_cost_usd: 0.06 }),
      line({ endpoint: "broken", calls: 4, ok_calls: 2, cost_usd: 0.4, failed_cost_usd: 0.2 }),
    ], [], [], "2026-10-10");
    const of = (name: string) => mixed.endpoints.find((e) => e.endpoint === name)!;

    it("splits empty answers, stopped runs and real errors", () => {
      expect(mixed).toMatchObject({ failed: expect.closeTo(1.42), empty: 1.16, stopped: 0.06, errored: expect.closeTo(0.2) });
      expect(nothingParts(mixed)).toEqual(["$1.16 came back empty", "$0.06 stopped", "$0.20 failed"]);
    });

    it("names what happened to an endpoint's calls", () => {
      expect(callParts(of("funding"))).toEqual(["29 of 61 came back empty"]);
      expect(callParts(of("model"))).toEqual(["4 of 5 stopped"]);
      expect(callParts(of("broken"))).toEqual(["2 of 4 failed"]);
    });

    it("counts an empty answer against what returned data, and a stopped run not at all", () => {
      expect(of("funding").successRate).toBeCloseTo(32 / 61);
      expect(of("model").successRate).toBe(1);
    });

    it("leaves out a kind that rounds to nothing", () => {
      expect(nothingParts({ empty: 1.65, stopped: 0.06, errored: 0.002 })).toEqual(["$1.65 came back empty", "$0.06 stopped"]);
    });
  });

  const lines = [
    line({ day: "2026-09-22", week: "2026-09-21", calls: 10, ok_calls: 8, cost_usd: 1.1, failed_cost_usd: 0.2 }),
    line({ day: "2026-10-06", week: "2026-10-05", stage: "contacts", endpoint: "people.find", calls: 5, ok_calls: 5, cost_usd: 0.1 }),
    line({ campaign_id: null, day: "2026-10-07", week: "2026-10-05", stage: "intake", endpoint: "company.lookup", calls: 2, ok_calls: 0, cost_usd: 0.3, failed_cost_usd: 0.3 }),
  ];
  const campaigns = [{ campaignId: "a", name: "Spring launch", companies: 4, verified: 3 }, { campaignId: "b", name: "New", companies: 0, verified: 0 }];
  const tools = [
    { tool: "Supabase", monthly_usd: 0, since: "2026-10-02", until: null, note: "Free tier" },
    { tool: "Treg", monthly_usd: 73, since: "2026-10-01", until: null, note: null },          // 10 days to today: 73 × 10 ÷ (365/12) = 24
    { tool: "Old", monthly_usd: 73, since: "2026-09-01", until: "2026-09-10", note: null },   // ended: 10 days = 24
    { tool: "Later", monthly_usd: 50, since: "2026-11-01", until: null, note: null },         // future: 0
  ];
  const c = clientCost(lines, campaigns, tools, "2026-10-10");

  it("adds up data spend, failed spend and calls, including calls with no campaign", () => {
    expect(c.data).toBeCloseTo(1.5);
    expect(c.failed).toBeCloseTo(0.5);
    expect(c.failedShare).toBeCloseTo(0.5 / 1.5);
    expect(c.calls).toBe(17);
    expect(c.verified).toBe(3);
    expect(c.perContact).toBeCloseTo(0.5);
  });
  it("counts fixed costs to date by days, stops at until, and counts a future tool as 0", () => {
    expect(c.tools.find((t) => t.tool === "Treg")!.toDate).toBeCloseTo(24);
    expect(c.tools.find((t) => t.tool === "Old")!.toDate).toBeCloseTo(24);
    expect(c.tools.find((t) => t.tool === "Later")!.toDate).toBe(0);
    expect(c.tools.find((t) => t.tool === "Supabase")!.toDate).toBe(0);
    expect(c.fixedToDate).toBeCloseTo(48);
    expect(c.fixedMonthly).toBe(73); // only tools active today: Supabase 0 + Treg 73
    expect(c.tools.filter((t) => t.active).map((t) => t.tool).sort()).toEqual(["Supabase", "Treg"]);
    expect(c.total).toBeCloseTo(1.5 + 48);
  });
  it("lists every campaign, even one with no calls, plus a No campaign row, sorted by spend", () => {
    expect(c.campaigns.map((r) => r.name)).toEqual(["Spring launch", "No campaign", "New"]);
    const a = c.campaigns[0];
    expect(a).toMatchObject({ campaignId: "a", companies: 4, verified: 3, calls: 15 });
    expect(a.spend).toBeCloseTo(1.2);
    expect(a.perCompany).toBeCloseTo(0.3);
    expect(a.perContact).toBeCloseTo(0.4);
    expect(c.campaigns[2]).toMatchObject({ name: "New", spend: 0, perCompany: null, perContact: null, failedShare: null });
  });
  it("leaves out the No campaign row when every call has a campaign", () => {
    expect(clientCost(lines.slice(0, 2), campaigns, [], "2026-10-10").campaigns.map((r) => r.name)).toEqual(["Spring launch", "New"]);
  });
  it("makes the campaign totals row equal the header to the cent", () => {
    const drift = [0.1, 0.2, 0.3, 0.1, 0.2].map((v, i) => line({ campaign_id: i % 2 ? "a" : null, cost_usd: v }));
    const d = clientCost(drift, campaigns, [], "2026-10-10");
    expect(d.campaignTotal.spend.toFixed(2)).toBe(d.data.toFixed(2));
    expect(d.campaignTotal).toMatchObject({ name: "Total", companies: 4, verified: 3, calls: 5 });
  });
  it("campaign rows summed and rounded once equal the data spend rounded once", () => {
    const l = (campaign_id: string | null, cost_usd: number) => line({ campaign_id, cost_usd });
    const vals = [l("a", 0.1), l("a", 0.2), l("a", 0.3), l("b", 0.7), l("b", 0.1), l(null, 0.2), l(null, 0.3), l(null, 0.1)];
    const d = clientCost(vals, campaigns, [], "2026-10-10");
    expect(d.campaigns).toHaveLength(3);
    expect(d.campaigns.reduce((t, r) => t + r.spend, 0).toFixed(2)).toBe(d.data.toFixed(2));
  });
  it("groups spend by stage, provider and endpoint, highest first, with a totals row", () => {
    expect(c.endpoints.map((e) => e.endpoint)).toEqual(["web.fetch", "company.lookup", "people.find"]);
    expect(c.endpoints[1]).toMatchObject({ stage: "intake", calls: 2, okCalls: 0, successRate: 0 });
    expect(c.endpointTotal.spend).toBeCloseTo(1.5);
    expect(c.endpointTotal.calls).toBe(17);
  });
  it("fills days with no calls, split by stage, so the chart's time axis is true", () => {
    expect(c.series.grain).toBe("day");
    expect(c.series.points.map((p) => p.key)).toHaveLength(16); // 22 Sep to 7 Oct
    expect(c.series.points[0]).toMatchObject({ key: "2026-09-22", spend: 1.1, failed: 0.2, byStage: { scrape: 1.1 } });
    expect(c.series.points[1]).toMatchObject({ key: "2026-09-23", spend: 0, byStage: {} });
    expect(c.series.points.at(-1)).toMatchObject({ key: "2026-10-07", byStage: { intake: 0.3 } });
  });
  it("counts by week, from the Monday, when the span is over 92 days", () => {
    const s = clientCost([line({ day: "2026-06-03", cost_usd: 1 }), line({ day: "2026-10-07", cost_usd: 2 })], [], [], "2026-10-10").series;
    expect(s.grain).toBe("week");
    expect(s.points[0]).toMatchObject({ key: "2026-06-01", spend: 1 });
    expect(s.points.at(-1)).toMatchObject({ key: "2026-10-05", spend: 2 });
  });
  it("a set range shows every day in it, up to today", () => {
    const s = clientCost([], [], [], "2026-10-10", { from: "2026-10-01", to: "2026-10-31" }).series;
    expect(s.points.map((p) => p.key)).toEqual(Array.from({ length: 10 }, (_, i) => `2026-10-${String(i + 1).padStart(2, "0")}`));
  });
  it("splits spend by stage and provider in a fixed order, so colours never move", () => {
    expect(c.byStage.map((x) => x.name)).toEqual(["intake", "scrape", "contacts"]);
    expect(c.byStage[1].share).toBeCloseTo(1.1 / 1.5);
    expect(c.byProvider).toEqual([{ name: "treg", spend: expect.closeTo(1.5), share: 1 }]);
  });
  it("counts fixed tools only for the days inside the range", () => {
    const r = clientCost([], [], tools, "2026-10-10", { from: "2026-10-06", to: "2026-10-31" });
    expect(r.tools.find((t) => t.tool === "Treg")!.toDate).toBeCloseTo((73 * 5) / (365 / 12)); // 6 to 10 Oct
    expect(r.tools.find((t) => t.tool === "Old")!.toDate).toBe(0);
  });
  it("an empty ledger is zeros and dashes, not an error", () => {
    const e = clientCost([], [], [], "2026-10-10");
    expect(e).toMatchObject({ data: 0, failed: 0, failedShare: null, calls: 0, perContact: null, total: 0, campaigns: [], endpoints: [], byStage: [] });
    expect(e.series.points).toEqual([]);
  });
});

describe("pct", () => {
  it("rounds a share to a whole percent", () => { expect(pct(0.2096)).toBe("21%"); expect(pct(0)).toBe("0%"); });
  it("shows <1% for a tiny non-zero share", () => { expect(pct(0.004)).toBe("<1%"); expect(pct(0)).toBe("0%"); });
  it("shows a dash when there is no share", () => expect(pct(null)).toBe("–"));
});

describe("filters", () => {
  const today = "2026-10-11";
  it("turns a period into a day range", () => {
    expect(periodRange("this-month", today)).toEqual({ from: "2026-10-01", to: today });
    expect(periodRange("last-month", today)).toEqual({ from: "2026-09-01", to: "2026-09-30" });
    expect(periodRange("last-month", "2026-01-15")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(periodRange("90d", today)).toEqual({ from: "2026-07-14", to: today });
    expect(periodRange("all", today)).toEqual({ from: null, to: null });
  });
  it("reads the URL; dates win over a period; junk is ignored", () => {
    expect(readFilter({}, today)).toMatchObject({ period: "this-month", from: "2026-10-01", to: today, campaign: null });
    expect(readFilter({ period: "all" }, today)).toMatchObject({ period: "all", from: null, to: null });
    expect(readFilter({ period: "this-month", stage: "scrape" }, today)).toMatchObject({ period: "this-month", from: "2026-10-01", stage: "scrape" });
    expect(readFilter({ period: "this-month", from: "2026-09-05" }, today)).toMatchObject({ period: "custom", from: "2026-09-05", to: null });
    expect(readFilter({ period: "bogus", from: "5 Sep", to: "2026-13-40" }, today)).toMatchObject({ period: "this-month", from: "2026-10-01", to: today });
  });
  it("keeps only the lines inside the range and the chosen campaign, stage and provider", () => {
    const l = (day: string, campaign_id: string | null, stage = "scrape") => ({ campaign_id, day, week: day, stage, provider: "treg", endpoint: "e",
      calls: 1, ok_calls: 1, cost_usd: 1, failed_cost_usd: 0, empty_calls: 0, empty_cost_usd: 0, stopped_calls: 0, stopped_cost_usd: 0 });
    const ls =[l("2026-10-01", "a"), l("2026-10-05", "b", "contacts"), l("2026-10-09", null)];
    const f = { from: null, to: null, campaign: null, stage: null, provider: null };
    expect(filterLines(ls, { ...f, from: "2026-10-02", to: "2026-10-09" })).toHaveLength(2);
    expect(filterLines(ls, { ...f, campaign: "none" }).map((x) => x.day)).toEqual(["2026-10-09"]);
    expect(filterLines(ls, { ...f, stage: "contacts" }).map((x) => x.campaign_id)).toEqual(["b"]);
    expect(filterLines(ls, { ...f, provider: "monid" })).toEqual([]);
  });
  it("compares a month with the month before, and other ranges with the same number of days just before", () => {
    expect(previousRange({ from: "2026-09-01", to: "2026-09-30" })).toEqual({ from: "2026-08-01", to: "2026-08-31" });
    expect(previousRange({ from: "2026-10-01", to: "2026-10-11" })).toEqual({ from: "2026-09-01", to: "2026-09-11" });
    expect(previousRange({ from: "2026-03-01", to: "2026-03-31" })).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(previousRange({ from: "2026-03-01", to: "2026-03-30" })).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(previousRange({ from: "2026-01-01", to: "2026-01-31" })).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(previousRange({ from: "2026-07-14", to: "2026-10-11" })).toEqual({ from: "2026-04-15", to: "2026-07-13" });
    expect(previousRange({ from: null, to: null })).toBeNull();
  });
});
