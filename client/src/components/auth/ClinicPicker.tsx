import { useEffect, useState } from 'react';
import { LogOut, MapPin } from 'lucide-react';
import { api, type Membership } from '../../api';
import { t, tr, type Lang } from '../../lib/i18n';
import type { PublicClinic } from './LoginForm';

type Props = {
  memberships: Membership[];
  lang: Lang;
  onPick: (m: Membership) => void;
  /** Called after the signed-in account joins a clinic, so the app can enter it straight away. */
  onJoined?: (m: Membership) => void;
  onLogout?: () => void;
};

export default function ClinicPicker({ memberships, lang, onPick, onJoined, onLogout }: Props) {
  const [selected, setSelected] = useState(memberships[0]?.clinicId ?? '');
  const [clinics, setClinics] = useState<PublicClinic[]>([]);
  const [loading, setLoading] = useState(!memberships.length);
  const [joining, setJoining] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (memberships.length) return;
    let cancelled = false;
    api<PublicClinic[]>('/clinics/public')
      .then((list) => { if (!cancelled) setClinics(list); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : tr('We could not load the clinic list.')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [memberships.length]);

  async function join(clinic: PublicClinic) {
    setJoining(clinic._id); setError('');
    try {
      await api(`/clinics/${clinic._id}/join`, { method: 'POST', body: JSON.stringify({}) });
      const membership: Membership = { clinicId: clinic._id, clinicName: clinic.name, timezone: clinic.timezone ?? 'Africa/Cairo', role: 'patient' };
      if (onJoined) onJoined(membership); else onPick(membership);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('We could not join this clinic. Please try again.'));
    } finally { setJoining(''); }
  }

  const signOut = onLogout && <button type="button" className="text-link auth-toggle" onClick={onLogout}><LogOut size={14} /> {t(lang, 'signOut')}</button>;

  if (!memberships.length) {
    return <div className="login-card clinic-join">
      <div className="eyebrow">{tr('ONE STEP LEFT')}</div>
      <h1>{tr('Join a clinic')}</h1>
      <p className="muted">{tr('Your account is ready. Choose the clinic you want to book with.')}</p>
      {error && <div className="error-box" role="alert">{error}</div>}
      {loading ? <p className="muted">{tr('Loading clinics…')}</p> : clinics.length ? <div className="join-list">
        {clinics.map((clinic) => <div className="join-row" key={clinic._id}>
          <div>
            <strong>{clinic.name}</strong>
            <small><MapPin size={12} /> {clinic.timezone?.replace('_', ' ')}</small>
          </div>
          <button className="primary-btn" disabled={joining === clinic._id} onClick={() => join(clinic)}>{joining === clinic._id ? t(lang, 'wait') : tr('Join')}</button>
        </div>)}
      </div> : <p className="muted">{tr('No clinic is open for registration right now.')}</p>}
      {signOut}
    </div>;
  }

  return <div className="login-card">
    <h1>{t(lang, 'chooseClinic')}</h1><p className="muted">{t(lang, 'chooseClinicHint')}</p>
    <form className="login-form" onSubmit={(e) => { e.preventDefault(); const m = memberships.find((x) => x.clinicId === selected); if (m) onPick(m); }}>
      <label>{t(lang, 'chooseClinic')}
        <select value={selected} onChange={(e) => setSelected(e.target.value)}>
          {memberships.map((m) => <option key={m.clinicId} value={m.clinicId}>{m.clinicName} ({m.role})</option>)}
        </select>
      </label>
      <button className="primary-btn full-btn">{t(lang, 'continue')}</button>
    </form>
    {signOut}
  </div>;
}
