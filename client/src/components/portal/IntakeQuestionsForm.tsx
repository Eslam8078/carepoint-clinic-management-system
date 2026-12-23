import { useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { tr, trValue } from '../../lib/i18n';

export type IntakeQuestion = {
  _id: string;
  text: string;
  textAr?: string;
  type?: 'single' | 'multi' | 'text';
  options: string[];
  optionsAr?: string[];
  allowMultiple: boolean;
  required: boolean;
};

const kindOf = (q: IntakeQuestion) => q.type ?? (q.allowMultiple ? 'multi' : 'single');

/** Shown to the patient after they pick a time, before the booking is confirmed. */
export default function IntakeQuestionsForm({ doctorName, questions, busy, onSubmit, onCancel }: {
  doctorName: string; questions: IntakeQuestion[]; busy: boolean;
  onSubmit: (answers: { questionId: string; answers: string[] }[]) => void; onCancel: () => void;
}) {
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [attempted, setAttempted] = useState(false);
  const answered = (q: IntakeQuestion) => (picked[q._id]?.[0] ?? '').trim().length > 0;
  const missing = questions.filter(q => q.required && !answered(q));
  const toggle = (q: IntakeQuestion, option: string) => setPicked(prev => {
    const current = prev[q._id] ?? [];
    if (kindOf(q) !== 'multi') return { ...prev, [q._id]: current[0] === option ? [] : [option] };
    return { ...prev, [q._id]: current.includes(option) ? current.filter(o => o !== option) : [...current, option] };
  });
  return <section className="panel form-panel intake-panel">
    <div className="panel-heading"><div><h2><ClipboardList size={18}/> {tr('A few quick questions')}</h2><p>{doctorName} · {tr('Your answers help the doctor prepare for your visit.')}</p></div></div>
    <form className="intake-form" onSubmit={e => {
      e.preventDefault();
      if (missing.length) {
        // A dead grey button leaves the patient guessing. Say which answer is missing and take them to it.
        setAttempted(true);
        const target = e.currentTarget.querySelector('.intake-question.is-missing');
        target?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        return;
      }
      onSubmit(questions.filter(answered).map(q => ({ questionId: q._id, answers: picked[q._id].map(a => a.trim()) })));
    }}>
      {questions.map((q, index) => {
        const kind = kindOf(q);
        const unanswered = attempted && q.required && !answered(q);
        return <fieldset key={q._id} className={`intake-question ${unanswered ? 'is-missing' : ''}`}>
          <legend><span className="intake-index">{index + 1}</span><span dir="auto">{trValue(q.text, q.textAr)}</span>{q.required && <span className="required-mark"> *</span>}{unanswered && <span className="missing-mark">{tr('Answer needed')}</span>}</legend>
          <small>{kind === 'text' ? tr('Write your answer') : kind === 'multi' ? tr('Choose all that apply') : tr('Choose one')}</small>
          {kind === 'text'
            ? <textarea className="intake-text" rows={3} maxLength={500} value={picked[q._id]?.[0] ?? ''} onChange={e => setPicked(prev => ({ ...prev, [q._id]: [e.target.value] }))} placeholder={tr('Type your answer…')}/>
            : <div className="intake-options">{q.options.map((option, optionIndex) => {
                const checked = !!picked[q._id]?.includes(option);
                // The answer is stored as the canonical option, so a past visit reads the same in both languages.
                return <label key={option} className={`intake-option ${checked ? 'selected' : ''}`}><input type={kind === 'multi' ? 'checkbox' : 'radio'} name={q._id} checked={checked} onChange={() => toggle(q, option)} onClick={() => { if (kind !== 'multi' && checked) toggle(q, option); }}/> {trValue(option, q.optionsAr?.[optionIndex])}</label>;
              })}</div>}
        </fieldset>;
      })}
      <div className="form-actions">
        <button type="button" className="secondary-btn" onClick={onCancel} disabled={busy}>{tr('Cancel')}</button>
        <button className="primary-btn" disabled={busy}>{busy ? tr('Loading…') : tr('Confirm booking')}</button>
      </div>
      {attempted && missing.length > 0 && <p className="form-error">{missing.map(q => `${questions.indexOf(q) + 1}`).join('، ')} · {tr('Answer the questions marked “Answer needed”, then confirm again.')}</p>}
    </form>
  </section>;
}
