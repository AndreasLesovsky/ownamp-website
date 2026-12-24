# OwnAmp website

The website of [OwnAmp](https://own-amp.app), a local music player for Android and Wear OS: a landing page with a 3D stage, thirteen guides and the legal pages, in English and German.

Every page is delivered as finished HTML. PHP does one thing, it receives the contact form.

## Start

Needed: Node.js 22 or later, PHP 8.2 or later, Composer, and Google Chrome for the browser tests.

```sh
npm install
composer install
npm run dev
```

`npm run dev` builds the site, serves it at http://127.0.0.1:8080 and builds again whenever a source changes.

| Command | What it does |
| --- | --- |
| `npm run build` | Builds the complete website into `dist/` |
| `npm test` | Checks the built site: links, markup, languages, structured data, sizes, contact form, accessibility, keyboard |
| `npm run stills` | Renders the still pictures again from the 3D stage |

## Where things are

| Folder | Content |
| --- | --- |
| `site.config.mjs` | Central facts and the **release switch** |
| `src/content/<language>/` | All texts, one folder per language |
| `src/templates/` | HTML as Nunjucks templates |
| `src/styles/` | Bootstrap 6, design tokens, sections |
| `src/scripts/` | JavaScript; `stage/` is the 3D stage |
| `src/server/` | The contact form in PHP |
| `src/media/`, `src/files/`, `src/fonts/` | Pictures, videos, audio, fonts |
| `src/static/` | Files that are copied as they are, `.htaccess` among them |
| `config/` | Facts about the operator, not in the repository |
| `scripts/` | The build |
| `tests/` | The checks of `npm test` |

## Read on

- [Deployment](docs/DEPLOYMENT.md): upload, mail account, release on Google Play
- [Content](docs/CONTENT.md): change texts, add guides, languages and pictures
- [Design](docs/DESIGN.md): tokens, finishes and looks, how the 3D stage works
