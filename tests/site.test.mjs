// Checks the built site in dist/: every link, picture and language, the markup, search engine data and sizes.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { HtmlValidate } from 'html-validate';
import site from '../site.config.mjs';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const files = (await fs.readdir(dist, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => path.relative(dist, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'));
const exists = new Set(files);

/** Every page as { url, html }, without the PHP that index.php adds. */
const pages = [];
before(async () => {
  for (const file of files.filter((name) => /(?:^|\/)(?:index\.html|index\.php|404\.html)$/.test(name))) {
    const html = (await fs.readFile(path.join(dist, file), 'utf8')).replace(/<\?php[\s\S]*?\?>\s*/, '').replace(/<\?=[\s\S]*?\?>/g, '');
    pages.push({ file, url: `/${file.replace(/index\.(?:html|php)$/, '')}`, html });
  }
});

const all = (html, pattern) => [...html.matchAll(pattern)].map((match) => match[1]);
const decode = (text) => text.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&#39;', '\'').replaceAll('&lt;', '<').replaceAll('&gt;', '>');
const text = (html, pattern) => decode(pattern.exec(html)?.[1] ?? '');
const indexed = () => pages.filter(({ html }) => !/<meta name="robots" content="noindex">/.test(html));

/** All problems of a kind in one message instead of the first one only. */
const none = (problems) => assert.equal(problems.length, 0, `\n${[...new Set(problems)].join('\n')}\n`);

test('every internal address leads somewhere', () => {
  const ids = new Map(pages.map(({ url, html }) => [url, new Set(all(html, /\sid="([^"]+)"/g))]));
  const problems = [];
  for (const { file, html } of pages) {
    const addresses = [...all(html, /\s(?:href|src|action)="([^"]+)"/g), ...all(html, /\ssrcset="([^"]+)"/g).flatMap((set) => set.split(',').map((part) => part.trim().split(' ')[0])), ...all(html, /\sdata-(?:wide|tall|texture|source)="([^"]+)"/g),
      // Addresses in the settings of a scene, which are JSON in an attribute.
      ...all(html, /&quot;(\/assets\/[^&]+)&quot;/g)];
    for (const address of addresses.map(decode)) {
      if (/^(?:https?:|mailto:|tel:|data:)/.test(address)) continue;
      const [target, hash] = address.split('#');
      const clean = target.split('?')[0];
      const page = clean === '' ? pages.find((entry) => entry.file === file).url : clean;
      if (ids.has(page)) {
        if (hash && !ids.get(page).has(hash)) problems.push(`${file}: no #${hash} on ${page}`);
      } else if (!exists.has(clean.replace(/^\//, ''))) problems.push(`${file}: ${address}`);
    }
  }
  none(problems);
});

test('title and description fit into a search result and exist once', () => {
  const problems = [];
  const seen = new Map();
  for (const { file, html } of indexed()) {
    const title = text(html, /<title>([^<]*)<\/title>/);
    const description = text(html, /<meta name="description" content="([^"]*)"/);
    if (title.length < 10 || title.length > 62) problems.push(`${file}: title has ${title.length} characters`);
    if (description.length < 70 || description.length > 160) problems.push(`${file}: description has ${description.length} characters`);
    for (const value of [title, description]) {
      if (seen.has(value)) problems.push(`${file}: same title or description as ${seen.get(value)}`);
      seen.set(value, file);
    }
  }
  none(problems);
});

test('no page shows the code of a character instead of the character', () => {
  none(pages.flatMap(({ file, html }) => all(html, /(\S{0,20}&amp;(?:#\w+|[a-z]+);)/gi).map((spot) => `${file}: ${spot}`)));
});

test('the overview for AI assistants names every page', async () => {
  const overview = await fs.readFile(path.join(dist, 'llms.txt'), 'utf8');
  assert.deepEqual(all(overview, /^- \[[^\]]+\]\(([^)]+)\): \S/gm).sort(), indexed().map(({ url }) => site.origin + url).sort());
  assert.doesNotMatch(overview, /<\w|&\w+;|undefined|\{\w/);
});

test('canonical, languages and sitemap agree', async () => {
  const sitemap = all(await fs.readFile(path.join(dist, 'sitemap.xml'), 'utf8'), /<loc>([^<]+)<\/loc>\s*(?:<lastmod|<image|<\/url)/g);
  const addresses = new Set(indexed().map(({ url }) => site.origin + url));
  assert.deepEqual([...sitemap].sort(), [...addresses].sort());
  const versions = new Map(indexed().map(({ url, html }) => [site.origin + url, new Map([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map(([, code, href]) => [code, href]))]));
  const problems = [];
  for (const { file, url, html } of indexed()) {
    const own = site.origin + url;
    if (text(html, /<link rel="canonical" href="([^"]+)"/) !== own) problems.push(`${file}: canonical`);
    const code = text(html, /<html lang="([^"]+)"/);
    if (versions.get(own).get(code) !== own) problems.push(`${file}: does not name itself`);
    for (const [other, href] of versions.get(own)) {
      if (!addresses.has(href)) problems.push(`${file}: hreflang ${other} leads to ${href}`);
      else if (other !== 'x-default' && versions.get(href).get(code) !== own) problems.push(`${file}: ${href} does not point back`);
    }
  }
  none(problems);
});

test('structured data is valid JSON and names its page', () => {
  for (const { file, url, html } of indexed()) {
    const blocks = all(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g).map((json) => JSON.parse(json));
    const types = blocks.flatMap((block) => block['@graph'] ?? [block]).flatMap((node) => node['@type']);
    const wanted = /^\/(?:guides|de\/ratgeber)\/./.test(url) ? ['Article', 'BreadcrumbList'] : /^\/(?:de\/)?$/.test(url) ? ['WebSite', 'MobileApplication', 'Organization'] : [];
    for (const type of wanted) if (url !== '/de/' || type !== 'WebSite') assert.ok(types.includes(type), `${file}: ${type}`);
  }
});

test('one h1 per page, no level skipped, every picture described', () => {
  const problems = [];
  for (const { file, html } of pages) {
    const levels = all(html, /<h([1-6])[\s>]/g).map(Number);
    if (levels.filter((level) => level === 1).length !== 1) problems.push(`${file}: ${levels.filter((level) => level === 1).length} h1`);
    levels.forEach((level, i) => { if (i && level > levels[i - 1] + 1) problems.push(`${file}: h${levels[i - 1]} is followed by h${level}`); });
    for (const tag of html.match(/<img[^>]*>/g) ?? []) {
      if (!/\salt="/.test(tag)) problems.push(`${file}: ${tag.slice(0, 80)} has no alt`);
      if (!/\swidth="\d+"/.test(tag) || !/\sheight="\d+"/.test(tag)) problems.push(`${file}: ${tag.slice(0, 80)} has no size`);
    }
  }
  none(problems);
});

test('nothing needs inline scripts or styles, nothing is loaded from other servers', () => {
  const problems = [];
  for (const { file, html } of pages) {
    if (/\sstyle="/.test(html) || /<style[\s>]/.test(html)) problems.push(`${file}: inline style`);
    if (/\son[a-z]+="/.test(html)) problems.push(`${file}: inline handler`);
    for (const tag of html.match(/<script[^>]*>/g) ?? []) if (!/\ssrc="\//.test(tag) && !/type="application\/(?:ld\+)?json"/.test(tag)) problems.push(`${file}: ${tag}`);
    for (const address of all(html, /<(?:script|img|iframe|video|audio|source|link rel="(?:stylesheet|preload|icon)")[^>]*\s(?:src|href)="(https?:[^"]+)"/g)) problems.push(`${file}: ${address}`);
  }
  none(problems);
});

test('no unfinished text', () => {
  const problems = [];
  for (const { file, html } of pages) for (const trace of html.match(/lorem ipsum|TODO|FIXME|undefined|\[object Object\]|\bNaN\b|%STYLE-|\{\{|\{%/gi) ?? []) problems.push(`${file}: ${trace}`);
  none(problems);
});

test('the legal pages are impersonal, and no page boasts of working alone', () => {
  const persons = { de: /(?<!\p{L})(?:du|dich|dir|ich|mich|mir|[dm]ein(?:e[mnrs]?)?)(?!\p{L})/giu, en: /\b(?:I|[Mm]e|[Mm]y|[Mm]ine|[Mm]yself)\b/g };
  const alone = /(?:entwickle|betreibe)[^.<]{0,40}\ballein\b|\b(?:develop|made|make|run)[^.<]{0,40}\b(?:on my own|by one developer|alone)\b/g;
  const problems = [];
  let legal = 0;
  for (const { file, html } of pages) {
    const words = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '');
    for (const trace of words.match(alone) ?? []) problems.push(`${file}: ${trace}`);
    const text = /<div class="legal">([\s\S]*?)<\/main>/.exec(words)?.[1].replace(/<[^>]+>/g, ' ');
    if (!text) continue;
    legal += 1;
    for (const trace of text.match(persons[/<html lang="(\w+)"/.exec(html)[1]]) ?? []) problems.push(`${file}: "${trace}"`);
  }
  assert.equal(legal, 3 * site.languages.length);
  none(problems);
});

test('the markup is valid', async () => {
  const validator = new HtmlValidate({
    extends: ['html-validate:standard'],
    rules: {
      // The published pages are not written by hand; long lines and trailing blanks are the formatter's business.
      'no-trailing-whitespace': 'off', 'long-title': 'off',
      // Said in the text of the control or by its label.
      'prefer-native-element': 'off', 'no-implicit-button-type': 'off',
      'require-sri': 'off', 'tel-non-breaking': 'off', 'no-inline-style': 'off',
    },
  });
  const problems = [];
  for (const { file, html } of pages) {
    const { results } = await validator.validateString(html);
    for (const { messages } of results) for (const { ruleId, message, line, severity } of messages) if (severity === 2) problems.push(`${file}:${line} ${ruleId}: ${message}`);
  }
  none(problems.slice(0, 40));
});

test('the parts stay small', async () => {
  const size = async (pattern) => {
    const matches = files.filter((file) => pattern.test(file));
    assert.ok(matches.length > 0, String(pattern));
    const data = await Promise.all(matches.map((file) => fs.readFile(path.join(dist, file))));
    return data.reduce((sum, file) => sum + gzipSync(file).length, 0) / 1024;
  };
  const limits = [[/css\/site\./, 18], [/css\/home\./, 8], [/js\/theme\./, 1], [/js\/site\./, 10], [/js\/home\./, 40], [/js\/journey\./, 175]];
  for (const [pattern, limit] of limits) {
    const kilobytes = await size(pattern);
    assert.ok(kilobytes <= limit, `${pattern} is ${kilobytes.toFixed(1)} KB compressed, limit ${limit} KB`);
  }
});

test('private data and tools stay out of the upload', () => {
  none(files.filter((file) => /(?:^|\/)(?:mail\.php|legal\.json|key\.php|used-|\.env|.*\.map$)/.test(file)));
});
