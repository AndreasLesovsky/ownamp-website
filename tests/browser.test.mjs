// The built site in Google Chrome: accessibility, widths, keyboard, and what a visitor does with it.
// Without Chrome these tests are skipped.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const axe = await fs.readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const port = 8800 + (process.pid % 90);
const origin = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist'] }).catch(() => null);

describe('in the browser', { skip: browser ? false : 'Google Chrome is not installed', concurrency: 4 }, () => {
  let folder;
  let server;

  before(async () => {
    folder = await fs.mkdtemp(path.join(os.tmpdir(), 'ownamp-site-'));
    for (const part of ['mails', 'storage']) await fs.mkdir(path.join(folder, part));
    const config = path.join(folder, 'mail.php');
    await fs.writeFile(config, `<?php return ['capture' => ${JSON.stringify(path.join(folder, 'mails').replaceAll('\\', '/'))}];`);
    server = spawn(process.env.PHP ?? 'php', ['-d', 'extension=mbstring', '-S', `127.0.0.1:${port}`, '-t', dist], { stdio: 'ignore', env: { ...process.env, OWNAMP_STORAGE: path.join(folder, 'storage'), OWNAMP_MAIL_CONFIG: config } });
    for (let i = 0; i < 100 && !(await fetch(origin).then((r) => r.ok, () => false)); i++) await new Promise((resolve) => { setTimeout(resolve, 50); });
  });

  after(async () => {
    await browser.close();
    server.kill();
    await new Promise((resolve) => { server.once('exit', resolve); });
    await fs.rm(folder, { recursive: true, force: true, maxRetries: 10 });
  });

  /** Opens a page, hands it to `work` and reports whatever the browser complained about. */
  async function visit(url, options, work) {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, ...options });
    const page = await context.newPage();
    const complaints = [];
    page.on('pageerror', (error) => complaints.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') complaints.push(message.text()); });
    page.on('response', (response) => { if (response.status() >= 400 && !response.url().endsWith('/404.html')) complaints.push(`${response.status()} ${response.url()}`); });
    try {
      await page.goto(origin + url, { waitUntil: 'load' });
      await work(page);
    } finally {
      await context.close();
    }
    assert.deepEqual(complaints, []);
  }

  const calm = { reducedMotion: 'reduce' };
  const stage = (page) => page.waitForSelector('html.webgl', { state: 'attached', timeout: 20000 });

  for (const colorScheme of ['light', 'dark']) {
    for (const url of ['/', '/de/', '/guides/', '/guides/music-on-wear-os-without-phone/', '/de/ratgeber/retro-musikplayer-android/', '/privacy/', '/imprint/', '/404.html']) {
      test(`accessible: ${url} ${colorScheme}`, () => visit(url, { ...calm, colorScheme }, async (page) => {
        await page.evaluate(axe);
        const found = await page.evaluate(async () => {
          const { violations } = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] });
          return violations.map(({ id, nodes }) => `${id}: ${nodes.slice(0, 3).map(({ target }) => target.join(' ')).join(', ')}`);
        });
        assert.deepEqual(found, []);
      }));
    }
  }

  test('no page is wider than its window', () => visit('/', calm, async (page) => {
    const wide = [];
    for (const url of ['/', '/de/', '/guides/', '/guides/flac-player-android/', '/de/ratgeber/retro-musikplayer-android/', '/de/datenschutz/']) {
      await page.goto(origin + url);
      for (const width of [320, 390, 768, 1100, 1280, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (extra > 0) wide.push(`${url} at ${width}: ${extra} px`);
      }
    }
    assert.deepEqual(wide, []);
  }));

  test('the landing page can be scrolled from top to bottom', () => visit('/', {}, async (page) => {
    await stage(page);
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < height; y += 900) {
      await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), y);
      await page.waitForTimeout(80);
    }
  }));

  test('without 3D every section stands on its own', () => visit('/', {}, async (page) => {
    await page.addInitScript(() => {
      const { getContext } = HTMLCanvasElement.prototype;
      HTMLCanvasElement.prototype.getContext = function context(kind, ...rest) { return kind.startsWith('webgl') ? null : getContext.call(this, kind, ...rest); };
      console.error = () => {}; // three.js reports the missing context, as intended here
    });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => !document.documentElement.classList.contains('motion'));
    for (const text of ['.story-line', '.theme-text', '.watch-beat h3', '.hero-mark img:visible']) assert.ok(await page.locator(text).first().isVisible(), text);
  }));

  test('a phone held sideways gets the plain page, and its scenes back', () => visit('/', { viewport: { width: 390, height: 750 }, isMobile: true, hasTouch: true }, async (page) => {
    await stage(page);
    const middle = () => page.evaluate(() => document.elementsFromPoint(innerWidth / 2, innerHeight / 2).find((element) => element.matches('main > section'))?.id);
    await page.evaluate(() => { const { offsetTop, offsetHeight } = document.querySelector('#themes'); scrollTo({ top: offsetTop + offsetHeight * 0.4, behavior: 'instant' }); });
    await page.waitForTimeout(600);
    await page.setViewportSize({ width: 750, height: 330 });
    await page.waitForFunction(() => !document.documentElement.classList.contains('motion'));
    await page.waitForTimeout(400);
    assert.equal(await middle(), 'themes');
    const left = await page.evaluate(() => [...document.querySelectorAll('.stage, .stage *')].filter((element) => /visibility|opacity|transform/.test(element.getAttribute('style') ?? '')).map((element) => element.className));
    assert.deepEqual(left, [], 'styles of the scenes stayed behind');
    await page.setViewportSize({ width: 390, height: 750 });
    await stage(page);
    await page.waitForTimeout(400);
    assert.equal(await middle(), 'themes');
  }));

  test('the keyboard reaches the content and the menu', () => visit('/guides/', { ...calm, viewport: { width: 390, height: 844 } }, async (page) => {
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.className.includes('skip-link')), true);
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'main');
    await page.locator('[data-bs-target="#site-menu"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('#site-menu[open]');
    await page.waitForFunction(() => document.querySelector('#site-menu').contains(document.activeElement));
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#site-menu:not([open])', { state: 'attached' });
    assert.equal(await page.evaluate(() => document.activeElement.dataset.bsTarget), '#site-menu');
  }));

  test('CoverDeck answers to the keyboard', () => visit('/', {}, async (page) => {
    await stage(page);
    const deck = page.locator('[data-deck]');
    const title = page.locator('[data-deck-caption] strong');
    await page.waitForFunction(() => document.querySelectorAll('.deck-tracks li').length > 4, null, { timeout: 10000 }); // the deck is ready
    await deck.focus();
    const first = await title.textContent();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction((old) => document.querySelector('[data-deck-caption] strong').textContent !== old, first);
    await page.waitForFunction(() => /^Album 8 of 16: /.test(document.querySelector('[data-deck-status]').textContent));
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-deck-album]:not([hidden])');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-deck-album][hidden]', { state: 'attached' });
  }));

  test('the finish can be chosen, is kept, and given back to the system', () => visit('/', { ...calm, colorScheme: 'dark' }, async (page) => {
    const finish = () => page.evaluate(() => [document.documentElement.dataset.bsTheme, localStorage.getItem('ownamp-finish')]);
    assert.deepEqual(await finish(), ['dark', null]);
    const choose = (value) => page.locator(`.site-header input[value="${value}"]`).check({ force: true });
    await choose('light');
    assert.deepEqual(await finish(), ['light', 'light']);
    await page.reload();
    assert.deepEqual(await finish(), ['light', 'light']);
    await choose('auto');
    assert.deepEqual(await finish(), ['dark', null]);
  }));

  test('the form helps, sends and confirms', () => visit('/guides/', calm, async (page) => {
    await page.locator('.site-header .header-cta').click();
    await page.waitForURL(/subject=beta#contact$/);
    assert.equal(await page.locator('#contact-subject').inputValue(), 'beta');
    await page.locator('#contact-email').fill('nobody');
    await page.locator('#contact-form button[type="submit"]').click();
    assert.equal(await page.locator('#contact-email').getAttribute('aria-invalid'), 'true');
    assert.notEqual(await page.locator('#contact-email-error').textContent(), '');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'contact-email');
    await page.locator('#contact-email').fill('ada@example.com');
    assert.equal(await page.locator('#contact-email').getAttribute('aria-invalid'), null);
    await page.waitForTimeout(3200); // a person needs longer than a program
    await page.locator('#contact-form button[type="submit"]').click();
    await page.waitForFunction(() => document.querySelector('[data-form-status]').textContent.length > 10);
    assert.match(await page.locator('[data-form-status]').textContent(), /Thank you/);
    assert.equal((await fs.readdir(path.join(folder, 'mails'))).length, 1);
  }));
});
