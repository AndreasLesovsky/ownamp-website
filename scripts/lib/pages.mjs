// Renders every page in every language to complete static HTML.
import path from 'node:path';
import nunjucks from 'nunjucks';
import beautify from 'js-beautify';
import site from '../../site.config.mjs';
import { stills } from '../../src/pages.mjs';
import { src } from './paths.mjs';

const beautifyOptions = {
  indent_size: 2, wrap_line_length: 0, preserve_newlines: true, max_preserve_newlines: 1, end_with_newline: true,
  indent_inner_html: false, extra_liners: [], templating: ['php'], content_unformatted: ['pre', 'textarea', 'script'],
  unformatted: ['pre', 'textarea'], inline_custom_elements: false,
};

const isExternal = (url) => /^[a-z]+:/i.test(url);

export function createRenderer({ texts, pages, images, assets, icons, legal, albums }) {
  const env = new nunjucks.Environment(new nunjucks.FileSystemLoader([path.join(src, 'templates'), path.join(src, 'content')]), {
    autoescape: true, throwOnUndefined: true, trimBlocks: true, lstripBlocks: true,
  });
  const languageOf = (code) => site.languages.find((language) => language.code === code);
  const pageOf = (id) => pages.find((page) => page.id === id);

  /** Root-relative address of a page, with a trailing slash. */
  const pathOf = (id, code) => {
    const page = pageOf(id);
    if (!page || page.slugs[code] === undefined) return null;
    return `/${[languageOf(code).path, page.slugs[code]].filter(Boolean).join('/')}/`.replace('//', '/');
  };

  const image = (name) => {
    const entry = images[name];
    if (!entry) throw new Error(`Picture missing: src/media/${name}`);
    return entry;
  };

  env.addFilter('absolute', (url) => (isExternal(url) ? url : new URL(url, site.origin).href));
  env.addFilter('srcset', (entry) => entry.variants.map(({ url, width }) => `${url} ${width}w`).join(', '));
  env.addFilter('json', (value) => new nunjucks.runtime.SafeString(JSON.stringify(value, null, 2).replaceAll('<', '\\u003c')));
  env.addFilter('assign', (value, extra) => ({ ...value, ...extra }));
  env.addFilter('isodate', (value) => new Date(value).toISOString().slice(0, 10));
  env.addFilter('longdate', (value, code) => new Intl.DateTimeFormat(code, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(value)));
  env.addFilter('fill', (text, values) => String(text).replace(/\{(\w+)\}/g, (all, key) => values[key] ?? all));
  // Anchor ids from headings: "Gapless, explained" -> gapless-explained
  env.addFilter('anchor', (text) => String(text).toLowerCase().replace(/<[^>]+>/g, '').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));

  // What the script of the CoverDeck needs of every album.
  const albumsData = albums.map(({ slug, artist, album, year, tracks, colors }) => ({
    slug, artist, album, year, colors, tracks: tracks.map(({ title, length }) => [title, length]), texture: images[`covers/${slug}`]?.textures,
  }));

  /** One page in one language. `styles` maps style names to their addresses. */
  function render(page, code, styles) {
    const language = languageOf(code);
    const t = texts[code];
    const guide = page.versions?.[code] ?? null;
    const url = (id, target = code) => {
      const [pageId, hash] = id.split('#');
      const address = pathOf(pageId, target);
      if (!address) throw new Error(`Unknown page "${id}" for ${target}, linked from ${page.id}`);
      return hash ? `${address}#${hash}` : address;
    };
    const context = {
      site, lang: code, language, t, page, guide, legal, assets, icons, styles, albums, albums_data: albumsData,
      released: site.release.status === 'released',
      url, image, meta: guide ?? page.meta(t),
      hasPage: (id) => Boolean(pageOf(id)?.slugs[code] !== undefined),
      path: pathOf(page.id, code),
      still: stills[page.id] ?? null,
      // Preview in social networks and in search results.
      preview: images[`stage/${stills[page.id]}-dark`]?.preview ?? assets['og.jpg'],
      guides: pages.filter((entry) => entry.type === 'guide' && entry.versions[code]).map((entry) => ({ id: entry.id, url: pathOf(entry.id, code), still: stills[entry.id], ...entry.versions[code] })),
      alternates: site.languages.filter((entry) => page.slugs[entry.code] !== undefined).map((entry) => ({ ...entry, url: pathOf(page.id, entry.code) })),
      year: new Date().getFullYear(),
    };
    // The other languages of this page; where it is not translated, their start page.
    context.language_links = site.languages.filter((entry) => entry.code !== code).map((entry) => ({ ...entry, url: pathOf(page.id, entry.code) ?? pathOf('home', entry.code) }));
    context.guide_short = Object.fromEntries(context.guides.map((entry) => [entry.id, entry.short]));
    // A guide's body is a template of its own, so it can use the same macros, pictures and links.
    if (guide) context.body = new nunjucks.runtime.SafeString(env.renderString(`{% import "macros/content.njk" as c with context %}\n${guide.body}`, context));
    return beautify.html(env.render(page.template, context), beautifyOptions)
      .replace(/\n\s*\n+/g, '\n')
      // These methods print their own space, and nothing at all when there is nothing to say.
      .replace(/ (<\?= \$form->(?:selected|invalid)\()/g, '$1');
  }
  return Object.assign(render, { pathOf });
}

/** Where a page is written: `/de/ratgeber/x/` -> de/ratgeber/x/index.html */
export const outputOf = (page, code) => {
  const { path: base } = site.languages.find((language) => language.code === code);
  return [base, page.slugs[code], page.file ?? 'index.html'].filter(Boolean).join('/');
};
