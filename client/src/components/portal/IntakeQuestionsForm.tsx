import { useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { tr } from '../../lib/i18n';

export type IntakeQuestion = { _id: string; text: string; options: string[]; allowMultiple: boolean; required: boolean };

/** Shown to the patient after they pick a time, before the booking is confirmed. */
export default function IntakeQuestionsForm({ doctorName, questions, busy, onSubmit, onCancel }: {
  doctorName: string; questions: IntakeQuestion[]; busy: boolean;
  onSubmit: (answers: { questionId: string; answers: string[] }[]) => void; onCancel: () => void;
}) {
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const missing = questions.filter(q => q.required && !(picked[q._id]?.length));
  const toggle = (q: IntakeQuestion, option: string) => setPicked(prev => {
    const current = prev[q._id] ?? [];
    if (!q.allowMultiple) return { ...prev, [q._id]: current[0] === option ? [] : [option] };
    return { ...prev, [q._id]: current.includes(option) ? current.filter(o => o !== option) : [...current, option] };
  });
  return <section className="panel form-panel intake-panel">
    <div className="panel-heading"><div><h2><ClipboardList size={18}/> {tr('A few quick questions')}</h2><p>{doctorName} · {tr('Your answers help the doctor prepare for your visit.')}</p></div></div>
    <form className="intake-form" onSubmit={e => { e.preventDefault(); if (missing.length) return; onSubmit(questions.filter(q => picked[q._id]?.length).map(q => ({ questionId: q._id, answers: picked[q._id] }))); }}>
      {questions.map(q => <fieldset key={q._id} className="intake-question">
        <legend>{q.text}{q.required && <span className="required-mark"> *</span>}</legend>
        <small>{q.allowMultiple ? tr('Choose all that apply') : tr('Choose one')}</small>
        <div className="intake-options">{q.options.map(option => {
          const checked = !!picked[q._id]?.includes(option);
          return <label key={option} className={`intake-option ${checked ? 'selected' : ''}`}><input type={q.allowMultiple ? 'checkbox' : 'radio'} name={q._id} checked={checked} onChange={() => toggle(q, option)} onClick={() => { if (!q.allowMultiple && checked) toggle(q, option); }}/> {option}</label>;
        })}</div>
      </fieldset>)}
      <div className="form-actions">
        <button type="button" className="secondary-btn" onClick={onCancel} disabled={busy}>{tr('Cancel')}</button>
        <button className="primary-btn" disabled={busy || missing.length > 0}>{busy ? tr('Loading…') : tr('Confirm booking')}</button>
      </div>
      {missing.length > 0 && <p className="muted">{tr('Please answer the required questions (*).')}</p>}
    </form>
  </section>;
}
