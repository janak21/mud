
export const usd = (n: number | null, digits = 2) => (n == null ? "–" : `$${n.toFixed(digits)}`);

export type CostLineRow = { campaign_id: string | null; day: string; week: string; stage: string; provider: string; endpoint: string;
  calls: number; ok_calls: number; cost_usd: number; failed_cost_usd: number;
  empty_calls: number; empty_cost_usd: number; stopped_calls: number; stopped_cost_usd: number };
// What spend that bought nothing really was. A paid empty answer is still an answer and a stopped run was someone's choice;
// only the rest is an error, and only an error is red.
export type Nothing = { empty: number; stopped: number; errored: number };
export type CampaignInfo = { campaignId: string; name: string; companies: number; verified: number };
export type FixedTool = { tool: string; monthly_usd: number; since: string; until: string | null; note: string | null };
export type CampaignCost = { campaignId: string | null; name: string; companies: number; verified: number; calls: number;
  spend: number; failed: number; perCompany: number | null; perContact: number | null; failedShare: number | null };
export type EndpointCost = Nothing & { stage: string; provider: string; endpoint: string; calls: number; okCalls: number;
  emptyCalls: number; stoppedCalls: number; errorCalls: number; spend: number; failed: number; successRate: number };
export type ToolCost = FixedTool & { toDate: number; active: boolean };
export type ClientCost = Nothing & {
  data: number; failed: number; failedShare: number | null; calls: number; verified: number; perContact: number | null;
  fixedMonthly: number; fixedToDate: number; total: number;
  campaigns: CampaignCost[]; campaignTotal: CampaignCost;
  endpoints: EndpointCost[]; endpointTotal: EndpointCost;
  series: { grain: "day" | "week"; points: SeriesPoint[] };
  byStage: Share[]; byProvider: Share[];
  tools: ToolCost[];
};
export type SeriesPoint = { key: string; spend: number; failed: number; byStage: Record<string, number> };
export type Share = { name: string; spend: number; share: number };
// Inclusive UTC day range; null = open on that side.
export type Range = { from: string | null; to: string | null };

const DAY = 86_400_000;
const MONTH_DAYS = 365 / 12;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const div = (a: number, b: number) => (b ? a / b : null);
const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((t, x) => t + f(x), 0);
export const pct = (share: number | null) => (share == null ? "–" : share > 0 && share < 0.005 ? "<1%" : `${Math.round(share * 100)}%`);
// An amount that shows as at least one cent.
export const shows = (n: number) => n >= 0.005;
const errors = (failed: number, empty: number, stopped: number) => Math.max(0, failed - empty - stopped);
// Stopped calls never had the chance to return anything, so they don't count against an endpoint.
const returnedRate = (ok: number, calls: number, stopped: number) => div(ok, calls - stopped) ?? 0;

const parts = (items: [number, string][], text: (n: number) => string, keep: (n: number) => boolean) =>
  items.filter(([n]) => keep(n)).map(([n, what]) => `${text(n)} ${what}`);
export const nothingParts = (n: Nothing) =>
  parts([[n.empty, "came back empty"], [n.stopped, "stopped"], [n.errored, "failed"]], (v) => usd(v), shows);
export const callParts = (e: EndpointCost) =>
  parts([[e.emptyCalls, "came back empty"], [e.stoppedCalls, "stopped"], [e.errorCalls, "failed"]], (n) => `${n} of ${e.calls}`, Boolean);

function campaignRow(campaignId: string | null, name: string, companies: number, verified: number, ls: CostLineRow[]): CampaignCost {
  const spend = sum(ls, (l) => l.cost_usd), failed = sum(ls, (l) => l.failed_cost_usd);
  return { campaignId, name, companies, verified, calls: sum(ls, (l) => l.calls), spend, failed,
    perCompany: div(spend, companies), perContact: div(spend, verified), failedShare: div(failed, spend) };
}

// Everything the client Cost page shows, from the ledger lines (v_cost_lines), the campaigns and the fixed tools.
// today: YYYY-MM-DD in UTC. Full precision throughout; the page rounds when it displays.
// range: the period the page shows (lines are already filtered to it); fixed tools count only the days inside it.
export function clientCost(lines: CostLineRow[], campaigns: CampaignInfo[], tools: FixedTool[], today: string, range: Range = { from: null, to: null }): ClientCost {
  const rows = campaigns.map((c) => campaignRow(c.campaignId, c.name, c.companies, c.verified, lines.filter((l) => l.campaign_id === c.campaignId)));
  const known = new Set(campaigns.map((c) => c.campaignId));
  const orphan = lines.filter((l) => l.campaign_id == null || !known.has(l.campaign_id));
  if (orphan.length) rows.push(campaignRow(null, "No campaign", 0, 0, orphan));
  rows.sort((a, b) => b.spend - a.spend);

  const byEndpoint = new Map<string, EndpointCost>();
  for (const l of lines) {
    const k = `${l.stage}\u0000${l.provider}\u0000${l.endpoint}`;
    const e = byEndpoint.get(k) ?? { stage: l.stage, provider: l.provider, endpoint: l.endpoint, calls: 0, okCalls: 0, emptyCalls: 0, stoppedCalls: 0, errorCalls: 0,
      spend: 0, failed: 0, empty: 0, stopped: 0, errored: 0, successRate: 0 };
    e.calls += l.calls; e.okCalls += l.ok_calls; e.spend += l.cost_usd; e.failed += l.failed_cost_usd;
    e.emptyCalls += l.empty_calls; e.stoppedCalls += l.stopped_calls; e.empty += l.empty_cost_usd; e.stopped += l.stopped_cost_usd;
    byEndpoint.set(k, e);
  }
  const endpoints = [...byEndpoint.values()].map((e) => ({ ...e, errored: errors(e.failed, e.empty, e.stopped),
    errorCalls: e.calls - e.okCalls - e.emptyCalls - e.stoppedCalls, successRate: returnedRate(e.okCalls, e.calls, e.stoppedCalls) }))
    .sort((a, b) => b.spend - a.spend || b.calls - a.calls);

  const series = timeSeries(lines, range, today);
  const now = ms(today);
  const toolRows = tools.map((t) => {
    const start = Math.max(ms(t.since), range.from ? ms(range.from) : -Infinity);
    const end = Math.min(t.until ? ms(t.until) : now, now, range.to ? ms(range.to) : now);
    const days = end >= start ? (end - start) / DAY + 1 : 0;
    return { ...t, toDate: (t.monthly_usd * days) / MONTH_DAYS, active: ms(t.since) <= now && (!t.until || ms(t.until) >= now) };
  });

  const data = sum(lines, (l) => l.cost_usd), failed = sum(lines, (l) => l.failed_cost_usd);
  const verified = sum(campaigns, (c) => c.verified), fixedToDate = sum(toolRows, (t) => t.toDate);
  const calls = sum(lines, (l) => l.calls), okCalls = sum(lines, (l) => l.ok_calls);
  const empty = sum(lines, (l) => l.empty_cost_usd), stopped = sum(lines, (l) => l.stopped_cost_usd), errored = errors(failed, empty, stopped);
  const emptyCalls = sum(lines, (l) => l.empty_calls), stoppedCalls = sum(lines, (l) => l.stopped_calls);
  return {
    data, failed, empty, stopped, errored, failedShare: div(failed, data), calls, verified, perContact: div(data, verified),
    fixedMonthly: sum(toolRows.filter((t) => t.active), (t) => t.monthly_usd), fixedToDate, total: data + fixedToDate,
    campaigns: rows, campaignTotal: campaignRow(null, "Total", sum(campaigns, (c) => c.companies), verified, lines),
    endpoints,
    endpointTotal: { stage: "Total", provider: "", endpoint: "", calls, okCalls, emptyCalls, stoppedCalls, errorCalls: calls - okCalls - emptyCalls - stoppedCalls,
      spend: data, failed, empty, stopped, errored, successRate: returnedRate(okCalls, calls, stoppedCalls) },
    series, byStage: shares(lines, (l) => l.stage, STAGES), byProvider: shares(lines, (l) => l.provider, PROVIDERS), tools: toolRows,
  };
}

// Fixed orders, so an entity keeps its colour whatever the filter shows (the page colours by index in these lists).
export const STAGES = ["intake", "scrape", "draft", "contacts", "other"];
export const PROVIDERS = ["treg", "monid", "openrouter"];

function shares(lines: CostLineRow[], key: (l: CostLineRow) => string, order: string[]): Share[] {
  const m = new Map<string, number>();
  for (const l of lines) m.set(key(l), (m.get(key(l)) ?? 0) + l.cost_usd);
  const total = sum([...m.values()], (v) => v);
  const rank = (n: string) => (order.includes(n) ? order.indexOf(n) : order.length);
  return [...m].map(([name, spend]) => ({ name, spend, share: total ? spend / total : 0 }))
    .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name));
}

// Spend per day (per week when the span is over 92 days), split by stage, with empty buckets filled so the time axis is true.
// The span is the range when it is set (capped at today), else the first to the last day with calls.
function timeSeries(lines: CostLineRow[], range: Range, today: string): ClientCost["series"] {
  const days = lines.map((l) => l.day).sort();
  const from = range.from ?? days[0], to = [range.to ?? days[days.length - 1], today].sort()[0];
  if (!from || !to || from > to) return { grain: "day", points: [] };
  const grain = (ms(to) - ms(from)) / DAY > 92 ? "week" : "day";
  const keyOf = (d: string) => (grain === "day" ? d : monday(d));
  const m = new Map<string, SeriesPoint>();
  for (let t = ms(keyOf(from)); t <= ms(to); t += (grain === "day" ? 1 : 7) * DAY) m.set(iso(t), { key: iso(t), spend: 0, failed: 0, byStage: {} });
  for (const l of lines) {
    const p = m.get(keyOf(l.day));
    if (!p) continue;
    p.spend += l.cost_usd; p.failed += l.failed_cost_usd; p.byStage[l.stage] = (p.byStage[l.stage] ?? 0) + l.cost_usd;
  }
  return { grain, points: [...m.values()] };
}

const monday = (d: string) => iso(ms(d) - ((new Date(ms(d)).getUTCDay() + 6) % 7) * DAY);

// The page's filters, read from the URL. Period presets resolve to a day range; from/to override them.
export type CostFilter = Range & { period: Period; campaign: string | null; stage: string | null; provider: string | null };
export const PERIODS = [
  { id: "this-month", label: "This month" }, { id: "last-month", label: "Last month" },
  { id: "90d", label: "Last 90 days" }, { id: "all", label: "All time" },
] as const;
export type Period = (typeof PERIODS)[number]["id"] | "custom";
// The page opens on this month; any other period is in the URL.
export const DEFAULT_PERIOD: Period = "this-month";

export function periodRange(period: Period, today: string): Range {
  const y = Number(today.slice(0, 4)), mo = Number(today.slice(5, 7)) - 1;
  if (period === "this-month") return { from: iso(Date.UTC(y, mo, 1)), to: today };
  if (period === "last-month") return { from: iso(Date.UTC(y, mo - 1, 1)), to: iso(Date.UTC(y, mo, 0)) };
  if (period === "90d") return { from: iso(ms(today) - 89 * DAY), to: today };
  return { from: null, to: null };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export function readFilter(p: Record<string, string | string[] | undefined>, today: string): CostFilter {
  const one = (k: string) => { const v = p[k]; const s = Array.isArray(v) ? v[0] : v; return s?.trim() || null; };
  const date = (k: string) => { const v = one(k); return v && DATE.test(v) && !Number.isNaN(ms(v)) ? v : null; };
  const from = date("from"), to = date("to");
  const preset = PERIODS.find((x) => x.id === one("period"))?.id ?? DEFAULT_PERIOD;
  const period: Period = from || to ? "custom" : preset;
  const r = period === "custom" ? { from, to } : periodRange(period, today);
  return { ...r, period, campaign: one("campaign"), stage: one("stage"), provider: one("provider") };
}

export function filterLines(lines: CostLineRow[], f: Omit<CostFilter, "period">): CostLineRow[] {
  return lines.filter((l) => (!f.from || l.day >= f.from) && (!f.to || l.day <= f.to)
    && (!f.campaign || (f.campaign === "none" ? l.campaign_id == null : l.campaign_id === f.campaign))
    && (!f.stage || l.stage === f.stage) && (!f.provider || l.provider === f.provider));
}

// The period to compare spend against. A range starting on the 1st compares with the same days of the month before
// (September vs August, 1 to 11 Oct vs 1 to 11 Sep); any other range with the same number of days just before it.
// Null for an open range.
export function previousRange(r: Range): Range | null {
  if (!r.from || !r.to) return null;
  if (r.from.endsWith("-01")) {
    const back = (d: string, lastOfMonth: boolean) => {
      const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)) - 2, end = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      return iso(Date.UTC(y, m, lastOfMonth ? end : Math.min(Number(d.slice(8)), end)));
    };
    const toIsMonthEnd = iso(ms(r.to) + DAY).endsWith("-01");
    if (r.from.slice(0, 7) === r.to.slice(0, 7)) return { from: back(r.from, false), to: back(r.to, toIsMonthEnd) };
  }
  const len = ms(r.to) - ms(r.from) + DAY;
  return { from: iso(ms(r.from) - len), to: iso(ms(r.from) - DAY) };
}
