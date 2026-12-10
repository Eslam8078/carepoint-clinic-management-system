import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, resetDb, loadApp, createClinicFixture, as, TEST_PASSWORD, type ClinicFixture } from './harness.js';

let app: any; let A: ClinicFixture;
beforeAll(async () => { await startTestDb(); app = await loadApp(); await resetDb(); A = await createClinicFixture('AP'); });
afterAll(async () => { await stopTestDb(); });

const login = (email: string, password: string) => request(app).post('/api/v1/auth/login').send({ email, password });

describe('a clinic admin managing their own account', () => {
  it('edits their own name, phone and language', async () => {
    const res = await request(app).patch('/api/v1/auth/me').set(as(A.adminToken, A.clinic._id))
      .send({ fullName: 'Dr. Clinic Owner', phone: '+20 100 555 0199', preferredLanguage: 'ar' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ fullName: 'Dr. Clinic Owner', phone: '+20 100 555 0199', preferredLanguage: 'ar' });
    const me = await request(app).get('/api/v1/auth/me').set(as(A.adminToken, A.clinic._id));
    expect(me.body.data.fullName).toBe('Dr. Clinic Owner');
  });

  it('refuses profile values that are not real contact details', async () => {
    const bad = await request(app).patch('/api/v1/auth/me').set(as(A.adminToken, A.clinic._id)).send({ phone: 'not-a-phone' });
    expect(bad.status).toBe(400);
    const short = await request(app).patch('/api/v1/auth/me').set(as(A.adminToken, A.clinic._id)).send({ fullName: 'X' });
    expect(short.status).toBe(400);
    const empty = await request(app).patch('/api/v1/auth/me').set(as(A.adminToken, A.clinic._id)).send({});
    expect(empty.status).toBe(400);
  });

  it('changes the password only with the current one, then signs in with the new one', async () => {
    const wrong = await request(app).patch('/api/v1/auth/me/password').set(as(A.adminToken, A.clinic._id))
      .send({ currentPassword: 'not-my-password', newPassword: 'Brand-New-Admin-Pass-91' });
    expect(wrong.status).toBe(400);

    const weak = await request(app).patch('/api/v1/auth/me/password').set(as(A.adminToken, A.clinic._id))
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'short' });
    expect(weak.status).toBe(400);

    const same = await request(app).patch('/api/v1/auth/me/password').set(as(A.adminToken, A.clinic._id))
      .send({ currentPassword: TEST_PASSWORD, newPassword: TEST_PASSWORD });
    expect(same.status).toBe(400);

    const ok = await request(app).patch('/api/v1/auth/me/password').set(as(A.adminToken, A.clinic._id))
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'Brand-New-Admin-Pass-91' });
    expect(ok.status).toBe(200);

    expect((await login(A.admin.email, TEST_PASSWORD)).status).toBe(401);
    const fresh = await login(A.admin.email, 'Brand-New-Admin-Pass-91');
    expect(fresh.status).toBe(200);
    // the old access token no longer works: the password change revoked every session
    const stale = await request(app).get('/api/v1/auth/me').set(as(A.adminToken, A.clinic._id));
    expect(stale.status).toBe(401);
  });
});
