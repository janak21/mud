import { describe, expect, it } from "vitest";
import { campaignLabel, funnel, outreachResults, painResults, percent, rate, REACHED, recentLists, signalResults, type OutreachRow } from "@/lib/analytics";
import { STATUSES } from "@/lib/panel";

const row = (month: string | null, campaign_name: string, channel: string, people: number, replied = 0, interested = 0): OutreachRow =>
  ({ month, campaign_name, channel, people, replied, interested });

describe("recentLists", () => {
  const rows = [row("2026-08", "Pat - Old", "Email", 900, 9), row("2026-10", "Small", "Email", 10, 1), row("2026-10", "Big (LinkedIn)", "LinkedIn", 50, 5), row("2026-09", "Big (LinkedIn)", "LinkedIn", 50, 5), row(null, "Never sent", "Email", 2000)];

  it("puts the lists sent to last first, the larger on a tie, and adds a list's months together", () => {
    expect(recentLists(rows, 9).map((l) => [l.name, l.channel, l.contacted, l.last])).toEqual([
      ["Big", "LinkedIn", 100, "2026-10"], ["Small", "Email", 10, "2026-10"], ["Old", "Email", 900, "2026-08"],
    ]);
  });
  it("leaves out a list that was never sent, and stops at the limit", () => {
    expect(recentLists(rows, 1).map((l) => l.name)).toEqual(["Big"]);
    expect(recentLists(rows, 9).some((l) => l.name === "Never sent")).toBe(false);
  });
});

describe("rates", () => {
  it("has no rate when nobody was reached or the number was never recorded, and never shows either as 0%", () => {
    expect(rate(0, 0)).toBeNull();
    expect(rate(null, 100)).toBeNull();
    expect(percent(rate(0, 0))).toBe("–");
    expect(percent(rate(0, 16))).toBe("0.0%");
    expect(percent(rate(38, 861))).toBe("4.4%");
  });
});

describe("outreachResults", () => {
  const rows = [row("2026-08", "Pat - Spring list", "Email", 100, 4, 1), row("2026-07", "Pat - Spring list", "Email", 100, 2), row("2026-08", "Spring list (LinkedIn)", "LinkedIn", 50, 5),
    row(null, "Pat Never Sent", "Email", 40), row(null, "Pat - Spring list", "Email", 10)];

  it("counts only rows with a send date, and says how many it left out", () => {
    expect(outreachResults(rows)).toMatchObject({ contacted: 250, replies: 11, positive: 1, undated: 50 });
  });
  it("splits by channel, and puts months in order", () => {
    const r = outreachResults(rows);
    expect(r.channels.LinkedIn).toEqual({ contacted: 50, replies: 5, positive: 0 });
    expect(r.months.map((m) => [m.month, m.Email.contacted, m.LinkedIn.contacted])).toEqual([["2026-07", 100, 0], ["2026-08", 100, 50]]);
  });
  it("keeps a list's channels apart, best reply rate first, and drops a list that was never sent", () => {
    expect(outreachResults(rows).campaigns.map((c) => [c.name, c.channel, c.contacted])).toEqual([["Spring list", "LinkedIn", 50], ["Spring list", "Email", 200]]);
  });
  it("puts the larger list first when two rates tie", () => {
    const names = outreachResults([row("2026-08", "Small", "Email", 10, 1), row("2026-08", "Large", "Email", 100, 10)]).campaigns.map((c) => c.name);
    expect(names).toEqual(["Large", "Small"]);
  });
  it("drops the sender's name and the channel from a list's name, and leaves other names alone", () => {
    expect(["Pat - YC 2022", "Pat -Orb Hiring Companies (LinkedIn)", "Pat Chargebee SMB Campaign (LinkedIn)", "Samsung list"].map(campaignLabel))
      .toEqual(["YC 2022", "Orb Hiring Companies", "Pat Chargebee SMB Campaign", "Samsung list"]);
  });
});

describe("funnel", () => {
  it("knows how far every status got", () => {
    expect(STATUSES.filter((s) => REACHED[s] === undefined)).toEqual([]);
  });
  it("counts a company at every stage it passed, and stops a failure before the step that failed", () => {
    const f = funnel([{ status: "EXCLUDED", companies: 3 }, { status: "DUPLICATE", companies: 1 }, { status: "SCRAPE_FAILED", companies: 7 }, { status: "PASS_B_FAILED", companies: 1 },
      { status: "DIAGNOSED", companies: 1 }, { status: "NO_CONTACTS", companies: 2 }, { status: "READY_TO_SEND", companies: 47 }]);
    expect(f.map((s) => s.companies)).toEqual([62, 58, 51, 50, 47, 0]);
  });
  it("keeps a status it has no stage for in the campaign's size, and nowhere further", () => {
    expect(funnel([{ status: "SOMETHING_NEW", companies: 1 }]).map((s) => s.companies)).toEqual([1, 0, 0, 0, 0, 0]);
  });
});

describe("painResults", () => {
  it("joins a pain across tiers and campaigns, and names Tier C for what it is", () => {
    const base = { companies_sent: 0, companies_replied: 0 };
    const p = painResults([{ ...base, tier: "A", pain_name: "Alert noise", companies_diagnosed: 7 }, { ...base, tier: "B", pain_name: "Alert noise", companies_diagnosed: 4 },
      { ...base, tier: "C", pain_name: null, companies_diagnosed: 15 }]);
    expect(p[0]).toMatchObject({ name: "Alert noise", A: 7, B: 4, total: 11 }); // a real pain comes first, even when Tier C is larger
    expect(p[1]).toMatchObject({ name: "No pain asserted", C: 15, total: 15 });
  });
});

describe("signalResults", () => {
  it("joins a signal across campaigns and says how many it left out", () => {
    const r = signalResults([{ signal_id: "s1", signal: "One", hits: 2, validated_hits: 1 }, { signal_id: "s1", signal: "One", hits: 3, validated_hits: 3 }, { signal_id: "s2", signal: "Two", hits: 1, validated_hits: 1 }], 1);
    expect(r).toEqual({ top: [{ name: "One", found: 5, held: 4 }], found: 6, held: 5, rest: 1 });
  });
});
