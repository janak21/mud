import Link from "next/link";
import { CompanyLogo } from "@/components/company-logo";
import { NextIcon, OpenLinkIcon } from "@/components/icons";
import { DraftCard } from "@/components/panel/draft-card";
import { ExcludeCompanyForm } from "@/components/panel/forms";
import { PanelSheet } from "@/components/panel/panel-sheet";
import { PanelTabs } from "@/components/panel/panel-tabs";
import { Disclosure, Empty, EvidenceList, Reasoning, Summary } from "@/components/panel/sections";
import { FitMeter, PersonaBadge, StatusBadge } from "@/components/status";
import type { QaContext } from "@/lib/draft-qa";
import type { CompanyPanel } from "@/lib/panel";

// Overview answers "why this company" in a glance: the pain, one sentence, and the quotes that earned the score. Everything
// else is a tab, in the order a reviewer judges a company: the proof, then the emails built on it, then who gets them.
export function CompanyPanelView({ panel, qa, campaign, isOwner }: { panel: CompanyPanel; qa: QaContext; campaign: string; isOwner: boolean }) {
  const proof = panel.evidence.filter((e) => e.counted).slice(0, 2);
  const needsLook = panel.statusDetail && panel.status !== "READY_TO_SEND";
  return (
    <PanelSheet title={panel.name} avatar={<CompanyLogo name={panel.name} domain={panel.domain} className="size-12 rounded-xl text-lg" />}
                description={<a href={`https://${panel.domain}`} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 hover:text-foreground">
                  {panel.domain}<OpenLinkIcon className="size-3" /></a>}
                meta={<>{panel.tier ? <FitMeter tier={panel.tier} points={panel.score} /> : null}
                  <StatusBadge status={panel.status} />{panel.leadPersona ? <PersonaBadge value={panel.leadPersona} /> : null}</>}>
      <PanelTabs tabs={[
        { id: "overview", label: "Overview", content: <>
          <div className="space-y-1.5">
            <h3 className="text-base font-semibold tracking-[-0.005em]">{panel.pain ?? "Not diagnosed"}</h3>
            {needsLook ? <p className="text-muted-foreground">{panel.statusDetail}</p> : null}
            <Reasoning rationale={panel.rationale} unmatched={panel.unmatchedNotes}>
              <Summary items={[
                { label: "Points", value: <span className="num">{panel.score ?? "None"}</span> },
                { label: "Timing", value: <span className="num">{panel.timing}</span> },
                ...(panel.statusDetail && !needsLook ? [{ label: "Status note", value: panel.statusDetail }] : []),
              ]} />
            </Reasoning>
          </div>
          {proof.length ? <EvidenceList items={proof} /> : null}
          {isOwner && panel.status !== "EXCLUDED" && panel.status !== "SENT" ? (
            <div className="border-t border-hairline pt-4"><Disclosure label="Exclude"><ExcludeCompanyForm campaign={campaign} companyId={panel.companyId} /></Disclosure></div>
          ) : null}
        </> },
        { id: "evidence", label: "Evidence", count: panel.evidence.length, content: <EvidenceList items={panel.evidence} /> },
        { id: "emails", label: "Emails", count: panel.drafts.length, content: panel.drafts.length ? (
          <div className="space-y-3">
            {panel.drafts.map((d) => <DraftCard key={d.draftId} draft={d} qa={qa} campaign={campaign} isOwner={isOwner}
              {...(d.channel === "email" && d.step <= 3 ? { companyId: panel.companyId, runLine: panel.runLines[d.step] } : {})}
              followers={panel.copies.filter((c) => c.step === d.step && c.channel === d.channel && !c.humanEdited).length} />)}
          </div>
        ) : <Empty>No emails yet.</Empty> },
        { id: "contacts", label: "Contacts", count: panel.contacts.length, content: panel.contacts.length ? (
          <ul className="overflow-hidden rounded-xl bg-surface-3 shadow-2">
            {panel.contacts.map((k) => (
              <li key={k.contactId} className="border-b border-hairline last:border-0">
                <Link href={`/c/${campaign}/contacts?panel=${k.contactId}`}
                      className="group flex items-center gap-3 px-4 py-2.5 transition-colors duration-(--fast) hover:bg-hover">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-active text-xs font-semibold">{k.name[0]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-[550]">{k.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{k.title ?? "No title"}</span>
                  </span>
                  <NextIcon className="size-4 text-faint transition-transform duration-(--fast) group-hover:translate-x-0.5 group-hover:text-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        ) : <Empty>No contacts yet.</Empty> },
      ]} />
    </PanelSheet>
  );
}
