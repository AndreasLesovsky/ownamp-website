// Pages with a template of their own. Guides are added from src/content/<language>/guides/.
// `slugs` holds the address per language, `meta` finds title and description in the texts, `index: false` keeps
// a page out of search results and the sitemap.

export const pages = [
  { id: 'home', template: 'pages/home.njk', file: 'index.php', slugs: { en: '', de: '' }, meta: (t) => t.home.meta },
  { id: 'guides', template: 'pages/guides.njk', slugs: { en: 'guides', de: 'ratgeber' }, meta: (t) => t.guides.hub },
  { id: 'imprint', template: 'pages/imprint.njk', slugs: { en: 'imprint', de: 'impressum' }, meta: (t) => t.legal.imprint },
  { id: 'privacy', template: 'pages/privacy.njk', slugs: { en: 'privacy', de: 'datenschutz' }, meta: (t) => t.legal.privacy },
  { id: 'app-privacy', template: 'pages/app-privacy.njk', slugs: { en: 'app-privacy', de: 'app-datenschutz' }, meta: (t) => t.legal['app-privacy'] },
  { id: 'not-found', template: 'pages/not-found.njk', file: '404.html', slugs: { en: '', de: '' }, index: false, meta: (t) => ({ title: t.guides.missing.title, description: t.guides.missing.text }) },
];

// Folder of the guides per language; a guide's own slug comes from its front matter.
export const guideFolders = { en: 'guides', de: 'ratgeber' };

// The still from the 3D stage that belongs to a page: src/media/stage/<name>-<dark|light>.webp, with the language
// in between where a device shows texts of the app. Made by scripts/stills.mjs. What it shows is described in guides.yml under `pictures`.
export const stills = {
  guides: 'shelf',
  'not-found': 'disc',
  'classic-album-view': 'opening',
  'wear-os-music-player': 'wrist',
  'run-with-own-music': 'leave',
  'cd-collection-to-android': 'disc',
  'album-covers-missing': 'deck',
  'flac-player-android': 'hifi',
  'offline-music-player': 'nano',
  'winamp-alternative': 'retro',
  'dedicated-music-player': 'ambient',
  'music-visualizer-android': 'worlds',
  'milk-presets-android': 'bloom',
  'music-on-wear-os-without-phone': 'watch',
  'transfer-music-to-galaxy-watch': 'transfer',
};
