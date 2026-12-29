import Link from "next/link";
import { Card, dayLabel, Donut, InlineBar, label, providerColor, RunningTotal, SpendOverTime, stageColor, TopEndpoints, WasteMeter } from "@/components/cost-charts";
import { CostFilters } from "@/components/cost-filters";
import { Money, Rate } from "@/components/cost-parts";
import { PageHeader } from "@/components/page-header";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { callParts, clientCost, filterLines, nothingParts, pct, previousRange, PROVIDERS, readFilter, shows, STAGES, usd, type ClientCost, type CostLineRow } from "@/lib/cost";
import { listCampaigns } from "@/lib/data";
import { fetchAll } from "@/lib/rows";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

// The client's spend: provider calls from the ledger, plus the fixed tools in fixed_costs.yaml. Read as the signed-in
// person (every member can read these; row-level security). Filters come from the URL (lib/cost readFilter) and scope
// every number, chart and table on the page.
export default async function ClientCostPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const supabase = await createClient();
  const [params, rows, sizes, toolRes, names] = await Promise.all([
    searchParams,
    fetchAll((a, b) => supabase.from("v_cost_lines")
      .select("campaign_id, day, week, stage, provider, endpoint, calls, ok_calls, cost_usd, failed_cost_usd, empty_calls, empty_cost_usd, stopped_calls, stopped_cost_usd")
      .order("day").order("campaign_id").order("stage").order("provider").order("endpoint").range(a, b)),
    supabase.from("v_campaign_cost").select("campaign_id, companies, verified_contacts"),
    supabase.from("fixed_costs").select("tool, monthly_usd, since, until, note").order("tool"),
    listCampaigns(),
  ]);
  if (!names.length && rows.some((l) => l.campaign_id)) throw new Error("Could not read the campaigns list");
  if (sizes.error) throw new Error(sizes.error.message);
  if (toolRes.error) throw new Error(toolRes.error.message);
  const today = new Date().toISOString().slice(0, 10);
  const all = rows.map((l) => ({ ...l, cost_usd: Number(l.cost_usd), failed_cost_usd: Number(l.failed_cost_usd),
    empty_cost_usd: Number(l.empty_cost_usd), stopped_cost_usd: Number(l.stopped_cost_usd) }) as CostLineRow);
  const tools = (toolRes.data ?? []).map((t) => ({ ...t, monthly_usd: Number(t.monthly_usd) }));
  const size = new Map((sizes.data ?? []).map((s) => [s.campaign_id, s]));
  const info = names.map((n) => ({ campaignId: n.campaign_id, name: n.name || n.campaign_id,
    companies: Number(size.get(n.campaign_id)?.companies ?? 0), verified: Number(size.get(n.campaign_id)?.verified_contacts ?? 0) }));

  const f = readFilter(params, today);
  // Fixed tools are for the whole client: they count only when no campaign, stage or provider is picked.
  const split = Boolean(f.campaign || f.stage || f.provider);
  const shown = f.campaign ? info.filter((i) => i.campaignId === f.campaign) : info;
  const c = clientCost(filterLines(all, f), shown, split ? [] : tools, today, f);
  const prevRange = previousRange(f);
  const prev = prevRange ? clientCost(filterLines(all, { ...f, ...prevRange }), [], split ? [] : tools, today, prevRange) : null;
  const toolView = clientCost([], [], tools, today, f);

  const known = new Set(info.map((i) => i.campaignId));
  const campaignOpts = [...info.map((i) => ({ value: i.campaignId, label: i.name })),
    ...(all.some((l) => !l.campaign_id || !known.has(l.campaign_id)) ? [{ value: "none", label: "No campaign" }] : [])];
  const stageOpts = [...new Set(all.map((l) => l.stage))].sort((a, b) => rank(STAGES, a) - rank(STAGES, b)).map((s) => ({ value: s, label: label(s) }));
  const providerOpts = [...new Set(all.map((l) => l.provider))].sort((a, b) => rank(PROVIDERS, a) - rank(PROVIDERS, b)).map((p) => ({ value: p, label: label(p) }));
  const first = all[0]?.day ?? null;
  const period = f.from || f.to ? `${f.from ? dayLabel(f.from, true) : "Start"} to ${dayLabel([f.to ?? today, today].sort()[0], true)}`
    : first ? `Since ${dayLabel(first, true)}` : "All time";

  return (
    <>
      <PageHeader title="Cost" description={`As of ${dayLabel(today, true)}, UTC`} />
      <CostFilters filter={f} campaigns={campaignOpts} stages={stageOpts} providers={providerOpts}>
        <div className="space-y-6 px-6 pb-12">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Tile label="Total spend" value={usd(c.total)} sub={<Delta now={c.total} before={prev?.total ?? null} range={prevRange} fallback={period} />} />
            <Tile label="Data spend" value={usd(c.data)} sub={`${c.calls.toLocaleString("en-US")} provider calls`} swatch="var(--viz-1)" />
            <Tile label="Fixed tools" value={split ? "–" : usd(c.fixedToDate)}
                  sub={split ? "Not split by filters" : `${usd(toolView.fixedMonthly)} per month now`} swatch="var(--viz-grey)" />
            <Tile label="Per verified contact" value={usd(c.perContact, 3)} sub={`${c.verified} verified contacts`} />
            <Tile label="Per company" value={usd(c.campaignTotal.perCompany, 3)} sub={`${c.campaignTotal.companies} companies`} />
            <Tile label="Bought nothing" value={usd(c.failed)} tone={shows(c.errored) ? "destructive" : undefined}
                  sub={<>{c.data ? `${pct(c.failedShare)} of data spend` : "No spend"}
                    {prev && prevRange ? <span className="block"><Delta now={c.failed} before={prev.failed} range={prevRange} fallback="" /></span> : null}</>} />
          </div>
          {f.from || f.to ? <p className="-mt-2 text-xs text-muted-foreground">Per contact and per company divide this period&apos;s spend by every verified contact and company in these campaigns.</p> : null}

          <BoughtNothing c={c} />

          <div className="grid gap-6 xl:grid-cols-3">
            <Card title="Spend over time" note={`${period} · per ${c.series.grain}, UTC`} className="xl:col-span-2">
              <SpendOverTime series={c.series} />
              {c.series.points.length > 1 ? (
                <div className="mt-6 border-t border-border pt-4">
                  <p className="mb-2 text-xs font-[550] text-muted-foreground">Running total</p>
                  <RunningTotal series={c.series} />
                </div>
              ) : null}
            </Card>
            <Card title="Where it went" note="By stage">
              <Donut items={c.byStage} color={stageColor} center={usd(c.data)} />
            </Card>
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <Card title="Biggest costs" note="Top endpoints by spend; grey bought nothing, red is a real error" className="xl:col-span-2">
              <TopEndpoints endpoints={c.endpoints} />
            </Card>
            <Card title="By provider">
              <Donut items={c.byProvider} color={providerColor} center={usd(c.data)} />
              <div className="mt-6 border-t border-border pt-4">
                <p className="mb-2 text-xs font-[550] text-muted-foreground">What the money bought</p>
                <WasteMeter data={c.data} failed={c.failed} errored={c.errored} />
              </div>
            </Card>
          </div>

          <ByCampaign c={c} />
          {c.endpoints.length ? <WhereItWent c={c} /> : null}
          <Tools c={toolView} ranged={Boolean(f.from || f.to)} />
        </div>
      </CostFilters>
    </>
  );
}

// The endpoints that took the most money for nothing, and why. Shown only when there is any. Providers charge for an empty
// answer too, so one is a cost to weigh, not a fault to fix.
function BoughtNothing({ c }: { c: ClientCost }) {
  const worst = c.endpoints.filter((e) => shows(e.failed)).sort((a, b) => b.failed - a.failed).slice(0, 3);
  if (!worst.length) return null;
  return (
    <section className="rounded-xl bg-surface-3 p-5 shadow-2" aria-labelledby="bought-nothing">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="bought-nothing" className="text-base font-semibold">What bought nothing</h2>
        <p className="num text-xs text-muted-foreground">{nothingParts(c).join(" · ")}</p>
      </div>
      <ol className="divide-y divide-border">
        {worst.map((e, i) => (
          <li key={`${e.stage}/${e.provider}/${e.endpoint}`} className="flex items-baseline gap-3 py-2.5">
            <span className="num w-4 shrink-0 text-muted-foreground">{i + 1}</span>
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <span className="max-w-full min-w-0 truncate font-mono text-xs" title={e.endpoint}>{e.endpoint}</span>
              <span className="text-xs text-muted-foreground">{label(e.stage)} · {label(e.provider)}</span>
              <span className="text-sm sm:ml-auto">
                <span className={cn("num font-semibold", shows(e.errored) && "text-destructive")}>{usd(e.failed)}</span>
                <span className="text-muted-foreground"> of {usd(e.spend)} · {callParts(e).join(", ")}</span>
              </span>
            </div>
          </li>
        ))}
      </ol>
      {worst.some((e) => e.provider === "treg" && e.emptyCalls)
        ? <p className="mt-2 text-xs text-muted-foreground">Providers charge for an empty answer too. If a lookup is often empty, compare its routes in Treg before the next run.</p> : null}
    </section>
  );
}

const rank = (order: string[], x: string) => (order.includes(x) ? order.indexOf(x) : order.length);

function Tile({ label: name, value, sub, tone, swatch }: { label: string; value: string; sub?: React.ReactNode; tone?: "destructive"; swatch?: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-surface-3 p-4 shadow-2">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {swatch ? <span className="size-2 rounded-[3px]" style={{ background: swatch }} /> : null}{name}
      </p>
      <p className={cn("num mt-1.5 text-xl font-semibold tracking-[-0.02em]", tone === "destructive" && "text-destructive")}>{value}</p>
      {sub ? <p className="mt-1 text-xs text-muted-foreground">{sub}</p> : null}
    </div>
  );
}

// Change against the period of the same length just before. Spend up is shown plainly, not as good or bad.
function Delta({ now, before, range, fallback }: { now: number; before: number | null; range: { from: string | null; to: string | null } | null; fallback: string }) {
  if (before == null || !range?.from || !range.to) return <>{fallback}</>;
  const span = range.from.slice(0, 7) === range.to.slice(0, 7)
    ? `${Number(range.from.slice(8))}–${dayLabel(range.to)}` : `${dayLabel(range.from)}–${dayLabel(range.to)}`;
  const vs = `vs ${span}`;
  if (!before) return <>{now ? `vs $0.00 ${span}` : `$0.00 ${span} too`}</>;
  const d = now - before;
  return <><span className="font-[550] text-foreground"><span aria-hidden>{d >= 0 ? "▲" : "▼"}</span><span className="sr-only">{d >= 0 ? "Up" : "Down"}</span> {usd(Math.abs(d))} ({pct(Math.abs(d) / before)})</span> {vs}</>;
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-base font-semibold">{title}</h2>
        {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      </div>
      <div className="overflow-x-auto rounded-xl bg-surface-3 shadow-2">{children}</div>
    </section>
  );
}

const R = "text-right";

function ByCampaign({ c }: { c: ClientCost }) {
  const t = c.campaignTotal;
  return (
    <Section title="By campaign" note="Open a campaign for its stages and providers">
      <Table>
        <TableHeader><TableRow className="hover:bg-transparent">
          <TableHead>Campaign</TableHead><TableHead className={R}>Companies</TableHead><TableHead className={R}>Verified contacts</TableHead>
          <TableHead className={R}>Calls</TableHead><TableHead className={R}>Data spend</TableHead><TableHead className={R}>Per company</TableHead>
          <TableHead className={R}>Per verified contact</TableHead><TableHead className={R}>Bought nothing</TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {c.campaigns.map((r) => (
            <TableRow key={r.campaignId ?? "none"}>
              <TableCell className="font-[550]">
                {r.campaignId ? <Link href={`/c/${r.campaignId}/companies`} className="hover:underline">{r.name}</Link> : <span className="text-muted-foreground">{r.name}</span>}
              </TableCell>
              <TableCell className={`num ${R}`}>{r.companies}</TableCell><TableCell className={`num ${R}`}>{r.verified}</TableCell>
              <TableCell className={`num ${R}`}>{r.calls}</TableCell>
              <TableCell className={R}><span className="inline-flex items-center gap-3"><InlineBar value={r.spend} max={c.campaigns[0]?.spend ?? 0} /><Money value={r.spend} /></span></TableCell>
              <TableCell className={R}><Money value={r.perCompany} digits={3} /></TableCell><TableCell className={R}><Money value={r.perContact} digits={3} /></TableCell>
              <TableCell className={`num ${R}`}>{pct(r.failedShare)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter><TableRow className="font-semibold hover:bg-transparent">
          <TableCell>Total</TableCell><TableCell className={`num ${R}`}>{t.companies}</TableCell><TableCell className={`num ${R}`}>{t.verified}</TableCell>
          <TableCell className={`num ${R}`}>{t.calls}</TableCell><TableCell className={R}><Money value={t.spend} /></TableCell>
          <TableCell className={R}><Money value={t.perCompany} digits={3} /></TableCell><TableCell className={R}><Money value={t.perContact} digits={3} /></TableCell>
          <TableCell className={`num ${R}`}>{pct(t.failedShare)}</TableCell>
        </TableRow></TableFooter>
      </Table>
    </Section>
  );
}

function WhereItWent({ c }: { c: ClientCost }) {
  const t = c.endpointTotal;
  return (
    <Section title="Every endpoint" note="Highest spend first">
      <Table>
        <TableHeader><TableRow className="hover:bg-transparent">
          <TableHead>Stage</TableHead><TableHead>Provider</TableHead><TableHead>Endpoint</TableHead><TableHead className={R}>Calls</TableHead>
          <TableHead className={R}>Returned data</TableHead><TableHead className={R}>Spend</TableHead><TableHead className={R}>Bought nothing</TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {c.endpoints.map((e) => (
            <TableRow key={`${e.stage}/${e.provider}/${e.endpoint}`}>
              <TableCell><span className="inline-flex items-center gap-2"><span className="size-2 rounded-[3px]" style={{ background: stageColor(e.stage) }} />{label(e.stage)}</span></TableCell>
              <TableCell>{label(e.provider)}</TableCell>
              <TableCell className="font-mono text-xs">{e.endpoint}</TableCell><TableCell className={`num ${R}`}>{e.calls}</TableCell>
              <TableCell className={`num ${R}`}><Rate value={e.successRate} /></TableCell><TableCell className={R}><Money value={e.spend} /></TableCell>
              <TableCell className={R}><Money value={e.failed} failed={shows(e.errored)} /></TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter><TableRow className="font-semibold hover:bg-transparent">
          <TableCell colSpan={3}>Total</TableCell><TableCell className={`num ${R}`}>{t.calls}</TableCell>
          <TableCell className={`num ${R}`}><Rate value={t.successRate} /></TableCell><TableCell className={R}><Money value={t.spend} /></TableCell>
          <TableCell className={R}><Money value={t.failed} failed={shows(t.errored)} /></TableCell>
        </TableRow></TableFooter>
      </Table>
    </Section>
  );
}

function Tools({ c, ranged }: { c: ClientCost; ranged: boolean }) {
  if (!c.tools.length) return (
    <Section title="Fixed tools"><p className="p-4 text-muted-foreground">No tools listed. Add them to clients/&lt;client&gt;/config/fixed_costs.yaml.</p></Section>
  );
  return (
    <Section title="Fixed tools" note={`${ranged ? "In period" : "To date"}: monthly amount × days active ÷ (365 ÷ 12)`}>
      <Table>
        <TableHeader><TableRow className="hover:bg-transparent">
          <TableHead>Tool</TableHead><TableHead className={R}>Per month</TableHead><TableHead>Since</TableHead><TableHead>Until</TableHead>
          <TableHead className={R}>{ranged ? "In period" : "To date"}</TableHead><TableHead>Note</TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {c.tools.map((t) => (
            <TableRow key={t.tool}>
              <TableCell className="font-[550]">{t.tool}</TableCell><TableCell className={R}>{t.active ? <Money value={t.monthly_usd} /> : <span className="text-muted-foreground">–</span>}</TableCell>
              <TableCell className="num">{t.since}</TableCell><TableCell className="num">{t.until ?? "–"}</TableCell>
              <TableCell className={R}><Money value={t.toDate} /></TableCell><TableCell className="text-muted-foreground">{t.note ?? ""}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter><TableRow className="font-semibold hover:bg-transparent">
          <TableCell>Total (active today)</TableCell><TableCell className={R}><Money value={c.fixedMonthly} /></TableCell><TableCell /><TableCell />
          <TableCell className={R}><Money value={c.fixedToDate} /></TableCell><TableCell />
        </TableRow></TableFooter>
      </Table>
    </Section>
  );
}
