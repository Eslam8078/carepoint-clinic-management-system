import { getLang, tr, fmtTime, fmtDate } from '../../lib/i18n';
import { useEffect, useState } from 'react';
import { Activity, CalendarCheck, CalendarDays, Check, ChevronRight, Clock3, HeartPulse, Plus, Stethoscope, Users } from 'lucide-react';
import { api } from '../../api';
import { initials } from '../../lib/identity';
import StatCard from '../../components/dashboard/StatCard';
import type { AppointmentRow, Dashboard, User } from '../../types';

/** A greeting that matches the clock, not a fixed "Good morning" at 9pm. */
function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return tr('Good morning,');
  if (hour < 18) return tr('Good afternoon,');
  return tr('Good evening,');
}

export default function OverviewPage({ user }: { user: User }) {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [apiError, setApiError] = useState('');
  useEffect(() => {
    Promise.all([
      api<Dashboard>('/admin/dashboard'),
      api<AppointmentRow[]>('/appointments/admin/all?page=1&limit=5'),
    ]).then(([summary, recent]) => { setDashboard(summary); setAppointments(recent); setApiError(''); })
      .catch(e => setApiError(e instanceof Error ? e.message : tr('Unable to load live clinic data')));
  }, []);
  const stats = [
    { label: tr('Total patients'), value: dashboard?.patients.toLocaleString() ?? '—', change: tr('Live data'), icon: Users, tone: 'tone-purple' },
    { label: tr('Active doctors'), value: dashboard?.doctors.toLocaleString() ?? '—', change: tr('Live data'), icon: Stethoscope, tone: 'tone-blue' },
    { label: tr('Total appointments'), value: dashboard?.totalAppointments.toLocaleString() ?? '—', change: tr('Live data'), icon: CalendarCheck, tone: 'tone-orange' },
    { label: tr('Upcoming visits'), value: dashboard?.upcomingAppointments.toLocaleString() ?? '—', change: tr('Live data'), icon: Clock3, tone: 'tone-green' },
  ];
  const today = new Intl.DateTimeFormat(getLang() === 'ar' ? 'ar-EG' : undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date());
  const statuses = dashboard?.statusCounts ?? [];
  const maxStatusCount = Math.max(1, ...statuses.map(item => item.count));
  return <div className="page">
    <div className="page-heading"><div><div className="eyebrow">{today.toUpperCase()}</div><h1>{greeting()} {user.fullName.split(' ')[0]} <span className="wave">✳</span></h1><p>{tr('Here’s what’s happening at your clinic today.')}</p></div><button className="primary-btn" onClick={()=>location.href='/appointments'}><Plus size={17}/> {tr('View appointments')}</button></div>
    {apiError && <div className="notice"><Activity size={17}/><span>{tr('Could not load live data:')} {apiError}{tr('. Check the API connection and your account permissions.')}</span></div>}
    <section className="stat-grid">{stats.map(s=><StatCard key={s.label} {...s}/>)}</section>
    <section className="content-grid">
      <article className="panel appointments-panel">
        <div className="panel-heading"><div><h2>{tr('Appointment status')}</h2><p>{tr('Current distribution across all bookings')}</p></div></div>
        {statuses.length ? <div className="status-breakdown">{statuses.map(item => <div className="status-breakdown-row" key={item._id}><div className="status-row-main"><span className={`status status-${item._id.replaceAll('_','-')}`}><i/>{tr(item._id.replaceAll('_',' '))}</span><span className="status-meter"><i style={{width:`${Math.max(4, item.count / maxStatusCount * 100)}%`}}/></span></div><strong>{item.count.toLocaleString()}</strong></div>)}</div> : <div className="empty-state">{tr('Status metrics will appear when appointment data is available.')}</div>}
      </article>
      <article className="panel schedule-panel">
        <div className="panel-heading"><div><h2>{tr('Scheduling health')}</h2><p>{tr('Booking capacity at a glance')}</p></div><CalendarDays size={19}/></div>
        <div className="schedule-total"><div className="schedule-total-icon"><CalendarCheck size={19}/></div><div><strong>{dashboard?.upcomingAppointments.toLocaleString() ?? '—'} {tr('upcoming visits')}</strong><span>{tr('Confirmed and checked-in appointments')}</span></div></div>
        <div className="schedule-track"><div className="track-content"><div className="schedule-event event-teal"><strong>{tr('Conflict prevention')}</strong><span>{tr('Unique time-slot index and transactional booking')}</span></div></div><div className="track-content"><div className="schedule-event event-lilac"><strong>{tr('Schedule management')}</strong><span>{tr('Doctor availability and generated appointment slots')}</span></div></div></div>
        <button className="text-link" onClick={()=>location.href='/appointments'}>{tr('Open appointment list')} <ChevronRight size={16}/></button>
      </article>
    </section>
    <section className="panel table-panel">
      <div className="panel-heading table-heading"><div><h2>{tr('Recent appointments')}</h2><p>{tr('Latest bookings recorded by the system')}</p></div><button className="secondary-btn" onClick={()=>location.href='/appointments'}>{tr('View all')} <ChevronRight size={16}/></button></div>
      <div className="table-overflow"><table><thead><tr><th>{tr('Patient')}</th><th>{tr('Appointment ID')}</th><th>{tr('Practitioner')}</th><th>{tr('Date & time')}</th><th>{tr('Status')}</th></tr></thead><tbody>
        {appointments.map(a => <tr key={a._id}><td><div className="patient-cell"><span className="avatar avatar-purple">{initials(a.patientId?.fullName ?? tr('Patient'))}</span><div><strong>{a.patientId?.fullName ?? tr('Unknown patient')}</strong><small>{a.patientId?.email ?? ''}</small></div></div></td><td className="id-cell">{a._id.slice(-8).toUpperCase()}</td><td>{a.doctorId?.userId?.fullName ?? tr('Unassigned')}</td><td><strong>{fmtTime(a.startAt)}</strong><small className="date-sub">{fmtDate(a.startAt)}</small></td><td><span className={`status status-${a.status.replaceAll('_','-')}`}><i/>{tr(a.status.replaceAll('_',' '))}</span></td></tr>)}
        {!appointments.length && <tr><td colSpan={5} className="empty-state">{apiError ? tr('Recent appointments could not be loaded.') : tr('No appointments to display yet.')}</td></tr>}
      </tbody></table></div>
      <div className="table-footer"><span>{tr('Showing')} <strong>{appointments.length}</strong> {tr('recent records')}</span><button className="secondary-btn" onClick={()=>location.href='/appointments'}>{tr('Manage appointments')} <ChevronRight size={16}/></button></div>
    </section>
    <footer className="footer"><span>© {new Date().getFullYear()} {tr('Carepoint Health Systems')}</span><span><i className="online-dot"/> {tr('Clinic workspace')}</span><span>{tr('Designed for better care')} <HeartPulse size={14}/></span></footer>
  </div>;
}
