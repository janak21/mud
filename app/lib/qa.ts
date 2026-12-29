// TypeScript copy of qa_check / blocking in scripts/engine.py. tests/qa_cases.json is the contract both must pass.
export type VoiceRules = {
  banned_characters: string[];
  banned_words: string[];
  banned_phrases: string[];
  banned_customers: string[];
  banned_patterns: { pattern: string; reason: string }[];
  structure: { email_1_openers: string[]; max_questions_per_email: number; linkedin_keep_case?: string[] };
  default_word_caps: Record<string, number>;
};

export const QA_BLOCKING = ["banned customer", "proof line not used word for word", "proof not approved for this campaign", "unknown proof_id"];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Python's \b is Unicode-aware (a letter like "é" is part of a word); JavaScript's \b only knows ASCII.
const wholeWord = (w: string) => new RegExp(`(?<![\\p{L}\\p{N}_])${esc(w)}(?![\\p{L}\\p{N}_])`, "u");
// Python's str.splitlines() line ends.
const LINE_END = /\r\n|[\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029]/;

// Python's repr() of a str, as the engine writes it into error text
export function pyRepr(s: string): string {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = s.replace(/\\/g, "\\\\");
  if (q === "'") out = out.replace(/'/g, "\\'");
  out = out.replace(/[\t\n\r]/g, (c) => (c === "\t" ? "\\t" : c === "\n" ? "\\n" : "\\r"))
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, (c) => "\\x" + c.charCodeAt(0).toString(16).padStart(2, "0"))
    .replace(/[\u2028\u2029]/g, (c) => "\\u" + c.charCodeAt(0).toString(16));
  return q + out + q;
}

export function qaCheck(
  body: string, step: number, channel: "email" | "linkedin_dm", wordCap: number | null, rules: VoiceRules,
  proofLine: string | null = null, proofOk = true, subject: string | null = null,
): { errors: string[]; words: number } {
  const errors: string[] = [];
  const text = body + (subject ? "\n" + subject : "");
  const low = text.toLowerCase();
  for (const ch of rules.banned_characters) if (text.includes(ch)) errors.push(`banned character ${pyRepr(ch)}`);
  for (const w of rules.banned_words) if (wholeWord(w).test(low)) errors.push(`banned word '${w}'`);
  for (const p of rules.banned_phrases) if (low.includes(p.toLowerCase())) errors.push(`banned phrase '${p}'`);
  for (const c of rules.banned_customers) if (wholeWord(c.toLowerCase()).test(low)) errors.push(`banned customer '${c}'`);
  for (const bp of rules.banned_patterns) if (new RegExp(bp.pattern).test(text)) errors.push(bp.reason);
  const lines = body.split(LINE_END).filter((l) => l.trim());
  // A sentence end is . or ? then a space then a new word. "Zeta.ai launches" has no space after the dot.
  const nextWord = channel === "linkedin_dm" ? /[.?]\s+[a-z]/ : /[.?]\s+[A-Z]/;
  for (const line of lines) {
    if (nextWord.test(line)) errors.push(`more than one sentence on a line: ${pyRepr(Array.from(line).slice(0, 60).join(""))}`);
  }
  const first = lines[0] ?? "";
  if (/^(hi|hey|hello|dear)\b/.test(first.toLowerCase())) errors.push("greeting line");
  if (step === 1 && channel === "email" && !rules.structure.email_1_openers.some((o) => first.startsWith(o))) {
    errors.push("email 1 must open with 'I saw' or 'I noticed'");
  }
  // A name the client keeps cased even in an all-lowercase DM, from its voice rules.
  const cased = (rules.structure.linkedin_keep_case ?? []).reduce((text, name) => text.replaceAll(name, name.toLowerCase()), body);
  if (channel === "linkedin_dm" && cased !== body.toLowerCase()) errors.push("LinkedIn DM must be lowercase");
  const q = (body.match(/\?/g) ?? []).length;
  if (q > rules.structure.max_questions_per_email) errors.push(`${q} questions, max ${rules.structure.max_questions_per_email}`);
  const words = (body.match(/\S+/g) ?? []).length;
  if (wordCap && words > wordCap) errors.push(`${words} words, cap ${wordCap}`);
  // Word for word, but a line break may separate the proof's sentences (one sentence per line).
  if (proofLine !== null && !body.replace(/\s+/g, " ").includes(proofLine.replace(/\s+/g, " "))) errors.push("proof line not used word for word");
  if (!proofOk) errors.push("proof not approved for this campaign");
  return { errors, words };
}

export function blocking(errors: string[]): string[] {
  return errors.filter((e) => QA_BLOCKING.some((b) => e.startsWith(b)));
}
