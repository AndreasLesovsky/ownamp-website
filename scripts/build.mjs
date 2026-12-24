// Builds the complete website into dist/. The content of dist/ is what goes onto the web server.
import { rmSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import site from '../site.config.mjs';
import { root, src, dist, draft } from './lib/paths.mjs';
import { list, write, writeHashed } from './lib/files.mjs';
import { loadContent } from './lib/content.mjs';
import { buildMedia } from './lib/media.mjs';
import { buildBrand } from './lib/brand.mjs';
import { buildScripts } from './lib/scripts.mjs';
import { compileStyles, writeStyles } from './lib/styles.mjs';
import { createRenderer, outputOf } from './lib/pages.mjs';
import { writeSeoFiles } from './lib/seo.mjs';
import { writeServer, writeLicenses } from './lib/server.mjs';

/** Files that are only copied under a hashed name: fonts, logos, posters, videos, audio. */
async function copyAssets() {
  const assets = {};
  for (const [folder, target, wanted] of [['fonts', 'assets/fonts', /\.woff2$/], ['brand', 'assets/brand', /^logo-/], ['files', 'assets/files', /./]]) {
    for (const file of await list(path.join(src, folder))) {
      if (!wanted.test(file)) continue;
      assets[path.posix.basename(file)] = await writeHashed(`${target}/${file}`, await fs.readFile(path.join(src, folder, file)));
    }
  }
  return assets;
}

/** What the 3D stage needs of every album; it fetches the file when it opens. */
const writeAlbums = (albums, images) => writeHashed('assets/data/albums.json', JSON.stringify(albums.map(({ artist, album, tracks, colors, slug }) => ({
  artist, album, colors, tracks: tracks.map(({ title, length }) => [title, length]), texture: images[`covers/${slug}`].textures,
}))));

/** Facts about the operator. The real file is not in the repository; the example marks what is missing. */
async function loadLegal() {
  const real = path.join(root, 'config/legal.json');
  const file = await fs.access(real).then(() => real, () => path.join(root, 'config/legal.example.json'));
  if (file !== real) console.warn('! config/legal.json is missing: imprint and privacy pages show placeholders.');
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

async function build() {
  const started = performance.now();
  const [{ texts, pages }, legal] = await Promise.all([loadContent(), loadLegal()]);

  const [copied, icons, images, scripts] = await Promise.all([copyAssets(), buildBrand(), buildMedia(), buildScripts()]);
  const albums = JSON.parse(await fs.readFile(path.join(src, 'content/albums.json'), 'utf8'));
  const assets = { ...copied, ...scripts, 'albums.json': await writeAlbums(albums, images) };
  const render = createRenderer({ texts, pages, images, assets, icons, legal, albums });

  // Pages are rendered with placeholders first: the stylesheets are reduced to what the pages use.
  const placeholders = { site: '%STYLE-SITE%', home: '%STYLE-HOME%' };
  const rendered = [];
  for (const page of pages) {
    for (const { code } of site.languages) {
      if (page.slugs[code] !== undefined) rendered.push({ page, code, html: render(page, code, placeholders) });
    }
  }
  const all = rendered.map(({ html }) => html);
  const styles = {
    [placeholders.site]: await writeStyles('site', resolveAssets(compileStyles('site.scss'), assets), all),
    [placeholders.home]: await writeStyles('home', resolveAssets(compileStyles('home.scss'), assets), rendered.filter(({ page }) => page.id === 'home').map(({ html }) => html)),
  };
  for (const { page, code, html } of rendered) await write(outputOf(page, code), html.replace(/%STYLE-\w+%/g, (name) => styles[name]));

  await writeSeoFiles({
    icons, texts,
    entries: rendered.filter(({ page }) => page.index !== false).map(({ page, code }) => {
      const { title, description, updated } = page.versions?.[code] ?? page.meta(texts[code]);
      return { code, title, description, url: render.pathOf(page.id, code), lastmod: updated ?? null, picture: render.previewOf(page.id, code) };
    }),
  });
  await writeServer({ texts, legal });
  await writeLicenses();

  await publish();
  await report(rendered.length, performance.now() - started);
}

/** Brings dist/ to the state of the finished build, file by file: a local server may be using the folders. */
async function publish() {
  const fresh = await list(draft);
  for (const folder of new Set(fresh.map((file) => path.dirname(file)))) await fs.mkdir(path.join(dist, folder), { recursive: true });
  await Promise.all(fresh.map((file) => fs.copyFile(path.join(draft, file), path.join(dist, file))));
  const wanted = new Set(fresh);
  for (const file of await list(dist)) if (!wanted.has(file)) await fs.rm(path.join(dist, file));
  // Folders that are empty now, the deepest first; rmdir leaves all others alone.
  const folders = (await fs.readdir(dist, { recursive: true, withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => path.join(entry.parentPath, entry.name));
  for (const folder of folders.sort((x, y) => y.length - x.length)) await fs.rmdir(folder).catch(() => {});
}

/** url('asset:name') in a stylesheet stands for the hashed address of a file in src/fonts or src/files. */
const resolveAssets = (css, assets) => css.replace(/url\(["']?asset:([\w.-]+)["']?\)/g, (all, name) => {
  if (!assets[name]) throw new Error(`File missing for a stylesheet: ${name}`);
  return `url("${assets[name]}")`;
});

async function report(count, time) {
  const files = await list(path.join(dist, 'assets'));
  const sizes = await Promise.all(files.filter((file) => /\.(js|css)$/.test(file)).map(async (file) => {
    const data = await fs.readFile(path.join(dist, 'assets', file));
    return `  ${file.padEnd(38)} ${(data.length / 1024).toFixed(1).padStart(7)} KB  ${(gzipSync(data, { level: 9 }).length / 1024).toFixed(1).padStart(6)} KB gzip`;
  }));
  console.log(`${count} pages in ${(time / 1000).toFixed(1)} s, release status "${site.release.status}"\n${sizes.join('\n')}`);
}

// At the very end nothing writes into the draft any more, so it can go.
process.on('exit', () => rmSync(draft, { recursive: true, force: true, maxRetries: 5 }));
await build().catch((error) => {
  console.error(error);
  process.exit(1);
});
