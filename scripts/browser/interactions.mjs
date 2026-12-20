import assert from 'node:assert/strict';

async function fits(page) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    'Unexpected horizontal scrolling');
}

export async function expandCard(page, label, content) {
  const url = page.url();
  const summary = page.locator('summary').filter({ hasText: label }).first();
  const details = summary.locator('..');
  await summary.waitFor();
  assert((await summary.boundingBox()).height >= 44);
  await summary.press('Enter');
  await details.getByText(content, { exact: true }).first().waitFor();
  assert.equal(page.url(), url);
  await fits(page);
  await summary.click();
  assert.equal(await details.evaluate(el => el.open), false);
}

// Keep the request outstanding so a fast local response cannot mask missing
// progress feedback. Measure from the actual submit event, not the test driver.
export async function submitWithLatency(page, submit) {
  const url = page.url();
  let unblock, intercepted = false;
  const gate = new Promise(resolve => { unblock = resolve; });
  const slow = async route => {
    if (route.request().method() === 'POST') {
      intercepted = true;
      await gate;
    }
    await route.continue();
  };
  await page.route(url, slow);
  try {
    await submit.evaluate(button => {
      button.form.addEventListener('submit', () => {
        const start = performance.now();
        const observer = new MutationObserver(() => {
          if (button.getAttribute('aria-busy') !== 'true') return;
          observer.disconnect();
          requestAnimationFrame(() => { button.dataset.feedbackMs = String(performance.now() - start); });
        });
        observer.observe(button, { attributes: true });
      }, { once: true });
    });
    await Promise.all([
      page.waitForRequest(req => req.method() === 'POST' && req.url() === url),
      submit.click(),
    ]);
    const busy = page.locator('button[aria-busy=true][data-feedback-ms]');
    await busy.waitFor();
    assert(intercepted && await busy.isDisabled());
    const ms = Number(await busy.getAttribute('data-feedback-ms'));
    assert(ms < 400, `Pending response took ${ms}ms`);
    assert.equal(await page.locator('main .setru-confirmed').count(), 0, 'Premature success');
    console.log(`PASS · Pending feedback in ${Math.round(ms)} ms before the server responded`);
  } finally {
    unblock();
    // Let Playwright finish the held request before removing the page route.
    await page.unrouteAll({ behavior: 'wait' });
  }
}

export async function publicInteractions(page, base, desktop) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  if (!desktop) await page.setViewportSize({ width: 320, height: 680 });
  await page.goto(base);
  await expandCard(page, 'Travel and parking', 'No crew parking.');
  if (!desktop) {
    const menu = page.locator('.home-mobile-menu summary');
    await menu.click();
    await page.locator('.home-mobile-menu[open] nav').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.home-mobile-menu:not([open]) summary:focus').waitFor();
    await menu.click();
    await page.locator('.home-menu-panel a[href="#loop"]').click();
    await page.waitForURL(url => url.hash === '#loop');
    assert.equal(await page.locator('.home-mobile-menu[open]').count(), 0);
  }

  for (const reduced of [false, true]) {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto(base + '/demo#marshal/shifts');
    const card = page.locator('a[href="#marshal/lockside"]');
    await card.waitFor();
    await fits(page);
    await page.evaluate(() => {
      window.expansions = 0;
      const panel = document.querySelector('.demo-screen');
      new MutationObserver(() => {
        if (panel.style.viewTransitionName === 'demo-card') window.expansions++;
      }).observe(panel, { attributes: true, attributeFilter: ['style'] });
    });
    await card.click();
    const apply = page.getByRole('button', { name: 'Send application' });
    await apply.waitFor();
    await page.waitForFunction(() => !document.querySelector('.demo-screen').style.viewTransitionName);
    const supports = await page.evaluate(() => !!document.startViewTransition);
    assert.equal(await page.evaluate(() => window.expansions), !reduced && supports ? 1 : 0);
    await apply.click();
    await page.locator('.demo-notice').filter({ hasText: 'Demo application sent' }).waitFor();
    assert.equal(await page.locator('.demo-notice').evaluate(el => getComputedStyle(el).animationName),
      reduced ? 'none' : 'setru-confirm');
    await page.getByRole('link', { name: 'Manager view' }).click();
    const list = page.locator('.demo-screen .setru-scroll');
    // Simulate a long list without introducing additional sample applicants.
    const pull = await list.evaluate(el => {
      el.style.maxHeight = '55px';
      const body = el.firstElementChild;
      const touch = (type, clientY) => el.dispatchEvent(new TouchEvent(type, {
        bubbles: true, touches: [new Touch({ identifier: 1, target: el, clientX: 20, clientY })],
      }));
      touch('touchstart', 10);
      touch('touchmove', 100);
      const distance = parseFloat(body.style.getPropertyValue('--edge-pull')) || 0;
      touch('touchend', 100);
      el.style.removeProperty('max-height');
      return { distance, released: !body.hasAttribute('data-pulling') };
    });
    assert(pull.released && (reduced ? pull.distance === 0 : pull.distance > 0 && pull.distance <= 14));
    await page.locator('.card-link[href="#manager/lockside"]').click();
    await page.locator('a[href="#manager/lockside/alex"]').click();
    await fits(page);
    assert.equal(await page.locator('.setru-contact').count(), 0);
    const accept = page.getByRole('button', { name: 'Accept and book Alex' });
    await accept.click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    assert.equal(await dialog.evaluate(el => getComputedStyle(el, '::backdrop').backdropFilter), 'blur(5px)');
    assert(await dialog.getByRole('button', { name: 'Cancel' }).evaluate(el => el === document.activeElement));
    await page.keyboard.press('Escape');
    assert(await accept.evaluate(el => el === document.activeElement));
    await accept.click();
    await dialog.getByRole('button', { name: 'Accept and book', exact: true }).click();
    await page.locator('.demo-notice').filter({ hasText: 'Demo booking confirmed' }).waitFor();
    await page.locator('.setru-contact').filter({ hasText: 'alex@example.invalid' }).waitFor();
    await fits(page);
    await page.getByRole('button', { name: 'Reset demo' }).click();
    await page.locator('.demo-notice').filter({ hasText: 'Demo reset' }).waitFor();
  }
  assert.deepEqual(errors, []);
  console.log('PASS · Landing, card expansion, restrained scrolling, dialog focus, demo decisions and reduced motion');
}
