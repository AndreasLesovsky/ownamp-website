// Loads the texts of every language and refuses to build when a language is incomplete.
import fs from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import site from '../../site.config.mjs';
import { pages as fixedPages, guideFolders } from '../../src/pages.mjs';
import { src } from './paths.mjs';
import { list } from './files.mjs';

const contentFolder = path.join(src, 'content');

function keysOf(value, prefix = '') {
  if (Array.isArray(value)) return value.flatMap((item, i) => keysOf(item, `${prefix}[${i}]`));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, item]) => keysOf(item, prefix ? `${prefix}.${key}` : key));
  return [prefix];
}

async function loadTexts(code) {
  const folder = path.join(contentFolder, code);
  const files = (await fs.readdir(folder)).filter((file) => file.endsWith('.yml'));
  const texts = {};
  for (const file of files) texts[path.parse(file).name] = YAML.parse(await fs.readFile(path.join(folder, file), 'utf8'));
  return texts;
}

function parseGuide(source, file) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
  if (!match) throw new Error(`Front matter missing: ${file}`);
  return { ...YAML.parse(match[1]), body: match[2].trim() };
}

async function loadGuides(code) {
  const folder = path.join(contentFolder, code, 'guides');
  const guides = {};
  for (const file of await list(folder)) {
    if (!file.endsWith('.njk')) continue;
    guides[path.parse(file).name] = parseGuide(await fs.readFile(path.join(folder, file), 'utf8'), `${code}/guides/${file}`);
  }
  return guides;
}

/** Texts per language, the list of all pages, and what is missing. */
export async function loadContent() {
  const texts = {};
  const guides = {};
  for (const { code } of site.languages) {
    texts[code] = await loadTexts(code);
    guides[code] = await loadGuides(code);
  }

  const [reference, ...others] = site.languages.map(({ code }) => code);
  const expected = new Set(keysOf(texts[reference]));
  const problems = [];
  for (const code of others) {
    const actual = new Set(keysOf(texts[code]));
    for (const key of expected) if (!actual.has(key)) problems.push(`${code}: text missing: ${key}`);
    for (const key of actual) if (!expected.has(key)) problems.push(`${code}: text without counterpart in ${reference}: ${key}`);
  }
  if (problems.length) throw new Error(`Incomplete translations\n  ${problems.join('\n  ')}`);

  // A guide may exist in one language only; it is then neither linked from nor announced to the others.
  const ids = [...new Set(Object.values(guides).flatMap((set) => Object.keys(set)))];
  const guidePages = ids
    .map((id) => {
      const versions = Object.fromEntries(Object.entries(guides).filter(([, set]) => set[id] && set[id].published !== false).map(([code, set]) => [code, set[id]]));
      const first = Object.values(versions)[0];
      return {
        id, versions, template: 'pages/guide.njk', type: 'guide', order: first?.order ?? 99,
        slugs: Object.fromEntries(Object.entries(versions).map(([code, guide]) => [code, `${guideFolders[code]}/${guide.slug}`])),
      };
    })
    .filter((page) => Object.keys(page.versions).length)
    .sort((a, b) => a.order - b.order);

  return { texts, pages: [...fixedPages.map((page) => ({ type: 'page', ...page })), ...guidePages] };
}
