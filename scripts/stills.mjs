// Renders the still pictures of the website from its own 3D stage: the mark for visitors without 3D, the
// pictures of the guides and the preview for social networks. Run it after "npm run build" when a scene has
// changed; the results are part of the repository. Needs Google Chrome and PHP.
//
//   node scripts/stills.mjs            all of them
//   node scripts/stills.mjs watch deck only these
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { src, dist, cache } from './lib/paths.mjs';

const port = 8078;
const wide = { width: 1600, height: 900 };

/** name: [section, progress of the scene, look] */
const pictures = {
  disc: ['story', 0.16, 'hifi'],
  shelf: ['story', 0.33, 'hifi'],
  opening: ['story', 0.7, 'hifi'],
  deck: ['deck', 0.1, 'nano'],
  nano: ['themes', 0.24, 'nano'],
  retro: ['themes', 0.4, 'retro'],
  hifi: ['themes', 0.56, 'hifi'],
  ambient: ['themes', 0.72, 'ambient'],
  worlds: ['visualizer', 0.1, 'hifi'],
  bloom: ['visualizer', 0.51, 'hifi'],
  transfer: ['watch', 0.345, 'hifi'], // two covers in the air
  watch: ['watch', 0.788, 'hifi'], // here and in the next one an album rests in the middle
  wrist: ['watch', 0.718, 'nano'],
  leave: ['watch', 0.6, 'hifi'],
};

/** The two pictures in src/files that show the hero. */
const hero = {
  // For visitors without 3D: exactly the place that the layout keeps for the mark.
  mark: { viewport: { width: 1600, height: 1000 }, scale: 1.25, finishes: ['dark', 'light'], clip: '.hero-mark', file: (finish) => `mark-${finish}.avif`, encode: (image) => image.avif({ quality: 58, effort: 6 }) },
  // Preview in social networks: the claim and the mark.
  og: { viewport: { width: 1200, height: 630 }, scale: 1, finishes: ['dark'], style: '.hero-title, .hero-title * { visibility: visible !important; } .hero-title { position: absolute; top: 4.75rem; left: 3.5rem; font-size: 10rem !important; } .hero-mark { top: 2.25rem !important; right: -1.5rem !important; width: 46rem !important; }', file: () => 'og.jpg', encode: (image) => image.jpeg({ quality: 86, mozjpeg: true }) },
};

const chosen = process.argv.slice(2);
const wanted = (name) => chosen.length === 0 || chosen.includes(name);
const target = path.join(src, 'media/stage');
await fs.mkdir(target, { recursive: true });

const storage = path.join(cache, 'storage');
await fs.mkdir(storage, { recursive: true });
const server = spawn(process.env.PHP ?? 'php', ['-S', `127.0.0.1:${port}`, '-t', dist], { stdio: 'ignore', env: { ...process.env, OWNAMP_STORAGE: storage } });
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });

/** A page that shows nothing but the stage. */
async function openStage(finish, viewport, scale) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: scale, colorScheme: finish });
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' });
  await page.waitForSelector('html.webgl', { state: 'attached', timeout: 20000 });
  await page.addStyleTag({ content: '.site-header, main > section { visibility: hidden !important; } main > section * { visibility: hidden !important; }' });
  return page;
}

async function photograph(page, [section, progress, look]) {
  await page.evaluate((name) => {
    const input = document.querySelector(`input[name="look"][value="${name}"]`);
    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, look);
  // First to the start of the section, so that its scene is built and its pictures are loaded.
  for (const [share, wait] of [[0, 2200], [progress, 1800]]) {
    await page.evaluate(([name, part]) => {
      const element = document.querySelector(`[data-scene="${name}"]`);
      scrollTo({ top: element.offsetTop + element.offsetHeight * part, behavior: 'instant' });
    }, [section, share]);
    await page.waitForTimeout(wait);
  }
  return page.screenshot();
}

try {
  await Promise.all(['dark', 'light'].map(async (finish) => {
    const names = Object.keys(pictures).filter(wanted);
    if (names.length) {
      const page = await openStage(finish, wide, 1.2);
      for (const name of names) await sharp(await photograph(page, pictures[name])).webp({ quality: 86 }).toFile(path.join(target, `${name}-${finish}.webp`));
      await page.close();
    }
  }));
  for (const [name, { viewport, scale, finishes, clip, style, file, encode }] of Object.entries(hero).filter(([key]) => wanted(key))) {
    for (const finish of finishes) {
      const page = await openStage(finish, viewport, scale);
      if (style) await page.addStyleTag({ content: style });
      await page.waitForTimeout(4500); // the covers of the mark have swung into place
      const picture = await page.screenshot(clip ? { clip: await page.locator(clip).boundingBox() } : {});
      await encode(sharp(picture)).toFile(path.join(src, 'files', file(finish)));
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.kill();
}
