import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ChevronRight, ShieldCheck } from 'lucide-react';
import { api, setAccessToken, type Membership } from '../../api';
import { t, tr, type Lang } from '../../lib/i18n';
import type { User } from '../../types';
import AuthFrame from './AuthFrame';

export type PublicClinic = { _id: string; name: string; slug: string; timezone?: string };

type Props = {
  onLogin: (user: User, memberships: Membership[]) => void;
  lang?: Lang;
  onToggleLang?: () => void;
  onForgot?: () => void;
};

export default function LoginForm({ onLogin, lang = 'en', onToggleLang, onForgot }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [registerMode, setRegisterMode] = useState(false);
  const [clinics, setClinics] = useState<PublicClinic[]>([]);
  const [clinicId, setClinicId] = useState('');
  const [clinicsLoading, setClinicsLoading] = useState(true);
  const [clinicsFailed, setClinicsFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  /** A new patient account has to land inside a clinic, so the list is loaded up front and retried once. */
  const loadClinics = useCallback(async () => {
    setClinicsLoading(true); setClinicsFailed(false);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const list = await api<PublicClinic[]>('/clinics/public');
        setClinics(list);
        setClinicId((current) => current || (list.length === 1 ? list[0]._id : ''));
        setClinicsLoading(false);
        return;
      } catch {
        if (attempt === 0) await new Promise((resolve) => { setTimeout(resolve, 1200); });
      }
    }
    setClinicsFailed(true); setClinicsLoading(false);
  }, []);

  useEffect(() => { void loadClinics(); }, [loadClinics]);

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      if (registerMode && clinics.length && !clinicId) throw new Error(tr('Choose the clinic you want to book with.'));
      const result = await api<{ user: User; token: string; memberships: Membership[] }>(registerMode ? '/auth/register' : '/auth/login', {
        method: 'POST',
        body: JSON.stringify(registerMode
          ? { fullName, email, password, phone: phone || undefined, clinicId: clinicId || undefined }
          : { email, password }),
      });
      setAccessToken(result.token);
      onLogin(result.user, result.memberships ?? []);
    } catch (err) { setError(err instanceof Error ? err.message : tr('Unable to sign in')); }
    finally { setBusy(false); }
  }

  return <AuthFrame>
    <div className="login-card">
      <div className="eyebrow">{tr('CLINIC WORKSPACE')}</div>
      <h1>{registerMode ? t(lang, 'create') : t(lang, 'welcome')}</h1>
      <p className="muted">{registerMode ? tr('Register as a patient to book appointments online.') : tr('Sign in to continue to your clinic workspace.')}</p>
      <form onSubmit={submit} className="login-form">
        {registerMode && <label>{t(lang, 'fullName')}<input type="text" autoComplete="name" value={fullName} onChange={e => setFullName(e.target.value)} minLength={2} maxLength={100} required /></label>}
        <label>{t(lang, 'email')}<input type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required /></label>
        {registerMode && <label>{tr('Phone number (optional)')}<input type="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} maxLength={30} /></label>}
        <label>{t(lang, 'password')}<input type="password" autoComplete={registerMode ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} minLength={registerMode ? 12 : 1} maxLength={128} required /></label>
        {registerMode && <small className="muted">{tr('Use at least 12 characters for your password.')}</small>}
        {registerMode && (clinicsLoading || clinicsFailed || clinics.length > 0) && <label>{tr('Clinic')}
          <select value={clinicId} onChange={e => setClinicId(e.target.value)} disabled={clinicsLoading || clinicsFailed} required>
            {clinicsLoading && <option value="">{tr('Loading clinics…')}</option>}
            {clinicsFailed && <option value="">{tr('Clinic list unavailable')}</option>}
            {clinics.length > 1 && <option value="">{tr('Select a clinic')}</option>}
            {clinics.map((clinic) => <option key={clinic._id} value={clinic._id}>{clinic.name}</option>)}
          </select>
          {clinicsFailed && <small className="muted">{tr('We could not load the clinic list.')} <button type="button" className="text-link" onClick={() => void loadClinics()}>{tr('Retry')}</button></small>}
        </label>}
        {error && <div className="error-box" role="alert">{error}</div>}
        <button className="primary-btn full-btn" disabled={busy}>{busy ? t(lang, 'wait') : registerMode ? t(lang, 'createBtn') : t(lang, 'signIn')} <ChevronRight size={17} /></button>
      </form>
      <div className="login-foot"><ShieldCheck size={16} /> {tr('Secure, role-based access')}</div>
      {!registerMode && onForgot && <button type="button" className="text-link auth-toggle" onClick={onForgot}>{t(lang, 'forgot')}</button>}
      <button type="button" className="text-link auth-toggle" onClick={() => { setRegisterMode(v => !v); setError(''); }}>{registerMode ? t(lang, 'haveAccount') : t(lang, 'newPatient')}</button>
      {onToggleLang && <button type="button" className="text-link auth-lang" onClick={onToggleLang}>{t(lang, 'language')}</button>}
    </div>
  </AuthFrame>;
}
