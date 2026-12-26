# Content

## Texts

Every language has a folder in `src/content/`. The files in it have the same keys in every language; the build stops and names the missing ones.

| File | Content |
| --- | --- |
| `site.yml` | Navigation, footer, availability, texts of all pages |
| `app.yml` | Texts of the app itself, for the displays of the devices on the 3D stage. Copy them from the app's `strings.xml`, never translate them anew |
| `home.yml` | Landing page |
| `guides.yml` | Overview of the guides, their frame, the 404 page |
| `legal.yml`, `legal/*.njk` | Imprint and privacy policies |
| `guides/*.njk` | One file per guide |

`src/content/albums.json` holds the invented albums that the CoverDeck, the screenshots and the 3D stage show. No real covers, artists or labels, and nothing that reminds of them: visitors know their records. Before a new name or cover goes in, look the name up (Discogs, MusicBrainz, Spotify, Bandcamp) and ask somebody who does not know the idea which record the cover brings to mind. The app sorts by artist, so the names also decide which covers stand side by side in its screenshots.

## Tone

| Where | How |
| --- | --- |
| Landing page, guides | In German the reader is "du". The maker of OwnAmp speaks as "ich" and "I", modestly |
| Legal pages | Impersonal: no "du" and no "ich" in German, no "I" and no "my" in English. The GDPR's own terms (controller, "betroffene Personen") and "the developer" take their place |
| Everywhere | Never that OwnAmp is developed by one person alone. That sounds like boasting |

A test in `tests/site.test.mjs` checks the last two.

## A guide

The file name is the id and the same in every language. The front matter:

| Key | Meaning |
| --- | --- |
| `slug` | Address in this language. Never change it after publishing without a redirect in `src/static/.htaccess` |
| `group`, `order` | Group in the overview and place among all guides. The first three stand large on the landing page: they are the reasons for OwnAmp |
| `short`, `teaser` | Card and breadcrumb |
| `title`, `description` | Search result, at most 62 and 160 characters |
| `heading`, `answer` | Headline and the short answer below it |
| `published`, `updated` | Dates. `published: false` takes the guide off the website |
| `related` | Ids of the guides to read on |
| `questions` | Questions at the end, `q` and `a` |

`answer` and the `a` of a question may use `{% if released %}` like the body.

The body is HTML in a Nunjucks template. Ready to use: `c.shot()`, `c.shots()`, `c.note()` and `c.source()` from `src/templates/macros/content.njk`, `url('id')` for links to other pages, `lang`, and `released` for sentences that depend on the release switch:

```njk
{% if released %}OwnAmp is on Google Play.{% else %}OwnAmp is in closed beta.{% endif %}
```

`src/pages.mjs` names the still from the 3D stage that heads the guide (`stills`).

Rules that keep the guides useful and safe: say what is true for the reader first and OwnAmp second, name other apps where they fit better, link the source of every fact, and use other companies' names only to describe, never as a name for OwnAmp.

## When the app changes

| Change in the app | Look at |
| --- | --- |
| New version | `app` in `site.config.mjs`; `legal/app-privacy.njk` names the versions it was checked against |
| Permissions, stored data, exchange with the watch | `legal/app-privacy.njk`, the questions in `home.yml` |
| Visualizer presets | `visualizer` and `specs` in `home.yml`, the guides `music-visualizer-android` and `milk-presets-android`. "All 31 presets were written for OwnAmp" is true for the first release only: a selection of original presets is planned for the first update |
| Formats, equalizer, preamp, themes, widgets | `specs` in `home.yml`, the guides that name them |
| Look of the app | screenshots, then the stills, see below |

## A language

1. Add it to `languages` in `site.config.mjs`.
2. Copy `src/content/en/` to `src/content/<code>/` and translate it.
3. Add its slugs in `src/pages.mjs` and the folder of its guides in `guideFolders`.
4. If its pages need an error page of their own, add `src/static/<code>/.htaccess` after the model of `de`.

Addresses, language links, `hreflang`, sitemap and the language switch follow by themselves.

## Pictures

| Folder | Content | Made by |
| --- | --- | --- |
| `src/media/covers/` | Covers of the invented albums | by hand |
| `src/media/screens/` | Screenshots `<theme>-<dark or light>-<screen>-<language>` | the app in an emulator |
| `src/media/watch/` | Screenshots of the watch app. `interface` is the CoverDeck as the watch on the 3D stage needs it: the website clears its covers and its text and draws its own in their place | the watch app in an emulator |
| `src/media/visualizer/`, `src/files/visualizer/` | Stills and loops of the visualizer presets, `wide` for windows, `tall` for phones | the drawing engine of the app |
| `src/media/stage/`, `src/files/mark-*.avif`, `src/files/og.jpg` | Stills from the 3D stage: `<name>-<dark or light>`, with the language in between where a device shows texts of the app | `npm run stills` |
| `src/media/posters/` | First picture of every loop in `src/files/visualizer/`; it stands in until the loop has arrived | `npm run stills posters`, before the build |
| `src/files/demo.m4a` | The piece in the equalizer | `node scripts/demo-track.mjs` |

The build makes all sizes and formats from these sources. Originals that no page shows (all themes and screens as PNG, more presets) may lie in `exports/`; git ignores that folder. After new screenshots run `npm run build`, `npm run stills` and `npm run build` again, because the stills show them.
