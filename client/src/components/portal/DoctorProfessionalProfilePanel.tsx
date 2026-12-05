import { tr, trValue } from '../../lib/i18n';
import { useEffect, useState, type FormEvent } from 'react';
import { BriefcaseBusiness, Save } from 'lucide-react';
import { api } from '../../api';

type DoctorProfile = { bio?: string; consultationDurationMinutes: number; specialtyIds?: Array<{ name?: string; nameAr?: string }> };
type DoctorStatistics = { totalAppointments: number; upcomingAppointments: number; completedVisits: number; uniquePatients: number; averageRating: number; reviewCount: number };

export default function DoctorProfessionalProfilePanel() {
  const [profile, setProfile] = useState<DoctorProfile | null>(null);
  const [statistics, setStatistics] = useState<DoctorStatistics | null>(null);
  const [bio, setBio] = useState('');
  const [duration, setDuration] = useState(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setError('');
    try {
      const [data, stats] = await Promise.all([
        api<DoctorProfile>('/doctors/me/profile'),
        api<DoctorStatistics>('/doctors/me/statistics'),
      ]);
      setProfile(data); setStatistics(stats); setBio(data.bio ?? ''); setDuration(data.consultationDurationMinutes ?? 30);
    } catch (err) { setError(err instanceof Error ? err.message : tr('Unable to load professional profile.')); }
  }
  useEffect(() => { void load(); }, []);

  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const data = await api<DoctorProfile>('/doctors/me/profile', { method: 'PATCH', body: JSON.stringify({ bio, consultationDurationMinutes: duration }) });
      setProfile(data); setNotice(tr('Professional profile updated.'));
    } catch (err) { setError(err instanceof Error ? err.message : tr('Unable to update professional profile.')); }
    finally { setBusy(false); }
  }

  return <section className="panel settings-card doctor-profile-panel">
    {statistics && <div className="stat-grid doctor-stat-grid">
      <article className="stat-card"><div className="stat-top">{tr('Total appointments')}</div><div className="stat-value">{statistics.totalAppointments}</div><div className="stat-bottom">{tr('All recorded visits')}</div></article>
      <article className="stat-card"><div className="stat-top">{tr('Upcoming')}</div><div className="stat-value">{statistics.upcomingAppointments}</div><div className="stat-bottom">{tr('Confirmed future bookings')}</div></article>
      <article className="stat-card"><div className="stat-top">{tr('Completed visits')}</div><div className="stat-value">{statistics.completedVisits}</div><div className="stat-bottom">{tr('Completed appointments')}</div></article>
      <article className="stat-card"><div className="stat-top">{tr('Patients seen')}</div><div className="stat-value">{statistics.uniquePatients}</div><div className="stat-bottom">{tr('Distinct patient accounts')}</div></article>
      <article className="stat-card"><div className="stat-top">{tr('Approved rating')}</div><div className="stat-value">{statistics.reviewCount ? statistics.averageRating.toFixed(1) : '—'}</div><div className="stat-bottom">{statistics.reviewCount} {tr('approved reviews')}</div></article>
    </div>}
    <div className="settings-card-head"><span className="settings-icon"><BriefcaseBusiness size={18}/></span><div><h2>{tr('Professional profile')}</h2><p>{tr('Keep your public doctor profile and appointment duration accurate.')}</p></div></div>
    {profile && <p className="muted">{tr('Specialties:')} {profile.specialtyIds?.map(item => trValue(item.name, item.nameAr)).filter(Boolean).join(', ') || tr('Managed by the clinic administrator')}</p>}
    <form className="profile-form" onSubmit={save}>
      <label>{tr('Professional biography')}<textarea value={bio} onChange={e=>setBio(e.target.value)} maxLength={2000} rows={4}/></label>
      <label>{tr('Appointment duration (minutes)')}<input type="number" min={10} max={180} step={5} value={duration} onChange={e=>setDuration(Number(e.target.value))} required/></label>
      <button className="primary-btn" disabled={busy || !profile}><Save size={16}/> {busy ? tr('Saving…') : tr('Save professional profile')}</button>
    </form>
    {error && <div className="notice error-box" role="alert">{error}</div>}
    {notice && <div className="notice success-notice" role="status">{notice}</div>}
  </section>;
}
