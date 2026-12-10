import { useEffect, useState, useSyncExternalStore } from 'react';
import { HeartPulse } from 'lucide-react';
import { api, refreshSession, setAccessToken, setClinicId, getClinicId, type Membership } from './api';
import LoginForm from './components/auth/LoginForm';
import PasswordReset from './components/auth/PasswordReset';
import ClinicPicker from './components/auth/ClinicPicker';
import AdminLayout from './layouts/AdminLayout';
import PlatformPage from './pages/PlatformPage';
import AboutPage from './pages/AboutPage';
import { setClinicInfo, type ClinicInfo } from './lib/clinic';
import RolePortalPage from './pages/portal/RolePortalPage';
import { applyUiPreferences, readUiPreferences } from './lib/uiPreferences';
import { applyLang, getLang, subscribeLang, tr, type Lang } from './lib/i18n';
import type { User } from './types';

/** Effective role inside a clinic comes from the membership, not from the global account. */
export function effectiveRole(user: User, membership: Membership | null): string {
  if (membership) return membership.role === 'clinic_admin' ? 'admin' : membership.role;
  return user.role;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [active, setActive] = useState<Membership | null>(null);
  const [checking, setChecking] = useState(true);
  const [view, setView] = useState<'login' | 'forgot'>('login');
  const [, setClinicTick] = useState(0);
  /** A reset link lands on /?token=… ; the token is used once and then dropped from the URL. */
  const [resetToken, setResetToken] = useState<string | null>(() => {
    try { return new URLSearchParams(window.location.search).get('token'); } catch { return null; }
  });
  const lang: Lang = useSyncExternalStore(subscribeLang, getLang);

  useEffect(() => { applyUiPreferences(readUiPreferences()); }, []);
  useEffect(() => { applyLang(getLang()); }, []);

  const enter = (nextUser: User, list: Membership[]) => {
    setUser(nextUser); setMemberships(list);
    const saved = list.find((m) => m.clinicId === getClinicId());
    const chosen = saved ?? (list.length === 1 ? list[0] : null);
    setClinicId(chosen?.clinicId ?? null);
    if (chosen) void loadClinicInfo(); else setClinicInfo(null);
    setActive(chosen);
  };

  useEffect(() => {
    refreshSession().then(async (session) => {
      if (session) {
        const me = session.user ?? await api<User>('/auth/me');
        enter(me, session.memberships);
      }
    }).finally(() => setChecking(false));
  }, []);

  /** Currency and public details of the active clinic, so money is always shown with its currency. */
  const loadClinicInfo = async () => {
    try { setClinicInfo(await api<ClinicInfo>('/clinics/current')); }
    catch { setClinicInfo(null); }
    finally { setClinicTick((tick) => tick + 1); }
  };

  const logout = async (revokeServerSession = true) => {
    try { if (revokeServerSession) await api('/auth/logout', { method: 'POST' }); } catch { /* clear locally anyway */ }
    finally { setAccessToken(null); setClinicId(null); setActive(null); setMemberships([]); setUser(null); }
  };

  const isAboutPage = (() => { try { return window.location.pathname.replace(/\/+$/, '') === '/about'; } catch { return false; } })();
  if (isAboutPage) return <AboutPage lang={lang} onToggleLang={() => applyLang(lang === 'en' ? 'ar' : 'en')} />;
  if (checking) {
    return <div className="boot-screen"><div className="brand-mark"><HeartPulse size={24} /></div><span>{tr('Preparing your workspace…')}</span></div>;
  }
  if (resetToken) return <PasswordReset token={resetToken} onBack={() => { try { window.history.replaceState(null, '', window.location.pathname); } catch { /* ignore */ } setResetToken(null); setView('login'); }} />;
  if (!user && view === 'forgot') return <PasswordReset onBack={() => setView('login')} />;
  if (!user) return <LoginForm lang={lang} onToggleLang={() => applyLang(lang === 'en' ? 'ar' : 'en')} onLogin={enter} onForgot={() => setView('forgot')} />;
  if (!active && user.isPlatformAdmin) return <PlatformPage key={lang} onLogout={logout} />;
  if (!active) {
    return <div className="login-shell"><ClinicPicker lang={lang} memberships={memberships} onPick={(m) => { setClinicId(m.clinicId); setActive(m); }} onJoined={(m) => { setMemberships((list) => [...list, m]); setClinicId(m.clinicId); setActive(m); }} onLogout={() => logout()} /></div>;
  }
  const role = effectiveRole(user, active);
  const scoped = { ...user, role };
  return role === 'admin'
    ? <AdminLayout key={lang} user={scoped} clinicName={active.clinicName} onLogout={logout} onUserUpdate={setUser} />
    : <RolePortalPage key={lang} user={scoped} onLogout={logout} onUserUpdate={setUser} />;
}
