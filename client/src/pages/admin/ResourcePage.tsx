import { tr, trValue, fmtDateTime } from '../../lib/i18n';
import { money } from '../../lib/clinic';
import { useEffect, useState, type FormEvent } from 'react';
import { Activity, Check, Download, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { api } from '../../api';
import { exportCsv } from '../../features/exports/exportCsv';
import type { SpecialtyRow } from '../../types';

export default function ResourcePage({ title, description, endpoint, resource }: { title: string; description: string; endpoint: string; resource: 'appointments' | 'doctors' | 'patients' }) {
  const [items, setItems] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [resetLink, setResetLink] = useState('');
  const [busyId, setBusyId] = useState('');
  const [showCreateDoctor, setShowCreateDoctor] = useState(false);
  const [specialties, setSpecialties] = useState<SpecialtyRow[]>([]);
  const [doctorForm, setDoctorForm] = useState({ fullName: '', email: '', password: '', phone: '', bio: '', consultationDurationMinutes: '30', consultationFee: '', specialtyIds: [] as string[] });
  const load = async () => {
    setLoading(true); setError('');
    const params = new URLSearchParams({ page: '1', limit: '100' });
    if (query.trim()) params.set('search', query.trim());
    if (resource === 'appointments') {
      if (statusFilter) params.set('status', statusFilter);
      if (dateFrom) params.set('from', new Date(`${dateFrom}T00:00:00`).toISOString());
      if (dateTo) params.set('to', new Date(`${dateTo}T23:59:59.999`).toISOString());
    }
    try { setItems(await api<any[]>(`${endpoint}?${params.toString()}`)); }
    catch (e) { setError(e instanceof Error ? e.message : tr('Unable to load records')); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [endpoint]);
  useEffect(() => {
    if (resource !== 'doctors') return;
    api<SpecialtyRow[]>('/admin/manage/specialties').then(setSpecialties).catch(() => setSpecialties([]));
  }, [resource]);
  async function togglePatient(item: any) {
    setBusyId(item._id); setError(''); setNotice('');
    try { await api(`/admin/manage/patients/${item._id}/status`, { method: 'PATCH', body: JSON.stringify({ isActive: !item.isActive }) }); setNotice((!item.isActive ? tr('Patient account activated.') : tr('Patient account deactivated.'))); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : tr('Unable to update patient')); }
    finally { setBusyId(''); }
  }
  async function toggleDoctor(item: any) {
    const active = !!item.userId?.isActive;
    setBusyId(item._id); setError(''); setNotice('');
    try { await api(`/admin/manage/doctors/${item._id}/status`, { method: 'PATCH', body: JSON.stringify({ isActive: !active }) }); setNotice((!active ? tr('Doctor account activated.') : tr('Doctor account deactivated.'))); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : tr('Unable to update doctor')); }
    finally { setBusyId(''); }
  }
  async function changeAppointmentStatus(item: any, status: string) {
    setBusyId(item._id); setError(''); setNotice('');
    try { await api(`/admin/manage/appointments/${item._id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }); setNotice(`${tr('Appointment updated to')} ${tr(status.replaceAll('_',' '))}.`); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : tr('Unable to update appointment status')); }
    finally { setBusyId(''); }
  }
  async function issueResetLink(item: any) {
    setBusyId(item._id); setError(''); setNotice(''); setResetLink('');
    try {
      const result = await api<{ url: string }>(`/admin/manage/patients/${item._id}/password-reset-link`, { method: 'POST' });
      setResetLink(result.url);
      setNotice(tr('Reset link created. Give it to the patient; it works for one hour.'));
    } catch (e) { setError(e instanceof Error ? e.message : tr('Unable to create a reset link')); }
    finally { setBusyId(''); }
  }
  async function deleteRow(item: any) {
    setBusyId(item._id); setError(''); setNotice('');
    const path = resource === 'patients' ? `/admin/manage/patients/${item._id}` : resource === 'doctors' ? `/admin/manage/doctors/${item._id}` : `/admin/manage/appointments/${item._id}`;
    try {
      await api(path, { method: 'DELETE' });
      setNotice(resource === 'patients' ? tr('Patient account closed and personal details removed.') : resource === 'doctors' ? tr('Doctor removed.') : tr('Appointment deleted.'));
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : tr('Unable to delete this record')); }
    finally { setBusyId(''); }
  }
  async function revertStatus(item: any) {
    setBusyId(item._id); setError(''); setNotice('');
    try { await api(`/appointments/${item._id}/revert`, { method: 'POST' }); setNotice(tr('Appointment status reverted.')); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : tr('Unable to revert this status')); }
    finally { setBusyId(''); }
  }
  async function createDoctor(e: FormEvent) {
    e.preventDefault(); setBusyId('create-doctor'); setError(''); setNotice('');
    try {
      await api('/admin/manage/doctors', { method: 'POST', body: JSON.stringify({
        fullName: doctorForm.fullName, email: doctorForm.email, password: doctorForm.password,
        phone: doctorForm.phone || undefined, bio: doctorForm.bio || undefined,
        consultationDurationMinutes: Number(doctorForm.consultationDurationMinutes),
        consultationFee: doctorForm.consultationFee === '' ? undefined : Number(doctorForm.consultationFee),
        specialtyIds: doctorForm.specialtyIds,
      }) });
      setNotice(tr('Doctor account created. Set up their availability from schedule management next.')); setShowCreateDoctor(false);
      setDoctorForm({ fullName: '', email: '', password: '', phone: '', bio: '', consultationDurationMinutes: '30', consultationFee: '', specialtyIds: [] });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : tr('Unable to create doctor')); }
    finally { setBusyId(''); }
  }
  const columns = resource === 'patients' ? [tr('Patient'), tr('Email'), tr('Phone'), tr('Status'), tr('Actions')] : resource === 'doctors' ? [tr('Doctor'), tr('Specialties'), tr('Consultation fee'), tr('Status'), tr('Actions')] : [tr('Patient'), tr('Doctor'), tr('Date & time'), tr('Status'), tr('Actions')];
  function exportCurrentRows() {
    if (resource === 'patients') exportCsv('carepoint-patients.csv', [tr('Name'), tr('Email'), tr('Phone'), tr('Status'), tr('Created at')], items.map(item => [item.fullName, item.email, item.phone, item.isActive ? tr('Active') : tr('Inactive'), item.createdAt ? new Date(item.createdAt).toISOString() : '']));
    else if (resource === 'doctors') exportCsv('carepoint-doctors.csv', [tr('Name'), tr('Email'), tr('Specialties'), tr('Consultation fee'), tr('Accepting bookings'), tr('Phone')], items.map(item => [item.userId?.fullName, item.userId?.email, (item.specialtyIds ?? []).map((sp: any) => trValue(sp.name, sp.nameAr)).filter(Boolean).join('; '), item.consultationFee, !!item.userId?.isActive && !!item.isAcceptingAppointments ? tr('Yes') : tr('No'), item.userId?.phone]));
    else exportCsv('carepoint-appointments.csv', [tr('Appointment ID'), tr('Patient'), tr('Patient email'), tr('Doctor'), tr('Date and time'), tr('Status'), tr('Reason')], items.map(item => [item._id, item.patientId?.fullName, item.patientId?.email, item.doctorId?.userId?.fullName, item.startAt ? new Date(item.startAt).toISOString() : '', item.status, item.reason]));
  }
  return <div className="page simple-page">
    <div className="page-heading"><div><div className="eyebrow">{tr('CAREPOINT WORKSPACE')}</div><h1>{tr(title)}</h1><p>{tr(description)}</p></div><div className="heading-actions">{resource === 'doctors' && <button className="primary-btn" onClick={() => setShowCreateDoctor(v => !v)}><Plus size={16}/>{showCreateDoctor ? tr('Close form') : tr('Add doctor')}</button>}<button className="secondary-btn" disabled={loading || !items.length} onClick={exportCurrentRows}><Download size={15}/> {tr('Export CSV')}</button><button className="secondary-btn" onClick={() => void load()}><Activity size={16}/> {tr('Refresh')}</button></div></div>
    {error && <div className="notice error-notice" role="alert"><Activity size={17}/><span><strong>{tr('Could not load these records.')}</strong> {error}</span><button className="secondary-btn" onClick={() => void load()}>{tr('Try again')}</button></div>}{notice && <div className="notice success-notice"><Check size={17}/><span>{notice}</span></div>}
    {resetLink && <div className="notice success-notice"><Check size={17}/><span><strong>{tr('Reset link')}:</strong> <a href={resetLink} target="_blank" rel="noreferrer">{resetLink}</a></span><button className="secondary-btn" onClick={()=>{void navigator.clipboard?.writeText(resetLink);}}>{tr('Copy link')}</button></div>}
    {showCreateDoctor && resource === 'doctors' && <section className="panel form-panel"><div className="panel-heading"><div><h2>{tr('Create doctor account')}</h2><p>{tr('Creates a doctor login and professional profile. Password must contain at least 12 characters.')}</p></div></div><form className="admin-form" onSubmit={createDoctor}>
      <label>{tr('Full name')}<input value={doctorForm.fullName} onChange={e=>setDoctorForm(v=>({...v,fullName:e.target.value}))} minLength={2} maxLength={100} required /></label>
      <label>{tr('Email')}<input type="email" value={doctorForm.email} onChange={e=>setDoctorForm(v=>({...v,email:e.target.value}))} required /></label>
      <label>{tr('Temporary password')}<input type="password" value={doctorForm.password} onChange={e=>setDoctorForm(v=>({...v,password:e.target.value}))} minLength={12} maxLength={128} required /></label>
      <label>{tr('Phone (optional)')}<input value={doctorForm.phone} onChange={e=>setDoctorForm(v=>({...v,phone:e.target.value}))} maxLength={30} /></label>
      <label>{tr('Consultation duration (minutes)')}<select value={doctorForm.consultationDurationMinutes} onChange={e=>setDoctorForm(v=>({...v,consultationDurationMinutes:e.target.value}))}>{[10,15,20,30,45,60,90,120,180].map(n=><option key={n} value={n}>{n} {tr('minutes')}</option>)}</select></label>
      <label>{tr('Consultation fee')}<input type="number" min="0" max="1000000" step="0.01" value={doctorForm.consultationFee} onChange={e=>setDoctorForm(v=>({...v,consultationFee:e.target.value}))} /></label>
      <label className="form-wide">{tr('Specialties')}<select multiple value={doctorForm.specialtyIds} onChange={e=>setDoctorForm(v=>({...v,specialtyIds:Array.from(e.target.selectedOptions).map(o=>o.value)}))} required>{specialties.filter(s=>s.isActive!==false).map(s=><option key={s._id} value={s._id}>{trValue(s.name, s.nameAr)}</option>)}</select><small>Use Ctrl (Windows) or Command (Mac) to select multiple specialties.</small></label>
      <label className="form-wide">{tr('Professional bio (optional)')}<textarea rows={3} maxLength={2000} value={doctorForm.bio} onChange={e=>setDoctorForm(v=>({...v,bio:e.target.value}))}/></label>
      <div className="form-wide form-actions"><button className="primary-btn" disabled={busyId==='create-doctor' || !specialties.length}>{busyId==='create-doctor'?tr('Creating…'):tr('Create doctor')}</button><button type="button" className="secondary-btn" onClick={()=>setShowCreateDoctor(false)}>{tr('Cancel')}</button></div>
      {!specialties.length && <p className="form-wide muted">{tr('No specialties found. Add an active specialty in the database before creating a doctor.')}</p>}
    </form></section>}
    <section className="panel table-panel"><div className="table-tools"><label className="table-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void load();}} placeholder={tr(`Search ${title.toLowerCase()}...`)}/></label>{resource === 'appointments' && <><label className="filter-field"><span>{tr('Status')}</span><select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="">{tr('All statuses')}</option>{['confirmed','checked_in','in_progress','completed','cancelled','no_show'].map(st=><option key={st} value={st}>{tr(st.replaceAll('_',' '))}</option>)}</select></label><label className="filter-field"><span>{tr('From')}</span><input type="date" value={dateFrom} onChange={e=>setDateFrom(e.target.value)} max={dateTo || undefined}/></label><label className="filter-field"><span>{tr('To')}</span><input type="date" value={dateTo} onChange={e=>setDateTo(e.target.value)} min={dateFrom || undefined}/></label></>}<button className="filter-btn" onClick={()=>void load()}><SlidersHorizontal size={14}/> {tr('Apply filters')}</button></div>
      <div className="table-overflow"><table><thead><tr>{columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>
      {items.map((item, index) => {
        if (resource === 'patients') return <tr key={item._id ?? index}><td data-label={columns[0]}><strong>{item.fullName}</strong></td><td data-label={columns[1]}>{item.email}</td><td data-label={columns[2]}>{item.phone || '—'}</td><td data-label={columns[3]}><span className={`status ${item.isActive ? 'status-confirmed' : 'status-cancelled'}`}><i/>{item.isActive ? tr('Active') : tr('Inactive')}</span></td><td data-label={columns[4]}><div className="row-actions"><button className={`text-link ${item.isActive ? 'danger-link' : ''}`} disabled={busyId===item._id} onClick={()=>void togglePatient(item)}>{busyId===item._id?tr('Saving…'):item.isActive?tr('Deactivate'):tr('Activate')}</button><button className="text-link" disabled={busyId===item._id || !item.isActive} title={tr('Creates a one-hour link the patient can use to set a new password.')} onClick={()=>void issueResetLink(item)}>{tr('Reset link')}</button><button className="text-link danger-link" disabled={busyId===item._id || !item.isActive} title={tr('Closes the account and removes the personal details; medical records stay with the clinic.')} onClick={()=>void deleteRow(item)}>{tr('Delete')}</button></div></td></tr>;
        if (resource === 'doctors') { const active = !!item.userId?.isActive && !!item.isAcceptingAppointments; return <tr key={item._id ?? index}><td data-label={columns[0]}><strong>{item.userId?.fullName ?? tr('Unknown doctor')}</strong><small className="date-sub">{item.userId?.email ?? ''}</small></td><td data-label={columns[1]}>{(item.specialtyIds ?? []).map((s: any)=>trValue(s.name, s.nameAr)).filter(Boolean).join(', ') || '—'}</td><td data-label={columns[2]}>{item.consultationFee == null ? '—' : money(item.consultationFee)}</td><td data-label={columns[3]}><span className={`status ${active ? 'status-confirmed' : 'status-cancelled'}`}><i/>{active ? tr('Accepting bookings') : tr('Inactive')}</span></td><td data-label={columns[4]}><div className="row-actions"><button className={`text-link ${item.userId?.isActive ? 'danger-link' : ''}`} disabled={busyId===item._id} onClick={()=>void toggleDoctor(item)}>{busyId===item._id?tr('Saving…'):item.userId?.isActive?tr('Deactivate'):tr('Activate')}</button><button className="text-link danger-link" disabled={busyId===item._id} title={tr('Deactivates the doctor login and stops new bookings. Past visits stay.')} onClick={()=>void deleteRow(item)}>{tr('Delete')}</button></div></td></tr>; }
        const nextStatuses: Record<string, string[]> = { confirmed: ['checked_in','cancelled','no_show'], checked_in: ['in_progress','cancelled'], in_progress: ['completed'], completed: [], cancelled: [], no_show: [] };
        return <tr key={item._id ?? index}><td data-label={columns[0]}><strong>{item.patientId?.fullName ?? tr('Unknown patient')}</strong><small className="date-sub">{item.patientId?.email ?? ''}</small></td><td data-label={columns[1]}>{item.doctorId?.userId?.fullName ?? tr('Unknown doctor')}</td><td data-label={columns[2]}>{fmtDateTime(item.startAt)}</td><td data-label={columns[3]}><span className={`status status-${String(item.status).replaceAll('_','-')}`}><i/>{tr(String(item.status).replaceAll('_',' '))}</span></td><td data-label={columns[4]}><div className="row-actions">{(nextStatuses[item.status] ?? []).length ? <select className="inline-status-select" aria-label={tr('Update appointment status')} disabled={busyId===item._id} defaultValue="" onChange={e=>{if(e.target.value)void changeAppointmentStatus(item,e.target.value);e.target.value='';}}><option value="">{tr('Update status…')}</option>{nextStatuses[item.status].map(st=><option key={st} value={st}>{tr(st.replaceAll('_',' '))}</option>)}</select> : '—'}{item.status !== 'confirmed' && <button className="text-link" disabled={busyId===item._id} title={tr('Takes the last status change back.')} onClick={()=>void revertStatus(item)}>{tr('Undo')}</button>}{['cancelled','no_show'].includes(item.status) && <button className="text-link danger-link" disabled={busyId===item._id} onClick={()=>void deleteRow(item)}>{tr('Delete')}</button>}</div></td></tr>;
      })}
      {loading && <tr><td colSpan={columns.length} className="empty-state">{tr('Loading records…')}</td></tr>}
      {!loading && !error && !items.length && <tr><td colSpan={columns.length} className="empty-state">{resource === 'appointments' ? tr('No appointments match these filters yet.') : tr('No records found.')}</td></tr>}
      {!loading && error && <tr><td colSpan={columns.length} className="empty-state">{tr('Records could not be loaded. Use Try again above.')}</td></tr>}
      </tbody></table></div><div className="table-footer"><span>{loading ? tr('Loading…') : error ? tr('Could not load records') : `${items.length} ${tr('records loaded')}`}</span><span>{resource === 'appointments' ? tr('Filters apply to status, date, patient and doctor.') : tr('Showing up to 100 records; CSV exports the rows currently loaded.')}</span></div>
    </section></div>;
}
