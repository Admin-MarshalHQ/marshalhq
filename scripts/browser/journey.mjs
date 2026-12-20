import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { expandCard, publicInteractions, submitWithLatency } from './interactions.mjs';
import { devices } from 'playwright';

export const people = {
  founder: { email: 'founder@example.invalid' },
  manager: { email: 'manager@example.invalid', name: 'QA Morgan', phone: '+447700900101', role: 'MANAGER' },
  marshals: [
    { email: 'alex@example.invalid', name: 'QA Alex', phone: '+447700900102', role: 'MARSHAL' },
    { email: 'bryn@example.invalid', name: 'QA Bryn', phone: '+447700900103', role: 'MARSHAL' },
    { email: 'casey@example.invalid', name: 'QA Casey', phone: '+447700900104', role: 'MARSHAL' },
  ],
};
const initialPassword = 'Setru-local-rehearsal-1';
const changedPassword = 'Setru-local-rehearsal-2';
const field = (page, name) => page.locator(`[name="${name}"]`);
const button = (page, name) => page.getByRole('button', { name, exact: true });
const text = (page, value) => page.getByText(value).filter({ visible: true }).first();
const shown = (page, value) => text(page, value).waitFor({ state: 'visible' });
const main = page => page.getByRole('main');
const absent = async (where, value) => assert(!(await where.textContent()).includes(value), `Unexpected visible text: ${value}`);
const phone = (page, person) => page.locator(`a[href="tel:${person.phone}"]`);
const noContact = async (page, person) => {
  assert.equal(await phone(page, person).count(), 0, `Unexpected phone link for ${person.name}`);
  await absent(main(page), person.email);
  const copy = (await main(page).textContent()).replace(/[\s().-]/g, '');
  assert(!copy.includes(person.phone) && !copy.includes(`0${person.phone.slice(3)}`), `Unexpected phone text for ${person.name}`);
};
const contact = async (page, person) => {
  await phone(page, person).waitFor({ state: 'visible' });
  assert.equal(await phone(page, person).count(), 1);
  await shown(main(page), person.email);
};
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const date = offset => new Date(Date.parse(today()) + offset * 86400000);
const iso = day => day.toISOString().slice(0, 10);
const displayDate = day => day.toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const wrap = offset => `Final wrap ${displayDate(date(offset))} at 06:00`;
const section = label => console.log(`PASS · ${label}`);

export async function rehearse({ browser, base, expires, db, mail, desktop, restartPaused, changeCover }) {
  const newPage = async () => {
    const { defaultBrowserType: _, ...mobile } = devices['Pixel 7'];
    const device = desktop ? { viewport: { width: 1366, height: 900 } } : mobile;
    const context = await browser.newContext({ ...device, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' });
    await context.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.setDefaultNavigationTimeout(40000);
    return page;
  };
  const go = async (page, path) => {
    const response = await page.goto(new URL(path, base).href);
    assert(response && response.status() < 500, `Server error on ${path.split('#')[0].split('/').slice(0, 3).join('/')}`);
  };
  const at = (page, path) => page.waitForURL(url => url.pathname === path);
  const fill = async (page, values) => {
    for (const [name, value] of Object.entries(values)) await field(page, name).fill(value);
  };
  const confirm = async (page, trigger, action = trigger) => {
    await button(page, trigger).click();
    const dialog = page.getByRole('dialog');
    await button(dialog, action).click();
    await dialog.waitFor({ state: 'hidden' });
  };
  const login = async (page, person, password = initialPassword, next = '') => {
    await go(page, `/login${next ? `?next=${encodeURIComponent(next)}` : ''}`);
    await fill(page, { email: person.email, password });
    await button(page, 'Log in').click();
    await at(page, next || `/${person.role.toLowerCase()}`);
  };
  const logout = async page => {
    await button(page, 'Log out').click();
    await at(page, '/');
  };
  const register = async (page, person, code, role = person.role) => {
    const form = page.locator('form').filter({ has: button(page, 'Create my invited account') });
    await field(form, 'role').selectOption(role);
    await fill(form, { email: person.email, code, password: initialPassword,
      ...(role === 'MANAGER' ? { companyName: 'QA Direct Hirer', displayName: person.name } : {}) });
    await field(form, 'agreeTerms').check();
    await field(form, 'receiveNotice').check();
    await button(form, 'Create my invited account').click();
  };
  const join = async (page, person, checkRole = false) => {
    await go(page, '/pilot/join');
    const request = page.locator('form').filter({ has: button(page, 'Email me a registration code') });
    await fill(request, { email: person.email });
    await button(request, 'Email me a registration code').click();
    const message = await mail.get(person.email, 'Your private Setru registration code');
    assert(message.body.includes(`invited ${person.role.toLowerCase()} account`));
    const code = message.body.match(/\b[a-f\d]{32}\b/)?.[0];
    assert(code, 'Registration mail has no code');
    if (checkRole) {
      await register(page, person, code, 'MARSHAL');
      await shown(page, /Check your invitation address, role and code/);
    }
    await register(page, person, code);
    await at(page, '/login');
    await mail.get(person.email, 'Your Setru pilot terms and privacy notice');
    if (checkRole) {
      await go(page, '/pilot/join');
      await register(page, { ...person, email: 'uninvited@example.invalid' }, code);
      await shown(page, /Check your invitation address, role and code/);
      await register(page, person, code);
      await shown(page, /Check your invitation address, role and code/);
      assert.equal(await db.pilotJoinCode.count({ where: { email: person.email } }), 0);
      assert.equal(await db.user.count({ where: { email: person.email } }), 1);
      assert.equal(await db.user.count({ where: { email: 'uninvited@example.invalid' } }), 0);
    }
    await login(page, person);
    await go(page, '/pilot/agreement');
    await shown(page, /Your current agreement is recorded/);
    const download = page.getByRole('link', { name: 'Download your terms and privacy notice' });
    const href = await download.getAttribute('href');
    const [copy] = await Promise.all([page.waitForEvent('download'), download.click()]);
    const contents = await readFile(await copy.path(), 'utf8');
    for (const expected of ['Private pilot participant terms', 'Private pilot privacy notice', 'Synthetic rehearsal address']) assert(contents.includes(expected));
    await go(page, '/settings');
    await fill(page, { phone: person.phone });
    const [save] = await Promise.all([page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/settings')), button(page, 'Save phone').click()]);
    await shown(page, 'Phone details saved.');
    if (checkRole) {
      await field(page, 'phone').fill('bad number');
      await absent(main(page), 'Phone details saved.');
      await button(page, 'Save phone').click();
      await page.getByRole('alert').waitFor();
      await absent(main(page), 'Phone details saved.');
    }
    assert(save.status() >= 200 && save.status() < 400);
    assert.equal((await db.user.findUniqueOrThrow({ where: { email: person.email } })).phone, person.phone);
    return href;
  };
  const [manager, alex, bryn, casey, founder, visitor] = await Promise.all(Array.from({ length: 6 }, newPage));
  const [a, b, c] = people.marshals;
  const skip = async page => {
    const original = page.url();
    await page.locator('.skip-link--app').focus();
    await page.keyboard.press('Enter');
    await page.locator('main:focus').waitFor();
    assert(page.url() === original, 'Skip to content changed the current URL');
  };
  const preview = await newPage();
  await publicInteractions(preview, base, desktop);
  await preview.context().close();
  await go(visitor, '/demo#marshal/lockside');
  await button(visitor, 'Send application').click();
  await visitor.waitForURL(url => url.hash === '#marshal/dashboard');
  await visitor.goto(base + '/demo#marshal/applications/lockside');
  await shown(main(visitor), 'Application received');
  await skip(visitor);
  await shown(main(visitor), 'Application received');
  section('Demo keyboard navigation preserves the current application');
  if (mail.compiled) {
    const email = 'early@example.invalid';
    const request = async (path, address, role) => {
      await go(visitor, path);
      const form = visitor.getByRole('form', { name: 'Join the private beta waitlist' });
      await form.getByText(role, { exact: true }).click();
      await field(form, 'email').fill(address);
      await button(form, 'Join the waitlist').click();
      await at(visitor, '/early-access/thanks');
    };
    await request('/waitlist', email, 'Manager');
    const msg = await mail.get(email, 'Confirm your Setru waitlist request');
    const fragment = new URL(msg.body.split('\n').find(line => line.startsWith('https://setru.co.uk/waitlist/manage#'))).hash;
    const first = await db.waitlistEntry.findFirstOrThrow({ where: { email } });
    const read = () => db.waitlistEntry.findUniqueOrThrow({ where: { id: first.id } });
    assert.equal(first.name + first.note + first.location, '');
    await request('/#waitlist', email.toUpperCase(), 'Manager');
    assert.equal(await db.waitlistEntry.count({ where: { email } }), 1);
    await go(visitor, '/waitlist/manage' + fragment + 'X');
    await button(visitor, 'Confirm my place').click();
    await shown(visitor, 'Open the full link');
    // Changing only the fragment does not make a new HTTP request.
    await visitor.goto(base + '/waitlist/manage' + fragment);
    await button(visitor, 'Confirm my place').waitFor();
    await visitor.reload();
    assert.equal((await read()).consentToContact, false);
    await button(visitor, 'Confirm my place').waitFor();
    await skip(visitor);
    await button(visitor, 'Confirm my place').click();
    await shown(visitor, 'You’re on the waitlist');
    assert.equal((await read()).consentToContact, true);
    await skip(visitor);
    await button(visitor, 'Leave the waitlist').click();
    await shown(visitor, 'You’ve left the waitlist');
    const removed = await read();
    assert(removed.withdrawnAt && !removed.consentToContact && removed.email.startsWith('withdrawn:'));
    await request('/waitlist', email, 'Marshal');
    assert.equal(await db.waitlistEntry.count({ where: { email } }), 0);
    assert.equal(await db.user.count({ where: { email } }), 0);
    assert.equal(mail.all().filter(m => m.to === email).length, 1);
    await request('/waitlist', 'retry@example.invalid', 'Marshal');
    await shown(visitor, 'We retry temporary email failures');
    assert.equal(mail.attempts().find(m => m.to === 'retry@example.invalid').status, 503);
    await go(visitor, '/founder/waitlist?filter=pending');
    await at(visitor, '/login/founder');
    await absent(main(visitor), 'retry@example.invalid');
    section('Public waitlist · both forms, duplicate, invalid link, explicit confirmation, withdrawal and suppression without account');
  }
  await go(visitor, '/pilot/join');
  await field(visitor, 'email').first().fill('uninvited@example.invalid');
  await button(visitor, 'Email me a registration code').click();
  await shown(visitor, /If this address is invited/);
  assert(!mail.all().some(message => message.to === 'uninvited@example.invalid'));
  const agreement = await join(manager, people.manager, true);
  for (const [page, person] of [[alex, a], [bryn, b], [casey, c]]) {
    await join(page, person);
    await go(page, '/marshal/profile/edit');
    await fill(page, { fullName: person.name, baseLocation: 'London', travelRadiusMiles: '25', experienceSummary: 'Synthetic location marshal with unit base and pedestrian liaison experience.' });
    await button(page, 'Create profile').click();
    await at(page, '/marshal/profile');
    await shown(main(page), person.name);
  }
  const inaccessible = await alex.request.get(`${base}${agreement}`);
  assert.equal(inaccessible.status(), 404);
  for (const [page, path, denied] of [[manager, '/marshal/history', 'Your record'], [alex, '/manager', 'Production dashboard'], [casey, '/founder/support', 'Support & privacy requests'], [visitor, '/marshal/history', 'Your record']]) {
    await go(page, path);
    await page.waitForURL(url => url.pathname !== path, { timeout: 10000 });
    await absent(main(page), denied);
  }
  await go(casey, '/marshal');
  await at(casey, '/marshal');
  await logout(manager);
  await login(manager, people.manager);
  const oldSession = await newPage();
  await login(oldSession, a);
  await logout(alex);
  await go(alex, '/forgot');
  await fill(alex, { email: a.email });
  await alex.locator('main form button[type=submit]').click();
  await at(alex, '/forgot/sent');
  const resetMail = await mail.get(a.email, 'Reset your Setru password');
  const reset = resetMail.body.match(/http:\/\/localhost:\d+\/reset\/[a-f\d]{64}/)?.[0];
  assert(reset && new URL(reset).origin === base, 'Reset mail must refer to this isolated app');
  await go(alex, reset);
  await fill(alex, { password: changedPassword });
  await button(alex, 'Set new password').click();
  await at(alex, '/login');
  await go(alex, reset);
  await at(alex, '/reset/expired');
  await go(oldSession, '/marshal');
  await at(oldSession, '/login');
  await login(alex, a, changedPassword);

  await go(founder, '/founder/shifts');
  await at(founder, '/login/founder');
  await fill(founder, { email: people.founder.email });
  await button(founder, 'Email me a code').click();
  const founderMessage = await mail.get(people.founder.email, 'Your Setru founder login code');
  const founderCode = founderMessage.body.match(/\b\d{8}\b/)?.[0];
  assert(founderCode, 'Founder mail has no passcode');
  await fill(founder, { code: founderCode });
  await button(founder, 'Log in').click();
  await at(founder, '/founder/shifts');
  section('Role-bound, one-use admission, retained copy, password reset and session invalidation');

  if (mail.compiled) {
    const email = 'retry@example.invalid';
    await go(founder, '/founder');
    await founder.getByRole('link', { name: /Confirmed waitlist.*1 pending email/ }).click();
    await shown(founder, email);
    await absent(main(founder), 'withdrawn:');
    await button(founder, 'Retry confirmation').click();
    await shown(founder, 'No pending emails.');
    const attempts = mail.attempts().filter(m => m.to === email);
    assert.deepEqual(attempts.map(m => m.status), [503, 200]);
    assert(attempts[0].key && attempts[0].key === attempts[1].key);
    await founder.getByRole('link', {name: 'Awaiting confirmation (1)', exact: true}).click();
    await shown(founder, 'Provider accepted');
    assert.equal(await button(founder, 'Retry confirmation').count(), 0);
    const fragment = new URL(attempts[1].body.split('\n').find(line => line.startsWith('https://setru.co.uk/waitlist/manage#'))).hash;
    await go(visitor, '/waitlist/manage' + fragment);
    await button(visitor, 'Confirm my place').click();
    await shown(visitor, 'You’re on the waitlist');
    await go(founder, '/founder/waitlist?filter=confirmed');
    await shown(founder, email);
    await button(visitor, 'Leave the waitlist').click();
    await shown(visitor, 'You’ve left the waitlist');
    await founder.reload();
    await shown(founder, 'No entries in this view.');
    assert.equal(await db.user.count({ where: {email} }), 0);
    section('Founder waitlist · failed confirmation, protected retry, provider acceptance, opt-in and withdrawal');
  }

  const showShift = (page, id) => go(page, `/manager/shifts/${id}`);
  const booking = (page, id) => go(page, `/manager/shifts/${id}/booking`);
  const application = (page, id) => go(page, `/marshal/applications/${id}`);
  const details = (page, id, app) => go(page, `/manager/shifts/${id}/applicants/${app}`);
  const createAndBook = async ({ name, overnight, applicants, verifyClearance }) => {
    await go(manager, '/manager/shifts/new');
    await fill(manager, { productionName: name, location: 'Synthetic unit base, London', startDate: iso(date(3)), endDate: iso(date(overnight ? 5 : 3)),
      dailyStartTime: overnight ? '20:00' : '08:00', dailyEndTime: overnight ? '06:00' : '16:00',
      marshalsNeeded: '2', rate: '17.50', duties: 'Guide pedestrians around the signed unit base, report concerns to the supervisor.',
      engagementTerms: 'Synthetic direct hire. Paid hours at the stated rate, breaks agreed on site, weekly payment, no overtime or expenses assumed. Follow the on-site induction and cancellation procedure.' });
    if (overnight) await shown(manager, wrap(6));
    await button(manager, 'Save draft').click();
    await manager.waitForURL(url => /^\/manager\/shifts\/[^/]+$/.test(url.pathname) && url.pathname !== '/manager/shifts/new');
    const id = new URL(manager.url()).pathname.split('/').at(-1);
    if (verifyClearance) {
      await go(alex, `/marshal/shifts/${id}`);
      await absent(main(alex), name);
      await confirm(manager, 'Publish');
      await shown(manager, /Publication is held until Setru checks/);
    }
    await go(founder, `/founder/shifts/${id}`);
    await fill(founder, { evidenceRef: 'QA-ISOLATED', expiresAt: expires });
    for (const [, person] of applicants) {
      const choices = founder.getByRole('group', { name: new RegExp(person.name) });
      for (const label of ['May see advert', 'May submit named application']) await choices.getByLabel(label).check();
      if (person !== c) await choices.getByLabel('May be booked').check();
    }
    await button(founder, 'Record checked clearances').click();
    await shown(founder, 'Clearances recorded.');
    await showShift(manager, id);
    await confirm(manager, 'Publish');
    await shown(main(manager), 'Open');
    if (overnight) {
      await go(casey, `/marshal/shifts/${id}`);
      await absent(main(casey), name);
    }
    const apps = [];
    for (const [page] of applicants) {
      await go(page, '/marshal/shifts');
      if (page === alex) await expandCard(page, 'Shift brief for ' + name, 'Duties');
      await page.getByRole('link').filter({ hasText: name }).first().click();
      await at(page, `/marshal/shifts/${id}`);
      if (overnight) await shown(page, wrap(6));
      await noContact(page, people.manager);
      const apply = button(page, 'Apply for this shift');
      if (page === alex && verifyClearance) await submitWithLatency(page, apply);
      else await apply.click();
      await page.waitForURL(url => url.searchParams.get('applied') === '1');
      await shown(main(page), 'Application submitted.');
      await go(page, '/marshal/applications');
      if (page === alex) await expandCard(page, 'Shift brief for ' + name, 'Rate');
      const link = page.locator('a[href^="/marshal/applications/"]').filter({ hasText: name });
      const href = await link.getAttribute('href');
      assert.match(href, /^\/marshal\/applications\//);
      const appId = href.split('/').at(-1);
      await application(page, appId);
      await noContact(page, people.manager);
      apps.push(appId);
    }
    const applicantMail = await mail.get(people.manager.email, `New applicant: ${name}`);
    for (const [, person] of applicants) assert(!applicantMail.body.includes(person.name) && !applicantMail.body.includes(person.email));
    if (verifyClearance) {
      await go(manager, '/manager');
      await expandCard(manager, 'Shift brief for ' + name, 'Duties');
      await go(manager, `/manager/shifts/${id}/applicants`);
      await shown(main(manager), 'Own transport');
      await expandCard(manager, 'Experience and training for ' + a.name, 'Experience');
      await noContact(manager, a);
      await details(manager, id, apps[2]);
      await shown(main(manager), 'Booking clearance is outstanding');
      assert.equal(await button(manager, 'Accept and book this marshal').count(), 0);
      assert(await button(manager, 'Reject').isEnabled());
      await noContact(manager, c);
      await button(alex, 'Withdraw').click();
    }
    const checkStale = async (page, appId, count) => {
      const notices = await db.notification.count();
      await button(page.getByRole('dialog'), 'Withdraw').click();
      await shown(main(page), 'Nothing was withdrawn');
      await contact(page, people.manager);
      assert.equal(await db.notification.count(), notices);
      assert.equal((await db.application.findUniqueOrThrow({ where: { id: appId } })).status, 'ACCEPTED');
      assert.equal(await db.application.count({ where: { shiftId: id, status: 'ACCEPTED' } }), count);
    };
    await details(manager, id, apps[0]);
    await noContact(manager, a);
    await confirm(manager, 'Accept and book this marshal', 'Accept and book');
    await at(manager, `/manager/shifts/${id}/booking`);
    await contact(manager, a);
    await noContact(manager, b);
    await manager.locator('main .setru-confirmed').filter({ hasText: 'Booking confirmed' }).waitFor();
    if (verifyClearance) await checkStale(alex, apps[0], 1);
    await application(alex, apps[0]);
    await contact(alex, people.manager);
    await noContact(alex, b);
    await application(bryn, apps[1]);
    await noContact(bryn, people.manager);
    if (verifyClearance) {
      await showShift(manager, id);
      await shown(manager, '1/2 booked');
      await shown(main(manager), applicants[2][1].name);
      // Leave the invitation switch on and the vacancy release untouched.
      // Only the staffed cutoff changes. An accepted pair still needs to coordinate.
      await changeCover(false);
      await go(visitor, '/pilot/join');
      await shown(visitor, 'Private pilot admission is paused');
      await showShift(manager, id);
      await absent(main(manager), applicants[2][1].name);
      await shown(main(manager), 'Hiring on hold');
      await go(manager, '/manager');
      await shown(main(manager), 'Hiring on hold');
      await go(bryn, '/marshal');
      await shown(main(bryn), 'Hiring on hold');
      await absent(main(bryn), 'The manager can review your application');
      await application(bryn, apps[1]);
      await shown(main(bryn), 'Hiring on hold');
      await go(manager, '/notifications');
      await manager.locator(`a[href="/manager/shifts/${id}/applicants/${apps[1]}"]`).click();
      await shown(main(manager), 'Application unavailable');
      await absent(main(manager), b.name);
      await main(manager).getByRole('link', { name: 'Back to shift' }).click();
      await at(manager, `/manager/shifts/${id}`);
      await details(manager, id, apps[1]);
      await absent(main(manager), b.name);
      assert.equal(await button(manager, 'Accept and book this marshal').count(), 0);
      await booking(manager, id);
      assert.equal(await manager.locator('main .setru-confirmed').filter({ hasText: 'Booking confirmed' }).count(), 0);
      await contact(manager, a);
      await noContact(manager, b);
      await application(alex, apps[0]);
      await contact(alex, people.manager);
      await go(founder, `/founder/shifts/${id}`);
      await shown(main(founder), 'New hiring is paused');
      assert(await button(founder, 'Record checked clearances').isDisabled());
      assert(await button(founder, 'Hold all new activity').isEnabled());
      await changeCover(true);
      section('Loss of cover stops new hiring and hides pending names while the accepted pair retains contact');
    }
    if (verifyClearance) {
      await application(bryn, apps[1]);
      await button(bryn, 'Withdraw').click();
    }
    await details(manager, id, apps[1]);
    await confirm(manager, 'Accept and book this marshal', 'Accept and book');
    await at(manager, `/manager/shifts/${id}/booking`);
    await contact(manager, b);
    if (verifyClearance) {
      await checkStale(bryn, apps[1], 2);
      section('Old withdrawal prompts preserve both partial and full rosters without new notices');
    }
    await showShift(manager, id);
    await shown(main(manager), 'Filled');
    for (const person of (verifyClearance && mail.compiled ? [b] : [a, b])) {
      await mail.get(person.email, `You’re booked: ${name}`);
    }
    return { id, apps, name };
  };

  const future = await createAndBook({ name: 'QA Future Day', applicants: [[alex, a], [bryn, b], [casey, c]], verifyClearance: true });
  // The compiled app received a simulated 503 for the first acceptance.
  // Development mode uses console mail, so seed that state in its local DB.
  const mailJob = await db.mailDelivery.findFirstOrThrow({
    where: { shiftId: future.id, notification: { kind: 'APPLICATION_ACCEPTED', link: '/marshal/applications/' + future.apps[0] } },
  });
  if (mail.compiled) {
    assert.equal(mailJob.sentAt, null);
    assert.equal(mailJob.attempts, 1);
    assert(!mail.all().some(x => x.to === a.email && x.subject === `You’re booked: ${future.name}`));
  } else {
    await db.mailDelivery.update({ where: { id: mailJob.id }, data: { sentAt: null, retryAt: date(1) } });
  }
  for (const [page, path] of [[manager, '/manager'], [founder, '/founder']]) {
    await go(page, path);
    await shown(main(page), 'Shift emails pending');
    await page.locator('[role="status"]').getByRole('link', { name: future.name }).click();
    await at(page, path + '/shifts/' + future.id);
    await shown(main(page), '1 shift email pending');
  }
  await booking(manager, future.id);
  const pending = text(main(manager), 'Booking email pending for this marshal');
  await pending.waitFor();
  assert.equal(await main(manager).getByText(/Booking email pending for this marshal/).count(), 1);
  await contact(manager, a);
  await contact(manager, b);
  await button(manager, 'Retry shift emails').click();
  await pending.waitFor({ state: 'hidden' });
  assert((await db.mailDelivery.findUniqueOrThrow({ where: { id: mailJob.id } })).sentAt);
  if (mail.compiled) {
    await mail.get(a.email, `You’re booked: ${future.name}`);
    const attempts = mail.attempts().filter(x => x.subject === `You’re booked: ${future.name}`);
    assert.deepEqual(attempts.filter(x => x.key === 'setru-' + mailJob.id).map(x => x.status), [503, 200]);
    assert.equal(attempts.filter(x => x.to === b.email).length, 1);
    assert.equal(attempts.length, 3);
  }
  await go(founder, '/founder');
  await absent(main(founder), 'Shift emails pending');
  section('Pending booking notice is visible to the manager and operator, then clears after local retry');
  await application(casey, future.apps[2]);
  await shown(main(casey), 'Shift filled');
  assert.equal((await db.application.findUniqueOrThrow({ where: { id: future.apps[2] } })).status, 'APPLIED');
  await noContact(casey, people.manager);
  await details(manager, future.id, future.apps[2]);
  await confirm(manager, 'Reject', 'Reject applicant');
  await application(casey, future.apps[2]);
  await shown(main(casey), /Not selected|Rejected/);
  await noContact(casey, people.manager);
  await mail.get(c.email, `Not selected: ${future.name}`);
  await db.mailDelivery.findFirstOrThrow({
    where: { shiftId: future.id, notification: { kind: 'APPLICATION_REJECTED', user: { email: c.email } } },
  });
  await application(alex, future.apps[1]);
  await absent(main(alex), future.name);
  await noContact(alex, people.manager);
  await application(alex, future.apps[0]);
  await confirm(alex, 'Drop out');
  await at(alex, '/marshal/applications');
  await application(alex, future.apps[0]);
  await shown(main(alex), 'You dropped out');
  await noContact(alex, people.manager);
  await booking(manager, future.id);
  await noContact(manager, a);
  await contact(manager, b);
  await mail.get(people.manager.email, `Accepted marshal withdrew: ${future.name}`);
  await showShift(manager, future.id);
  await shown(main(manager), 'Open');
  await confirm(manager, 'Stop recruitment');
  await application(bryn, future.apps[1]);
  await contact(bryn, people.manager);
  await button(bryn, 'Drop out').click();
  const stoppedDialog = bryn.getByRole('dialog');
  await absent(stoppedDialog, 'the shift will reopen');
  await shown(stoppedDialog, 'Recruitment will stay closed.');
  await button(stoppedDialog, 'Cancel').click();
  await confirm(manager, 'Cancel shift');
  await shown(main(manager), 'Closed');
  await application(bryn, future.apps[1]);
  await noContact(bryn, people.manager);
  await booking(manager, future.id);
  await noContact(manager, b);
  await mail.get(b.email, `Shift cancelled: ${future.name}`);
  await go(founder, `/founder/shifts/${future.id}`);
  await button(founder, 'Hold all new activity').click();
  await shown(founder, 'New activity is held.');
  section('Cleared advert, individual selection and capacity, reserve rejection, withdrawal and cancellation contacts');

  const night = await createAndBook({ name: 'QA Overnight Run', overnight: true, applicants: [[alex, a], [bryn, b]] });
  for (const page of [alex, bryn]) {
    await go(page, '/marshal/availability');
    await shown(page, wrap(6));
    await shown(page, 'No dates added manually');
    await absent(main(page), 'open for any dates');
  }
  await exerciseElapsed({ db, manager, alex, bryn, casey, founder, visitor, night, mail, restartPaused, go, at, showShift, booking, application, fill, login, logout });
}

async function exerciseElapsed({ db, manager, alex, bryn, casey, founder, visitor, night, mail, restartPaused, go, at, showShift, booking, application, fill, login, logout }) {
  const [a, b, c] = people.marshals;
  const releaseDate = date(1);
  // Advance the fixture from its advertised schedule into a started run. The
  // original versioned brief remains as applied; no further hiring is tested.
  await db.shift.update({ where: { id: night.id }, data: { startDate: date(-1), endDate: releaseDate } });
  const oldTab = await manager.context().newPage();
  await showShift(oldTab, night.id);
  const oldRelease = oldTab.locator('form').filter({ hasText: `Release remaining calls · ${a.name}` });
  await fill(oldRelease, { releaseDate: iso(releaseDate) });
  await showShift(manager, night.id);
  const release = manager.locator('form').filter({ hasText: `Release remaining calls · ${a.name}` });
  await fill(release, { releaseDate: iso(releaseDate) });
  await button(release, 'Release from selected call').click();
  await shown(manager, /Released from calls starting/);
  const releaseMail = await mail.get(a.email, 'Call release recorded');
  assert(releaseMail.body.includes(`/marshal/applications/${night.apps[0]}`));
  assert(!mail.all().some(message => message.to === b.email && message.subject === 'Call release recorded'));
  for (const [page, appId, end] of [[alex, night.apps[0], 1], [bryn, night.apps[1], 2]]) {
    for (const path of ['/marshal/applications', '/marshal', '/marshal/availability']) {
      await go(page, path);
      await shown(main(page), wrap(end));
      await absent(main(page), wrap(end === 1 ? 2 : 1));
    }
    await application(page, appId);
    await shown(main(page), wrap(end));
  }
  await go(alex, `/marshal/shifts/${night.id}`);
  await shown(main(alex), 'Original shift details');
  await shown(main(alex), 'Released from calls starting');
  await shown(main(alex), wrap(1));
  await shown(main(alex), wrap(2));
  await absent(main(bryn), 'Released from calls starting');
  await contact(bryn, people.manager);
  section('Overnight final wrap and individual future-call release across dashboard, list, detail and availability');

  await go(founder, `/founder/shifts/${night.id}`);
  const restore = founder.locator('form').filter({ has: button(founder, 'Restore the original future calls') });
  await fill(restore, { reason: 'QA verified with both parties' });
  await field(restore, 'confirmed').check();
  await button(restore, 'Restore the original future calls').click();
  await shown(founder, 'Calls restored.');
  const noticeCount = await db.notification.count();
  await button(oldRelease, 'Release from selected call').click();
  await shown(oldTab, 'The release was not saved');
  assert.equal((await db.application.findUniqueOrThrow({ where: { id: night.apps[0] } })).releasedFrom, null);
  assert.equal(await db.notification.count(), noticeCount);
  await oldTab.close();
  await showShift(manager, night.id);
  await fill(release, { releaseDate: iso(releaseDate) });
  await button(release, 'Release from selected call').click();
  await shown(manager, /Released from calls starting/);
  section('Stale manager tab cannot reverse restoration, fresh agreement can release calls');

  await restartPaused();
  await go(visitor, '/pilot/join');
  await shown(visitor, 'Private pilot admission is paused');
  assert.equal(await button(visitor, 'Email me a registration code').count(), 0);
  await go(visitor, '/signup');
  assert.equal(await field(visitor, 'password').count(), 0);
  await logout(alex);
  await login(alex, a, changedPassword);
  await go(alex, '/pilot/agreement');
  await alex.getByRole('link', { name: 'Download your terms and privacy notice' }).waitFor({ state: 'visible' });
  await application(bryn, night.apps[1]);
  await contact(bryn, people.manager);

  // Advance the same booking beyond final wrap before recording its actual
  // attendance through the UI. Seed older outcomes only to model legacy data.
  await db.$transaction([
    db.shift.update({ where: { id: night.id }, data: { startDate: date(-5), endDate: date(-3) } }),
    db.application.update({ where: { id: night.apps[0] }, data: { releasedFrom: date(-3) } }),
  ]);
  const managerUser = await db.user.findUniqueOrThrow({ where: { email: people.manager.email } });
  const caseyUser = await db.user.findUniqueOrThrow({ where: { email: c.email } });
  for (const [productionName, attendance] of [['QA Legacy Blank', null], ['QA Unworked Call', 'NOT_WORKED']]) {
    await db.shift.create({ data: { productionName, managerId: managerUser.id, location: 'Synthetic unit base', startDate: date(-12), endDate: date(-12),
      dailyStartTime: '08:00', dailyEndTime: '16:00', rate: 17.5, duties: 'Synthetic legacy record.', status: 'COMPLETED', completedAt: date(-11),
      applications: { create: { marshalId: caseyUser.id, status: 'ACCEPTED', attendance } } } });
  }
  await application(bryn, night.apps[1]);
  await shown(main(bryn), 'Attendance pending');
  await absent(main(bryn), 'Your place is confirmed');
  await go(bryn, '/marshal');
  await shown(main(bryn), 'Attendance pending');
  await showShift(manager, night.id);
  const attendance = manager.locator('form').filter({ has: button(manager, 'Save call attendance') });
  for (const [offset, alexValue, brynValue] of [[-5, 'WORKED', 'WORKED'], [-4, 'WORKED', 'UNRESOLVED'], [-3, null, 'WORKED']]) {
    await shown(attendance, displayDate(date(offset)));
    for (const choice of await attendance.locator('select').all()) {
      assert.equal(await choice.inputValue(), '');
      assert.equal(await choice.evaluate(el => el.validity.valueMissing), true);
    }
    if (alexValue) await field(attendance, night.apps[0]).selectOption(alexValue);
    else assert.equal(await field(attendance, night.apps[0]).count(), 0);
    await field(attendance, night.apps[1]).selectOption(brynValue);
    await button(attendance, 'Save call attendance').click();
  }
  await shown(main(manager), 'Completed');
  await mail.get(a.email, `Attendance update: ${night.name}`);
  await mail.get(b.email, `Attendance update: ${night.name}`);
  await mail.get(people.founder.email, `Attendance needs review: ${night.name}`);
  const history = async (page, count, ...labels) => {
    await go(page, '/marshal/history');
    for (const label of labels) await shown(main(page), label);
    const total = text(main(page), 'Shifts recorded as worked').locator('..');
    await total.getByText(String(count), { exact: true }).waitFor({ state: 'visible' });
  };
  await history(alex, 0, 'Worked part of the run');
  await absent(main(alex), 'QA Legacy Blank');
  await history(bryn, 0, 'Awaiting founder review');
  await history(casey, 0, 'QA Legacy Blank', 'Individual attendance unconfirmed', 'QA Unworked Call', 'Did not work');
  await absent(main(casey), night.name);
  for (const [page, id] of [[alex, night.apps[0]], [bryn, night.apps[1]]]) {
    await application(page, id);
    assert.equal(await button(page, 'Submit review').count(), 0);
  }
  await booking(manager, night.id);
  assert.equal(await button(manager, 'Submit review').count(), 0);
  section('Worked dates, partial and unresolved attendance, legacy blanks and unworked records without completion credit');

  await go(bryn, '/marshal/history');
  await bryn.getByRole('link', { name: 'Ask for an attendance correction' }).first().click();
  await at(bryn, '/support');
  const supportCase = 'QA private attendance case RUN-104';
  await field(bryn, 'category').selectOption('SHIFT_ISSUE');
  await fill(bryn, { message: supportCase });
  await button(bryn, 'Send request').click();
  await at(bryn, '/support/thanks');
  await mail.get(b.email, 'We received your Setru request');
  const staffMail = await mail.get('support@example.invalid', 'New Setru support request');
  assert(staffMail.body.includes(`${new URL(bryn.url()).origin}/founder/support`));
  assert(!staffMail.body.includes(supportCase) && !staffMail.body.includes(b.email));
  await go(founder, '/founder/support');
  const support = await db.supportRequest.findFirstOrThrow({ where: { message: supportCase } });
  await founder.getByRole('link', { name: 'Open', exact: true }).click();
  await at(founder, `/founder/support/${support.id}`);
  await shown(founder, supportCase);
  await fill(founder, { note: 'Checking the original calls.' });
  await button(founder, 'Save note').click();
  await shown(main(founder), 'Note saved.');
  await fill(founder, { note: 'Draft follow-up' });
  await absent(main(founder), 'Note saved.');
  assert.equal((await db.supportRequest.findUniqueOrThrow({ where: { id: support.id } })).founderNote,
    'Checking the original calls.');
  await go(alex, `/founder/support/${support.id}`);
  await absent(main(alex), supportCase);

  const reason = 'QA restricted adjudication: matched both call records';
  await go(founder, `/founder/shifts/${night.id}`);
  const correction = founder.locator('form').filter({ hasText: 'Current record: Awaiting founder review' });
  await shown(correction, displayDate(date(-4)));
  await fill(correction, { reason });
  await field(correction, night.apps[1]).selectOption('WORKED');
  await button(correction, 'Save reviewed outcomes').click();
  await correction.waitFor({ state: 'hidden' });
  const correctedMail = await mail.get(people.manager.email, `Attendance update: ${night.name}`);
  assert(!correctedMail.body.includes(reason));
  const changes = await db.attendanceChange.findMany({ where: { outcome: 'WORKED', reason } });
  assert.equal(changes.length, 1);
  assert.equal(changes[0].applicationId, night.apps[1]);
  assert.equal(iso(changes[0].callDate), iso(date(-4)));
  await history(alex, 0, 'Worked part of the run');
  await history(bryn, 1, 'Worked as agreed');
  await absent(main(bryn), reason);
  await application(bryn, night.apps[1]);
  await absent(main(bryn), reason);
  await field(bryn, 'rating').nth(4).locator('..').click();
  await button(bryn, 'Submit review').click();
  await bryn.waitForURL(url => url.searchParams.get('reviewed') === '1');
  await booking(manager, night.id);
  await field(manager, 'rating').nth(4).locator('..').click();
  await button(manager, 'Submit review').click();
  await manager.waitForURL(url => url.searchParams.get('reviewed') === '1');
  await application(alex, night.apps[0]);
  assert.equal(await button(alex, 'Submit review').count(), 0);
  section('Paused admission preserves login, support and private correction; only corrected booking earns two-way reviews');

  // Pre-existing rosters in the disposable database. Exercise every outcome
  // through the signed-in UI without opening admission or sharing new names.
  const ids = await Promise.all([a, b, c].map(async person =>
    (await db.user.findUniqueOrThrow({ where: { email: person.email } })).id));
  const roster = async (name, offset, capacity) => {
    const shift = await db.shift.create({
      data: {
        productionName: name, managerId: managerUser.id, location: 'QA stage',
        startDate: date(offset), endDate: date(offset), dailyStartTime: '08:00', dailyEndTime: '16:00',
        rate: 17.5, duties: 'Synthetic record', marshalsNeeded: capacity, status: capacity === 2 ? 'FILLED' : 'OPEN',
        applications: { create: ids.map((marshalId, index) => ({ marshalId, status: index === 2 ? 'APPLIED' : 'ACCEPTED' })) },
      },
      include: { applications: true },
    });
    return { id: shift.id, apps: ids.map(id => shift.applications.find(app => app.marshalId === id).id) };
  };
  const future = await roster('QA Stopped', 12, 3);
  await showShift(manager, future.id);
  const decide = async label => {
    await button(manager, label).click();
    await button(manager.getByRole('dialog'), label.split(' · ')[0]).click();
  };
  await decide('Stop recruitment');
  await shown(main(manager), 'Recruitment stopped');
  await application(casey, future.apps[2]);
  await shown(main(casey), 'Recruitment closed');
  await absent(main(casey), 'Rejected');
  await decide(`Record dropout · ${b.name}`);
  await shown(main(manager), 'Recruitment remains closed');
  await application(bryn, future.apps[1]);
  await shown(main(bryn), 'Manager reported a dropout');
  await main(bryn).getByRole('link', { name: 'Challenge this dropout report' }).waitFor();
  await noContact(bryn, people.manager);
  await application(alex, future.apps[0]);
  await contact(alex, people.manager);
  section('Recruitment closure and reported dropout stay distinct and preserve the other pair');

  const pair = await roster('QA Individual reviews', -2, 2);
  await showShift(manager, pair.id);
  for (const id of pair.apps.slice(0, 2)) await field(manager, id).selectOption('WORKED');
  await button(manager, 'Confirm attendance and finish shift').click();
  await shown(main(manager), 'Completed');
  await application(casey, pair.apps[2]);
  await shown(main(casey), 'Shift completed');
  await absent(main(casey), 'Rejected');
  await booking(manager, pair.id);
  const picker = manager.locator('select[name="marshalId"]');
  const blankReview = async () => {
    assert.equal(await field(manager, 'comment').inputValue(), '');
    assert.equal(await manager.locator('input[name="rating"]:checked').count(), 0);
    assert(await field(manager, 'rating').first().evaluate(el => el.validity.valueMissing));
  };
  await picker.selectOption(ids[0]);
  await field(manager, 'rating').nth(1).locator('..').click();
  await field(manager, 'comment').fill('Unsubmitted first draft');
  await picker.selectOption(ids[1]);
  await blankReview();
  await field(manager, 'rating').nth(3).locator('..').click();
  await field(manager, 'comment').fill('Bryn managed the stage entrance.');
  await button(manager, 'Submit review').click();
  await shown(main(manager), 'Your review has been saved');
  await shown(main(manager), 'Your rating of ' + a.name);
  await blankReview();
  await button(manager, 'Submit review').click();
  const reviews = () => db.review.findMany({ where: { shiftId: pair.id }, select: { subjectId: true, rating: true, comment: true } });
  assert.deepEqual(await reviews(), [{ subjectId: ids[1], rating: 4, comment: 'Bryn managed the stage entrance.' }]);
  await field(manager, 'rating').nth(4).locator('..').click();
  await button(manager, 'Submit review').click();
  await field(manager, 'comment').waitFor({ state: 'detached' });
  assert.deepEqual((await reviews()).find(row => row.subjectId === ids[0]), { subjectId: ids[0], rating: 5, comment: null });
  section('Reserve closure and two individual reviews with independent ratings and comments');
}
