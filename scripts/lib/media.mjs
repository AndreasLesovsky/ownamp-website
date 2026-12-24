// Pictures: every source below src/media becomes a set of AVIF widths for <img srcset>, covers also become
// WebP textures for the 3D stage. Encoded files are cached by content, so a second build is quick.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { src, cache } from './paths.mjs';
import { hashOf, list, writeHashed } from './files.mjs';

const mediaFolder = path.join(src, 'media');
const cacheFolder = path.join(cache, 'media');

// Widths per folder; a source is never enlarged. `texture` adds WebP files for WebGL, `preview` a JPEG in the
// format of social networks.
const rules = [
  { match: /^covers\//, widths: [160, 320, 640], quality: 58, texture: [512, 768] },
  { match: /^screens\/nano-light-deck-/, widths: [], texture: [720] }, // only on the phone of the stage
  { match: /^screens\/(nano-dark-deck|\w+-(dark|light)-player)-\w\w\./, widths: [270, 405, 540, 810, 1080], quality: 56, texture: [720] },
  { match: /^screens\//, widths: [270, 405, 540, 810, 1080], quality: 56 },
  { match: /^watch\/interface/, widths: [], texture: [900] },
  { match: /^watch\//, widths: [240, 498], quality: 62 },
  { match: /^posters\//, widths: [], texture: [960] },
  { match: /^visualizer\//, widths: [320, 540, 720], quality: 54 },
  { match: /^stage\//, widths: [480, 800, 1280, 1920], quality: 50, preview: /-dark\./ },
  { match: /./, widths: [480, 960, 1440], quality: 55 },
];

async function encode(source, key, transform) {
  const file = path.join(cacheFolder, key);
  const cached = await fs.readFile(file).catch(() => null);
  if (cached) return cached;
  const data = await transform(sharp(source)).toBuffer();
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, data);
  return data;
}

async function pool(items, size, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => { while (queue.length) await work(queue.shift()); }));
}

export async function buildMedia() {
  const images = {};
  const files = (await list(mediaFolder)).filter((file) => /\.(png|webp|jpe?g)$/i.test(file));
  await pool(files, 6, async (file) => {
    const rule = rules.find(({ match }) => match.test(file));
    const source = await fs.readFile(path.join(mediaFolder, file));
    const { width, height } = await sharp(source).metadata();
    const name = file.replace(/\.[^.]+$/, '');
    const id = hashOf(source);
    const widths = [...new Set(rule.widths.map((w) => Math.min(w, width)))];
    const variants = await Promise.all(widths.map(async (w) => ({
      width: w,
      url: await writeHashed(`assets/media/${name}-${w}.avif`, await encode(source, `${id}-${w}-q${rule.quality}.avif`, (image) => image.resize({ width: w }).avif({ quality: rule.quality, effort: 5 }))),
    })));
    const textures = {};
    for (const size of rule.texture ?? []) {
      const w = Math.min(size, width);
      textures[size] = await writeHashed(`assets/textures/${name}-${w}.webp`, await encode(source, `${id}-t${w}.webp`, (image) => image.resize({ width: w }).webp({ quality: 82, effort: 5 })));
    }
    const preview = rule.preview?.test(file)
      ? await writeHashed(`assets/media/${name}-preview.jpg`, await encode(source, `${id}-preview.jpg`, (image) => image.resize({ width: 1200, height: 630 }).jpeg({ quality: 82, mozjpeg: true })))
      : null;
    images[name] = { width, height, preview, variants: variants.sort((a, b) => a.width - b.width), textures };
  });
  return images;
}
