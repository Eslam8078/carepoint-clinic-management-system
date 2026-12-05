import { useState, type FormEvent } from 'react';
import { ArrowLeft, ChevronRight, MailCheck } from 'lucide-react';
import { api } from '../../api';
import { tr } from '../../lib/i18n';
import AuthFrame from './AuthFrame';

/** Password reset: request a link by email, or set a new password when the link carries a token. */
export default function PasswordReset({ token, onBack }: { token?: string; onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(false);

  async function requestLink(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try { await api('/auth/password-reset/request', { method: 'POST', body: JSON.stringify({ email }) }); setSent(true); }
    catch (err) { setError(err instanceof Error ? err.message : tr('We could not send the reset link. Please try again.')); }
    finally { setBusy(false); }
  }

  async function setNewPassword(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      if (password !== confirm) throw new Error(tr('Passwords do not match.'));
      await api('/auth/password-reset/confirm', { method: 'POST', body: JSON.stringify({ token, newPassword: password }) });
      setDone(true);
    } catch (err) { setError(err instanceof Error ? err.message : tr('We could not update your password. Please request a new link.')); }
    finally { setBusy(false); }
  }

  return <AuthFrame>
    <div className="login-card">
      <div className="eyebrow">{tr('ACCOUNT RECOVERY')}</div>
      {token ? <>
        <h1>{tr('Choose a new password')}</h1>
        <p className="muted">{tr('Use at least 12 characters. This link works once and expires in one hour.')}</p>
        {done ? <>
          <div className="notice" role="status"><MailCheck size={17} /><span>{tr('Password updated. Please sign in.')}</span></div>
          <button className="primary-btn full-btn" onClick={onBack}>{tr('Back to sign in')}</button>
        </> : <form onSubmit={setNewPassword} className="login-form">
          <label>{tr('New password')}<input type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} minLength={12} maxLength={128} required /></label>
          <label>{tr('Confirm new password')}<input type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} minLength={12} maxLength={128} required /></label>
          {error && <div className="error-box" role="alert">{error}</div>}
          <button className="primary-btn full-btn" disabled={busy}>{busy ? tr('Saving…') : tr('Update password')} <ChevronRight size={17} /></button>
        </form>}
      </> : <>
        <h1>{tr('Reset your password')}</h1>
        <p className="muted">{tr('Enter the email you signed up with and we will send you a reset link.')}</p>
        {sent ? <div className="notice" role="status"><MailCheck size={17} /><span>{tr('If an account exists for this email, a reset link is on its way.')}</span></div>
          : <form onSubmit={requestLink} className="login-form">
            <label>{tr('Email address')}<input type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required /></label>
            {error && <div className="error-box" role="alert">{error}</div>}
            <button className="primary-btn full-btn" disabled={busy}>{busy ? tr('Sending…') : tr('Send reset link')} <ChevronRight size={17} /></button>
          </form>}
      </>}
      <button type="button" className="text-link auth-toggle" onClick={onBack}><ArrowLeft size={14} /> {tr('Back to sign in')}</button>
    </div>
  </AuthFrame>;
}
