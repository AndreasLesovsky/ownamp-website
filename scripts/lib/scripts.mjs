// JavaScript: one small module for every page, one for the landing page, and the 3D stage as a chunk that
// is only requested when a page needs it. theme.js is a classic script that runs before the first paint.
import path from 'node:path';
import { build } from 'esbuild';
import { root, draft } from './paths.mjs';

const shared = {
  absWorkingDir: root,
  bundle: true,
  minify: true,
  target: ['es2023'],
  legalComments: 'none',
  metafile: true,
  entryNames: '[name].[hash]',
  chunkNames: '[name].[hash]',
  outdir: path.join(draft, 'assets/js'),
  define: { 'process.env.NODE_ENV': '"production"' },
};

const urlOf = (output) => `/${path.relative(draft, path.join(root, output)).replaceAll('\\', '/')}`;

/** Addresses of the entry points by name; `shared` lists the chunks that each of them needs at once. */
function urls(metafile) {
  const map = {};
  const chunks = {};
  for (const [output, { entryPoint, imports }] of Object.entries(metafile.outputs)) {
    if (!entryPoint) continue;
    const name = path.posix.basename(entryPoint);
    map[name] = urlOf(output);
    chunks[name] = imports.filter(({ kind }) => kind === 'import-statement').map((part) => urlOf(part.path));
  }
  return { map, chunks };
}

export async function buildScripts() {
  const [modules, blocking] = await Promise.all([
    build({ ...shared, entryPoints: ['src/scripts/site.js', 'src/scripts/home.js'], format: 'esm', splitting: true }),
    build({ ...shared, entryPoints: ['src/scripts/theme.js'], format: 'iife' }),
  ]);
  const { map, chunks } = urls(modules.metafile);
  return { ...map, ...urls(blocking.metafile).map, shared: chunks };
}
