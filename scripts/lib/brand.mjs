// Icons from the app's own mark, and the icon sprite of the interface (Lucide, as in the app).
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { src, modules } from './paths.mjs';
import { write, writeHashed } from './files.mjs';

const brand = path.join(src, 'brand');

// Lucide icons the templates use.
const lucide = [
  'arrow-down', 'arrow-right', 'chevron-down', 'menu', 'mic', 'monitor', 'moon', 'pause', 'play', 'rotate-ccw', 'skip-back', 'skip-forward', 'sun',
];

/** A .ico file with one PNG picture per size. */
function ico(pictures) {
  const header = Buffer.alloc(6 + 16 * pictures.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pictures.length, 4);
  let offset = header.length;
  pictures.forEach(({ size, data }, i) => {
    const entry = 6 + 16 * i;
    header.writeUInt8(size % 256, entry);
    header.writeUInt8(size % 256, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(data.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pictures.map(({ data }) => data)]);
}

export async function buildBrand() {
  const icon = await fs.readFile(path.join(brand, 'icon.svg'));
  const png = (size) => sharp(icon, { density: 300 }).resize(size, size).png().toBuffer();
  const [s16, s32, s48, s96, s180, s192, s512] = await Promise.all([16, 32, 48, 96, 180, 192, 512].map(png));

  // Fixed names: search engines and home screens ask for these addresses again and again.
  await Promise.all([
    write('favicon.ico', ico([{ size: 16, data: s16 }, { size: 32, data: s32 }, { size: 48, data: s48 }])),
    write('favicon-96.png', s96),
    write('favicon.svg', icon),
    write('apple-touch-icon.png', s180),
    write('assets/brand/icon-192.png', s192),
    write('assets/brand/icon-512.png', s512),
  ]);

  const symbols = await Promise.all(lucide.map(async (name) => {
    const svg = await fs.readFile(path.join(modules, 'lucide-static/icons', `${name}.svg`), 'utf8');
    const shapes = /<svg[^>]*>([\s\S]*)<\/svg>/.exec(svg)[1].replace(/\s+/g, ' ').trim();
    return `<symbol id="${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${shapes}</symbol>`;
  }));
  return {
    sprite: await writeHashed('assets/icons.svg', `<svg xmlns="http://www.w3.org/2000/svg">\n${symbols.join('\n')}\n</svg>\n`),
    icon192: '/assets/brand/icon-192.png', icon512: '/assets/brand/icon-512.png', maskable512: '/assets/brand/icon-512.png',
  };
}
