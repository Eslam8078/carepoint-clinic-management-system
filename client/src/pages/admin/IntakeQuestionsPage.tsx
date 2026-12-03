import { tr } from '../../lib/i18n';
import { useEffect, useState, type FormEvent } from 'react';
import { Activity, Check } from 'lucide-react';
import { api } from '../../api';
import type { SpecialtyRow } from '../../types';

type Row = { _id: string; text: string; options: string[]; redFlagOptions?: string[]; allowMultiple: boolean; required: boolean; isActive: boolean; specialtyId?: { _id: string; name: string } };

export default function IntakeQuestionsPage() {
  const [items, setItems] = useState<Row[]>([]);
  const [specialties, setSpecialties] = useState<SpecialtyRow[]>([]);
  const [specialtyId, setSpecialtyId] = useState('');
  const [text, setText] = useState('');
  const [optionsText, setOptionsText] = useState('');
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [redFlagOptions, setRedFlagOptions] = useState<string[]>([]);
  const [required, setRequired] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const load = () => Promise.all([api<Row[]>('/intake/admin/questions'), api<SpecialtyRow[]>('/admin/manage/specialties')])
    .then(([q, s]) => { setItems(q); setSpecialties(s); setSpecialtyId(cur => cur || s[0]?._id || ''); })
    .catch(e => setError(e instanceof Error ? e.message : tr('Unable to load intake questions')));
  useEffect(() => { void load(); }, []);
  async function create(e: FormEvent) {
    e.preventDefault(); setBusy('create'); setError(''); setNotice('');
    const options = optionsText.split('\n').map(o => o.trim()).filter(Boolean);
    try {
      await api('/intake/admin/questions', { method: 'POST', body: JSON.stringify({ specialtyId, text, options, redFlagOptions: redFlagOptions.filter(o => options.includes(o)), allowMultiple, required, order: items.length + 1 }) });
      setText(''); setOptionsText(''); setAllowMultiple(false); setRequired(false); setRedFlagOptions([]); setNotice(tr('Question added.')); await load();
    } catch (err) { setError(err instanceof Error ? err.message : tr('Unable to save the question')); } finally { setBusy(''); }
  }
  async function toggle(item: Row) {
    setBusy(item._id); setError(''); setNotice('');
    try { await api(`/intake/admin/questions/${item._id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !item.isActive }) }); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : tr('Unable to save the question')); } finally { setBusy(''); }
  }
  async function toggleRedFlag(item: Row, option: string) {
    const current = item.redFlagOptions ?? [];
    const next = current.includes(option) ? current.filter(o => o !== option) : [...current, option];
    setBusy(item._id); setError(''); setNotice('');
    try { await api(`/intake/admin/questions/${item._id}`, { method: 'PATCH', body: JSON.stringify({ redFlagOptions: next }) }); setNotice(tr('Red-flag options saved.')); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : tr('Unable to save the question')); } finally { setBusy(''); }
  }
  async function remove(item: Row) {
    setBusy(item._id); setError(''); setNotice('');
    try { await api(`/intake/admin/questions/${item._id}`, { method: 'DELETE' }); setNotice(tr('Question deleted.')); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : tr('Unable to save the question')); } finally { setBusy(''); }
  }
  return <div className="page simple-page"><div className="page-heading"><div><div className="eyebrow">{tr('CLINIC CONFIGURATION')}</div><h1>{tr('Intake questions')}</h1><p>{tr('Multiple-choice questions patients answer when booking. The doctor sees the answers in the visit.')}</p></div><button className="secondary-btn" onClick={() => void load()}><Activity size={16}/> {tr('Refresh')}</button></div>
    {error && <div className="notice"><Activity size={17}/><span>{error}</span></div>}{notice && <div className="notice success-notice"><Check size={17}/><span>{notice}</span></div>}
    <section className="panel form-panel"><div className="panel-heading"><div><h2>{tr('Add a question')}</h2><p>{tr('Put each answer option on its own line (2 to 10 options).')}</p></div></div>
      <form className="admin-form" onSubmit={create}>
        <label>{tr('Specialty')}<select value={specialtyId} onChange={e => setSpecialtyId(e.target.value)} required>{specialties.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}</select></label>
        <label>{tr('Question')}<input value={text} onChange={e => setText(e.target.value)} minLength={3} maxLength={300} required/></label>
        <label className="form-wide">{tr('Answer options')}<textarea rows={4} value={optionsText} onChange={e => setOptionsText(e.target.value)} required/></label>
        <label className="check-field"><input type="checkbox" checked={allowMultiple} onChange={e => setAllowMultiple(e.target.checked)}/> {tr('Allow several answers')}</label>
        <label className="check-field"><input type="checkbox" checked={required} onChange={e => setRequired(e.target.checked)}/> {tr('Required')}</label>
        {optionsText.split('\n').map(o => o.trim()).filter(Boolean).length > 0 && <div className="form-wide"><p className="field-hint">{tr('Mark any answer that should alert the doctor (a red flag).')}</p><div className="option-check-list">{optionsText.split('\n').map(o => o.trim()).filter(Boolean).map(option => <label className="check-field" key={option}><input type="checkbox" checked={redFlagOptions.includes(option)} onChange={e => setRedFlagOptions(current => e.target.checked ? [...current, option] : current.filter(item => item !== option))}/> {option}</label>)}</div></div>}
        <div className="form-wide form-actions"><button className="primary-btn" disabled={busy === 'create' || !specialtyId}>{busy === 'create' ? tr('Saving…') : tr('Add question')}</button></div>
      </form></section>
    <section className="panel table-panel"><div className="panel-heading"><div><h2>{tr('Question bank')}</h2><p>{items.length} {tr('records')}</p></div></div><div className="table-overflow"><table><thead><tr><th>{tr('Specialty')}</th><th>{tr('Question')}</th><th>{tr('Answer options')}</th><th>{tr('Status')}</th><th>{tr('Action')}</th></tr></thead><tbody>
      {items.map(item => <tr key={item._id}><td>{item.specialtyId?.name ?? '—'}</td><td><strong>{item.text}</strong><br/><small>{item.allowMultiple ? tr('Several answers') : tr('Single answer')}{item.required ? ` · ${tr('Required')}` : ''}</small></td><td><div className="option-chip-row">{item.options.map(option => { const flagged = item.redFlagOptions?.includes(option) ?? false; return <button type="button" key={option} className={flagged ? 'option-chip option-red option-chip-btn' : 'option-chip option-chip-btn'} disabled={busy === item._id} title={tr('Click to mark this answer as a red flag')} aria-pressed={flagged} onClick={() => void toggleRedFlag(item, option)}>{option}</button>; })}</div><small className="field-hint">{tr('Click an answer to mark it as a red flag for the doctor.')}</small></td><td><span className={`status ${item.isActive ? 'status-confirmed' : 'status-cancelled'}`}><i/>{item.isActive ? tr('Active') : tr('Inactive')}</span></td><td><button className="text-link" disabled={busy === item._id} onClick={() => void toggle(item)}>{item.isActive ? tr('Deactivate') : tr('Activate')}</button><button className="text-link danger-link" disabled={busy === item._id} onClick={() => void remove(item)}>{tr('Delete')}</button></td></tr>)}
      {!items.length && <tr><td colSpan={5} className="empty-state">{tr('No intake questions yet.')}</td></tr>}</tbody></table></div></section>
  </div>;
}
