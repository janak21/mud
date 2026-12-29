// QA for one Draft, with the same inputs as `engine.py qa`. No server-only code: the browser runs it live while
// someone types, and the server runs it again on save.
import { blocking, qaCheck, type VoiceRules } from "@/lib/qa";

export type ProofRow = { proof_id: string; status: string; line: string; scope: string[] | null; reply_only: boolean };
export type QaContext = { campaign: string; rules: VoiceRules; caps: Record<number, number | null>; approved: string[]; proofs: Record<string, ProofRow> };
export type DraftText = { step: number; channel: "email" | "linkedin_dm"; subject: string | null; body: string; proof_id: string | null };
export type DraftQa = { errors: string[]; words: number; blocking: string[] };

// Line breaks from a browser text box arrive as \r\n; the engine and the export use \n.
export const normalizeText = (s: string) => s.replace(/\r\n?/g, "\n").trimEnd();

// Same as proof_usable in scripts/engine.py.
export function proofUsable(p: ProofRow, campaign: string, approved: string[]): boolean {
  return !p.reply_only && (p.status === "approved" || (p.status === "per_campaign_approval" && approved.includes(p.proof_id))
    || (p.status === "scoped" && (p.scope ?? []).includes(campaign)));
}

// The campaign's cap for the step, else the channel default (cmd_qa: caps.get(step) or default_word_caps[channel]).
export const capFor = (step: number, channel: DraftText["channel"], ctx: QaContext): number | null =>
  ctx.caps[step] || ctx.rules.default_word_caps[channel] || null;

export function draftQa(d: DraftText, ctx: QaContext): DraftQa {
  const p = d.proof_id ? ctx.proofs[d.proof_id] : undefined;
  const r = qaCheck(d.body, d.step, d.channel, capFor(d.step, d.channel, ctx), ctx.rules, p ? p.line : null,
    !p || proofUsable(p, ctx.campaign, ctx.approved), d.subject);
  if (d.proof_id && !p) r.errors.push(`unknown proof_id ${d.proof_id}`);
  return { errors: r.errors, words: r.words, blocking: blocking(r.errors) };
}
