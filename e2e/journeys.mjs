import { chromium } from 'playwright';
import { setTimeout as sleep } from 'node:timers/promises';

const APP = 'http://localhost:5173';
const API = 'http://localhost:4000/api/v1';
const SHOTS = '/downloads/cp-shots';
let lastApiError = '';
let lastPage = null;
const CREDS = { admin: 'admin.pr@test.local', doctor: 'doctor.pr@test.local', patient: 'patient.pr@test.local', password: 'Correct-Horse-Battery-9' };

async function apiLogin(email) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: CREDS.password }) });
  const body = await r.json();
  if (!r.ok) throw new Error(`login failed for ${email}: ${JSON.stringify(body).slice(0, 120)}`);
  return { token: body.data.token, clinicId: body.data.memberships[0].clinicId, userId: body.data.user.id };
}
async function apiCall(session, path, options = {}) {
  const r = await fetch(`${API}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}`, 'X-Clinic-Id': session.clinicId, 'X-Requested-With': 'carepoint' },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null };
}

async function firstOpenDay(session, doctorId, minSlots = 1, fromOffset = 1) {
  for (let offset = fromOffset; offset <= 6; offset++) {
    const date = localDate(offset);
    const r = await apiCall(session, `/doctors/${doctorId}/availability?date=${date}`);
    if ((r.body?.data?.length ?? 0) >= minSlots) return { date, slots: r.body.data };
  }
  return null;
}

async function login(page, email) {
  lastPage = page;
  await page.goto(APP, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input[type=email]', { timeout: 15000 });
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', CREDS.password);
  await page.click('form.login-form .primary-btn');
  await sleep(1800);
  // a clinic chooser appears when the account belongs to a clinic
  const picker = page.locator('form.login-form .primary-btn');
  if (await picker.count()) { await picker.first().click(); await sleep(2000); }
  await page.waitForSelector('.portal-header, .sidebar', { timeout: 15000 });
}
const shot = async (page, name) => { await page.screenshot({ path: `${SHOTS}/e2e-${name}.png` }); return name; };
const tab = async (page, label) => { await page.locator('.portal-tab', { hasText: label }).first().click(); await sleep(900); };
const checkAvailability = async (page) => { await page.locator('.doctor-card .primary-btn').first().click(); await page.waitForSelector('.slot-button, .slot-empty', { timeout: 20000 }); };
const localDate = (offsetDays = 1) => { const d = new Date(Date.now() + offsetDays * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const pickDate = async (page, date) => { const input = page.locator('.doctor-card input[type=date]').first(); await input.fill(date); await input.dispatchEvent('change'); await sleep(300); };

async function patientJourney(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
  const page = await ctx.newPage(); lastPage = page;
  page.setDefaultTimeout(12000);
  page.on('dialog', (d) => d.accept());
  await login(page, CREDS.patient);
  await shot(page, 'portal-book');

  // book a day that still has free times, so the run does not depend on the hour
  const session = await apiLogin(CREDS.patient);
  const doctors = await apiCall(session, '/doctors?page=1&limit=5');
  const open = await firstOpenDay(session, doctors.body.data[0]._id, 2);
  if (!open) throw new Error('no day with two free times to book');
  await pickDate(page, open.date);
  await checkAvailability(page);
  await page.locator('.slot-button').first().click();
  const intake = page.locator('.intake-panel');
  await sleep(1200);
  if (await intake.count()) {
    await intake.locator('input[type=radio]').first().click();
    await intake.locator('.intake-form .primary-btn').click();
  }
  await page.getByText('Appointment booked successfully.').first().waitFor({ timeout: 15000 });
  await shot(page, 'portal-booked');

  await tab(page, 'My appointments');
  const rows = page.locator('.table-panel tbody tr');
  if (await rows.count() < 1) throw new Error('booked appointment is not listed');
  await shot(page, 'portal-appointments');

  // reschedule it to another free time
  await page.getByText('Reschedule', { exact: true }).first().click();
  await sleep(700);
  await page.getByText('Choose a doctor and available time below to reschedule this booking.').first().waitFor({ timeout: 10000 });
  await pickDate(page, open.date);
  await checkAvailability(page);
  await page.locator('.slot-button').first().click();
  await page.getByText('Appointment rescheduled successfully.').first().waitFor({ timeout: 15000 });
  await shot(page, 'portal-rescheduled');

  // cancel it
  await tab(page, 'My appointments');
  await page.getByText('Cancel', { exact: true }).first().click();
  await sleep(1500);
  const stillThere = await page.locator('.table-panel tbody tr').count();
  await shot(page, 'portal-cancelled');
  await ctx.close();
  return stillThere;
}

async function waitlistJourney(browser) {
  const session = await apiLogin(CREDS.patient);
  const doctors = await apiCall(session, '/doctors?page=1&limit=5');
  const doctorId = doctors.body.data[0]._id;
  const open = await firstOpenDay(session, doctorId, 1);
  if (!open) throw new Error('no day with free times to fill for the waitlist');
  const date = open.date;
  const questions = (await apiCall(session, `/intake/questions?doctorId=${doctorId}`)).body.data ?? [];
  const intakeAnswers = questions.filter((q) => q.required).map((q) => ({ questionId: q._id, answers: [q.options?.[0] ?? 'No'] }));
  const bookedIds = [];
  for (let pass = 0; pass < 4; pass++) {
    const avail = await apiCall(session, `/doctors/${doctorId}/availability?date=${date}`);
    if (!avail.body.data.length) break;
    for (const slot of avail.body.data) {
      const r = await apiCall(session, '/appointments', { method: 'POST', body: { timeSlotId: slot._id, ...(intakeAnswers.length ? { intakeAnswers } : {}) } });
      if (r.status === 201) bookedIds.push(r.body.data._id);
      else lastApiError = `${r.status} ${JSON.stringify(r.body).slice(0, 160)}`;
    }
  }
  const left = await apiCall(session, `/doctors/${doctorId}/availability?date=${date}`);
  if (left.body.data.length) throw new Error(`could not fill the day: ${left.body.data.length} slots still open :: ${lastApiError}`);
  if (!bookedIds.length) throw new Error('no slots to fill for the waitlist day');

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
  const page = await ctx.newPage(); lastPage = page;
  page.setDefaultTimeout(12000);
  page.on('dialog', (d) => d.accept());
  await login(page, CREDS.patient);
  await pickDate(page, date);
  await checkAvailability(page);
  const fullNotice = page.getByText('This day is full. Join the waitlist and we will notify you when a time opens up.').first();
  if (!(await fullNotice.count())) { await shot(page, 'waitlist-debug'); throw new Error('day was not shown as full: ' + (await page.locator('.slot-list').first().innerText().catch(() => 'no slot list'))); }
  await fullNotice.waitFor({ timeout: 10000 });
  await shot(page, 'portal-full-day');
  await page.getByText('Join the waitlist', { exact: true }).first().click();
  await page.getByText('You are on the waitlist for this day.').first().waitFor({ timeout: 15000 });
  await page.locator('.waitlist-row').first().waitFor({ timeout: 10000 });
  await shot(page, 'portal-waitlist');

  // someone cancels: the waiting patient hears about it in the bell
  await apiCall(session, `/appointments/${bookedIds[0]}/cancel`, { method: 'PATCH', body: {} });
  await page.locator('.portal-notification-trigger').click();
  await page.getByText('A time opened up').first().waitFor({ timeout: 15000 });
  await shot(page, 'portal-notification');
  await ctx.close();
}

async function doctorJourney(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
  const page = await ctx.newPage(); lastPage = page;
  page.setDefaultTimeout(12000);
  await login(page, CREDS.doctor);
  await page.getByText('Patient intake answers').first().waitFor({ timeout: 15000 });
  await page.getByText('Red flag').first().waitFor({ timeout: 10000 });
  await shot(page, 'doctor-schedule');
  await ctx.close();
}

async function adminJourney(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
  const page = await ctx.newPage(); lastPage = page;
  page.setDefaultTimeout(12000);
  page.on('dialog', (d) => d.accept());
  await login(page, CREDS.admin);
  await page.waitForSelector('.sidebar', { timeout: 15000 });
  await sleep(1500);
  await shot(page, 'admin-overview');

  // a second administrator
  await page.click('a[href="/admins"]');
  await sleep(1500);
  const stamp = Date.now();
  await page.fill('form.admin-form input[type=text], form.admin-form input:not([type])', 'E2E Administrator');
  await page.fill('form.admin-form input[type=email]', `e2e.admin.${stamp}@test.local`);
  await page.fill('form.admin-form input[type=password]', 'E2E-Admin-Pass-2026');
  await page.locator('form.admin-form .primary-btn').click();
  await page.getByText('Administrator created. Share the password with them privately.').first().waitFor({ timeout: 15000 });
  await shot(page, 'admin-admins');

  // invoice for the completed visit, then a manual payment
  await page.click('a[href="/clinical"]');
  await sleep(1500);
  await page.locator('.clinical-tab', { hasText: /Invoice/i }).first().click();
  await sleep(800);
  const createForm = page.locator('form.admin-form').filter({ hasText: 'Create invoice' }).first();
  const options = createForm.locator('select option');
  if (await options.count() < 2) throw new Error('no completed appointment to invoice');
  const before = await page.locator('.table-panel tbody tr').count();
  await createForm.locator('select').selectOption({ index: await options.count() - 1 });
  await createForm.locator('input').nth(0).fill('E2E consultation');
  await createForm.locator('input[type=number]').nth(0).fill('1');
  await createForm.locator('input[type=number]').nth(1).fill('250');
  await createForm.locator('.primary-btn').click();
  await sleep(2000);
  const after = await page.locator('.table-panel tbody tr').count();
  if (after <= before) throw new Error(`invoice was not created (rows ${before} -> ${after})`);
  const payForm = page.locator('form.admin-form').filter({ hasText: 'Record payment' }).first();
  const payOptions = payForm.locator('select option');
  if (await payOptions.count() >= 2) {
    await payForm.locator('select').first().selectOption({ index: 1 });
    await payForm.locator('input[type=number]').fill('100');
    await payForm.locator('.primary-btn').click();
    await sleep(1500);
  }
  await shot(page, 'admin-invoices');

  // the same pages on a phone: the sidebar is a drawer there, so it opens first
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('.mobile-menu');
  await sleep(600);
  await page.click('a[href="/"]');
  await sleep(1800);
  await shot(page, 'admin-overview-390');
  await page.click('.mobile-menu');
  await sleep(600);
  await page.click('a[href="/admins"]');
  await sleep(1800);
  await shot(page, 'admin-admins-390');
  await ctx.close();
}

async function aboutJourney(browser) {
  const session = await apiLogin(CREDS.admin);
  const profile = await apiCall(session, '/admin/manage/clinic');
  const slug = profile.body.data.slug;
  const before = await apiCall({ token: '', clinicId: '' }, `/clinics/${slug}/about`);
  if (before.body?.data?.isSample !== true) throw new Error('a clinic with no About text should be marked as sample copy');

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
  const page = await ctx.newPage(); lastPage = page;
  page.setDefaultTimeout(15000);
  await login(page, CREDS.admin);
  await page.click('a[href="/clinic-profile"]');
  await sleep(1500);
  const form = page.locator('form.admin-form').first();
  await form.locator('input').nth(1).fill('+20 100 555 0000');
  await form.locator('input[type=email]').fill('hello@clinic-pr.test');
  await form.locator('input').nth(3).fill('12 Nile St, Maadi, Cairo');
  await form.locator('textarea').first().fill('Carepoint Clinic opened in 2015 and looks after families in Maadi. Our doctors see adults and children, and a first visit takes about thirty minutes.');
  await form.locator('textarea').nth(1).fill('عيادة كيربوينت بدأت في 2015 وبتخدم أهالي المعادي. الدكاترة بيستقبلوا الكبار والأطفال، والزيارة الأولى بتاخد حوالي تلاتين دقيقة.');
  await form.locator('button[type=submit]').click();
  await page.getByText('Clinic profile saved. The About page shows this text.').first().waitFor({ timeout: 15000 });

  const branchForm = page.locator('form.admin-form-inline').first();
  await branchForm.locator('input').nth(0).fill('Maadi branch');
  await branchForm.locator('input').nth(1).fill('1 Road 9, Maadi');
  await branchForm.locator('input').nth(2).fill('+20 2 2222 3333');
  await branchForm.locator('.primary-btn').click();
  await page.getByText('Branch added.').first().waitFor({ timeout: 15000 });
  await shot(page, 'admin-clinic-profile');

  // the public page, opened in a fresh context with no session at all
  const publicCtx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
  const pub = await publicCtx.newPage();
  await pub.goto(`${APP}/about?clinic=${slug}`, { waitUntil: 'domcontentloaded' });
  await pub.waitForSelector('.about-hero h1', { timeout: 20000 });
  const text = await pub.locator('body').innerText();
  if (text.includes('Sample content')) throw new Error('the sample label is still showing after the clinic wrote its own text');
  if (!text.includes('looks after families in Maadi')) throw new Error('the clinic text is missing from the public page');
  if (!text.includes('hello@clinic-pr.test') || !text.includes('Maadi branch')) throw new Error('contact details or branches are missing from the public page');
  await shot(pub, 'about-public');

  // Arabic, right to left, on a phone
  await pub.setViewportSize({ width: 390, height: 844 });
  await pub.locator('.about-topbar-actions .secondary-btn').first().click();
  await sleep(700);
  const arabic = await pub.locator('body').innerText();
  if (!arabic.includes('عيادة كيربوينت')) throw new Error('the Arabic About text is not shown in Arabic mode');
  if ((await pub.locator('.about-page').getAttribute('dir')) !== 'rtl') throw new Error('the Arabic About page is not right-to-left');
  await shot(pub, 'about-public-390-rtl');
  await publicCtx.close();
  await ctx.close();
  return { slug };
}

export async function runJourneys() {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const results = [];
  const run = async (name, fn) => {
    if (process.env.E2E_ONLY && !name.toLowerCase().includes(process.env.E2E_ONLY.toLowerCase())) return;
    try { const extra = await fn(browser); results.push({ name, ok: true, extra }); console.log(`PASS ${name}`); }
    catch (error) {
      const detail = String(error).split('\n')[0].slice(0, 220);
      results.push({ name, ok: false, error: detail });
      console.log(`FAIL ${name} :: ${detail}`);
      if (lastPage) {
        try {
          const url = lastPage.url();
          const text = (await lastPage.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 400);
          await lastPage.screenshot({ path: `${SHOTS}/e2e-fail-${name.split(' ')[0]}.png` });
          console.log(`  at ${url} :: ${text}`);
        } catch {}
      }
    }
  };
  await run('patient books, reschedules and cancels', patientJourney);
  await run('waitlist on a full day, then a cancellation notice', waitlistJourney);
  await run('doctor sees the visit and the intake answers', doctorJourney);
  await run('admin adds an administrator, invoices and records a payment', adminJourney);
  await run('admin writes the About page and the public page shows it', aboutJourney);
  await browser.close();
  return results;
}
