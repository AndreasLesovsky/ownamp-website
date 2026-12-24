// sitemap.xml, robots.txt, llms.txt and the web app manifest.
import site from '../../site.config.mjs';
import { write } from './files.mjs';

const absolute = (url) => new URL(url, site.origin).href;

const plain = (html) => String(html).replace(/<[^>]+>/g, '').replace(/&nbsp;|\u00a0/g, ' ').replaceAll('&amp;', '&');

/** An overview in Markdown for AI assistants, made of the texts of the website. */
function overview({ entries, texts }) {
  const [first, ...others] = site.languages;
  const { home, site: frame } = texts[first.code];
  const links = (code) => entries.filter((entry) => entry.code === code).map(({ url, title, description }) => `- [${title}](${absolute(url)}): ${description}`).join('\n');
  return `# ${site.name}

> ${home.meta.description}

${plain(site.release.status === 'released' ? frame.availability.released : frame.availability.beta)}

## ${home.specs.title}

${home.specs.rows.map(({ name, value }) => `- ${name}: ${plain(value)}`).join('\n')}

## ${home.faq.title}

${home.faq.items.map(({ q, a, beta, released }) => `- ${q} ${plain(a ?? (site.release.status === 'released' ? released : beta))}`).join('\n')}

## Pages

${links(first.code)}
${others.map(({ code, label }) => `\n## ${label}\n\n${links(code)}\n`).join('')}`;
}

export async function writeSeoFiles({ entries, icons, texts }) {
  const urls = entries.map(({ url, lastmod, picture }) => [
    '  <url>',
    `    <loc>${absolute(url)}</loc>`,
    lastmod ? `    <lastmod>${lastmod}</lastmod>` : null,
    picture ? `    <image:image><image:loc>${absolute(picture)}</image:loc></image:image>` : null,
    '  </url>',
  ].filter(Boolean).join('\n'));
  await write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.join('\n')}
</urlset>
`);
  await write('robots.txt', `User-agent: *\nDisallow:\n\nSitemap: ${absolute('/sitemap.xml')}\n`);
  await write('llms.txt', overview({ entries, texts }));
  await write('site.webmanifest', `${JSON.stringify({
    name: site.name, short_name: site.name, start_url: '/', display: 'browser', background_color: '#050506', theme_color: '#050506',
    icons: [
      { src: icons.icon192, sizes: '192x192', type: 'image/png' },
      { src: icons.icon512, sizes: '512x512', type: 'image/png' },
      { src: icons.maskable512, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }, null, 2)}\n`);
}
