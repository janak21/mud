// The Analytics page's numbers. A metric nobody recorded stays null and reads "–"; it never counts as zero.
export type OutreachRow = { month: string | null; campaign_name: string | null; channel: string | null; people: number | null; replied: number | null; interested: number | null };
export type PainRow = { tier: string | null; pain_name: string | null; companies_diagnosed: number | null; companies_sent: number | null; companies_replied: number | null };
export type SignalRow = { signal_id: string | null; signal: string | null; hits: number | null; validated_hits: number | null };

export const rate = (n: number | null, of: number | null) => (n != null && of ? n / of : null);
export const percent = (r: number | null) => (r == null ? "–" : `${(r * 100).toFixed(1)}%`);

const sum = <T,>(rows: T[], n: (r: T) => number | null) => rows.reduce((t, r) => t + (n(r) ?? 0), 0);

export type Tally = { contacted: number; replies: number; positive: number };
const tally = (rows: OutreachRow[]): Tally => ({ contacted: sum(rows, (r) => r.people), replies: sum(rows, (r) => r.replied), positive: sum(rows, (r) => r.interested) });
const channels = (rows: OutreachRow[]) => ({ Email: tally(rows.filter((r) => r.channel === "Email")), LinkedIn: tally(rows.filter((r) => r.channel === "LinkedIn")) });
export type Channel = keyof ReturnType<typeof channels>;

function grouped(rows: OutreachRow[], key: (r: OutreachRow) => string) {
  const groups = new Map<string, OutreachRow[]>();
  for (const r of rows) groups.set(key(r), [...(groups.get(key(r)) ?? []), r]);
  return [...groups];
}

// The sender's name starts most list names, and the channel has its own column.
export const campaignLabel = (name: string | null) => (name ?? "Unnamed").replace(/^[A-Z][a-z]+\s*-\s*/, "").replace(/\s*\(LinkedIn\)$/i, "");

// Only rows with a send date count: every undated row has no reply, so it was most likely loaded and never sent. A person
// on two lists counts on both, which is what a reply rate per list needs. Best reply rate first, the larger list on a tie.
// shortcut: reads past outreach only, add Mud's own `outcomes` here once its sends are imported.
export function outreachResults(rows: OutreachRow[]) {
  const sent = rows.filter((r) => r.month);
  return {
    ...tally(sent),
    undated: sum(rows.filter((r) => !r.month), (r) => r.people),
    channels: channels(sent),
    months: grouped(sent, (r) => r.month ?? "").sort(([a], [b]) => a.localeCompare(b)).map(([month, rs]) => ({ month, ...channels(rs) })),
    campaigns: grouped(sent, (r) => `${r.channel}/${r.campaign_name}`)
      .map(([, rs]) => ({ name: campaignLabel(rs[0].campaign_name), channel: (rs[0].channel === "LinkedIn" ? "LinkedIn" : "Email") as Channel, ...tally(rs) }))
      .sort((a, b) => (rate(b.replies, b.contacted) ?? 0) - (rate(a.replies, a.contacted) ?? 0) || b.contacted - a.contacted || a.name.localeCompare(b.name)),
  };
}

// The lists sent to most recently, the larger list on a tie. Undated rows are left out, as above.
export function recentLists(rows: OutreachRow[], limit: number) {
  return grouped(rows.filter((r) => r.month), (r) => `${r.channel}/${r.campaign_name}`)
    .map(([, rs]) => ({
      name: campaignLabel(rs[0].campaign_name), channel: (rs[0].channel === "LinkedIn" ? "LinkedIn" : "Email") as Channel,
      last: rs.map((r) => r.month ?? "").sort().at(-1) ?? "", ...tally(rs),
    }))
    .sort((a, b) => b.last.localeCompare(a.last) || b.contacted - a.contacted)
    .slice(0, limit);
}

const STAGES = ["Added", "Cleared", "Pages fetched", "Diagnosed", "Ready to send", "Sent"];
// The last stage each status got through: a failure stops at the stage before the one that failed.
export const REACHED: Record<string, number> = {
  EXCLUDED: 0, DUPLICATE: 0,
  NEW: 1, SCRAPE_FAILED: 1,
  SCRAPED: 2, EVIDENCED: 2, PASS_A_FAILED: 2, VALIDATED: 2, VALIDATION_FAILED: 2, PASS_B_FAILED: 2,
  DIAGNOSED: 3, DRAFTED: 3, QA_FAILED: 3, READY_FOR_CONTACTS: 3, NO_CONTACTS: 3,
  READY_TO_SEND: 4, SENT: 5,
};

// A status with no stage yet still counts as added, so the first number stays the campaign's size.
export const funnel = (board: { status: string | null; companies: number | null }[]) =>
  STAGES.map((stage, i) => ({ stage, companies: sum(board, (b) => ((REACHED[b.status ?? ""] ?? 0) >= i ? b.companies : 0)) }));

const NO_PAIN = "No pain asserted"; // Tier C: a fork email, never a pain, so it sorts after every real one

export function painResults(rows: PainRow[]) {
  const pains = new Map<string, { name: string; A: number; B: number; C: number; total: number; sent: number; replied: number }>();
  for (const r of rows) {
    const name = r.pain_name ?? NO_PAIN;
    const p = pains.get(name) ?? { name, A: 0, B: 0, C: 0, total: 0, sent: 0, replied: 0 };
    const n = r.companies_diagnosed ?? 0;
    if (r.tier === "A" || r.tier === "B" || r.tier === "C") p[r.tier] += n;
    p.total += n; p.sent += r.companies_sent ?? 0; p.replied += r.companies_replied ?? 0;
    pains.set(name, p);
  }
  return [...pains.values()].sort((a, b) => Number(a.name === NO_PAIN) - Number(b.name === NO_PAIN) || b.total - a.total || a.name.localeCompare(b.name));
}

// One line a signal across campaigns, the most found first, with the totals every signal adds up to.
export function signalResults(rows: SignalRow[], limit = 8) {
  const signals = new Map<string, { name: string; found: number; held: number }>();
  for (const r of rows) {
    const id = r.signal_id ?? r.signal ?? "?", s = signals.get(id) ?? { name: r.signal ?? id, found: 0, held: 0 };
    signals.set(id, { ...s, found: s.found + (r.hits ?? 0), held: s.held + (r.validated_hits ?? 0) });
  }
  const all = [...signals.values()].sort((a, b) => b.found - a.found || a.name.localeCompare(b.name));
  return { top: all.slice(0, limit), found: sum(all, (s) => s.found), held: sum(all, (s) => s.held), rest: Math.max(0, all.length - limit) };
}
