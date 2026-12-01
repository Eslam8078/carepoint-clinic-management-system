import { useState, type FormEvent } from 'react';
import { ChevronRight, HeartPulse, ShieldCheck } from 'lucide-react';
import { api } from '../../api';
import type { User } from '../../types';

export default function LoginForm({ onLogin }: { onLogin: (user: User, token: string) => void }) {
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
      const result = await api<{ user: User; token: string }>(registerMode ? '/auth/register' : '/auth/login', {
        method: 'POST', body: JSON.stringify(registerMode ? { fullName, email, password, phone: phone || undefined } : { email, password }),
      });
      sessionStorage.setItem('clinic_token', result.token);
      onLogin(result.user, result.token);
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to sign in'); }
    finally { setBusy(false); }
  }
  return <div className="login-shell">
    <div className="login-brand"><div className="brand-mark"><HeartPulse size={24}/></div><span>carepoint<span className="brand-dot">.</span></span></div>
    <div className="login-card">
      <div className="eyebrow">CLINIC WORKSPACE</div>
      <h1>{registerMode ? 'Create your account' : 'Welcome back'}</h1><p className="muted">{registerMode ? 'Register as a patient to book appointments online.' : 'Sign in to continue to your clinic workspace.'}</p>
      <form onSubmit={submit} className="login-form">
        {registerMode && <label>Full name<input type="text" autoComplete="name" value={fullName} onChange={e=>setFullName(e.target.value)} minLength={2} maxLength={100} required /></label>}
        <label>Email address<input type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required /></label>
        {registerMode && <label>Phone number (optional)<input type="tel" autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value)} maxLength={30} /></label>}
        <label>Password<input type="password" autoComplete={registerMode ? 'new-password' : 'current-password'} value={password} onChange={e=>setPassword(e.target.value)} minLength={registerMode ? 12 : 1} maxLength={128} required /></label>
        {registerMode && <small className="muted">Use at least 12 characters for your password.</small>}
        {error && <div className="error-box" role="alert">{error}</div>}
        <button className="primary-btn full-btn" disabled={busy}>{busy ? 'Please wait…' : registerMode ? 'Create account' : 'Sign in'} <ChevronRight size={17}/></button>
      </form>
      <div className="login-foot"><ShieldCheck size={16}/> Secure, role-based access</div>
      <button type="button" className="text-link auth-toggle" onClick={()=>{setRegisterMode(v=>!v);setError('');}}>{registerMode ? 'Already registered? Sign in' : 'New patient? Create an account'}</button>
    </div>
    <p className="login-note">A calmer way to care. Built for your clinic.</p>
  </div>;
}
