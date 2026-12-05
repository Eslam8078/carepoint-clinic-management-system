import { tr, trValue } from '../../lib/i18n';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Activity, Check, MessageSquareText } from 'lucide-react';
import { api } from '../../api';
import type { SpecialtyRow } from '../../types';
import LoadError from '../../components/LoadError';

type QuestionType = 'single' | 'multi' | 'text';
type Row = { _id: string; text: string; textAr?: string; type?: QuestionType; options: string[]; optionsAr?: string[]; redFlagOptions?: string[]; allowMultiple: boolean; required: boolean; isActive: boolean; specialtyId?: { _id: string; name: string; nameAr?: string } };

const typeOf = (row: Row): QuestionType => row.type ?? (row.allowMultiple ? 'multi' : 'single');
const typeLabel = (type: QuestionType) => type === 'text' ? tr('Written answer') : type === 'multi' ? tr('Several answers') : tr('Single answer');

export default function IntakeQuestionsPage() {
  const [items, setItems] = useState<Row[]>([]);
  const [specialties, setSpecialties] = useState<SpecialtyRow[]>([]);
  const [specialtyId, setSpecialtyId] = useState('');
  const [type, setType] = useState<QuestionType>('single');
  const [text, setText] = useState('');
  const [textAr, setTextAr] = useState('');
  const [optionsText, setOptionsText] = useState('');
  const [optionsArText, setOptionsArText] = useState('');
  const [redFlagOptions, setRedFlagOptions] = useState<string[]>([]);
  const [required, setRequired] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [filter, setFilter] = useState('');
  /** The row whose Arabic wording is being edited, with its draft values. */
  const [arEdit, setArEdit] = useState<{ id: string; text: string; options: string } | null>(null);

  const load = () => { setLoadError(''); return Promise.all([api<Row[]>('/intake/admin/questions'), api<SpecialtyRow[]>('/admin/manage/specialties')])
    .then(([q, s]) => { setItems(q); setSpecialties(s); setSpecialtyId(cur => cur || s[0]?._id || ''); })
    .catch(e => setLoadError(e instanceof Error ? e.message : tr('Unable to load intake questions'))); };
  useEffect(() => { void load(); }, []);

  const options = useMemo(() => optionsText.split('\n').map(o => o.trim()).filter(Boolean), [optionsText]);
  const optionsAr = useMemo(() => optionsArText.split('\n').map(o => o.trim()).filter(Boolean), [optionsArText]);
  const visible = filter ? items.filter(item => item.specialtyId?._id === filter) : items;
  const grouped = useMemo(() => {
    const map = new Map<string, { name: string; rows: Row[] }>();
    for (const row of visible) {
      const key = row.specialtyId?._id ?? 'none';
      const entry = map.get(key) ?? { name: trValue(row.specialtyId?.name, row.specialtyId?.nameAr) || tr('No specialty'), rows: [] };
      entry.rows.push(row);
      map.set(key, entry);
    }
    return [...map.values()];
  }, [visible]);

  async function create(e: FormEvent) {
    e.preventDefault(); setBusy('create'); setError(''); setNotice('');
    try {
      await api('/intake/admin/questions', { method: 'POST', body: JSON.stringify({
        specialtyId, text, type,
        textAr: textAr.trim() || undefined,
        optionsAr: type === 'text' || !optionsAr.length ? undefined : optionsAr,
        options: type === 'text' ? undefined : options,
        redFlagOptions: type === 'text' ? undefined : redFlagOptions.filter(o => options.includes(o)),
        allowMultiple: type === 'multi', required, order: items.length + 1,
      }) });
      setText(''); setTextAr(''); setOptionsText(''); setOptionsArText(''); setRedFlagOptions([]); setRequired(false); setType('single');
      setNotice(tr('Question added.')); await load();
    } catch (err) { setError(err instanceof Error ? err.message : tr('Unable to save the question')); } finally { setBusy(''); }
  }
  async function saveArabic(item: Row) {
    if (!arEdit) return;
    setBusy(item._id); setError(''); setNotice('');
    try {
      const lines = arEdit.options.split('\n').map((o) => o.trim()).filter(Boolean);
      await api(`/intake/admin/questions/${item._id}`, { method: 'PATCH', body: JSON.stringify({
        textAr: arEdit.text.trim(),
        optionsAr: typeOf(item) === 'text' ? undefined : lines,
      }) });
      setArEdit(null); setNotice(tr('Arabic wording saved.')); await load();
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

  return <div className="page simple-page">
    <div className="page-heading"><div><div className="eyebrow">{tr('CLINIC CONFIGURATION')}</div><h1>{tr('Pre-visit questions')}</h1><p>{tr('The questions a patient answers when booking. Each question belongs to a specialty, so it appears for every doctor who practises it.')}</p></div><button className="secondary-btn" onClick={() => void load()}><Activity size={16}/> {tr('Refresh')}</button></div>
    {loadError && <LoadError message={loadError} onRetry={() => void load()}/>}
    {error && <div className="notice error-notice" role="alert"><Activity size={17}/><span>{error}</span></div>}
    {notice && <div className="notice success-notice"><Check size={17}/><span>{notice}</span></div>}

    <section className="panel form-panel"><div className="panel-heading"><div><h2>{tr('Add a question')}</h2><p>{tr('Pick how the patient answers, then write the question.')}</p></div></div>
      <form className="admin-form" onSubmit={create}>
        <label>{tr('Specialty')}<select value={specialtyId} onChange={e => setSpecialtyId(e.target.value)} required>{specialties.map(s => <option key={s._id} value={s._id}>{trValue(s.name, s.nameAr)}</option>)}</select></label>
        <label>{tr('Question type')}<select value={type} onChange={e => { const next = e.target.value as QuestionType; setType(next); if (next === 'text') { setOptionsText(''); setRedFlagOptions([]); } }}><option value="single">{tr('Single answer')}</option><option value="multi">{tr('Several answers')}</option><option value="text">{tr('Written answer')}</option></select></label>
        <label className="form-wide">{tr('Question')}<input value={text} onChange={e => setText(e.target.value)} minLength={3} maxLength={300} required/></label>
        <label className="form-wide">{tr('Question in Arabic (optional)')}<input value={textAr} onChange={e => setTextAr(e.target.value)} maxLength={300} dir="rtl"/></label>
        {type !== 'text' && <label className="form-wide">{tr('Answer options')}<textarea rows={4} value={optionsText} onChange={e => setOptionsText(e.target.value)} required placeholder={tr('One option per line, 2 to 10 options')}/></label>}
        {type !== 'text' && <label className="form-wide">{tr('Answer options in Arabic (optional)')}<textarea rows={4} value={optionsArText} onChange={e => setOptionsArText(e.target.value)} dir="rtl" placeholder={tr('Same order as the options above')}/></label>}
        {type === 'text' && <p className="form-wide field-hint">{tr('The patient writes their own answer. Nothing else to set.')}</p>}
        <label className="check-field"><input type="checkbox" checked={required} onChange={e => setRequired(e.target.checked)}/> {tr('Required')}</label>
        {type !== 'text' && options.length > 0 && <div className="form-wide"><p className="field-hint">{tr('Mark any answer that should alert the doctor (a red flag).')}</p><div className="option-check-list">{options.map(option => <label className="check-field" key={option}><input type="checkbox" checked={redFlagOptions.includes(option)} onChange={e => setRedFlagOptions(current => e.target.checked ? [...current, option] : current.filter(item => item !== option))}/> {option}</label>)}</div></div>}
        <div className="form-wide form-actions"><button className="primary-btn" disabled={busy === 'create' || !specialtyId || (type !== 'text' && options.length < 2)}>{busy === 'create' ? tr('Saving…') : tr('Add question')}</button></div>
      </form>
    </section>

    <section className="panel table-panel">
      <div className="panel-heading"><div><h2>{tr('Question bank')}</h2><p>{items.length} {tr('questions')} · {grouped.length} {tr('specialties')}</p></div>
        <label className="filter-field"><span>{tr('Specialty')}</span><select value={filter} onChange={e => setFilter(e.target.value)}><option value="">{tr('All specialties')}</option>{specialties.map(s => <option key={s._id} value={s._id}>{trValue(s.name, s.nameAr)}</option>)}</select></label>
      </div>
      {!visible.length && <div className="empty-state">{loadError ? tr('Questions could not be loaded. Use Try again above.') : tr('No questions for this specialty yet.')}</div>}
      {grouped.map(group => <div key={group.name} className="question-group">
        <div className="question-group-head"><MessageSquareText size={16}/><strong>{group.name}</strong><span>{group.rows.length} {group.rows.length === 1 ? tr('question') : tr('questions')}</span></div>
        <div className="table-overflow"><table><thead><tr><th>{tr('Question')}</th><th>{tr('Type')}</th><th>{tr('Answers')}</th><th>{tr('Status')}</th><th>{tr('Action')}</th></tr></thead><tbody>
          {group.rows.flatMap(item => {
            const itemType = typeOf(item);
            const editing = arEdit?.id === item._id;
            return [<tr key={item._id}>
              <td><strong dir="auto">{item.text}</strong>{item.textAr && <><br/><span dir="rtl">{item.textAr}</span></>}<br/><small>{item.required ? tr('Required') : tr('Optional')}</small></td>
              <td>{typeLabel(itemType)}</td>
              <td>{itemType === 'text'
                ? <small className="field-hint">{tr('The patient writes the answer.')}</small>
                : <><div className="option-chip-row">{item.options.map(option => { const flagged = item.redFlagOptions?.includes(option) ?? false; return <button type="button" key={option} className={flagged ? 'option-chip option-red option-chip-btn' : 'option-chip option-chip-btn'} disabled={busy === item._id} title={tr('Click to mark this answer as a red flag')} aria-pressed={flagged} onClick={() => void toggleRedFlag(item, option)}>{option}</button>; })}</div>{item.optionsAr?.length ? <div className="option-chip-row">{item.optionsAr.map((option, index) => <span key={index} className="option-chip" dir="rtl">{option}</span>)}</div> : null}<small className="field-hint">{tr('Click an answer to mark it as a red flag for the doctor.')}</small></>}</td>
              <td><span className={`status ${item.isActive ? 'status-confirmed' : 'status-cancelled'}`}><i/>{item.isActive ? tr('Active') : tr('Inactive')}</span></td>
              <td><button className="text-link" disabled={busy === item._id} onClick={() => void toggle(item)}>{item.isActive ? tr('Deactivate') : tr('Activate')}</button><button className="text-link" disabled={busy === item._id} onClick={() => setArEdit(editing ? null : { id: item._id, text: item.textAr ?? '', options: (item.optionsAr ?? []).join('\n') })}>{tr('Edit Arabic')}</button><button className="text-link danger-link" disabled={busy === item._id} onClick={() => void remove(item)}>{tr('Delete')}</button></td>
            </tr>,
            editing ? <tr key={`${item._id}-ar`} className="ar-edit-row"><td colSpan={5}>
              <div className="form-grid">
                <label className="form-wide">{tr('Question in Arabic')}<input dir="rtl" maxLength={300} value={arEdit.text} onChange={(e) => setArEdit({ ...arEdit, text: e.target.value })}/></label>
                {itemType !== 'text' && <label className="form-wide">{tr('Answer options in Arabic')}<textarea dir="rtl" rows={4} value={arEdit.options} onChange={(e) => setArEdit({ ...arEdit, options: e.target.value })} placeholder={tr('Same order as the options above')}/></label>}
                <div className="form-wide"><button type="button" className="primary-btn" disabled={busy === item._id} onClick={() => void saveArabic(item)}>{tr('Save')}</button> <button type="button" className="secondary-btn" onClick={() => setArEdit(null)}>{tr('Cancel')}</button></div>
              </div>
            </td></tr> : null,
          ];
          })}
        </tbody></table></div>
      </div>)}
    </section>
  </div>;
}
