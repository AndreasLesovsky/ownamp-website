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
import sharp from 'sharp';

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
  async function visit(url, { prepare, ...options }, work) {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, ...options });
    const page = await context.newPage();
    await prepare?.(page);
    const complaints = [];
    // Chrome sometimes gives up the fade between two pages. Then the new one is there without it.
    page.on('pageerror', (error) => { if (!error.message.startsWith('Transition was aborted')) complaints.push(error.message); });
    // A shader that does not compile is no error for the browser, only a warning with every picture.
    page.on('console', (message) => { if (message.type() === 'error' || /INVALID_|stage not available/.test(message.text())) complaints.push(message.text()); });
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
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  const stage = (page) => page.waitForSelector('html.webgl', { state: 'attached', timeout: 20000 });
  /** Scrolls to a share of a section and waits until the page has followed. */
  const go = async (page, id, share) => {
    await page.evaluate(([name, part]) => { const { offsetTop, offsetHeight } = document.getElementById(name); scrollTo({ top: offsetTop + offsetHeight * part, behavior: 'instant' }); }, [id, share]);
    await page.waitForTimeout(700);
  };
  const middle = (page) => page.evaluate(() => document.elementsFromPoint(innerWidth / 2, innerHeight / 2).find((element) => element.matches('main > section'))?.id);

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
      console.error = console.info = () => {}; // three.js and the page report the missing context, as intended here
    });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => !document.documentElement.classList.contains('motion'));
    for (const text of ['.story-line', '.theme-text', '.watch-beat h3', '.hero-mark img:visible']) assert.ok(await page.locator(text).first().isVisible(), text);
  }));

  test('a phone held sideways gets the plain page, and its scenes back', () => visit('/', { viewport: { width: 390, height: 750 }, isMobile: true, hasTouch: true }, async (page) => {
    await stage(page);
    await go(page, 'themes', 0.4);
    await page.setViewportSize({ width: 750, height: 330 });
    await page.waitForFunction(() => !document.documentElement.classList.contains('motion'));
    await page.waitForTimeout(400);
    assert.equal(await middle(page), 'themes');
    const left = await page.evaluate(() => [...document.querySelectorAll('.stage, .stage *')].filter((element) => /visibility|opacity|transform/.test(element.getAttribute('style') ?? '')).map((element) => element.className));
    assert.deepEqual(left, [], 'styles of the scenes stayed behind');
    await page.setViewportSize({ width: 390, height: 750 });
    await stage(page);
    await page.waitForTimeout(400);
    assert.equal(await middle(page), 'themes');
  }));

  test('a link in the menu travels to its section, and the visitor can stop it', () => visit('/', {}, async (page) => {
    await stage(page);
    const place = () => page.evaluate(() => scrollY);
    // The ride ends where an ordinary jump would.
    const target = await page.evaluate(() => { document.getElementById('watch').scrollIntoView(); const y = scrollY; scrollTo(0, 0); return y; });
    await page.locator('.navbar-nav a[href$="#watch"]').click();
    await page.waitForTimeout(1000);
    const halfway = await place();
    assert.ok(halfway > 200 && halfway < target - 200, `${halfway} on the way to ${target}`);
    await page.waitForFunction((y) => Math.abs(scrollY - y) < 2, target);
    assert.deepEqual(await page.evaluate(() => [location.hash, document.activeElement.id]), ['#watch', 'watch']);
    // The wheel stops a ride, and so does a key, however busy the machine is.
    await page.mouse.move(600, 500);
    for (const interrupt of [() => page.mouse.wheel(0, 200), () => page.keyboard.press('ArrowDown')]) {
      await page.evaluate(() => document.querySelector('.navbar-nav a[href$="#coverdeck"]').click());
      await page.waitForTimeout(400);
      await interrupt();
      await page.evaluate(async () => { for (let calm = 0, y = -1; calm < 20; calm = y === scrollY ? calm + 1 : 0) { y = scrollY; await new Promise(requestAnimationFrame); } });
      const deck = await page.evaluate(() => document.getElementById('coverdeck').offsetTop);
      assert.ok(await place() > deck + 2000, `the ride went on to ${await place()}`);
    }
  }));

  test('the mark is complete when the stage comes late', () => {
    const late = (page) => page.route('**/journey.*.js', async (route) => { await new Promise((resolve) => { setTimeout(resolve, 3500); }); await route.continue(); });
    return visit('/', { prepare: late }, async (page) => {
      const picture = async () => sharp(await page.locator('.hero-mark').screenshot()).resize(120, 80, { fit: 'fill' }).greyscale().raw().toBuffer();
      await page.waitForSelector('html.slow', { state: 'attached' });
      await page.waitForTimeout(500);
      const still = await picture();
      await stage(page);
      await page.waitForTimeout(1200);
      const drawn = await picture();
      const difference = still.reduce((sum, value, i) => sum + Math.abs(value - drawn[i]), 0) / still.length;
      assert.ok(difference < 14, `the drawn mark differs from its still picture by ${difference.toFixed(1)}`);
    });
  });

  test('a call to action on another page leads to the complete finale', () => visit('/guides/', { colorScheme: 'dark' }, async (page) => {
    await page.locator('.site-header .header-cta').click();
    await stage(page);
    await page.waitForTimeout(1500);
    const { channels } = await sharp(await page.locator('.contact-mark').screenshot()).greyscale().stats();
    assert.ok(channels[0].max > 200 && channels[0].mean > 20, `the mark is missing: ${JSON.stringify([channels[0].max, channels[0].mean])}`);
    assert.equal(await page.locator('#contact-subject').inputValue(), 'beta');
  }));

  test('no waiting text lies over a link', () => visit('/', { ...phone, viewport: { width: 390, height: 664 } }, async (page) => {
    await stage(page);
    for (const [id, share, links] of [['watch', 0.1, '.watch-guides a'], ['watch', 0.3, '.watch-guides a'], ['coverdeck', 0.2, '.deck-more a']]) {
      await go(page, id, share);
      const covered = await page.evaluate((selector) => [...document.querySelectorAll(selector)].filter((link) => {
        const { left, top, width, height } = link.getBoundingClientRect();
        return ![0.1, 0.5, 0.9].every((part) => link.contains(document.elementFromPoint(left + width * part, top + height / 2)));
      }).map((link) => link.textContent.trim()), links);
      assert.deepEqual(covered, []);
    }
  }));

  test('the header changes the finish and nothing else', () => visit('/', {}, async (page) => {
    await stage(page);
    await go(page, 'coverdeck', 0.3);
    const place = () => page.evaluate(() => scrollY);
    const before = await place();
    for (const finish of ['light', 'dark', 'auto']) {
      await page.locator(`.site-header .finish-option:has([value="${finish}"])`).click();
      assert.equal(await place(), before, finish);
    }
    for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+Tab');
    assert.ok(await page.evaluate(() => document.activeElement.matches('.site-header *')));
    assert.equal(await place(), before, 'with the keyboard');
  }));

  test('Back returns to the place where a call to action was followed', () => visit('/', {}, async (page) => {
    await stage(page);
    await go(page, 'themes', 0.5);
    const before = await page.evaluate(() => scrollY);
    await page.locator('.site-header .header-cta').click();
    await page.waitForFunction((y) => scrollY > y + 5000, before);
    await page.waitForTimeout(2500);
    await page.goBack();
    await page.waitForFunction((y) => Math.abs(scrollY - y) < 2, before);
  }));

  test('an answer opens and closes softly, also where a height cannot grow to `auto`', () => visit('/', {}, async (page) => {
    const ways = await page.evaluate(async () => {
      const item = document.querySelector('.faq .accordion-item');
      item.style.interpolateSize = 'numeric-only'; // Firefox and Safari know nothing else
      item.style.setProperty('--accordion-panel-transition-duration', '2s'); // enough pictures on a slow computer, too
      item.scrollIntoView({ block: 'center', behavior: 'instant' });
      const wait = (milliseconds) => new Promise((resolve) => { setTimeout(resolve, milliseconds); });
      const press = async () => {
        const from = item.offsetHeight;
        item.querySelector('summary').click();
        const between = [];
        for (let i = 0; i < 6; i++) {
          await wait(80);
          between.push(item.getBoundingClientRect().height);
        }
        await wait(2000);
        return { from, between, to: item.offsetHeight };
      };
      return [await press(), await press()];
    });
    for (const { from, between, to } of ways) {
      assert.ok(Math.abs(to - from) > 30, `the answer needs room: ${from} to ${to}`);
      assert.ok(between.some((height) => height > Math.min(from, to) + 5 && height < Math.max(from, to) - 5), `no way in between: ${from}, ${between.map(Math.round)}, ${to}`);
    }
  }));

  test('Escape closes an album and leaves the keyboard in the deck', () => visit('/', {}, async (page) => {
    await stage(page);
    await go(page, 'coverdeck', 0.2);
    await page.locator('[data-deck-open]').click();
    await page.locator('.deck-tracks').focus();
    await page.keyboard.press('Escape');
    assert.deepEqual(await page.evaluate(() => [document.activeElement.matches('[data-deck-open]'), document.querySelector('[data-deck-album]').hidden]), [true, true]);
    // Whoever scrolls on with an open album closes it as well, and is not pulled back to the key.
    await page.keyboard.press('Enter');
    await page.locator('.deck-tracks').focus();
    await go(page, 'themes', 0.1);
    const place = await page.evaluate(() => scrollY);
    await page.waitForTimeout(600);
    assert.deepEqual(await page.evaluate(() => [scrollY, document.querySelector('[data-deck-album]').hidden]), [place, true]);
  }));

  test('with reduced motion a link jumps', () => visit('/', calm, async (page) => {
    await page.locator('.navbar-nav a[href$="#watch"]').click();
    await page.waitForTimeout(100);
    assert.ok(await page.evaluate(() => Math.abs(document.getElementById('watch').getBoundingClientRect().top) < innerHeight / 2));
  }));

  test('a tablet stays in its section when it is turned', () => visit('/', { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true }, async (page) => {
    await stage(page);
    for (const id of ['coverdeck', 'visualizer']) {
      await page.setViewportSize({ width: 820, height: 1180 });
      await page.waitForTimeout(500);
      await go(page, id, 0.4);
      await page.setViewportSize({ width: 1180, height: 820 });
      await page.waitForTimeout(700);
      const { top, share } = await page.evaluate((name) => { const box = document.getElementById(name).getBoundingClientRect(); return { top: box.top, share: -box.top / box.height }; }, id);
      assert.ok(Math.abs(share - 0.4) < 0.02, `${id}: ${share} (${top} px)`);
    }
  }));

  test('the page takes the look of a theme only while the section shows it', () => visit('/', {}, async (page) => {
    await stage(page);
    const look = () => page.evaluate(() => document.documentElement.dataset.look);
    await go(page, 'themes', 0.4);
    assert.equal(await look(), 'retro');
    await go(page, 'faq', 0);
    assert.equal(await look(), 'hifi', 'after a jump forwards');
    await go(page, 'themes', 0.24);
    assert.equal(await look(), 'nano');
    await go(page, 'coverdeck', 0);
    assert.equal(await look(), 'hifi', 'after a jump back');
  }));

  test('the albums of the phone arrive on the watch', () => visit('/', {}, async (page) => {
    await stage(page);
    /** How colourful a square of the window is: the mean difference between the channels of a pixel. */
    const colour = async (share, x, y) => {
      await go(page, 'watch', share);
      await page.waitForTimeout(800);
      const pixels = await sharp(await page.screenshot({ clip: { x: x - 60, y: y - 60, width: 120, height: 120 } })).removeAlpha().raw().toBuffer();
      let sum = 0;
      for (let i = 0; i < pixels.length; i += 3) sum += Math.max(...pixels.subarray(i, i + 3)) - Math.min(...pixels.subarray(i, i + 3));
      return (3 * sum) / pixels.length;
    };
    const empty = await colour(0.17, 1150, 410);
    const full = await colour(0.718, 940, 410);
    assert.ok(empty < 6, `the display is not empty before: ${empty.toFixed(1)}`);
    assert.ok(full > 30, `no cover on the display: ${full.toFixed(1)}`);
  }));

  test('screen readers find the texts of all scenes', () => visit('/', {}, async (page) => {
    await stage(page);
    const hidden = new Set();
    for (const [id, share] of [['top', 0], ['story', 0.5], ['themes', 0.05], ['themes', 0.7], ['visualizer', 0.5], ['watch', 0.9]]) {
      await go(page, id, share);
      for (const text of await page.evaluate(() => [...document.querySelectorAll('[data-scene] :is(h1, h2, h3:not(.deck-album-title), figcaption, .section-lead, .hero-lead, .story-line, .story-signature, .theme-text, .visualizer-own, .watch-beat p)')].filter((element) => !element.checkVisibility({ visibilityProperty: true })).map((element) => element.textContent.trim()))) hidden.add(text);
    }
    assert.deepEqual([...hidden], []);
  }));

  for (const [name, address] of [['their data', '**/albums.*.json'], ['the 3D code', '**/assets/js/journey.*.js'], ['the script of the page', '**/assets/js/home.*.js']]) {
    test(`the page is complete when ${name} does not arrive`, async () => {
      const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
      try {
        await page.route(address, (route) => route.abort());
        await page.goto(origin, { waitUntil: 'load' });
        await page.waitForFunction(() => !document.documentElement.classList.contains('motion'), null, { timeout: 20000 });
        for (const text of ['.story-line', '.theme-text', '.watch-beat h3', '.hero-mark img:visible']) {
          assert.ok(await page.locator(text).first().isVisible(), text);
          assert.equal(await page.locator(text).first().evaluate((element) => getComputedStyle(element).opacity), '1', text);
        }
      } finally {
        await page.close();
      }
    });
  }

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

  test('CoverDeck answers to a finger and does not mind the page being scrolled', () => visit('/', phone, async (page) => {
    await stage(page);
    await page.waitForFunction(() => document.querySelectorAll('.deck-tracks li').length > 4, null, { timeout: 10000 });
    await go(page, 'coverdeck', 0.1);
    const caption = () => page.locator('[data-deck-caption] strong').textContent();
    const box = await page.locator('[data-deck]').boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height * 0.45];
    const first = await caption();
    // A swipe along the page that starts on the covers.
    const client = await page.context().newCDPSession(page);
    await client.send('Input.synthesizeScrollGesture', { x, y, yDistance: -120, speed: 900, gestureSourceType: 'touch' });
    await client.send('Input.synthesizeScrollGesture', { x, y, yDistance: 120, speed: 900, gestureSourceType: 'touch' });
    await page.waitForTimeout(500);
    assert.equal(await caption(), first);
    await page.locator('[data-deck-next]').tap();
    await page.waitForFunction((old) => document.querySelector('[data-deck-caption] strong').textContent !== old, first);
    await page.waitForTimeout(900);
    await page.touchscreen.tap(x, y);
    await page.waitForSelector('[data-deck-album]:not([hidden])');
  }));

  test('CoverDeck lets go of a mouse that leaves it', () => visit('/', {}, async (page) => {
    await stage(page);
    await page.waitForFunction(() => document.querySelectorAll('.deck-tracks li').length > 4, null, { timeout: 10000 });
    await go(page, 'coverdeck', 0.1);
    const { x, y, width, height } = await page.locator('[data-deck]').boundingBox();
    const caption = page.locator('[data-deck-caption] strong');
    const first = await caption.textContent();
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + width / 2 + 2, y - 60, { steps: 4 });
    await page.mouse.up();
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.move(x + width / 2 - 500, y + height / 2, { steps: 20 });
    await page.waitForTimeout(500);
    assert.equal(await caption.textContent(), first);
    assert.equal(await page.locator('[data-deck-album]').isHidden(), true);
  }));

  test('two quick clicks on the demo start one player', () => visit('/', {
    ...calm,
    prepare: async (page) => {
      await page.addInitScript(() => {
        window.players = 0;
        const { start } = AudioBufferSourceNode.prototype;
        AudioBufferSourceNode.prototype.start = function count(...rest) { if (this.context instanceof AudioContext) window.players += 1; return start.apply(this, rest); };
      });
      await page.route('**/demo.*.m4a', async (route) => { await new Promise((resolve) => { setTimeout(resolve, 500); }); await route.continue(); });
    },
  }, async (page) => {
    await go(page, 'sound', 0);
    const key = page.locator('button[data-demo]');
    await key.click();
    await key.click({ force: true });
    await page.waitForFunction(() => document.querySelector('button[data-demo]').textContent.includes('Pause'));
    assert.equal(await page.evaluate(() => window.players), 1);
    await key.click();
    await page.waitForFunction(() => document.querySelector('button[data-demo]').textContent.includes('Play'));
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

  test('the form asks for what the subject needs', () => visit('/', calm, async (page) => {
    const [google, help, star] = ['.field-google', '#contact-message-help', '[data-message-required]'].map((selector) => page.locator(selector));
    const message = page.locator('#contact-message');
    await page.locator('#contact-subject').selectOption('beta');
    assert.deepEqual([await google.isVisible(), await help.isVisible(), await star.isVisible(), await message.evaluate((field) => field.required)], [true, true, false, false]);
    await page.locator('#contact-subject').selectOption('question');
    assert.deepEqual([await google.isVisible(), await help.isVisible(), await star.isVisible(), await message.evaluate((field) => field.required)], [false, false, true, true]);
  }));

  test('a message that cannot be sent says so where the visitor is', async () => {
    const page = await browser.newPage(phone);
    try {
      await page.route((url) => url.pathname === '/', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
      await page.goto(`${origin}/?subject=beta#contact`, { waitUntil: 'load' });
      await page.locator('#contact-email').fill('ada@example.com');
      await page.locator('#contact-form button[type="submit"]').tap();
      await page.waitForFunction(() => document.querySelector('[data-form-status]').textContent.includes('@'));
      await page.waitForTimeout(900);
      const { top, bottom } = await page.locator('[data-form-status]').evaluate((element) => element.getBoundingClientRect().toJSON());
      assert.ok(top > 0 && bottom < 844, `${top} to ${bottom}`);
    } finally {
      await page.close();
    }
  });
});
