import { Doctor } from '../doctors/doctor.model.js';
import { IntakeQuestion } from './intake.model.js';
import { buildSummary, detectRedFlags } from './triage.js';
import { HttpError } from '../../utils/httpError.js';

/** Active questions for every specialty the doctor practises, in display order. */
export async function questionsForDoctor(clinicId: string, doctorId: unknown) {
  const doctor = await Doctor.findById(doctorId).select('specialtyIds').lean();
  if (!doctor) return [];
  return IntakeQuestion.find({ clinicId, specialtyId: { $in: doctor.specialtyIds }, isActive: true }).sort({ order: 1, createdAt: 1 }).lean();
}

export interface StoredAnswer { questionId: unknown; question: string; answers: string[] }

/**
 * Checks the patient's answers against the doctor's current questions and returns the
 * snapshot saved on the appointment (question text is copied so later edits never change a past visit).
 */
export async function validateAnswers(clinicId: string, doctorId: unknown, submitted: { questionId: string; answers: string[] }[] = [], reason?: string) {
  const questions = await questionsForDoctor(clinicId, doctorId);
  const byId = new Map(questions.map((q) => [String(q._id), q]));
  const seen = new Set<string>();
  const result: StoredAnswer[] = [];
  for (const item of submitted) {
    const q = byId.get(item.questionId);
    if (!q) throw new HttpError(400, 'An answer refers to a question that does not belong to this doctor');
    if (seen.has(item.questionId)) throw new HttpError(400, 'A question was answered more than once');
    seen.add(item.questionId);
    if (q.type === 'text') {
      const written = item.answers.join(' ').replace(/\s+/g, ' ').trim();
      if (!written) throw new HttpError(400, `Please answer: ${q.text}`);
      if (written.length > 500) throw new HttpError(400, `That answer is too long for: ${q.text}`);
      result.push({ questionId: q._id, question: q.text, answers: [written] });
      continue;
    }
    const answers = [...new Set(item.answers)];
    if (!q.allowMultiple && answers.length > 1) throw new HttpError(400, `Choose only one answer for: ${q.text}`);
    if (answers.some((a) => !q.options.includes(a))) throw new HttpError(400, `Invalid answer for: ${q.text}`);
    result.push({ questionId: q._id, question: q.text, answers });
  }
  const missing = questions.find((q) => q.required && !seen.has(String(q._id)));
  if (missing) throw new HttpError(400, `Please answer: ${missing.text}`);
  // keep the clinic's display order
  const ordered = questions.filter((q) => seen.has(String(q._id))).map((q) => result.find((r) => String(r.questionId) === String(q._id))!);
  const redFlags = detectRedFlags(questions, ordered);
  return { answers: ordered as StoredAnswer[], redFlags, summary: ordered.length || reason ? buildSummary(reason, ordered, redFlags) : undefined };
}
