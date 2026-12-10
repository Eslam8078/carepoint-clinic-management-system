import LanguageSwitch from '../../components/LanguageSwitch';
import { tr, trValue, fmtTime, fmtDateTime } from '../../lib/i18n';
import { money } from '../../lib/clinic';
import { useEffect, useState } from 'react';
import { Activity, Check, HeartPulse, LogOut, Stethoscope } from 'lucide-react';
import { api } from '../../api';
import PortalNotificationCenter from '../../components/notifications/PortalNotificationCenter';
import ClinicalWorkspace from '../../components/portal/ClinicalWorkspace';
import ProfileSecurityPanel from '../../components/portal/ProfileSecurityPanel';
import DoctorProfessionalProfilePanel from '../../components/portal/DoctorProfessionalProfilePanel';
import DoctorSchedulePanel from '../../components/portal/DoctorSchedulePanel';
import IntakeQuestionsForm, { type IntakeQuestion } from '../../components/portal/IntakeQuestionsForm';
import PatientQueuePanel from '../../components/portal/PatientQueuePanel';
import PatientTimelinePanel from '../../components/portal/PatientTimelinePanel';
import PatientWaitlistPanel from '../../components/portal/PatientWaitlistPanel';
import type { AvailableSlot, PortalAppointment, PublicDoctor, User, WaitlistItem } from '../../types';

/** The patient's own calendar day. `toISOString()` would hand back yesterday's date just after midnight. */
function todayLocal() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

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
  const [intake, setIntake] = useState<{ slotId: string; doctorName: string; questions: IntakeQuestion[] } | null>(null);
  const [waitlist, setWaitlist] = useState<WaitlistItem[]>([]);
  const [section, setSection] = useState<'book' | 'appointments' | 'health' | 'records' | 'profile' | 'schedule' | 'clinical'>('book');
  const appointmentPageSize = 50;
  const refresh = () => {
    setLoading(true); setError(''); setAppointmentPage(1);
    const request = user.role === 'patient'
      ? Promise.all([api<PortalAppointment[]>(`/appointments/my?page=1&limit=${appointmentPageSize}`), api<PublicDoctor[]>('/doctors?page=1&limit=50'), api<WaitlistItem[]>('/waitlist/my').catch(()=>[] as WaitlistItem[])]).then(([items, list, waiting])=>{setAppointments(items);setDoctors(list);setWaitlist(waiting);setHasMoreAppointments(items.length === appointmentPageSize);})
      : api<PortalAppointment[]>(`/appointments/doctor/my?page=1&limit=${appointmentPageSize}`).then(items=>{setAppointments(items);setHasMoreAppointments(items.length === appointmentPageSize);});
    request.catch(e=>setError(e instanceof Error ? e.message : tr('Unable to load your workspace'))).finally(()=>setLoading(false));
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
      setError(e instanceof Error ? e.message : tr('Unable to load more appointments'));
    } finally { setBusy(''); }
  }
  useEffect(()=>{refresh();}, [user.role]);
  async function loadWaitlist() {
    try { setWaitlist(await api<WaitlistItem[]>('/waitlist/my')); }
    catch(e){ setError(e instanceof Error ? e.message : tr('Unable to load your waitlist')); }
  }
  /** A full day: the patient takes a place, and hears about it when a visit there is cancelled. */
  async function joinWaitlist(doctorId:string, date:string) {
    setBusy(`waitlist-${doctorId}`); setError(''); setNotice('');
    try {
      const result = await api<WaitlistItem & { openSlots: number; created: boolean }>('/waitlist', { method: 'POST', body: JSON.stringify({ doctorId, date }) });
      await loadWaitlist();
      setNotice(result.openSlots > 0 ? tr('There are still open times on this day. You can book one now.') : tr('You are on the waitlist for this day.'));
    } catch(e) { setError(e instanceof Error ? e.message : tr('Unable to join the waitlist')); }
    finally { setBusy(''); }
  }
  async function leaveWaitlist(id:string) {
    setBusy(`waitlist-${id}`); setError('');
    try { await api(`/waitlist/${id}`, { method: 'DELETE' }); await loadWaitlist(); setNotice(tr('Removed from the waitlist.')); }
    catch(e) { setError(e instanceof Error ? e.message : tr('Unable to leave the waitlist')); }
    finally { setBusy(''); }
  }
  async function loadSlots(doctorId:string) {
    const date = dates[doctorId] || todayLocal();
    setBusy(`slots-${doctorId}`); setError('');
    try { const result = await api<AvailableSlot[]>(`/doctors/${doctorId}/availability?date=${date}`); setSlots(prev=>({...prev,[doctorId]:result})); setDates(prev=>({...prev,[doctorId]:date})); }
    catch(e){setError(e instanceof Error ? e.message : tr('Unable to load availability'));} finally {setBusy('');}
  }
  /** New bookings first load the doctor's intake questions; with none, the booking goes straight through. */
  async function startBooking(slotId:string, doctor:PublicDoctor) {
    if (rescheduleFor) return book(slotId);
    setBusy(slotId); setError(''); setNotice('');
    try {
      const questions = await api<IntakeQuestion[]>(`/intake/questions?doctorId=${doctor._id}`);
      if (questions.length) { setIntake({ slotId, doctorName: doctor.userId?.fullName || tr('Clinic doctor'), questions }); setBusy(''); setTimeout(()=>document.querySelector('.intake-panel')?.scrollIntoView({behavior:'smooth'}),50); return; }
    } catch(e){setError(e instanceof Error ? e.message : tr('Booking failed')); setBusy(''); return;}
    setBusy(''); return book(slotId);
  }
  async function book(slotId:string, intakeAnswers?: {questionId:string;answers:string[]}[]) {
    setBusy(slotId); setError(''); setNotice('');
    try {
      if (rescheduleFor) { await api<PortalAppointment>(`/appointments/${rescheduleFor}/reschedule`,{method:'PATCH',body:JSON.stringify({timeSlotId:slotId})}); setNotice(tr('Appointment rescheduled successfully.')); setRescheduleFor(null); }
      else { await api<PortalAppointment>('/appointments',{method:'POST',body:JSON.stringify({timeSlotId:slotId,...(intakeAnswers?.length?{intakeAnswers}:{})})}); setNotice(tr('Appointment booked successfully.')); }
      setIntake(null); setSlots({}); refresh();
    } catch(e){setError(e instanceof Error ? e.message : (rescheduleFor ? tr('Rescheduling failed') : tr('Booking failed')));} finally {setBusy('');}
  }
  async function cancel(appointmentId:string) {
    setBusy(appointmentId); setError(''); setNotice('');
    try { await api<PortalAppointment>(`/appointments/${appointmentId}/cancel`,{method:'PATCH',body:JSON.stringify({})}); setNotice(tr('Appointment cancelled.')); refresh(); }
    catch(e){setError(e instanceof Error ? e.message : tr('Cancellation failed'));} finally {setBusy('');}
  }
  async function revert(appointment:PortalAppointment) {
    setBusy(appointment._id); setError(''); setNotice('');
    try { await api(`/appointments/${appointment._id}/revert`,{method:'POST'}); setNotice(tr('Last status change undone.')); refresh(); }
    catch(e){setError(e instanceof Error ? e.message : tr('Unable to undo that change'));} finally {setBusy('');}
  }
  async function advance(appointment:PortalAppointment, status:string) {
    setBusy(appointment._id); setError(''); setNotice('');
    try { await api<PortalAppointment>(`/appointments/${appointment._id}/doctor-status`,{method:'PATCH',body:JSON.stringify({status})}); setNotice(tr('Appointment status updated.')); refresh(); }
    catch(e){setError(e instanceof Error ? e.message : tr('Status update failed'));} finally {setBusy('');}
  }
  const patientSections = [
    { key: 'book' as const, label: tr('Book a visit'), title: tr('Book a visit'), hint: tr('Pick a doctor and a time that suits you.') },
    { key: 'appointments' as const, label: tr('My appointments'), title: tr('My appointments'), hint: tr('Every upcoming and past booking, with reschedule and cancel.') },
    { key: 'health' as const, label: tr('Health timeline'), title: tr('Health timeline'), hint: tr('Your visits, prescriptions and lab work in one line.') },
    { key: 'records' as const, label: tr('Records & invoices'), title: tr('Records & invoices'), hint: tr('Medical records, prescriptions, lab orders and payments.') },
    { key: 'profile' as const, label: tr('Profile & security'), title: tr('Profile & security'), hint: tr('Your details, password and language.') },
  ];
  const doctorSections = [
    { key: 'schedule' as const, label: tr('My schedule'), title: tr('My schedule'), hint: tr('Every visit assigned to you, with check-in and progress actions.') },
    { key: 'clinical' as const, label: tr('Clinical records'), title: tr('Clinical records'), hint: tr('Records, prescriptions, lab orders and invoices for your patients.') },
    { key: 'profile' as const, label: tr('Profile & security'), title: tr('Profile & security'), hint: tr('Your professional details, password and language.') },
  ];
  const sections = user.role === 'doctor' ? doctorSections : patientSections;
  const activeSection = sections.find((item) => item.key === section) ?? sections[0];
  const activeKey = activeSection.key;

  return <div className="portal-shell"><header className="portal-header"><div className="brand"><div className="brand-mark"><HeartPulse size={22}/></div><span>carepoint<span className="brand-dot">.</span></span></div><div className="portal-user"><LanguageSwitch/><span>{user.fullName} · {tr(user.role)}</span><PortalNotificationCenter/><button className="secondary-btn" onClick={onLogout}><LogOut size={15}/> {tr('Sign out')}</button></div></header>{<nav className="portal-sections" aria-label={tr('Sections')}>{sections.map((item) => <button key={item.key} type="button" className={`portal-tab${activeKey === item.key ? ' active' : ''}`} aria-current={activeKey === item.key ? 'page' : undefined} onClick={() => setSection(item.key)}>{item.label}</button>)}</nav>}
    <main className="portal-main"><div className="page-heading"><div><div className="eyebrow">{tr('PERSONAL WORKSPACE')}</div><h1>{activeSection.title}</h1><p>{activeSection.hint}</p></div><button className="secondary-btn" onClick={refresh}><Activity size={16}/> {tr('Refresh')}</button></div>
      {error && <div className="notice"><Activity size={17}/><span>{error}</span></div>}{notice && <div className="notice success-notice"><Check size={17}/><span>{notice}</span></div>}
      {activeKey === 'profile' && <ProfileSecurityPanel user={user} onLogout={onLogout} onProfileUpdated={onUserUpdate}/>}{user.role === 'doctor' && activeKey === 'schedule' && <><DoctorProfessionalProfilePanel/><DoctorSchedulePanel/></>}{(activeKey === 'appointments' || activeKey === 'schedule') && <section className="panel table-panel"><div className="panel-heading"><div><h2>{user.role==='patient' ? tr('Upcoming and previous bookings') : tr('Assigned appointments')}</h2><p>{appointments.length} {tr('records')}</p></div></div>
        {loading ? <div className="empty-state">{tr('Loading appointments…')}</div> : !appointments.length ? <div className="empty-state">{tr('No appointments yet.')}</div> : <div className="table-overflow"><table><thead><tr><th>{user.role==='patient'?tr('Doctor'):tr('Patient')}</th><th>{tr('Date & time')}</th><th>{tr('Reason')}</th><th>{tr('Status')}</th><th>{tr('Action')}</th></tr></thead><tbody>{appointments.map(a=><tr key={a._id}><td data-label={user.role==='patient'?tr('Doctor'):tr('Patient')}><strong>{user.role==='patient' ? a.doctorId?.userId?.fullName ?? tr('Doctor') : a.patientId?.fullName ?? tr('Patient')}</strong></td><td data-label={tr('Date & time')}>{fmtDateTime(a.startAt)}</td><td data-label={tr('Reason')}>{a.reason || '—'}{user.role==='doctor' && !!a.redFlags?.length && <div className="red-flag-badge">{tr('Red flag')}: {a.redFlags.map(f=>f.answer).join(' · ')}</div>}{user.role==='doctor' && a.intakeSummary && <p className="intake-summary" dir="auto">{a.intakeSummary}</p>}{user.role==='doctor' && !!a.intakeAnswers?.length && <div className="intake-answers"><strong>{tr('Patient intake answers')}</strong><ul>{a.intakeAnswers.map(x=><li key={x.questionId}><span dir="auto">{x.question}</span><b dir="auto">{x.answers.join(' · ')}</b></li>)}</ul></div>}</td><td data-label={tr('Status')}><span className={`status status-${a.status.replaceAll('_','-')}`}><i/>{tr(a.status.replaceAll('_',' '))}</span></td><td data-label={tr('Action')}>{user.role==='patient' && a.status==='confirmed' && new Date(a.startAt)>new Date() ? <><button className="text-link" disabled={!!busy} onClick={()=>{setRescheduleFor(a._id);setSection('book');setNotice(tr('Choose a doctor and available time below to reschedule this booking.'));setTimeout(()=>document.querySelector('.portal-doctors')?.scrollIntoView({behavior:'smooth'}),60);}}>{tr('Reschedule')}</button><button className="text-link danger-link" disabled={!!busy} onClick={()=>cancel(a._id)}>{tr('Cancel')}</button></> : user.role==='doctor' && ({confirmed:'checked_in',checked_in:'in_progress',in_progress:'completed'} as Record<string,string>)[a.status] ? <div className="row-actions"><button className="text-link" disabled={busy===a._id} onClick={()=>advance(a,({confirmed:'checked_in',checked_in:'in_progress',in_progress:'completed'} as Record<string,string>)[a.status])}>{tr('Mark')} {tr(({confirmed:'checked in',checked_in:'in progress',in_progress:'completed'} as Record<string,string>)[a.status])}</button>{a.status!=='confirmed' && <button className="text-link" disabled={busy===a._id} title={tr('Takes the last status change back.')} onClick={()=>void revert(a)}>{tr('Undo')}</button>}</div> : '—'}</td></tr>)}</tbody></table></div>}
        {hasMoreAppointments && <div className="load-more-row"><button className="secondary-btn" disabled={busy === 'appointments-more'} onClick={loadMoreAppointments}>{busy === 'appointments-more' ? tr('Loading…') : tr('Load older appointments')}</button></div>}
      </section>
      }{user.role==='patient' && activeKey==='appointments' && <PatientQueuePanel appointments={appointments}/>}
      {user.role==='patient' && activeKey==='health' && <PatientTimelinePanel/>}
      {(activeKey === 'records' || activeKey === 'clinical') && <ClinicalWorkspace role={user.role as 'doctor' | 'patient'} appointments={appointments}/>}
      {user.role==='patient' && intake && <IntakeQuestionsForm doctorName={intake.doctorName} questions={intake.questions} busy={!!busy} onCancel={()=>setIntake(null)} onSubmit={(answers)=>book(intake.slotId, answers)}/>}
      {user.role==='patient' && activeKey==='book' && <section className="portal-doctors"><div className="panel-heading"><div><h2>{rescheduleFor ? tr('Choose a new appointment time') : tr('Find a doctor')}</h2><p>{rescheduleFor ? tr('Select any available slot below. Your existing booking will be moved only if the new slot can be reserved.') : tr('Choose a date to see available appointment times.')}</p>{rescheduleFor && <button className="text-link" onClick={()=>setRescheduleFor(null)}>{tr('Exit rescheduling')}</button>}</div></div><div className="doctor-card-grid">{doctors.map(doctor=>{const date=dates[doctor._id] || todayLocal();return <article className="panel doctor-card" key={doctor._id}><div className="doctor-card-avatar"><Stethoscope size={22}/></div><h3>{doctor.userId?.fullName || tr('Clinic doctor')}</h3><p>{(doctor.specialtyIds||[]).map(s=>trValue(s.name, s.nameAr)).filter(Boolean).join(' · ') || tr('Medical specialist')}</p>{doctor.rating && doctor.rating.reviewCount > 0 && <p className="doctor-rating">★ {doctor.rating.averageRating.toFixed(1)} · {doctor.rating.reviewCount} {tr('reviews')}</p>}{doctor.consultationFee!=null && <strong className="doctor-fee">{tr('Consultation fee:')} {money(doctor.consultationFee)}</strong>}<label className="date-field">{tr('Appointment date')}<input type="date" min={todayLocal()} value={date} onChange={e=>setDates(prev=>({...prev,[doctor._id]:e.target.value}))}/></label><button className="primary-btn full-btn" disabled={busy===`slots-${doctor._id}`} onClick={()=>loadSlots(doctor._id)}>{busy===`slots-${doctor._id}`?tr('Loading…'):tr('Check availability')}</button>{slots[doctor._id] && <div className="slot-list">{slots[doctor._id].length ? slots[doctor._id].map(slot=><button className="slot-button" key={slot._id} disabled={!!busy} onClick={()=>startBooking(slot._id, doctor)}>{fmtTime(slot.startAt)} · {rescheduleFor ? tr('Reschedule') : tr('Book')}</button>) : <div className="slot-empty"><p className="muted">{tr('No available times for this date.')}</p><p className="muted">{tr('This day is full. Join the waitlist and we will notify you when a time opens up.')}</p><button className="secondary-btn full-btn" disabled={!!busy} onClick={()=>void joinWaitlist(doctor._id, date)}>{tr('Join the waitlist')}</button></div>}</div>}</article>})}{!doctors.length && !loading && <div className="empty-state">{tr('No doctors are currently accepting appointments. Please check back later.')}</div>}</div><PatientWaitlistPanel items={waitlist} busy={busy} onLeave={(id)=>void leaveWaitlist(id)}/></section>}
    </main></div>;
}
