import { notFound } from "next/navigation";
import { CompanyLogo } from "@/components/company-logo";
import { KnowledgeHead, KnowledgeNav, NeverContact, ProofList, Questions, Sections, SkillList, VoiceView } from "@/components/knowledge";
import { PageHeader } from "@/components/page-header";
import { loadKnowledge, loadMessaging, loadPlayCounts } from "@/lib/data";
import { campaignSections, knowledgeEntry, learningSections, messagingSections, personaLeads, playSections, ruleSections } from "@/lib/knowledge";
import { loadClientConfig } from "@/lib/rules";
import { loadSkills } from "@/lib/skills";
import { shortDate } from "@/lib/utils";

// What Claude holds about the client, for the team to read. It never edits: to change a page, tell Claude Code.
export default async function KnowledgePage({ params }: { params: Promise<{ page: string }> }) {
  const { page: slug } = await params;
  const entry = knowledgeEntry(slug);
  if (!entry) notFound();
  const [k, client, skills, messaging, play] = await Promise.all([
    loadKnowledge(), loadClientConfig(), loadSkills(), slug === "messaging" ? loadMessaging() : null, slug === "gtm-play" ? loadPlayCounts() : null,
  ]);
  const written = k.pages.find((p) => p.slug === slug);
  const sections = written?.body.sections ?? [];
  const questions = written?.body.questions ?? [];
  const domain = k.pages.find((p) => p.slug === "company")?.body.domain;

  const content = () => {
    switch (slug) {
      case "offers": return <Sections sections={[...sections, ...campaignSections(k.campaigns)]} />;
      case "personas": return <Sections sections={sections} leads={personaLeads(k.pains)} />;
      case "never-contact": return <NeverContact rows={k.exclusions} />;
      case "voice": return <VoiceView rules={client.voice} />;
      case "rules": return <Sections sections={ruleSections(client.clientRules)} />;
      case "learnings": return <Sections sections={learningSections(k.learnings)} />;
      case "skills": return <SkillList skills={skills} />;
      case "messaging": return messaging && <Sections sections={messagingSections({ ...messaging, campaigns: k.campaigns, proofs: k.proofs })} />;
      case "gtm-play": return play && <Sections sections={playSections(k.campaigns, play)} />;
      case "proof": {
        const domains = new Map(k.exclusions.map((e) => [e.company.toLowerCase(), e.domain]));
        const product = k.proofs.find((p) => p.kind === "product")?.customer;
        if (product && domain) domains.set(product.toLowerCase(), domain);
        const campaigns = k.campaigns.map((c) => ({
          name: c.name || c.campaign_id, approved: (c.config as { approved_proofs?: string[] } | null)?.approved_proofs ?? [],
        }));
        return <ProofList proofs={k.proofs} domains={domains} campaigns={campaigns} painNames={new Map(k.pains.map((p) => [p.pain_id, p.name]))} />;
      }
      default: return sections.length
        ? <Sections sections={sections} />
        : <p className="border-t border-hairline px-6 py-5 text-muted-foreground">Nothing written yet. Ask Claude Code to add this page to knowledge.yaml.</p>;
    }
  };

  return (
    <>
      <PageHeader title="Knowledge" />
      <div className="flex items-start gap-6 px-6 pb-12 max-md:flex-col max-md:items-stretch max-md:gap-3">
        <KnowledgeNav current={slug} drafts={new Set(k.pages.filter((p) => p.status === "draft").map((p) => p.slug))}
                      counts={{ proof: k.proofs.length, "never-contact": k.exclusions.length, learnings: k.learnings.length, pains: k.pains.length, skills: skills.length }} />
        <article className="min-w-0 flex-1 rounded-xl bg-surface-3 shadow-2 md:max-w-[53.75rem]">
          <KnowledgeHead title={entry.title} questions={questions.length} draft={written?.status === "draft"}
                         logo={slug === "company" && domain ? <CompanyLogo name={client.product} domain={domain} /> : undefined}
                         updated={written && written.status !== "live" ? shortDate(written.updatedAt) : undefined} />
          {content()}
          <Questions questions={questions} />
        </article>
      </div>
    </>
  );
}
