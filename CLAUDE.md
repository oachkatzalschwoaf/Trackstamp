# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Trackstamp is a mobile-first web app (PWA): photos (single or mosaic) as background, layers on
top (overlay images, route, stats, profile chart, text) generated from FIT/GPX/TCX activities,
exported as PNG/JPEG or as a transparent overlay. Everything runs in the browser; nothing is
uploaded. GPL-2.0-only. Code, comments, commits and README are English; the UI is English and
German.

## Commands

Node ≥ 22.12. On Windows PowerShell with a restrictive execution policy, call `npm.cmd`.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest, test/**/*.test.ts
npm run check      # svelte-check (also the .ts files); must be 0 errors
npm run build      # -> dist/ (static files + .htaccess, manifest, sw.js)
npm run preview    # the build on http://localhost:4173
npx vitest run test/activity.test.ts   # one file
npx vitest run -t "gravel"             # tests whose name matches
```

Run Vitest from a path with an upper-case drive letter (`W:\…`): with `w:\…` Vitest loads twice
and every suite fails. TypeScript stays at 6.x: svelte-check 4 does not accept 7.

`dist/` is not ignored: like Topside, the build is committed and uploaded as it is. Rebuild after
changes to the app.

## Architecture (src/lib)

- `model.ts` — the document: `format` (original or a ratio, upright/across), `background`
  (colour or transparent, mosaic id, split, gap, dim, `cells` with photo id, zoom and pan) and
  `layers` (`image`, `route`, `stats`, `chart`, `text`), plus `output` (export settings). Layer
  positions are the centre in 0–1 of width/height; sizes are in units, 1 unit = 1 px when the
  shorter side is 1080 px, so a document looks the same at every resolution. `normalizeDoc()`
  fills fields a saved older document lacks — add defaults there when adding fields.
- `render.ts` — draws a document on a canvas; the same code for the editor preview
  (`preview: true` adds placeholders) and the export. Each layer is drawn in its own coordinate
  system (translate, rotate, scale) and returns its size in units, which `Stage.svelte` uses for
  hit tests and the handle. Route line width does not scale with the layer.
- `activity.ts` — FIT (`fit.ts`, decoder from Topside), GPX and TCX (tag scanning with regular
  expressions, no DOM, so it runs in tests), ZIP via fflate. File summary values win; missing
  ones are computed from samples (distance by haversine, climb with a 3 m threshold, moving time
  by windowed speed). Sport from FIT session sport/sub_sport (gravel 46, mountain 8/47);
  depth samples make any activity a dive. `track()` (Web Mercator, thinned) and `series()`
  (≤ 500 averaged steps) feed the route and chart layers.
- `stats.ts` — the stat keys, how each value is formatted, and per-sport default fields.
- `symbols.ts` — what a text layer can show in front of its text or alone (`symbol`: map pin or
  one per sport): own line drawings on a 24 × 24 grid with their visible box, used by the canvas
  and the picker in `LayerProps.svelte`. When the file has no usable name, presets give the title
  only the sport symbol.
- `presets.ts` — templates; they measure layers with `measureLayer()` and stack them in units for
  the current aspect. `state.relayoutIfUntouched()` lays an untouched preset out again when the
  aspect changes (first photo, new format).
- `images.ts` — decoded bitmaps in memory (photos ≤ 2560 px short side), processed overlay
  versions (trim, knockout, tint) cached per layer. `persist.ts` keeps the document, the original
  image files and the activity in IndexedDB; `restoreSession()` brings them back, saving starts
  only after that (`app.ready`).
- `state.svelte.ts` — app state (`app.doc` deeply reactive; `app.activity` is `$state.raw` and is
  replaced, never mutated) and all actions; undo/redo are JSON snapshots recorded 400 ms after a
  change (App.svelte effect).
- `i18n.ts` — `en` defines every string, `de` is typed by it. `t` is a live binding replaced by
  `setLanguage()`; read it at render time, never in module-level constants. App.svelte re-renders
  everything in `{#key app.lang}`. Labels drawn into the image and number formats (`format.ts`)
  follow the language too.
- `pwa.ts` (repo root) — Vite plugin writing `manifest.webmanifest` and `sw.js` (adapted from
  Topside). The manifest declares a share target (Android, installed app): the shared files
  arrive as a multipart POST to `./share-target`, the service worker keeps them in the cache
  `shared-files` and opens `./?shared`; `share.ts` takes them out after `restoreSession()` and
  passes them to `importFiles()`. The constants live in `share.ts`, which pwa.ts imports at build
  time, so that module must not touch the DOM on loading.

## UI (src/components)

- Panels import `app` and mutate `app.doc` directly; they take no state props. The small
  controls (`Slider`, `Seg`, `ColorField`) take a value and a callback instead of `bind:`.
- `Stage.svelte` redraws in one `$effect` that calls `renderDoc()`, so every document field it
  reads is a dependency. Bitmaps and web fonts are not reactive: whatever loads them bumps
  `app.tick` (`main.ts` for fonts, `state.svelte.ts` for images), and code depending on them
  reads `app.tick`. The background (colour, photos, dim) is drawn into a cached canvas
  (`renderBackground()`) keyed by size, `app.tick` and the background JSON, so moving a layer
  only redraws the layers (about 8× faster with four large photos). Pointer handling works in canvas pixels: a layer under the finger moves, the
  round handle scales and turns, two fingers pinch the selected layer or zoom the selected photo
  cell, a drag on a photo pans it, a tap on an empty cell opens the photo picker.
- On the phone a button on the stage, or a double tap on the image, toggles `app.fullView`: panel
  and tabs are hidden and the image gets the whole screen. From 900 px wide the button is hidden,
  double taps do nothing and the flag has no effect.
- Dropped files go through `importFiles()`: photos first (they can change the aspect), then
  overlays (PNG/WebP with transparency), then the activity.
- Ad-hoc UI checks: run the build with `npm run preview`, drive headless Edge over the DevTools
  protocol, and feed files by dispatching a `drop` `DragEvent` with a `DataTransfer` on `window`;
  generated photos and GPX keep real data out of it.

## Rules

- No real activities or photos in the repository (`example/`, `*.fit`, `*.gpx`, `*.zip` are
  ignored); tests use synthetic files (`test/fit-builder.ts`, inline GPX).
- Every UI text goes into both languages in `i18n.ts`.
- Strict CSP in `public/.htaccess`: no inline styles in markup (use `style:` directives), nothing
  loaded from other servers; fonts are bundled from Fontsource and must be SIL OFL.
- No browser tests in the repository; UI changes are checked by hand or with ad-hoc
  headless-browser scripts.
