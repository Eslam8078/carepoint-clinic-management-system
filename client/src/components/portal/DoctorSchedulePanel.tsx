import { tr } from '../../lib/i18n';
import { useEffect, useState, type FormEvent } from 'react';
import { CalendarClock, Plus, RefreshCw } from 'lucide-react';
import { api } from '../../api';

type DoctorProfile = { _id: string };
type Schedule = { _id: string; dayOfWeek: number; startTime: string; endTime: string; slotDurationMinutes: number; isActive: boolean };
const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function DoctorSchedulePanel() {
  const [doctorId, setDoctorId] = useState('');
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [dayOfWeek, setDayOfWeek] = useState(0);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');
  const [slotDurationMinutes, setSlotDurationMinutes] = useState(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function refresh() {
    setError('');
    try {
      const doctor = await api<DoctorProfile>('/doctors/me/profile');
      setDoctorId(doctor._id);
      const items = await api<Schedule[]>(`/schedules/doctors/${doctor._id}`);
      setSchedules(items);
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to load your schedule.'); }
  }
  useEffect(() => { void refresh(); }, []);

  async function addSchedule(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      await api<Schedule>(`/schedules/doctors/${doctorId}`, { method: 'POST', body: JSON.stringify({ dayOfWeek, startTime, endTime, slotDurationMinutes, isActive: true }) });
      setNotice('Weekly working hours added. Ask the clinic administrator to generate bookable slots for the required dates.');
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to add working hours.'); }
    finally { setBusy(false); }
  }

  async function toggle(schedule: Schedule) {
    setBusy(true); setError(''); setNotice('');
    try {
      await api<Schedule>(`/schedules/${schedule._id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !schedule.isActive }) });
      setNotice('Schedule availability updated.'); await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to update schedule.'); }
    finally { setBusy(false); }
  }

  return <section className="panel settings-card doctor-schedule-panel">
    <div className="settings-card-head"><span className="settings-icon"><CalendarClock size={18}/></span><div><h2>{tr('Working schedule')}</h2><p>{tr('Manage your weekly working-hour blocks. Overlapping active blocks are rejected.')}</p></div><button type="button" className="icon-btn" aria-label={tr('Refresh schedule')} onClick={()=>void refresh()}><RefreshCw size={16}/></button></div>
    <form className="doctor-schedule-form" onSubmit={addSchedule}>
      <label>{tr('Day')}<select value={dayOfWeek} onChange={e=>setDayOfWeek(Number(e.target.value))}>{days.map((day,index)=><option key={day} value={index}>{tr(day)}</option>)}</select></label>
      <label>{tr('Start')}<input type="time" value={startTime} onChange={e=>setStartTime(e.target.value)} required/></label>
      <label>{tr('End')}<input type="time" value={endTime} onChange={e=>setEndTime(e.target.value)} required/></label>
      <label>{tr('Slot length')}<select value={slotDurationMinutes} onChange={e=>setSlotDurationMinutes(Number(e.target.value))}><option value={15}>{tr('15 minutes')}</option><option value={20}>{tr('20 minutes')}</option><option value={30}>{tr('30 minutes')}</option><option value={45}>{tr('45 minutes')}</option><option value={60}>{tr('60 minutes')}</option></select></label>
      <button className="primary-btn" disabled={busy || !doctorId}><Plus size={16}/> {tr('Add hours')}</button>
    </form>
    {schedules.length ? <div className="doctor-schedule-list">{schedules.map(item=><div className="doctor-schedule-row" key={item._id}><div><strong>{tr(days[item.dayOfWeek])}</strong><span>{item.startTime}–{item.endTime} · {item.slotDurationMinutes} min</span></div><button className="secondary-btn" type="button" disabled={busy} onClick={()=>void toggle(item)}>{item.isActive ? 'Pause' : 'Activate'}</button><span className={`status ${item.isActive?'status-confirmed':'status-cancelled'}`}>{item.isActive?'Active':'Paused'}</span></div>)}</div> : <div className="empty-state">{tr('No weekly working hours have been configured.')}</div>}
    {error && <div className="notice error-box" role="alert">{error}</div>}{notice && <div className="notice success-notice" role="status">{notice}</div>}
  </section>;
}
