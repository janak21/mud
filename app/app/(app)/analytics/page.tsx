import { CHANNEL_COLOR, Card, InlineBar, Legend } from "@/components/cost-charts";
import { OutreachChart } from "@/components/outreach-chart";
import { PageHeader } from "@/components/page-header";
import { Disclosure } from "@/components/panel/sections";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { funnel, outreachResults, painResults, percent, rate, signalResults } from "@/lib/analytics";
import { requireMember } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const TIER = { A: "var(--viz-cocoa)", B: "var(--viz-taupe)", C: "var(--viz-stone)" } as const; // tiers have an order, so depth says it
const CHANNELS = [{ name: "Email", color: CHANNEL_COLOR.Email }, { name: "LinkedIn", color: CHANNEL_COLOR.LinkedIn }];
const SMALLEST_LIST = 50; // below this one reply swings a rate by 2 points, so a list can't top the ranking
const whole = (n: number) => n.toLocaleString("en-US");

// One line of a chart: the name, its number, and a bar under them. `children` replaces the bar's single fill.
function BarRow({ name, value, share = 0, color = "var(--viz-cocoa)", children }: { name: string; value: React.ReactNode; share?: number; color?: string; children?: React.ReactNode }) {
  return (
    <li className="space-y-1">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate" title={name}>{name}</span>
        <span className="num shrink-0 text-muted-foreground">{value}</span>
      </div>
      <div className="flex h-1.5 overflow-hidden rounded-full bg-active">
        {children ?? <span className="h-full rounded-full" style={{ width: `${share * 100}%`, background: color }} />}
      </div>
    </li>
  );
}

// How outreach is doing, then what the engine found. All at once (one round trip). Past outreach holds names and addresses
// and has no read policy, so its counts come with the secret key after the person is checked; the rest runs as them.
// Spend per result lives on the Cost page.
export default async function AnalyticsPage() {
  await requireMember();
  const supabase = await createClient();
  const [touches, board, pain, signal] = await Promise.all([
    adminClient().from("v_outreach").select("month, campaign_name, channel, people, replied, interested"),
    supabase.from("v_campaign_board").select("status, companies"),
    supabase.from("v_pain_performance").select("tier, pain_name, companies_diagnosed, companies_sent, companies_replied"),
    supabase.from("v_signal_hit_rate").select("signal_id, signal, hits, validated_hits"),
  ]);
  const failed = touches.error ?? board.error ?? pain.error ?? signal.error;
  if (failed) throw new Error(failed.message);

  const outreach = outreachResults(touches.data ?? []);
  const leaders = outreach.campaigns.filter((c) => c.contacted >= SMALLEST_LIST).slice(0, 6);
  const stages = funnel(board.data ?? []);
  const pains = painResults(pain.data ?? []);
  const signals = signalResults(signal.data ?? []);
  const best = rate(outreach.campaigns[0]?.replies ?? 0, outreach.campaigns[0]?.contacted ?? 0) ?? 0, topLeader = rate(leaders[0]?.replies ?? 0, leaders[0]?.contacted ?? 0) ?? 0;
  const most = Math.max(0, ...pains.map((p) => p.total)), added = stages[0].companies, topSignal = signals.top[0]?.found ?? 0;
  const anySent = pains.some((p) => p.sent);

  return (
    <>
      <PageHeader title="Analytics" />
      <div className="space-y-6 px-6 pb-12">
        <div className="grid gap-6 xl:grid-cols-3">
          <Card title="Outreach" note={`By month of last contact · ${whole(outreach.undated)} with no send date left out`} className="xl:col-span-2">
            <OutreachChart data={outreach} />
          </Card>
          <Card title="Best reply rates" note={`${SMALLEST_LIST}+ contacted`}>
            <Legend items={CHANNELS} />
            <ul className="mt-4 space-y-4">
              {leaders.map((c) => {
                const r = rate(c.replies, c.contacted);
                return <BarRow key={`${c.channel}/${c.name}`} name={c.name} color={CHANNEL_COLOR[c.channel]} share={topLeader ? (r ?? 0) / topLeader : 0}
                               value={<>{percent(r)}<span className="text-faint"> · {c.replies} of {whole(c.contacted)}</span></>} />;
              })}
            </ul>
          </Card>
        </div>

        <Card title="Campaigns" note="Best reply rate first · No meetings recorded">
          <Disclosure label={`Show all ${outreach.campaigns.length}`}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Campaign</TableHead><TableHead className="max-sm:hidden">Channel</TableHead><TableHead className="text-right max-sm:hidden">Contacted</TableHead>
                  <TableHead className="text-right max-sm:hidden">Replies</TableHead><TableHead>Reply rate</TableHead><TableHead className="text-right max-sm:hidden">Positive</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {outreach.campaigns.map((c) => {
                  const r = rate(c.replies, c.contacted);
                  return (
                    <TableRow key={`${c.channel}/${c.name}`}>
                      <TableCell className="max-w-72 truncate font-[550] max-sm:max-w-28" title={c.name}>{c.name}</TableCell>
                      <TableCell className="text-muted-foreground max-sm:hidden">
                        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: CHANNEL_COLOR[c.channel] }} />{c.channel}</span>
                      </TableCell>
                      <TableCell className="num text-right max-sm:hidden">{whole(c.contacted)}</TableCell>
                      <TableCell className="num text-right max-sm:hidden">{whole(c.replies)}</TableCell>
                      <TableCell><span className="flex items-center gap-2"><span className="num w-10">{percent(r)}</span><InlineBar value={r ?? 0} max={best} color={CHANNEL_COLOR[c.channel]} className="w-12 max-sm:hidden" /></span></TableCell>
                      <TableCell className="num text-right max-sm:hidden">{c.channel === "Email" ? whole(c.positive) : <span className="text-faint">–</span>}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Disclosure>
        </Card>

        <div className="grid gap-6 xl:grid-cols-3">
          <Card title="Pipeline" note="Mud's campaigns" open="/campaigns">
            <ul className="space-y-4">
              {stages.map((s, i) => {
                const lost = i && i < stages.length - 1 ? stages[i - 1].companies - s.companies : 0; // ready and unsent is not lost
                return <BarRow key={s.stage} name={s.stage} share={added ? s.companies / added : 0}
                               value={<>{whole(s.companies)}{lost ? <span className="text-faint"> · −{lost}</span> : null}</>} />;
              })}
            </ul>
          </Card>
          <Card title="Pains diagnosed" note={anySent ? "Companies · reply rate" : "No reply rates yet"} open="/pains">
            <Legend items={[{ name: "Tier A", color: TIER.A }, { name: "Tier B", color: TIER.B }, { name: "Tier C", color: TIER.C }]} />
            <ul className="mt-4 space-y-4">
              {pains.map((p) => (
                <BarRow key={p.name} name={p.name} value={<>{p.total}{p.sent ? <span className="text-faint"> · {percent(rate(p.replied, p.sent))}</span> : null}</>}>
                  {(["A", "B", "C"] as const).map((t) => (p[t] ? <span key={t} className="h-full" style={{ width: `${(p[t] / most) * 100}%`, background: TIER[t] }} title={`Tier ${t}: ${p[t]}`} /> : null))}
                </BarRow>
              ))}
            </ul>
          </Card>
          <Card title="Signals found" note={`${signals.held} of ${signals.found} held up`}>
            <ul className="space-y-4">
              {signals.top.map((s) => <BarRow key={s.name} name={s.name} value={s.found} share={topSignal ? s.found / topSignal : 0} />)}
            </ul>
            {signals.rest ? <p className="mt-4 text-xs text-faint">{signals.rest} more signals</p> : null}
          </Card>
        </div>
      </div>
    </>
  );
}
