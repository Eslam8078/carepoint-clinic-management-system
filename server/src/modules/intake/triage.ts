export interface TriageAnswer { question: string; answers: string[] }
export interface RedFlag { question: string; answer: string }

/** Rule-based red flags: any chosen option the clinic marked as serious. No AI service involved. */
export function detectRedFlags(questions: { text: string; redFlagOptions?: string[] }[], answers: TriageAnswer[]): RedFlag[] {
  const flagged = new Map(questions.map((q) => [q.text, new Set(q.redFlagOptions ?? [])]));
  const flags: RedFlag[] = [];
  for (const a of answers) {
    const set = flagged.get(a.question);
    if (!set) continue;
    for (const answer of a.answers) if (set.has(answer)) flags.push({ question: a.question, answer });
  }
  return flags;
}

/** Short, deterministic summary for the doctor: reason, red flags first, then each answer in one line. */
export function buildSummary(reason: string | undefined, answers: TriageAnswer[], flags: RedFlag[]): string {
  const parts: string[] = [];
  if (flags.length) parts.push(`RED FLAG: ${flags.map((f) => f.answer).join('; ')}.`);
  if (reason?.trim()) parts.push(`Reason: ${reason.trim().replace(/[.?!]+$/, '')}.`);
  const lines = answers.map((a) => `${a.question.replace(/\?+$/, '')}: ${a.answers.map((x) => x.replace(/[.?!]+$/, '')).join(', ')}`);
  if (lines.length) parts.push(lines.join('. ') + '.');
  return parts.join(' ').slice(0, 1500);
}
