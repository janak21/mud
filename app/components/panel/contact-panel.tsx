import Link from "next/link";
import { CompanyLogo } from "@/components/company-logo";
import { CompaniesIcon, EmailIcon, JobIcon, LinkedInIcon, OpenLinkIcon, PainsIcon, PersonaIcon } from "@/components/icons";
import { DraftCard } from "@/components/panel/draft-card";
import { RemoveContactForm } from "@/components/panel/forms";
import { PanelSheet } from "@/components/panel/panel-sheet";
import { Avatar, CopyButton, EditableChoice, EditableText, FieldRow, shortUrl } from "@/components/panel/profile";
import { PanelTabs } from "@/components/panel/panel-tabs";
import { Disclosure, Empty, EvidenceList, Reasoning } from "@/components/panel/sections";
import { EmailCheck, PersonaBadge, TierBadge } from "@/components/status";
import type { QaContext } from "@/lib/draft-qa";
import { PERSONAS } from "@/lib/personas";
import { personaLabel, safeUrl, type ContactPanel } from "@/lib/panel";

// A person first, like a CRM record: who they are and how to reach them (each fact edits in place, with the table's
// rules), then their emails, which are what gets reviewed.
export function ContactPanelView({ panel, qa, campaign, isOwner }: { panel: ContactPanel; qa: QaContext; campaign: string; isOwner: boolean }) {
  const c = panel.company;
  const linkedin = safeUrl(panel.linkedin);
  const edit = (field: string) => ({ contactId: panel.contactId, field });
  return (
    <PanelSheet title={panel.name} description={`${panel.title ?? "No title"} at ${c.name}`} avatar={<Avatar name={panel.name} />}
                meta={<EmailCheck value={panel.emailStatus} />}>
      <PanelTabs tabs={[
        { id: "overview", label: "Overview", content: <>
      <div className="-mt-1" key={panel.contactId}>{/* a new contact (J/K) starts its fields fresh */}
        <FieldRow icon={<JobIcon />} label="Job title">
          <EditableText edit={edit("title")} value={panel.title} placeholder="Add a job title" maxLength={200} />
        </FieldRow>
        <FieldRow icon={<EmailIcon />} label="Email">
          <div className="flex min-w-0 items-center gap-1">
            <EditableText edit={edit("email")} value={panel.email} placeholder="Add an email" maxLength={320} />
            {panel.email ? <CopyButton value={panel.email} label="Copy the email address" /> : null}
          </div>
        </FieldRow>
        <FieldRow icon={<LinkedInIcon />} label="LinkedIn">
          <div className="flex min-w-0 items-center gap-1">
            <EditableText edit={edit("linkedin")} value={panel.linkedin} placeholder="Add a LinkedIn link" maxLength={300}
                          display={panel.linkedin ? <span className="truncate">{shortUrl(panel.linkedin)}</span> : undefined} />
            {linkedin ? (
              <a href={linkedin} target="_blank" rel="noreferrer noopener" aria-label="Open the LinkedIn profile" title="Open the LinkedIn profile"
                 className="grid size-7 shrink-0 place-items-center rounded-md text-faint transition-colors duration-(--fast) hover:bg-hover hover:text-foreground">
                <OpenLinkIcon className="size-3.5" />
              </a>
            ) : null}
          </div>
        </FieldRow>
        <FieldRow icon={<PersonaIcon />} label="Persona">
          <EditableChoice edit={edit("persona")} value={panel.persona} placeholder="Set a persona"
                          options={[["", "None"], ...PERSONAS.map((p) => [p, personaLabel(p)] as [string, string])]}
                          render={(v) => <PersonaBadge value={v} />} />
        </FieldRow>
        <FieldRow icon={<CompaniesIcon />} label="Company">
          <Link href={`/c/${campaign}/companies?panel=${c.companyId}`} title={`Open ${c.name}`}
                className="-ml-2 inline-flex h-8 max-w-full items-center gap-2 rounded-lg px-2 transition-colors duration-(--fast) hover:bg-hover">
            <CompanyLogo name={c.name} domain={c.domain} /><span className="truncate">{c.name}</span>
            <TierBadge tier={c.tier} className="size-4 text-[0.625rem]" /><OpenLinkIcon className="size-3 shrink-0 text-faint" />
          </Link>
        </FieldRow>
        {c.pain ? (
          <FieldRow icon={<PainsIcon />} label="Pain"><span className="block py-1.5">{c.pain}</span></FieldRow>
        ) : null}
      </div>
      <div className="border-t border-hairline pt-4">
        <div><Disclosure label="Remove"><RemoveContactForm campaign={campaign} contactId={panel.contactId} /></Disclosure></div>
      </div>
        </> },
        { id: "emails", label: "Emails", count: panel.drafts.length, content: panel.drafts.length ? (
          <div className="space-y-3">
            {panel.drafts.map((d) => <DraftCard key={d.draftId} draft={d} qa={qa} campaign={campaign} isOwner={isOwner}
              {...(d.channel === "email" && d.step <= 3 ? { companyId: panel.company.companyId,
                promptNote: `A run writes ${panel.company.name}'s email, and this contact's copy follows it unless it was edited here.` } : {})} />)}
          </div>
        ) : <Empty>No emails yet.</Empty> },
        { id: "evidence", label: "Evidence", count: c.evidence.length, content: <>
          <Reasoning rationale={c.rationale} unmatched={c.unmatchedNotes} />
          <EvidenceList items={c.evidence} />
        </> },
      ]} />
    </PanelSheet>
  );
}
