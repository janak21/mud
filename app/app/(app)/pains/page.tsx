import { CompanyStack } from "@/components/company-logo";
import { NextIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { PainEditor } from "@/components/pain-editor";
import { getAppUser } from "@/lib/auth";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { loadPainEditor, loadPainLibrary } from "@/lib/data";
import { cn } from "@/lib/utils";

// Severity runs 1 to 3 in the pain library: three bars, filled up to the value.
function Severity({ value }: { value: number }) {
  return (
    <span role="img" aria-label={`Severity ${value} of 3`} title={`Severity ${value} of 3`} className="flex items-end gap-0.5">
      {[1, 2, 3].map((n) => <span key={n} className={cn("w-1 rounded-sm", n <= value ? "bg-foreground/70" : "bg-active")} style={{ height: 4 + n * 3 }} />)}
    </span>
  );
}

// One pain library for every campaign, a row a pain: its name, how bad it is, and whose logos it was found at. A row opens
// to the definition and signals. Owners edit it here, in the local or the deployed app: a save writes Supabase, and the next
// Claude Code session pulls the edit into the client's pain_library.yaml. Editors read it.
export default async function PainsPage() {
  // the editor's data is read alongside (one round trip, not two) and kept only for an Owner
  const editorData = loadPainEditor();
  editorData.catch(() => {}); // a non-Owner never awaits it
  const [{ pains, domains, scoring, product }, me] = await Promise.all([loadPainLibrary(), getAppUser()]);
  const ed = me?.role === "owner" ? await editorData : null;
  const editor = (id: number | null) => ed
    ? <PainEditor pain={id === null ? null : ed.forms.find((p) => p.id === id) ?? null} sources={ed.sources} proofs={ed.proofs} product={product} />
    : null;
  const stack = (names: string[]) => [...new Set(names)].map((name) => ({ name, domain: domains.get(name) }));
  return (
    <>
      <PageHeader title="Pain library">{editor(null)}</PageHeader>
      <div className="space-y-2 px-6 pb-12">
        {pains.map((p) => (
          <details key={p.painId} className={cn("group rounded-xl bg-surface-3 shadow-2", !p.active && "opacity-60")}>
            <summary className="flex h-14 cursor-pointer list-none items-center gap-3 px-5 [&::-webkit-details-marker]:hidden">
              <NextIcon className="size-4 shrink-0 text-faint transition-transform duration-(--fast) group-open:rotate-90" />
              <h2 className="truncate font-[550]">{p.name}</h2>
              <Severity value={p.severity} />
              {p.active ? null : <Badge variant="grey">Turned off</Badge>}
              {ed?.waiting.has(p.painId) ? (
                <Badge variant="amber" title={`Edited in the app by ${ed.waiting.get(p.painId)}. Claude Code adds it to the YAML at the start of its next session.`}>
                  Waiting for Claude Code
                </Badge>
              ) : null}
              <span className="ml-auto max-sm:hidden"><CompanyStack companies={stack(p.signals.flatMap((s) => s.companies))} max={8} /></span>
            </summary>
            <div className="space-y-3 px-5 pb-5 md:pl-12">
              <div className="flex items-start gap-4">
                <p className="max-w-[72ch] leading-[1.375rem]">{p.definition}</p>
                <span className="ml-auto shrink-0">{editor(p.painId)}</span>
              </div>
              <p className="max-w-[72ch] leading-[1.375rem] text-muted-foreground"><span className="font-[550] text-foreground">How {product} fixes it: </span>{p.mechanism}</p>
              <div className="-mx-3 pt-1">
                <Table className="table-fixed">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent"><TableHead className="w-[46%]">Signal</TableHead><TableHead className="w-32">Source</TableHead><TableHead className="w-20">Weight</TableHead><TableHead>Found at</TableHead></TableRow>
                  </TableHeader>
                  <TableBody>
                    {p.signals.map((s) => (
                      <TableRow key={s.signalId} className={s.active ? undefined : "opacity-60"}>
                        <TableCell className="whitespace-normal">
                          {s.signal}{s.requires.length ? <span className="block text-xs text-muted-foreground">Needs {s.requires.join(", ")}</span> : null}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">{s.source}</TableCell>
                        <TableCell><Badge variant={s.weight === "strong" ? "violet" : "grey"} title={`${s.points} ${s.points === 1 ? "point" : "points"}`}>{s.weight === "strong" ? "Strong" : "Weak"}</Badge></TableCell>
                        <TableCell><CompanyStack companies={stack(s.companies)} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          </details>
        ))}
        {/* the rules behind every score: fixed settings, so they sit under the list rather than reading as numbers to watch */}
        <p className="px-1 pt-2 text-xs text-muted-foreground">
          Strong signal {scoring.strong} pts · Weak signal {scoring.weak} pt{scoring.weak === 1 ? "" : "s"} · Tier A from {scoring.tier_a_min} pts · Tier B from {scoring.tier_b_min} pts
        </p>
      </div>
    </>
  );
}
