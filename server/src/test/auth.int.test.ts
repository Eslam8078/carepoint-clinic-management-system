import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, resetDb, loadApp, createClinicFixture, as, TEST_PASSWORD, type ClinicFixture } from './harness.js';

let app: any; let A: ClinicFixture;
beforeAll(async () => { await startTestDb(); app = await loadApp(); await resetDb(); A = await createClinicFixture('A'); });
afterAll(async () => { await stopTestDb(); });

const cookieOf = (res: any): string => (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('cp_rt='))!.split(';')[0];
const csrf = { 'X-Requested-With': 'carepoint' };
const doLogin = (email = 'patient.A@test.local') => request(app).post('/api/v1/auth/login').send({ email, password: TEST_PASSWORD });

describe('login and tokens', () => {
  it('login returns a short-lived access token and an httpOnly SameSite=Strict refresh cookie, never the refresh token in JSON', async () => {
    const res = await doLogin();
    expect(res.status).toBe(200);
    expect(res.body.data.token).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toContain('refreshToken');
    const raw = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('cp_rt='))!;
    expect(raw).toMatch(/HttpOnly/i); expect(raw).toMatch(/SameSite=Strict/i); expect(raw).toMatch(/Path=\/api\/v1\/auth/);
  });
  it('wrong password and unknown email give the same generic error', async () => {
    const a = await request(app).post('/api/v1/auth/login').send({ email: 'patient.A@test.local', password: 'wrong-password-123' });
    const b = await request(app).post('/api/v1/auth/login').send({ email: 'nobody@test.local', password: 'wrong-password-123' });
    expect(a.status).toBe(401); expect(b.status).toBe(401);
    expect(a.body.error.message).toBe(b.body.error.message);
  });
  it('deactivated accounts cannot log in and existing tokens stop working', async () => {
    const res = await doLogin('doctor.A@test.local');
    const { User } = await import('../modules/users/user.model.js');
    await User.updateOne({ _id: A.doctorUser._id }, { isActive: false, $inc: { tokenVersion: 1 } });
    expect((await request(app).get('/api/v1/auth/me').set(as(res.body.data.token))).status).toBe(401);
    expect((await doLogin('doctor.A@test.local')).status).toBe(401);
    await User.updateOne({ _id: A.doctorUser._id }, { isActive: true });
  });
});

describe('refresh rotation and reuse detection', () => {
  it('requires the CSRF header, and rejects foreign origins', async () => {
    const cookie = cookieOf(await doLogin());
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(403);
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie).set({ ...csrf, Origin: 'https://evil.example' })).status).toBe(403);
  });
  it('rotates the token; the new access token works; replaying the old token revokes the whole session', async () => {
    const login = await doLogin();
    const c1 = cookieOf(login);
    const r1 = await request(app).post('/api/v1/auth/refresh').set('Cookie', c1).set(csrf);
    expect(r1.status).toBe(200);
    const c2 = cookieOf(r1);
    expect(c2).not.toBe(c1);
    expect((await request(app).get('/api/v1/auth/me').set(as(r1.body.data.token))).status).toBe(200);
    await new Promise((r) => setTimeout(r, 5200)); // outside the parallel-tab grace window
    const replay = await request(app).post('/api/v1/auth/refresh').set('Cookie', c1).set(csrf);
    expect(replay.status).toBe(401);
    // reuse detected: the legitimate newer token and its access token are dead too
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', c2).set(csrf)).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me').set(as(r1.body.data.token))).status).toBe(401);
  });
  it('logout revokes that session: refresh and access both fail; other sessions survive', async () => {
    const s1 = await doLogin(); const s2 = await doLogin();
    const out = await request(app).post('/api/v1/auth/logout').set(as(s1.body.data.token));
    expect(out.status).toBe(200);
    expect((await request(app).get('/api/v1/auth/me').set(as(s1.body.data.token))).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookieOf(s1)).set(csrf)).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me').set(as(s2.body.data.token))).status).toBe(200);
  });
  it('an expired refresh token is refused', async () => {
    const login = await doLogin();
    const { RefreshSession } = await import('../modules/auth/session.model.js');
    await RefreshSession.updateMany({ userId: A.patient._id }, { expiresAt: new Date(Date.now() - 1000) });
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookieOf(login)).set(csrf)).status).toBe(401);
  });
  it('changing the password revokes every session', async () => {
    const s = await doLogin('admin.A@test.local');
    const change = await request(app).patch('/api/v1/auth/me/password').set(as(s.body.data.token)).send({ currentPassword: TEST_PASSWORD, newPassword: 'Another-Strong-Pass-77' });
    expect(change.status).toBe(200);
    expect((await request(app).get('/api/v1/auth/me').set(as(s.body.data.token))).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookieOf(s)).set(csrf)).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/login').send({ email: 'admin.A@test.local', password: 'Another-Strong-Pass-77' })).status).toBe(200);
  });
});

describe('password reset', () => {
  it('does not reveal whether an account exists', async () => {
    const a = await request(app).post('/api/v1/auth/password-reset/request').send({ email: 'patient.A@test.local' });
    const b = await request(app).post('/api/v1/auth/password-reset/request').send({ email: 'ghost@test.local' });
    expect(a.status).toBe(202); expect(b.status).toBe(202);
    expect(a.body).toEqual(b.body);
  });
  it('a single-use emailed token sets a new password and ends old sessions; reuse fails', async () => {
    const { testOutbox } = await import('../modules/auth/mailer.js');
    testOutbox.length = 0;
    const old = await doLogin();
    await request(app).post('/api/v1/auth/password-reset/request').send({ email: 'patient.A@test.local' });
    const mail = testOutbox.find((m) => m.to === 'patient.a@test.local')!;
    expect(mail).toBeTruthy();
    const token = /token=([\w-]+)/.exec(mail.text)![1];
    expect((await request(app).post('/api/v1/auth/password-reset/confirm').send({ token, newPassword: 'short' })).status).toBe(400);
    const ok = await request(app).post('/api/v1/auth/password-reset/confirm').send({ token, newPassword: 'Brand-New-Password-55' });
    expect(ok.status).toBe(200);
    expect((await request(app).post('/api/v1/auth/password-reset/confirm').send({ token, newPassword: 'Another-New-Password-66' })).status).toBe(400);
    expect((await request(app).get('/api/v1/auth/me').set(as(old.body.data.token))).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/login').send({ email: 'patient.A@test.local', password: 'Brand-New-Password-55' })).status).toBe(200);
  });
  it('rejects a made-up or expired token', async () => {
    expect((await request(app).post('/api/v1/auth/password-reset/confirm').send({ token: 'x'.repeat(43), newPassword: 'Brand-New-Password-55' })).status).toBe(400);
    const { PasswordReset } = await import('../modules/auth/session.model.js');
    const { createHash } = await import('node:crypto');
    const t = 'e'.repeat(43);
    await PasswordReset.create({ userId: A.patient._id, tokenHash: createHash('sha256').update(t).digest('hex'), expiresAt: new Date(Date.now() - 1000) });
    expect((await request(app).post('/api/v1/auth/password-reset/confirm').send({ token: t, newPassword: 'Brand-New-Password-55' })).status).toBe(400);
  });
});

describe('profile hardening', () => {
  it('a patient cannot escalate role, status or tenant fields through profile update', async () => {
    const s = await request(app).post('/api/v1/auth/login').send({ email: 'patient.A@test.local', password: 'Brand-New-Password-55' });
    for (const body of [{ role: 'admin' }, { isActive: true }, { isPlatformAdmin: true }, { clinicId: String(A.clinic._id) }, { tokenVersion: 0 }]) {
      expect((await request(app).patch('/api/v1/auth/me').set(as(s.body.data.token)).send(body)).status).toBe(400);
    }
    const ok = await request(app).patch('/api/v1/auth/me').set(as(s.body.data.token)).send({ fullName: 'Renamed Patient' });
    expect(ok.status).toBe(200);
  });
  it('NoSQL operators in login fields are rejected by validation', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ email: { $ne: '' }, password: { $ne: '' } });
    expect(res.status).toBe(400);
  });
});
