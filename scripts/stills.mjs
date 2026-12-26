// Renders the still pictures of the website from its own 3D stage: the mark for visitors without 3D, the
// pictures of the guides and the preview for social networks. Run it after "npm run build" when a scene has
// changed; the results are part of the repository. Needs Google Chrome and PHP.
//
//   node scripts/stills.mjs            all of them
//   node scripts/stills.mjs watch deck only these
//   node scripts/stills.mjs posters    first pictures of the visualizer's clips, before the build when one is new
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import site from '../site.config.mjs';
import { src, dist, cache } from './lib/paths.mjs';

const port = 8078;
const wide = { width: 1600, height: 900 };

/** name: [section, progress of the scene, look] */
const pictures = {
  disc: ['story', 0.16, 'hifi'],
  shelf: ['story', 0.36, 'hifi'], // the disc has just gone into its case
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

/** In these a device shows texts of the app, so there is one for every language. */
const worded = ['nano', 'retro', 'hifi', 'ambient', 'transfer', 'leave'];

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
async function openStage(finish, viewport, scale, language = site.languages[0]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: scale, colorScheme: finish });
  // The phones stand alone: a headline beside the picture would leave only pieces of the name behind them.
  await page.addInitScript(() => {
    const clear = () => document.querySelectorAll('.theme-name:not(:empty)').forEach((name) => { name.textContent = ''; });
    new MutationObserver(clear).observe(document, { childList: true, subtree: true });
  });
  await page.goto(`http://127.0.0.1:${port}/${language.path}`, { waitUntil: 'load' });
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

/** The first picture of every clip: it stands in until the clip has arrived. */
async function posters() {
  const clips = path.join(src, 'files/visualizer');
  const folder = path.join(src, 'media/posters');
  await fs.mkdir(folder, { recursive: true });
  const page = await browser.newPage();
  for (const file of await fs.readdir(clips)) {
    const address = `data:video/mp4;base64,${await fs.readFile(path.join(clips, file), 'base64')}`;
    const picture = await page.evaluate(async (src) => {
      const video = Object.assign(document.createElement('video'), { muted: true, src });
      document.body.replaceChildren(video);
      await new Promise((resolve, reject) => { video.requestVideoFrameCallback(resolve); video.onerror = reject; });
      const canvas = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight });
      canvas.getContext('2d').drawImage(video, 0, 0);
      return canvas.toDataURL('image/png').split(',')[1];
    }, address);
    await sharp(Buffer.from(picture, 'base64')).webp({ quality: 90 }).toFile(path.join(folder, `${path.parse(file).name}.webp`));
  }
  await page.close();
}

try {
  if (wanted('posters')) await posters();
  await Promise.all(['dark', 'light'].map(async (finish) => {
    for (const [i, language] of site.languages.entries()) {
      const names = Object.keys(pictures).filter((name) => wanted(name) && (i === 0 || worded.includes(name)));
      if (!names.length) continue;
      const page = await openStage(finish, wide, 1.2, language);
      for (const name of names) {
        const file = [name, worded.includes(name) && language.code, finish].filter(Boolean).join('-');
        await sharp(await photograph(page, pictures[name])).webp({ quality: 86 }).toFile(path.join(target, `${file}.webp`));
      }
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
