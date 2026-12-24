// CSS: Sass, then only the rules the rendered pages and scripts can use, then minified.
import fs from 'node:fs/promises';
import path from 'node:path';
import * as sass from 'sass';
import { PurgeCSS } from 'purgecss';
import { transform } from 'lightningcss';
import { src, modules, draft } from './paths.mjs';
import { list, writeHashed } from './files.mjs';

// Browsers Bootstrap 6 supports. light-dark() must not be lowered: the finish switch depends on it.
const version = (major) => major << 16;
const targets = { chrome: version(138), edge: version(138), firefox: version(147), safari: version(26), ios_saf: version(26) };

export const compileStyles = (entry) =>
  sass.compile(path.join(src, 'styles', entry), { loadPaths: [modules], silenceDeprecations: [] }).css;

/** Writes the stylesheet reduced to what `html` (all pages it serves) and the scripts mention. */
export async function writeStyles(name, css, html) {
  const scripts = await Promise.all((await list(path.join(draft, 'assets/js'))).map((file) => fs.readFile(path.join(draft, 'assets/js', file), 'utf8')));
  const [{ css: used }] = await new PurgeCSS().purge({
    content: [...html, ...scripts].map((raw) => ({ raw, extension: 'html' })),
    css: [{ raw: css }],
    defaultExtractor: (text) => text.match(/[\w-/:]+(?<!:)/g) ?? [],
    // Names that Bootstrap's, GSAP's and our own scripts put together at run time.
    safelist: { standard: ['show', 'active', 'hiding', 'dialog-open', 'is-invalid', 'disabled', 'word-mask'], greedy: [/data-bs-/, /data-finish/, /data-look/, /data-topic/] },
  });
  const { code } = transform({ filename: `${name}.css`, code: Buffer.from(used), minify: true, targets });
  return writeHashed(`assets/css/${name}.css`, code);
}
