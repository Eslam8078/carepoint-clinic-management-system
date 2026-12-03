import { useState, type FormEvent } from 'react';
import { ChevronRight, HeartPulse, ShieldCheck } from 'lucide-react';
import { api, setAccessToken, type Membership } from '../../api';
import { t, tr, type Lang } from '../../lib/i18n';
import type { User } from '../../types';

export default function LoginForm({ onLogin, lang = 'en', onToggleLang }: { onLogin: (user: User, memberships: Membership[]) => void; lang?: Lang; onToggleLang?: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [registerMode, setRegisterMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const result = await api<{ user: User; token: string; memberships: Membership[] }>(registerMode ? '/auth/register' : '/auth/login', {
        method: 'POST', body: JSON.stringify(registerMode ? { fullName, email, password, phone: phone || undefined } : { email, password }),
      });
      setAccessToken(result.token);
      onLogin(result.user, result.memberships ?? []);
    } catch (err) { setError(err instanceof Error ? err.message : tr('Unable to sign in')); }
    finally { setBusy(false); }
  }
  return <div className="login-shell">
    <div className="login-brand"><div className="brand-mark"><HeartPulse size={24}/></div><span>carepoint<span className="brand-dot">.</span></span></div>
    <div className="login-card">
      <div className="eyebrow">{tr('CLINIC WORKSPACE')}</div>
      <h1>{registerMode ? t(lang,'create') : t(lang,'welcome')}</h1><p className="muted">{registerMode ? tr('Register as a patient to book appointments online.') : tr('Sign in to continue to your clinic workspace.')}</p>
      <form onSubmit={submit} className="login-form">
        {registerMode && <label>{t(lang,'fullName')}<input type="text" autoComplete="name" value={fullName} onChange={e=>setFullName(e.target.value)} minLength={2} maxLength={100} required /></label>}
        <label>{t(lang,'email')}<input type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required /></label>
        {registerMode && <label>{tr('Phone number (optional)')}<input type="tel" autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value)} maxLength={30} /></label>}
        <label>{t(lang,'password')}<input type="password" autoComplete={registerMode ? 'new-password' : 'current-password'} value={password} onChange={e=>setPassword(e.target.value)} minLength={registerMode ? 12 : 1} maxLength={128} required /></label>
        {registerMode && <small className="muted">{tr('Use at least 12 characters for your password.')}</small>}
        {error && <div className="error-box" role="alert">{error}</div>}
        <button className="primary-btn full-btn" disabled={busy}>{busy ? t(lang,'wait') : registerMode ? t(lang,'createBtn') : t(lang,'signIn')} <ChevronRight size={17}/></button>
      </form>
      <div className="login-foot"><ShieldCheck size={16}/> {tr('Secure, role-based access')}</div>
      <button type="button" className="text-link auth-toggle" onClick={()=>{setRegisterMode(v=>!v);setError('');}}>{registerMode ? t(lang,'haveAccount') : t(lang,'newPatient')}</button>
      {onToggleLang && <button type="button" className="text-link" onClick={onToggleLang}>{t(lang,'language')}</button>}
    </div>
    <p className="login-note">{tr('A calmer way to care. Built for your clinic.')}</p>
  </div>;
}
