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
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to load records'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [endpoint]);
  useEffect(() => {
    if (resource !== 'doctors') return;
    api<SpecialtyRow[]>('/admin/manage/specialties').then(setSpecialties).catch(() => setSpecialties([]));
  }, [resource]);
  async function togglePatient(item: any) {
    setBusyId(item._id); setError(''); setNotice('');
    try { await api(`/admin/manage/patients/${item._id}/status`, { method: 'PATCH', body: JSON.stringify({ isActive: !item.isActive }) }); setNotice(`Patient account ${!item.isActive ? 'activated' : 'deactivated'}.`); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to update patient'); }
    finally { setBusyId(''); }
  }
  async function toggleDoctor(item: any) {
    const active = !!item.userId?.isActive;
    setBusyId(item._id); setError(''); setNotice('');
    try { await api(`/admin/manage/doctors/${item._id}/status`, { method: 'PATCH', body: JSON.stringify({ isActive: !active }) }); setNotice(`Doctor account ${!active ? 'activated' : 'deactivated'}.`); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to update doctor'); }
    finally { setBusyId(''); }
  }
  async function changeAppointmentStatus(item: any, status: string) {
    setBusyId(item._id); setError(''); setNotice('');
    try { await api(`/admin/manage/appointments/${item._id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }); setNotice(`Appointment updated to ${status.replaceAll('_', ' ')}.`); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to update appointment status'); }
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
      setNotice('Doctor account created. Set up their availability from schedule management next.'); setShowCreateDoctor(false);
      setDoctorForm({ fullName: '', email: '', password: '', phone: '', bio: '', consultationDurationMinutes: '30', consultationFee: '', specialtyIds: [] });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to create doctor'); }
    finally { setBusyId(''); }
  }
  const columns = resource === 'patients' ? ['Patient', 'Email', 'Phone', 'Status', 'Actions'] : resource === 'doctors' ? ['Doctor', 'Specialties', 'Consultation fee', 'Status', 'Actions'] : ['Patient', 'Doctor', 'Date & time', 'Status', 'Actions'];
  function exportCurrentRows() {
    if (resource === 'patients') exportCsv('carepoint-patients.csv', ['Name', 'Email', 'Phone', 'Status', 'Created at'], items.map(item => [item.fullName, item.email, item.phone, item.isActive ? 'Active' : 'Inactive', item.createdAt ? new Date(item.createdAt).toISOString() : '']));
    else if (resource === 'doctors') exportCsv('carepoint-doctors.csv', ['Name', 'Email', 'Specialties', 'Consultation fee', 'Accepting bookings', 'Phone'], items.map(item => [item.userId?.fullName, item.userId?.email, (item.specialtyIds ?? []).map((sp: any) => sp.name).filter(Boolean).join('; '), item.consultationFee, !!item.userId?.isActive && !!item.isAcceptingAppointments ? 'Yes' : 'No', item.userId?.phone]));
    else exportCsv('carepoint-appointments.csv', ['Appointment ID', 'Patient', 'Patient email', 'Doctor', 'Date and time', 'Status', 'Reason'], items.map(item => [item._id, item.patientId?.fullName, item.patientId?.email, item.doctorId?.userId?.fullName, item.startAt ? new Date(item.startAt).toISOString() : '', item.status, item.reason]));
  }
  return <div className="page simple-page">
    <div className="page-heading"><div><div className="eyebrow">CAREPOINT WORKSPACE</div><h1>{title}</h1><p>{description}</p></div><div className="heading-actions">{resource === 'doctors' && <button className="primary-btn" onClick={() => setShowCreateDoctor(v => !v)}><Plus size={16}/>{showCreateDoctor ? 'Close form' : 'Add doctor'}</button>}<button className="secondary-btn" disabled={loading || !items.length} onClick={exportCurrentRows}><Download size={15}/> Export CSV</button><button className="secondary-btn" onClick={() => void load()}><Activity size={16}/> Refresh</button></div></div>
    {error && <div className="notice"><Activity size={17}/><span>{error}</span></div>}{notice && <div className="notice success-notice"><Check size={17}/><span>{notice}</span></div>}
    {showCreateDoctor && resource === 'doctors' && <section className="panel form-panel"><div className="panel-heading"><div><h2>Create doctor account</h2><p>Creates a doctor login and professional profile. Password must contain at least 12 characters.</p></div></div><form className="admin-form" onSubmit={createDoctor}>
      <label>Full name<input value={doctorForm.fullName} onChange={e=>setDoctorForm(v=>({...v,fullName:e.target.value}))} minLength={2} maxLength={100} required /></label>
      <label>Email<input type="email" value={doctorForm.email} onChange={e=>setDoctorForm(v=>({...v,email:e.target.value}))} required /></label>
      <label>Temporary password<input type="password" value={doctorForm.password} onChange={e=>setDoctorForm(v=>({...v,password:e.target.value}))} minLength={12} maxLength={128} required /></label>
      <label>Phone (optional)<input value={doctorForm.phone} onChange={e=>setDoctorForm(v=>({...v,phone:e.target.value}))} maxLength={30} /></label>
      <label>Consultation duration (minutes)<select value={doctorForm.consultationDurationMinutes} onChange={e=>setDoctorForm(v=>({...v,consultationDurationMinutes:e.target.value}))}>{[10,15,20,30,45,60,90,120,180].map(n=><option key={n} value={n}>{n} minutes</option>)}</select></label>
      <label>Consultation fee<input type="number" min="0" max="1000000" step="0.01" value={doctorForm.consultationFee} onChange={e=>setDoctorForm(v=>({...v,consultationFee:e.target.value}))} /></label>
      <label className="form-wide">Specialties<select multiple value={doctorForm.specialtyIds} onChange={e=>setDoctorForm(v=>({...v,specialtyIds:Array.from(e.target.selectedOptions).map(o=>o.value)}))} required>{specialties.filter(s=>s.isActive!==false).map(s=><option key={s._id} value={s._id}>{s.name}</option>)}</select><small>Use Ctrl (Windows) or Command (Mac) to select multiple specialties.</small></label>
      <label className="form-wide">Professional bio (optional)<textarea rows={3} maxLength={2000} value={doctorForm.bio} onChange={e=>setDoctorForm(v=>({...v,bio:e.target.value}))}/></label>
      <div className="form-wide form-actions"><button className="primary-btn" disabled={busyId==='create-doctor' || !specialties.length}>{busyId==='create-doctor'?'Creating…':'Create doctor'}</button><button type="button" className="secondary-btn" onClick={()=>setShowCreateDoctor(false)}>Cancel</button></div>
      {!specialties.length && <p className="form-wide muted">No specialties found. Add an active specialty in the database before creating a doctor.</p>}
    </form></section>}
    <section className="panel table-panel"><div className="table-tools"><label className="table-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void load();}} placeholder={`Search ${title.toLowerCase()}...`}/></label>{resource === 'appointments' && <><label className="filter-field"><span>Status</span><select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="">All statuses</option>{['confirmed','checked_in','in_progress','completed','cancelled','no_show'].map(st=><option key={st} value={st}>{st.replaceAll('_',' ')}</option>)}</select></label><label className="filter-field"><span>From</span><input type="date" value={dateFrom} onChange={e=>setDateFrom(e.target.value)} max={dateTo || undefined}/></label><label className="filter-field"><span>To</span><input type="date" value={dateTo} onChange={e=>setDateTo(e.target.value)} min={dateFrom || undefined}/></label></>}<button className="filter-btn" onClick={()=>void load()}><SlidersHorizontal size={14}/> Apply filters</button></div>
      <div className="table-overflow"><table><thead><tr>{columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>
      {items.map((item, index) => {
        if (resource === 'patients') return <tr key={item._id ?? index}><td><strong>{item.fullName}</strong></td><td>{item.email}</td><td>{item.phone || '—'}</td><td><span className={`status ${item.isActive ? 'status-confirmed' : 'status-cancelled'}`}><i/>{item.isActive ? 'Active' : 'Inactive'}</span></td><td><button className={`text-link ${item.isActive ? 'danger-link' : ''}`} disabled={busyId===item._id} onClick={()=>void togglePatient(item)}>{busyId===item._id?'Saving…':item.isActive?'Deactivate':'Activate'}</button></td></tr>;
        if (resource === 'doctors') { const active = !!item.userId?.isActive && !!item.isAcceptingAppointments; return <tr key={item._id ?? index}><td><strong>{item.userId?.fullName ?? 'Unknown doctor'}</strong><small className="date-sub">{item.userId?.email ?? ''}</small></td><td>{(item.specialtyIds ?? []).map((s: any)=>s.name).filter(Boolean).join(', ') || '—'}</td><td>{item.consultationFee == null ? '—' : `${item.consultationFee}`}</td><td><span className={`status ${active ? 'status-confirmed' : 'status-cancelled'}`}><i/>{active ? 'Accepting bookings' : 'Inactive'}</span></td><td><button className={`text-link ${item.userId?.isActive ? 'danger-link' : ''}`} disabled={busyId===item._id} onClick={()=>void toggleDoctor(item)}>{busyId===item._id?'Saving…':item.userId?.isActive?'Deactivate':'Activate'}</button></td></tr>; }
        const nextStatuses: Record<string, string[]> = { confirmed: ['checked_in','cancelled','no_show'], checked_in: ['in_progress','cancelled'], in_progress: ['completed'], completed: [], cancelled: [], no_show: [] };
        return <tr key={item._id ?? index}><td><strong>{item.patientId?.fullName ?? 'Unknown patient'}</strong><small className="date-sub">{item.patientId?.email ?? ''}</small></td><td>{item.doctorId?.userId?.fullName ?? 'Unknown doctor'}</td><td>{new Date(item.startAt).toLocaleString()}</td><td><span className={`status status-${String(item.status).replaceAll('_','-')}`}><i/>{String(item.status).replaceAll('_',' ')}</span></td><td>{(nextStatuses[item.status] ?? []).length ? <select className="inline-status-select" aria-label="Update appointment status" disabled={busyId===item._id} defaultValue="" onChange={e=>{if(e.target.value)void changeAppointmentStatus(item,e.target.value);e.target.value='';}}><option value="">Update status…</option>{nextStatuses[item.status].map(st=><option key={st} value={st}>{st.replaceAll('_',' ')}</option>)}</select> : '—'}</td></tr>;
      })}
      {!loading && !items.length && <tr><td colSpan={columns.length} className="empty-state">No records found.</td></tr>}
      {loading && <tr><td colSpan={columns.length} className="empty-state">Loading records…</td></tr>}
      </tbody></table></div><div className="table-footer"><span>{items.length} records loaded</span><span>{resource === 'appointments' ? 'Filters apply to status, date, patient and doctor.' : 'Showing up to 100 records; CSV exports the rows currently loaded.'}</span></div>
    </section></div>;
}
