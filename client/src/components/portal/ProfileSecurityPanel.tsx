import { useState, type FormEvent } from 'react';
import { LockKeyhole, Save, ShieldCheck, UserRound } from 'lucide-react';
import { api } from '../../api';
import type { User } from '../../types';

export default function ProfileSecurityPanel({ user, onLogout, onProfileUpdated }: { user: User; onLogout: (revokeServerSession?: boolean) => void; onProfileUpdated?: (user: User) => void }) {
  const [fullName, setFullName] = useState(user.fullName);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [preferredLanguage, setPreferredLanguage] = useState<'ar' | 'en'>(user.preferredLanguage ?? 'en');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function saveProfile(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const updated = await api<User>('/auth/me', { method: 'PATCH', body: JSON.stringify({ fullName, phone, preferredLanguage }) });
      onProfileUpdated?.(updated);
      setNotice('Your profile was updated.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to update your profile.'); }
    finally { setBusy(false); }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    if (newPassword !== confirmPassword) { setError('The new password and confirmation do not match.'); return; }
    setBusy(true);
    try {
      await api('/auth/me/password', { method: 'PATCH', body: JSON.stringify({ currentPassword, newPassword }) });
      onLogout(false);
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to change your password.'); }
    finally { setBusy(false); }
  }

  return <section className="profile-security-grid">
    <article className="panel settings-card">
      <div className="settings-card-head"><span className="settings-icon"><UserRound size={18}/></span><div><h2>Profile information</h2><p>Update the contact and language details on your account.</p></div></div>
      <form className="profile-form" onSubmit={saveProfile}>
        <label>Full name<input value={fullName} onChange={e=>setFullName(e.target.value)} minLength={2} maxLength={100} required /></label>
        <label>Email address<input value={user.email} readOnly disabled /><small>Email changes require a separate verification workflow and are not available here.</small></label>
        <label>Phone number<input value={phone} onChange={e=>setPhone(e.target.value)} maxLength={30} /></label>
        <label>Preferred language<select value={preferredLanguage} onChange={e=>setPreferredLanguage(e.target.value as 'ar'|'en')}><option value="en">English</option><option value="ar">العربية</option></select></label>
        <button className="primary-btn" disabled={busy}><Save size={16}/> Save profile</button>
      </form>
    </article>
    <article className="panel settings-card">
      <div className="settings-card-head"><span className="settings-icon"><LockKeyhole size={18}/></span><div><h2>Change password</h2><p>Verify your current password before choosing a new one.</p></div></div>
      <form className="profile-form" onSubmit={changePassword}>
        <label>Current password<input type="password" autoComplete="current-password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} maxLength={128} required /></label>
        <label>New password<input type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} minLength={12} maxLength={128} required /><small>Use at least 12 characters.</small></label>
        <label>Confirm new password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} minLength={12} maxLength={128} required /></label>
        <button className="secondary-btn" disabled={busy}><ShieldCheck size={16}/> Change password and sign out</button>
      </form>
    </article>
    {error && <div className="notice error-box" role="alert">{error}</div>}
    {notice && <div className="notice success-notice" role="status">{notice}</div>}
  </section>;
}
