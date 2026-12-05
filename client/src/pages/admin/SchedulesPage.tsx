import { tr } from '../../lib/i18n';
import LoadError from '../../components/LoadError';
import { useEffect, useState, type FormEvent } from 'react';
import { Activity, Check } from 'lucide-react';
import { api } from '../../api';
import type { AdminDoctorRow, ScheduleRow } from '../../types';

export default function SchedulesPage() {
  const [doctors, setDoctors] = useState<AdminDoctorRow[]>([]);
  const [doctorId, setDoctorId] = useState('');
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [dayOfWeek, setDayOfWeek] = useState('1');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');
  const [duration, setDuration] = useState('30');
  const [from, setFrom] = useState(new Date(Date.now()+86400000).toISOString().slice(0,10));
  const [to, setTo] = useState(new Date(Date.now()+7*86400000).toISOString().slice(0,10));
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const loadDoctors = () => { setLoadError(''); return api<AdminDoctorRow[]>('/admin/manage/doctors?page=1&limit=100').then(list=>{setDoctors(list);if(list.length)setDoctorId(list[0]._id);}).catch(e=>setLoadError(e instanceof Error?e.message:tr('Unable to load doctors'))); };
  useEffect(()=>{void loadDoctors();},[]);
  const loadSchedules = () => { if(!doctorId){setSchedules([]);return;} setLoadError(''); api<ScheduleRow[]>(`/schedules/doctors/${doctorId}`).then(setSchedules).catch(e=>setLoadError(e instanceof Error?e.message:tr('Unable to load schedules'))); };
  useEffect(()=>{void loadSchedules();},[doctorId]);
  async function addSchedule(e: FormEvent) {
    e.preventDefault();setBusy('schedule');setError('');setNotice('');
    try { await api(`/schedules/doctors/${doctorId}`,{method:'POST',body:JSON.stringify({dayOfWeek:Number(dayOfWeek),startTime,endTime,slotDurationMinutes:Number(duration),isActive:true})});setNotice('Weekly schedule added. Generate slots for a date range to make it bookable.');await loadSchedules(); }
    catch(e){setError(e instanceof Error?e.message:'Unable to add schedule');}finally{setBusy('');}
  }
  async function toggleSchedule(item: ScheduleRow) {
    setBusy(item._id);setError('');setNotice('');
    try { await api(`/schedules/${item._id}`,{method:'PATCH',body:JSON.stringify({isActive:!item.isActive})});setNotice((item.isActive?tr('Schedule paused.'):tr('Schedule activated.')));await loadSchedules(); }
    catch(e){setError(e instanceof Error?e.message:'Unable to update schedule');}finally{setBusy('');}
  }
  async function removeSchedule(item: ScheduleRow) {
    setBusy(item._id);setError('');setNotice('');
    try { const result=await api<{removedSlots:number}>(`/schedules/${item._id}`,{method:'DELETE'});setNotice(`${tr('Schedule deleted.')} ${result.removedSlots} ${tr('free slots removed.')}`);await loadSchedules(); }
    catch(e){setError(e instanceof Error?e.message:tr('Unable to delete schedule'));}finally{setBusy('');}
  }
  async function generateSlots(e: FormEvent) {
    e.preventDefault();setBusy('generate');setError('');setNotice('');
    try { const result=await api<{generatedCandidates:number;range:{from:string;to:string}}>(`/schedules/doctors/${doctorId}/generate-slots`,{method:'POST',body:JSON.stringify({from,to})});setNotice(`${tr('Slot generation completed:')} ${result.generatedCandidates} ${tr('time slots processed for')} ${from} → ${to}. ${tr('Existing slots are preserved.')}`); }
    catch(e){setError(e instanceof Error?e.message:'Unable to generate slots');}finally{setBusy('');}
  }
  return <div className="page simple-page"><div className="page-heading"><div><div className="eyebrow">{tr('SCHEDULING WORKSPACE')}</div><h1>{tr('Doctor schedules')}</h1><p>{tr('Configure weekly working hours and generate bookable appointment slots.')}</p></div><button className="secondary-btn" onClick={loadSchedules}><Activity size={16}/> {tr('Refresh')}</button></div>
    {loadError&&<LoadError message={loadError} onRetry={()=>{void loadDoctors();void loadSchedules();}}/>}{error&&<div className="notice"><Activity size={17}/><span>{error}</span></div>}{notice&&<div className="notice success-notice"><Check size={17}/><span>{notice}</span></div>}
    <section className="panel form-panel"><div className="panel-heading"><div><h2>{tr('Select doctor')}</h2><p>{tr('Schedule changes apply to one doctor at a time.')}</p></div></div><label className="schedule-doctor-select">{tr('Doctor')}<select value={doctorId} onChange={e=>setDoctorId(e.target.value)}><option value="">{tr('Choose a doctor')}</option>{doctors.map(d=><option key={d._id} value={d._id}>{d.userId?.fullName||tr('Doctor')}{d.userId?.isActive===false?` (${tr('inactive')})`:''}</option>)}</select></label>{!doctors.length&&<p className="muted">{tr('Create a doctor account first, then configure their schedule.')}</p>}</section>
    {doctorId&&<><section className="panel form-panel"><div className="panel-heading"><div><h2>{tr('Add weekly working hours')}</h2><p>{tr('Overlapping active schedules are rejected by the API.')}</p></div></div><form className="admin-form" onSubmit={addSchedule}><label>{tr('Day of week')}<select value={dayOfWeek} onChange={e=>setDayOfWeek(e.target.value)}>{days.map((d,i)=><option key={d} value={i}>{tr(d)}</option>)}</select></label><label>{tr('Slot duration')}<select value={duration} onChange={e=>setDuration(e.target.value)}>{[10,15,20,30,45,60,90,120,180].map(n=><option key={n} value={n}>{n} {tr('minutes')}</option>)}</select></label><label>{tr('Start time')}<input type="time" value={startTime} onChange={e=>setStartTime(e.target.value)} required/></label><label>{tr('End time')}<input type="time" value={endTime} onChange={e=>setEndTime(e.target.value)} required/></label><div className="form-wide form-actions"><button className="primary-btn" disabled={busy==='schedule'}>{busy==='schedule'?tr('Saving…'):tr('Add schedule')}</button></div></form></section>
    <section className="panel table-panel"><div className="panel-heading"><div><h2>{tr('Weekly schedule')}</h2><p>{schedules.length} {tr('schedule blocks')}</p></div></div><div className="table-overflow"><table><thead><tr><th>{tr('Day')}</th><th>{tr('Working hours')}</th><th>{tr('Slot length')}</th><th>{tr('Status')}</th><th>{tr('Action')}</th></tr></thead><tbody>{schedules.map(item=><tr key={item._id}><td><strong>{tr(days[item.dayOfWeek])}</strong></td><td>{item.startTime}–{item.endTime}</td><td>{item.slotDurationMinutes} minutes</td><td><span className={`status ${item.isActive?'status-confirmed':'status-cancelled'}`}><i/>{item.isActive?'Active':'Paused'}</span></td><td><div className="row-actions"><button className={`text-link ${item.isActive?'danger-link':''}`} disabled={busy===item._id} onClick={()=>void toggleSchedule(item)}>{busy===item._id?'Saving…':item.isActive?'Pause':'Activate'}</button><button className="text-link danger-link" disabled={busy===item._id} title={tr('Removes the block and its free slots; booked visits must be moved first.')} onClick={()=>void removeSchedule(item)}>{tr('Delete')}</button></div></td></tr>)}{!schedules.length&&<tr><td colSpan={5} className="empty-state">{tr('No schedule blocks configured for this doctor.')}</td></tr>}</tbody></table></div></section>
    <section className="panel form-panel"><div className="panel-heading"><div><h2>{tr('Generate appointment slots')}</h2><p>{tr('Creates future time slots from active weekly schedules. Maximum range is 31 days.')}</p></div></div><form className="admin-form" onSubmit={generateSlots}><label>{tr('From date')}<input type="date" value={from} min={new Date().toISOString().slice(0,10)} onChange={e=>setFrom(e.target.value)} required/></label><label>{tr('To date')}<input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)} required/></label><div className="form-wide form-actions"><button className="primary-btn" disabled={busy==='generate' || !from || !to || from>to}>{busy==='generate'?tr('Generating…'):tr('Generate available slots')}</button></div></form></section></>}
  </div>;
}
