import { useEffect, useState } from 'react';
import { HeartPulse } from 'lucide-react';
import { api } from './api';
import LoginForm from './components/auth/LoginForm';
import AdminLayout from './layouts/AdminLayout';
import RolePortalPage from './pages/portal/RolePortalPage';
import { applyUiPreferences, readUiPreferences } from './lib/uiPreferences';
import type { User } from './types';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    applyUiPreferences(readUiPreferences());
  }, []);

  useEffect(() => {
    const token = sessionStorage.getItem('clinic_token');
    if (!token) {
      setChecking(false);
      return;
    }

    api<User>('/auth/me')
      .then(setUser)
      .catch(() => sessionStorage.removeItem('clinic_token'))
      .finally(() => setChecking(false));
  }, []);

  const logout = async (revokeServerSession = true) => {
    try {
      if (revokeServerSession) await api('/auth/logout', { method: 'POST' });
    } catch {
      // Always clear the local session even when the API is unreachable.
    } finally {
      sessionStorage.removeItem('clinic_token');
      setUser(null);
    }
  };

  if (checking) {
    return (
      <div className="boot-screen">
        <div className="brand-mark"><HeartPulse size={24} /></div>
        <span>Preparing your workspace…</span>
      </div>
    );
  }

  if (!user) {
    return <LoginForm onLogin={(nextUser) => setUser(nextUser)} />;
  }

  return user.role === 'admin'
    ? <AdminLayout user={user} onLogout={logout} onUserUpdate={setUser} />
    : <RolePortalPage user={user} onLogout={logout} onUserUpdate={setUser} />;
}
