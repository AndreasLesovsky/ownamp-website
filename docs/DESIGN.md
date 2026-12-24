# Design

The website is a hi-fi device: black piano lacquer or brushed silver, polished platinum like the app's icon, and light that glows only behind black glass.

## Two switches

- **Finish**: silver or black, chosen in the header or taken from the system. `data-bs-theme` on `<html>`, Bootstrap's own light and dark mode. The choice is stored in the browser only when somebody makes one.
- **Look**: Nano, Retro 2000, Hi-Fi or Ambient, the four themes of the app, chosen with the knob in the hero. `data-look` on `<html>`, not stored. While the section about the themes passes, the page takes the look of the theme that is shown.

The colour of a look appears only behind black glass or as a lamp in a dark ring. That keeps its contrast the same in both finishes.

## Styles

Bootstrap 6 is built from its Sass sources with only the parts in use (`_bootstrap.scss`). Its maps carry the colours as `light-dark()` pairs. Everything of our own lies in `@layer custom`:

- `_tokens.scss`: all design tokens, prefixed `--amp-`
- `components/`: header, controls, footer, text pages
- `sections/`: one file per section of the landing page

`site.css` belongs to every page, `home.css` to the landing page. The build removes selectors that no page uses.

Type: Archivo, one variable file (weight 400 to 700, width 88 to 100 %), reduced to Western European characters with fontTools. DSEG14 draws the segment digits. Roboto, the font of Android, appears only on the displays of the devices on the 3D stage. All of them are served from this website.

## The 3D stage

One canvas stays in the window while the sections scroll over it. `src/scripts/stage/stage.js` owns the renderer; every scene is a class with `build()` and `update(progress, state, stage, section)`.

- `progress` runs from 0 to 1 while a section passes. A scene depends on nothing else, so it plays backwards as well as forwards.
- The texts are HTML. `home/choreography.js` moves them at the same values of `progress`; when a time changes in a scene, change it there too.
- The layout keeps the places free, the stage reads them: `stage.frames` holds the boxes measured in `home/journey.js`.
- Something is drawn only when something has changed. `quality.js` watches the frame time and lowers the resolution before the movement suffers.
- Light and reflections are computed in a few lines of GLSL (`shaders.js`); there are no environment maps to load.

CoverDeck uses the geometry and the physics of the app (`deck/`), and the equalizer its filters (`sound/equalizer.js`). `npm test` checks both against the app's rules.

The phone and the watch in the section about Wear OS show no recording. `deckDisplay.js` draws the CoverDeck of the app into the texture of each display: a screenshot of the interface, cleared where the covers stand, then covers, reflections and text. Sizes and places are measured from screenshots; when the app changes them, change `layouts` there. That is why an album can leave one display and land on the other at exactly the right place.

The watch itself (`models/watch.js`) is built point by point with exact normals, because extruded shapes show their facets in polished steel. Its bezel is a mesh of its own: it turns by one hour per album, and the lamp on it takes the colour of the look. A new model keeps the flat glass where `WATCH_GLASS` in `materials.js` says, for that is where the covers land.

### From one section to the next

Nothing may switch or pop up at a border between two sections:

- Every scene has a room of its own, with a horizon and light on wall and floor. When another scene takes over, its room appears through the old one within a second (`uPast`).
- An object fades in with `uPresence` while it rises, and fades out while it leaves.
- The stage follows the page a moment behind. Whoever scrolls faster than that sees the old scene fade before the next one appears (`#handOver` in `stage.js`, `uThere`), instead of a scene that is cut off.
- A quiet section covers the stage with a soft shade above and below it instead of an edge.
- Links within the landing page travel (`home/travel.js`), so the scenes pass by. GSAP moves the page, because `scroll-behavior: smooth` in the CSS bends the positions that ScrollTrigger sets. The wheel, a finger or a key ends the ride. With reduced motion the links jump.

### Without 3D

`theme.js` sets the class `motion` before the first paint. It is missing with reduced motion, saved data or very little memory, and it is taken away when WebGL is not available, when motion is switched off later, or when the window is lower than 380 pixels: a phone held sideways, or a page at 400 % zoom. Without it every section is an ordinary block with its own pictures. Without JavaScript the page is the same.

## Rules

- No text in pictures that is not also in the HTML.
- No inline scripts or styles: the content security policy in `src/static/.htaccess` forbids them.
- Nothing is loaded from other servers.
- Every control has a visible focus, works with the keyboard and is at least 24 pixels large.
