// Run against a local Setru server. No accounts, analytics or external requests.
import assert from 'node:assert/strict';
import { devices, webkit } from 'playwright';

const port = Number(process.env.PORT ?? 3000);
assert(Number.isInteger(port) && port > 0 && port <= 65535);
const origin = 'http://localhost:' + port;
const browser = await webkit.launch({ executablePath: process.env.SETRU_QA_WEBKIT });
const errors = [];

async function checkScreen(page) {
  await page.evaluate(() => document.fonts.ready);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    'Horizontal scrolling at ' + page.url());
}

try {
  for (const standalone of [false, true]) {
    const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
    const context = await browser.newContext({ ...phone, locale: 'en-GB', timezoneId: 'Europe/London' });
    await context.route('**/*', async route => {
      const request = route.request();
      if (new URL(request.url()).origin !== origin || request.method() !== 'GET') {
        errors.push(request.method() + ' ' + request.url());
        return route.abort();
      }
      // Playwright cannot install a Home Screen app. Exercise the real standalone
      // rules by matching their CSS media condition in this context only.
      if (standalone && request.resourceType() === 'stylesheet') {
        const response = await route.fetch({ maxRedirects: 0 });
        const body = (await response.text()).replace(/\(display-mode:\s*standalone\)/g, '(min-width: 0px)');
        return route.fulfill({ response, body });
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(15000);
    const link = name => page.getByRole('link', { name, exact: true });
    const heading = name => page.getByRole('heading', { name, exact: true }).waitFor();
    await page.goto(origin + '/app');
    await heading(standalone ? 'Welcome to Setru' : 'Setru on iPhone');
    assert.equal(await page.locator('.launch-install').isVisible(), !standalone);
    assert.equal(await page.locator('meta[name="apple-mobile-web-app-capable"]').getAttribute('content'), 'yes');
    assert.equal(await page.locator('meta[name="apple-mobile-web-app-title"]').getAttribute('content'), 'Setru');
    const manifest = await page.locator('link[rel="manifest"]').getAttribute('href');
    assert.equal(manifest, '/manifest.webmanifest');
    const response = await context.request.get(origin + manifest, { maxRedirects: 0 });
    assert.equal(response.status(), 200);
    assert.match(response.headers()['content-type'], /^application\/manifest\+json/);
    const data = await response.json();
    assert.deepEqual([data.name, data.start_url, data.scope, data.display], ['Setru', '/app', '/', 'standalone']);
    const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
    for (const [src, size] of [[apple, 180], ...data.icons.map(icon => [icon.src, parseInt(icon.sizes, 10)])]) {
      const dimensions = await page.evaluate(async path => {
        const icon = new Image();
        icon.src = path;
        await icon.decode();
        return [icon.naturalWidth, icon.naturalHeight];
      }, src);
      assert.deepEqual(dimensions, [size, size]);
    }
    for (const [width, height] of [[320, 568], [375, 667], [844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await checkScreen(page);
      for (const action of ['Log in to Setru', 'Marshal demo', 'Manager demo']) {
        const box = await link(action).boundingBox();
        assert(box && box.height >= 44 && box.width >= 44, action);
      }
    }
    await link('Log in to Setru').click();
    await heading('Log in');
    if (standalone) await link('Setru app home').click();
    else await page.goto(origin + '/app');
    await link('Manager demo').click();
    await heading('Production dashboard');
    await checkScreen(page);
    if (standalone) await link('Exit demo').click();
    else await page.goto(origin + '/app');
    await link('Marshal demo').click();
    await heading('Welcome back, Alex');
    await link('Find shifts').click();
    await link('Lockside').click();
    await heading('Shift details');
    await checkScreen(page);
    await page.getByRole('button', { name: 'Send application' }).click();
    await heading('Welcome back, Alex');
    await link('Manager view').click();
    await page.locator('a[href="#manager/lockside"]').first().click();
    await page.locator('a[href="#manager/lockside/alex"]').click();
    await heading('Alex Brown');
    await page.getByRole('button', { name: 'Accept and book Alex' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Accept and book' }).click();
    await page.getByText('All places are booked.').waitFor();
    await checkScreen(page);
    await page.getByRole('button', { name: 'Reset demo' }).click();
    await heading('Welcome back, Alex');
    assert.deepEqual(errors, []);
    console.log('PASS · WebKit ' + browser.version() + (standalone ? ' · simulated standalone styles' : ' · browser') + ' · install metadata, icons, navigation and sample booking');
    await context.close();
  }
} finally {
  await browser.close();
}
