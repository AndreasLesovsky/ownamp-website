// sitemap.xml, robots.txt and the web app manifest.
import site from '../../site.config.mjs';
import { write } from './files.mjs';

const absolute = (url) => new URL(url, site.origin).href;

export async function writeSeoFiles({ entries, icons }) {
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
  await write('site.webmanifest', `${JSON.stringify({
    name: site.name, short_name: site.name, start_url: '/', display: 'browser', background_color: '#050506', theme_color: '#050506',
    icons: [
      { src: icons.icon192, sizes: '192x192', type: 'image/png' },
      { src: icons.icon512, sizes: '512x512', type: 'image/png' },
      { src: icons.maskable512, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }, null, 2)}\n`);
}
