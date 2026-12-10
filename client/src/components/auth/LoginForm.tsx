import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ChevronRight, ShieldCheck } from 'lucide-react';
import { api, setAccessToken, type Membership } from '../../api';
import { t, tr, type Lang } from '../../lib/i18n';
import { aboutHref } from '../../lib/clinic';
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
  /** Every field is checked at once, so the form never reveals its complaints one at a time. */
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const clearFieldError = (key: string) => setFieldErrors((prev) => { if (!prev[key]) return prev; const next = { ...prev }; delete next[key]; return next; });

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

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (registerMode && fullName.trim().length < 2) next.fullName = tr('Enter your full name.');
    if (!email.trim()) next.email = tr('Enter your email address.');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = tr('Enter a valid email address.');
    if (!password) next.password = tr('Enter your password.');
    else if (registerMode && password.length < 12) next.password = tr('Use at least 12 characters for your password.');
    if (registerMode && clinics.length && !clinicId) next.clinic = tr('Choose the clinic you want to book with.');
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    if (!validate()) return;
    setBusy(true);
    try {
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
      <form onSubmit={submit} className="login-form" noValidate>
        {registerMode && <label>{t(lang, 'fullName')}<input type="text" autoComplete="name" value={fullName} aria-invalid={!!fieldErrors.fullName} aria-describedby={fieldErrors.fullName ? 'err-fullName' : undefined} onChange={e => { setFullName(e.target.value); clearFieldError('fullName'); }} minLength={2} maxLength={100} required />{fieldErrors.fullName && <small className="field-error" id="err-fullName">{fieldErrors.fullName}</small>}</label>}
        <label>{t(lang, 'email')}<input type="email" autoComplete="username" value={email} aria-invalid={!!fieldErrors.email} aria-describedby={fieldErrors.email ? 'err-email' : undefined} onChange={e => { setEmail(e.target.value); clearFieldError('email'); }} required />{fieldErrors.email && <small className="field-error" id="err-email">{fieldErrors.email}</small>}</label>
        {registerMode && <label>{tr('Phone number (optional)')}<input type="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} maxLength={30} /></label>}
        <label>{t(lang, 'password')}<input type="password" autoComplete={registerMode ? 'new-password' : 'current-password'} value={password} aria-invalid={!!fieldErrors.password} aria-describedby={fieldErrors.password ? 'err-password' : undefined} onChange={e => { setPassword(e.target.value); clearFieldError('password'); }} minLength={registerMode ? 12 : 1} maxLength={128} required />{fieldErrors.password ? <small className="field-error" id="err-password">{fieldErrors.password}</small> : registerMode ? <small className="muted">{tr('Use at least 12 characters for your password.')}</small> : null}</label>
        {registerMode && (clinicsLoading || clinicsFailed || clinics.length > 0) && <label>{tr('Clinic')}
          <select value={clinicId} aria-invalid={!!fieldErrors.clinic} onChange={e => { setClinicId(e.target.value); clearFieldError('clinic'); }} disabled={clinicsLoading || clinicsFailed} required>
            {clinicsLoading && <option value="">{tr('Loading clinics…')}</option>}
            {clinicsFailed && <option value="">{tr('Clinic list unavailable')}</option>}
            {clinics.length > 1 && <option value="">{tr('Select a clinic')}</option>}
            {clinics.map((clinic) => <option key={clinic._id} value={clinic._id}>{clinic.name}</option>)}
          </select>
          {clinicsFailed && <small className="muted">{tr('We could not load the clinic list.')} <button type="button" className="text-link" onClick={() => void loadClinics()}>{tr('Retry')}</button></small>}
          {fieldErrors.clinic && <small className="field-error">{fieldErrors.clinic}</small>}
        </label>}
        {error && <div className="error-box" role="alert">{error}</div>}
        <button className="primary-btn full-btn" disabled={busy}>{busy ? t(lang, 'wait') : registerMode ? t(lang, 'createBtn') : t(lang, 'signIn')} <ChevronRight size={17} /></button>
      </form>
      <div className="login-foot"><ShieldCheck size={16} /> {tr('Secure, role-based access')}</div>
      {!registerMode && onForgot && <button type="button" className="text-link auth-toggle" onClick={onForgot}>{t(lang, 'forgot')}</button>}
      <button type="button" className="text-link auth-toggle" onClick={() => { setRegisterMode(v => !v); setError(''); setFieldErrors({}); }}>{registerMode ? t(lang, 'haveAccount') : t(lang, 'newPatient')}</button>
      {onToggleLang && <button type="button" className="text-link auth-lang" onClick={onToggleLang}>{t(lang, 'language')}</button>}
      <a className="text-link auth-toggle" href={aboutHref()}>{tr('About the clinic')}</a>
    </div>
  </AuthFrame>;
}
