import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, resetDb, loadApp, createClinicFixture, as, type ClinicFixture } from './harness.js';

let app: any; let A: ClinicFixture;
beforeAll(async () => { await startTestDb(); app = await loadApp(); await resetDb(); A = await createClinicFixture('AM'); });
afterAll(async () => { await stopTestDb(); });

const newAdmin = { fullName: 'Second Administrator', email: 'second.admin@test.local', password: 'Second-Admin-Pass-77', phone: '+20 100 111 2233' };
const create = (token: string, body: Record<string, unknown> = newAdmin) =>
  request(app).post('/api/v1/admin/manage/staff-admins').set(as(token, A.clinic._id)).send(body);

describe('a clinic administrator adding another administrator', () => {
  it('creates the account, the membership and an audit entry; the new admin can sign in', async () => {
    const res = await create(A.adminToken);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ fullName: newAdmin.fullName, email: newAdmin.email });

    const { ClinicMembership } = await import('../modules/tenancy/tenancy.models.js');
    const membership = await ClinicMembership.findOne({ userId: res.body.data.id, clinicId: A.clinic._id }).lean();
    expect(membership).toMatchObject({ role: 'clinic_admin' });

    const { AuditLog } = await import('../modules/clinical/clinical.models.js');
    expect(await AuditLog.countDocuments({ clinicId: A.clinic._id, action: 'clinic_admin_created', resourceId: String(res.body.data.id) })).toBe(1);

    const login = await request(app).post('/api/v1/auth/login').send({ email: newAdmin.email, password: newAdmin.password });
    expect(login.status).toBe(200);
    const members = await request(app).get('/api/v1/admin/manage/members?role=clinic_admin').set(as(login.body.data.token, A.clinic._id));
    expect(members.status).toBe(200);
    expect(members.body.data.length).toBeGreaterThanOrEqual(2);
  });

  it('refuses a duplicate email, a weak password and a caller who is not an administrator', async () => {
    expect((await create(A.adminToken)).status).toBe(409);
    expect((await create(A.adminToken, { ...newAdmin, email: 'weak@test.local', password: 'short' })).status).toBe(400);
    expect((await create(A.adminToken, { ...newAdmin, email: 'not-an-email', password: newAdmin.password })).status).toBe(400);
    expect((await create(A.patientToken, { ...newAdmin, email: 'by.patient@test.local' })).status).toBe(403);
    expect((await create(A.doctorToken, { ...newAdmin, email: 'by.doctor@test.local' })).status).toBe(403);
  });

  it('keeps at least one active administrator', async () => {
    const { ClinicMembership } = await import('../modules/tenancy/tenancy.models.js');
    const mine = await ClinicMembership.findOne({ userId: A.admin._id, clinicId: A.clinic._id }).lean();
    const self = await request(app).patch(`/api/v1/admin/manage/members/${mine!._id}/status`).set(as(A.adminToken, A.clinic._id)).send({ status: 'suspended' });
    expect(self.status).toBe(409);

    const second = await ClinicMembership.findOne({ userId: { $ne: A.admin._id }, clinicId: A.clinic._id, role: 'clinic_admin' }).lean();
    const suspended = await request(app).patch(`/api/v1/admin/manage/members/${second!._id}/status`).set(as(A.adminToken, A.clinic._id)).send({ status: 'suspended' });
    expect(suspended.status).toBe(200);
  });
});
