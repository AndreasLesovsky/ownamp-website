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

function urls(metafile) {
  const map = {};
  for (const [output, { entryPoint }] of Object.entries(metafile.outputs)) {
    if (entryPoint) map[path.posix.basename(entryPoint)] = `/${path.relative(draft, path.join(root, output)).replaceAll('\\', '/')}`;
  }
  return map;
}

export async function buildScripts() {
  const [modules, blocking] = await Promise.all([
    build({ ...shared, entryPoints: ['src/scripts/site.js', 'src/scripts/home.js'], format: 'esm', splitting: true }),
    build({ ...shared, entryPoints: ['src/scripts/theme.js'], format: 'iife' }),
  ]);
  return { ...urls(modules.metafile), ...urls(blocking.metafile) };
}
