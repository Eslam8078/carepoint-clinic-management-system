import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App, { effectiveRole } from './App';
import ClinicPicker from './components/auth/ClinicPicker';
import { applyLang, t } from './lib/i18n';
import { api, setAccessToken, setClinicId } from './api';

const json = (status: number, data: unknown) => Promise.resolve(new Response(JSON.stringify({ data }), { status, headers: { 'Content-Type': 'application/json' } }));
beforeEach(() => { sessionStorage.clear(); setAccessToken(null); setClinicId(null); });
afterEach(() => cleanup());

describe('session and API wrapper', () => {
  it('sends credentials, CSRF header, bearer token and clinic id', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => json(200, { ok: true }));
    setAccessToken('tok'); setClinicId('c1');
    await api('/x');
    const [, init] = spy.mock.calls[0] as [string, RequestInit];
    const h = init.headers as Record<string, string>;
    expect(init.credentials).toBe('include');
    expect(h['X-Requested-With']).toBe('carepoint');
    expect(h.Authorization).toBe('Bearer tok');
    expect(h['X-Clinic-Id']).toBe('c1');
    expect(sessionStorage.getItem('clinic_token')).toBeNull();
  });
  it('refreshes once on 401 and retries the request', async () => {
    const calls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      calls.push(String(url));
      if (String(url).endsWith('/auth/refresh')) return json(200, { token: 'new', user: {}, memberships: [] });
      return calls.filter((c) => c.endsWith('/data')).length === 1 ? json(401, null) : json(200, { v: 1 });
    });
    await expect(api('/data')).resolves.toEqual({ v: 1 });
    expect(calls.filter((c) => c.endsWith('/auth/refresh'))).toHaveLength(1);
  });
});

describe('role and clinic selection', () => {
  const user = { id: '1', fullName: 'A', email: 'a@b.c', role: 'patient' };
  it('derives the role from the clinic membership', () => {
    expect(effectiveRole(user, { clinicId: 'c', clinicName: 'C', timezone: 'UTC', role: 'clinic_admin' })).toBe('admin');
    expect(effectiveRole(user, { clinicId: 'c', clinicName: 'C', timezone: 'UTC', role: 'doctor' })).toBe('doctor');
  });
  it('lets a multi-clinic user choose a clinic', async () => {
    const onPick = vi.fn();
    render(<ClinicPicker lang="en" onPick={onPick} memberships={[
      { clinicId: 'a', clinicName: 'Alpha', timezone: 'UTC', role: 'patient' }, { clinicId: 'b', clinicName: 'Beta', timezone: 'UTC', role: 'doctor' }]} />);
    await userEvent.selectOptions(screen.getByRole('combobox'), 'b');
    await userEvent.click(screen.getByRole('button'));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ clinicId: 'b' }));
  });
});

describe('platform admin', () => {
  it('shows the clinic management page to a platform admin with no clinic', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const u = String(url);
      if (u.endsWith('/auth/refresh')) return json(200, { token: 't', user: { id: '1', fullName: 'Root', email: 'r@x.y', role: 'admin', isPlatformAdmin: true }, memberships: [] });
      if (u.endsWith('/platform/clinics')) return json(200, [{ _id: 'c1', name: 'Nile Clinic', slug: 'nile', timezone: 'Africa/Cairo', status: 'active' }]);
      return json(200, []);
    });
    render(<App />);
    await screen.findByText('Nile Clinic');
    expect(screen.getByText('Create clinic')).toBeTruthy();
  });
});

describe('login screen', () => {
  it('shows the sign-in form when there is no session, and toggles Arabic with RTL', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => json(401, null));
    render(<App />);
    await waitFor(() => expect(screen.getByText('Welcome back')).toBeTruthy());
    await userEvent.click(screen.getByText('العربية'));
    await waitFor(() => expect(screen.getByText(t('ar', 'welcome'))).toBeTruthy());
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
    applyLang('en');
    expect(document.documentElement.dir).toBe('ltr');
  });
  it('logs in, then a single-clinic doctor lands in the clinic workspace without a picker', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const u = String(url);
      if (u.endsWith('/auth/refresh')) return json(401, null);
      if (u.endsWith('/auth/login')) return json(200, { token: 't', user: { id: '1', fullName: 'Dr Test', email: 'd@x.y', role: 'doctor' }, memberships: [{ clinicId: 'c', clinicName: 'C', timezone: 'UTC', role: 'doctor' }] });
      return json(200, []);
    });
    render(<App />);
    await screen.findByText('Welcome back');
    await userEvent.type(screen.getByLabelText('Email address'), 'd@x.y');
    await userEvent.type(screen.getByLabelText('Password'), 'a-long-password-1');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    await screen.findByText(/Dr Test · doctor/);
    expect(sessionStorage.getItem('clinic_id')).toBe('c');
  });
});
