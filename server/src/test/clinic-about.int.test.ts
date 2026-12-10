import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, resetDb, loadApp, as, createClinicFixture } from './harness.js';

let app: any;
let fixture: Awaited<ReturnType<typeof createClinicFixture>>;
beforeAll(async () => { await startTestDb(); app = await loadApp(); await resetDb(); fixture = await createClinicFixture('AB'); });
afterAll(async () => { await stopTestDb(); });

describe('public About page', () => {
  it('starts as clearly-marked sample copy and needs no sign-in', async () => {
    const res = await request(app).get(`/api/v1/clinics/${fixture.clinic.slug}/about`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ name: 'Clinic AB', slug: fixture.clinic.slug, currency: 'EGP', isSample: true });
    expect(res.body.data).not.toHaveProperty('_id'); // nothing internal leaks to a public page
  });

  it('lets the clinic admin write the real copy and contact details in both languages', async () => {
    const saved = await request(app).patch('/api/v1/admin/manage/clinic').set(as(fixture.adminToken, fixture.clinic._id)).send({
      phone: '+20 100 000 0000', email: 'hello@clinic-ab.test', address: '12 Nile St, Cairo',
      settings: { aboutText: 'A family clinic in Cairo.', aboutTextAr: 'عيادة عائلية في القاهرة.' },
    });
    expect(saved.status).toBe(200);
    const res = await request(app).get(`/api/v1/clinics/${fixture.clinic.slug}/about`);
    expect(res.body.data).toMatchObject({
      aboutText: 'A family clinic in Cairo.', aboutTextAr: 'عيادة عائلية في القاهرة.',
      phone: '+20 100 000 0000', email: 'hello@clinic-ab.test', address: '12 Nile St, Cairo', isSample: false,
    });
  });

  it('lists only active branches', async () => {
    const { ClinicBranch } = await import('../modules/tenancy/tenancy.models.js');
    await ClinicBranch.create([
      { clinicId: fixture.clinic._id, name: 'Maadi', address: '1 Road 9', phone: '+20 2 111' },
      { clinicId: fixture.clinic._id, name: 'Closed branch', isActive: false },
    ]);
    const res = await request(app).get(`/api/v1/clinics/${fixture.clinic.slug}/about`);
    expect(res.body.data.branches.map((b: { name: string }) => b.name)).toEqual(['Maadi']);
  });

  it('refuses a suspended clinic and an unknown slug', async () => {
    const { Clinic } = await import('../modules/tenancy/tenancy.models.js');
    const off = await Clinic.create({ name: 'Closed Clinic', slug: 'closed-clinic', status: 'suspended' });
    expect((await request(app).get(`/api/v1/clinics/${off.slug}/about`)).status).toBe(404);
    expect((await request(app).get('/api/v1/clinics/no-such-clinic/about')).status).toBe(404);
  });

  it('keeps the About copy editable by admins only', async () => {
    const asPatient = await request(app).patch('/api/v1/admin/manage/clinic').set(as(fixture.patientToken, fixture.clinic._id)).send({ settings: { aboutText: 'hacked' } });
    expect(asPatient.status).toBe(403);
    const asDoctor = await request(app).patch('/api/v1/admin/manage/clinic').set(as(fixture.doctorToken, fixture.clinic._id)).send({ settings: { aboutText: 'hacked' } });
    expect(asDoctor.status).toBe(403);
  });

  it('serves the signed-in clinic (currency and copy) to a member of that clinic only', async () => {
    const mine = await request(app).get('/api/v1/clinics/current').set(as(fixture.patientToken, fixture.clinic._id));
    expect(mine.status).toBe(200);
    expect(mine.body.data).toMatchObject({ slug: fixture.clinic.slug, settings: { currency: 'EGP', aboutText: 'A family clinic in Cairo.' } });
    const other = await createClinicFixture('AC');
    const cross = await request(app).get('/api/v1/clinics/current').set(as(other.patientToken, fixture.clinic._id));
    expect(cross.status).toBeGreaterThanOrEqual(400); // a member of another clinic cannot read this clinic through the header
  });
});
