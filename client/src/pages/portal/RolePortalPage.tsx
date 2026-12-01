import { useEffect, useState } from 'react';
import { Activity, Check, HeartPulse, LogOut, Stethoscope } from 'lucide-react';
import { api } from '../../api';
import PortalNotificationCenter from '../../components/notifications/PortalNotificationCenter';
import ClinicalWorkspace from '../../components/portal/ClinicalWorkspace';
import ProfileSecurityPanel from '../../components/portal/ProfileSecurityPanel';
import DoctorProfessionalProfilePanel from '../../components/portal/DoctorProfessionalProfilePanel';
import DoctorSchedulePanel from '../../components/portal/DoctorSchedulePanel';
import type { AvailableSlot, PortalAppointment, PublicDoctor, User } from '../../types';

export default function RolePortalPage({ user, onLogout, onUserUpdate }: { user: User; onLogout: () => void; onUserUpdate: (user: User) => void }) {
  const [appointments, setAppointments] = useState<PortalAppointment[]>([]);
  const [appointmentPage, setAppointmentPage] = useState(1);
  const [hasMoreAppointments, setHasMoreAppointments] = useState(false);
  const [doctors, setDoctors] = useState<PublicDoctor[]>([]);
  const [slots, setSlots] = useState<Record<string, AvailableSlot[]>>({});
  const [dates, setDates] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [rescheduleFor, setRescheduleFor] = useState<string | null>(null);
  const appointmentPageSize = 50;
  const refresh = () => {
    setLoading(true); setError(''); setAppointmentPage(1);
    const request = user.role === 'patient'
      ? Promise.all([api<PortalAppointment[]>(`/appointments/my?page=1&limit=${appointmentPageSize}`), api<PublicDoctor[]>('/doctors?page=1&limit=50')]).then(([items, list])=>{setAppointments(items);setDoctors(list);setHasMoreAppointments(items.length === appointmentPageSize);})
      : api<PortalAppointment[]>(`/appointments/doctor/my?page=1&limit=${appointmentPageSize}`).then(items=>{setAppointments(items);setHasMoreAppointments(items.length === appointmentPageSize);});
    request.catch(e=>setError(e instanceof Error ? e.message : 'Unable to load your workspace')).finally(()=>setLoading(false));
  };
  async function loadMoreAppointments() {
    const nextPage = appointmentPage + 1;
    setBusy('appointments-more'); setError('');
    try {
      const endpoint = user.role === 'patient'
        ? `/appointments/my?page=${nextPage}&limit=${appointmentPageSize}`
        : `/appointments/doctor/my?page=${nextPage}&limit=${appointmentPageSize}`;
      const nextItems = await api<PortalAppointment[]>(endpoint);
      setAppointments(current => [...current, ...nextItems]);
      setAppointmentPage(nextPage);
      setHasMoreAppointments(nextItems.length === appointmentPageSize);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load more appointments');
    } finally { setBusy(''); }
  }
  useEffect(()=>{refresh();}, [user.role]);
  async function loadSlots(doctorId:string) {
    const date = dates[doctorId] || new Date().toISOString().slice(0,10);
    setBusy(`slots-${doctorId}`); setError('');
    try { const result = await api<AvailableSlot[]>(`/doctors/${doctorId}/availability?date=${date}`); setSlots(prev=>({...prev,[doctorId]:result})); setDates(prev=>({...prev,[doctorId]:date})); }
    catch(e){setError(e instanceof Error ? e.message : 'Unable to load availability');} finally {setBusy('');}
  }
  async function book(slotId:string) {
    setBusy(slotId); setError(''); setNotice('');
    try {
      if (rescheduleFor) { await api<PortalAppointment>(`/appointments/${rescheduleFor}/reschedule`,{method:'PATCH',body:JSON.stringify({timeSlotId:slotId})}); setNotice('Appointment rescheduled successfully.'); setRescheduleFor(null); }
      else { await api<PortalAppointment>('/appointments',{method:'POST',body:JSON.stringify({timeSlotId:slotId})}); setNotice('Appointment booked successfully.'); }
      setSlots({}); refresh();
    } catch(e){setError(e instanceof Error ? e.message : (rescheduleFor ? 'Rescheduling failed' : 'Booking failed'));} finally {setBusy('');}
  }
  async function cancel(appointmentId:string) {
    setBusy(appointmentId); setError(''); setNotice('');
    try { await api<PortalAppointment>(`/appointments/${appointmentId}/cancel`,{method:'PATCH',body:JSON.stringify({})}); setNotice('Appointment cancelled.'); refresh(); }
    catch(e){setError(e instanceof Error ? e.message : 'Cancellation failed');} finally {setBusy('');}
  }
  async function advance(appointment:PortalAppointment, status:string) {
    setBusy(appointment._id); setError(''); setNotice('');
    try { await api<PortalAppointment>(`/appointments/${appointment._id}/doctor-status`,{method:'PATCH',body:JSON.stringify({status})}); setNotice('Appointment status updated.'); refresh(); }
    catch(e){setError(e instanceof Error ? e.message : 'Status update failed');} finally {setBusy('');}
  }
  return <div className="portal-shell"><header className="portal-header"><div className="brand"><div className="brand-mark"><HeartPulse size={22}/></div><span>carepoint<span className="brand-dot">.</span></span></div><div className="portal-user"><span>{user.fullName} · {user.role}</span><PortalNotificationCenter/><button className="secondary-btn" onClick={onLogout}><LogOut size={15}/> Sign out</button></div></header>
    <main className="portal-main"><div className="page-heading"><div><div className="eyebrow">PERSONAL WORKSPACE</div><h1>{user.role==='patient' ? 'Your appointments' : 'Your patient schedule'}</h1><p>{user.role==='patient' ? 'Find a doctor, choose an available time, and manage your bookings.' : 'Review assigned visits and update each appointment as care progresses.'}</p></div><button className="secondary-btn" onClick={refresh}><Activity size={16}/> Refresh</button></div>
      {error && <div className="notice"><Activity size={17}/><span>{error}</span></div>}{notice && <div className="notice success-notice"><Check size={17}/><span>{notice}</span></div>}
      <ProfileSecurityPanel user={user} onLogout={onLogout} onProfileUpdated={onUserUpdate}/>{user.role === 'doctor' && <><DoctorProfessionalProfilePanel/><DoctorSchedulePanel/></>}<section className="panel table-panel"><div className="panel-heading"><div><h2>{user.role==='patient' ? 'Upcoming and previous bookings' : 'Assigned appointments'}</h2><p>{appointments.length} records</p></div></div>
        {loading ? <div className="empty-state">Loading appointments…</div> : !appointments.length ? <div className="empty-state">No appointments yet.</div> : <div className="table-overflow"><table><thead><tr><th>{user.role==='patient'?'Doctor':'Patient'}</th><th>Date & time</th><th>Reason</th><th>Status</th><th>Action</th></tr></thead><tbody>{appointments.map(a=><tr key={a._id}><td><strong>{user.role==='patient' ? a.doctorId?.userId?.fullName ?? 'Doctor' : a.patientId?.fullName ?? 'Patient'}</strong></td><td>{new Date(a.startAt).toLocaleString()}</td><td>{a.reason || '—'}</td><td><span className={`status status-${a.status.replaceAll('_','-')}`}><i/>{a.status.replaceAll('_',' ')}</span></td><td>{user.role==='patient' && a.status==='confirmed' && new Date(a.startAt)>new Date() ? <><button className="text-link" disabled={!!busy} onClick={()=>{setRescheduleFor(a._id);setNotice('Choose a doctor and available time below to reschedule this booking.');document.querySelector('.portal-doctors')?.scrollIntoView({behavior:'smooth'});}}>Reschedule</button><button className="text-link danger-link" disabled={!!busy} onClick={()=>cancel(a._id)}>Cancel</button></> : user.role==='doctor' && ({confirmed:'checked_in',checked_in:'in_progress',in_progress:'completed'} as Record<string,string>)[a.status] ? <button className="text-link" disabled={busy===a._id} onClick={()=>advance(a,({confirmed:'checked_in',checked_in:'in_progress',in_progress:'completed'} as Record<string,string>)[a.status])}>Mark {({confirmed:'checked in',checked_in:'in progress',in_progress:'completed'} as Record<string,string>)[a.status]}</button> : '—'}</td></tr>)}</tbody></table></div>}
        {hasMoreAppointments && <div className="load-more-row"><button className="secondary-btn" disabled={busy === 'appointments-more'} onClick={loadMoreAppointments}>{busy === 'appointments-more' ? 'Loading…' : 'Load older appointments'}</button></div>}
      </section>
      <ClinicalWorkspace role={user.role as 'doctor' | 'patient'} appointments={appointments}/>
      {user.role==='patient' && <section className="portal-doctors"><div className="panel-heading"><div><h2>{rescheduleFor ? 'Choose a new appointment time' : 'Find a doctor'}</h2><p>{rescheduleFor ? 'Select any available slot below. Your existing booking will be moved only if the new slot can be reserved.' : 'Choose a date to see available appointment times.'}</p>{rescheduleFor && <button className="text-link" onClick={()=>setRescheduleFor(null)}>Exit rescheduling</button>}</div></div><div className="doctor-card-grid">{doctors.map(doctor=>{const date=dates[doctor._id] || new Date().toISOString().slice(0,10);return <article className="panel doctor-card" key={doctor._id}><div className="doctor-card-avatar"><Stethoscope size={22}/></div><h3>{doctor.userId?.fullName || 'Clinic doctor'}</h3><p>{(doctor.specialtyIds||[]).map(s=>s.name).filter(Boolean).join(' · ') || 'Medical specialist'}</p>{doctor.rating && doctor.rating.reviewCount > 0 && <p className="doctor-rating">★ {doctor.rating.averageRating.toFixed(1)} · {doctor.rating.reviewCount} reviews</p>}{doctor.consultationFee!=null && <strong className="doctor-fee">Consultation fee: {doctor.consultationFee}</strong>}<label className="date-field">Appointment date<input type="date" min={new Date().toISOString().slice(0,10)} value={date} onChange={e=>setDates(prev=>({...prev,[doctor._id]:e.target.value}))}/></label><button className="primary-btn full-btn" disabled={busy===`slots-${doctor._id}`} onClick={()=>loadSlots(doctor._id)}>{busy===`slots-${doctor._id}`?'Loading…':'Check availability'}</button>{slots[doctor._id] && <div className="slot-list">{slots[doctor._id].length ? slots[doctor._id].map(slot=><button className="slot-button" key={slot._id} disabled={!!busy} onClick={()=>book(slot._id)}>{new Date(slot.startAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} · {rescheduleFor ? 'Reschedule' : 'Book'}</button>) : <p className="muted">No available times for this date.</p>}</div>}</article>})}{!doctors.length && !loading && <div className="empty-state">No doctors are currently accepting appointments. Please check back later.</div>}</div></section>}
    </main></div>;
}
