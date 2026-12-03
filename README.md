# Trackstamp — activity stats over your photos

Put your route, the numbers of a tour and its elevation or depth profile over your own photos,
the way Strava's share images look — but with every part movable, scalable and in your hands. A
web app you host yourself, made for the phone, also fine on a PC. Installable, works offline,
English and German.

**Try it:** [trackstamp.cwinkler.org](https://trackstamp.cwinkler.org/)

<p>
  <img src="docs/images/phone-column.png" alt="Phone: photo with title banner, three stats and the route" width="260" />
  <img src="docs/images/phone-grid.png" alt="Phone: large route with title and six stats" width="260" />
</p>
<p>
  <img src="docs/images/desktop-export.png" alt="PC: elevation profile template and the export panel" width="800" />
</p>

## Why this exists

Strava makes nice share images, but only its own: fixed positions, no transparency over an own
photo layout, no mosaic. Third-party apps that fill the gap are fiddly: dragging is imprecise,
transparent overlays don't stay transparent, formats are limited. Trackstamp does this one job:
photo(s) in, overlay on top, image out.

## Features

- **Format:** the photo's own (“Original”) or 9:16 (Story), 4:5 (Post), 1:1, 3:4, 2:3 — upright or
  across.
- **Photo mosaics:** one photo, top/bottom, left/right, 1 + 2, 2 × 2, 2 × 3, 3 × 2, 3 × 3; the
  dividing line and the gap are adjustable, each photo can be moved and zoomed in its cell.
- **Overlays:** any image (e.g. a transparent Strava export) as a layer of its own — transparent
  margins cut off, a background colour made transparent, recoloured; as many layers as you like.
- **Activities from FIT, GPX or TCX** (Garmin Connect's ZIP export works as it is): route, stats
  and charts are generated from the file — distance, elevation gain, moving time, speed, pace,
  heart rate, power, calories, max. altitude; for dives max. depth, dive time, water temperature
  and the depth profile. Gravel rides, mountain-bike rides and ski tours are recognised.
- **Strava connection (optional):** load the latest activity with one tap, or choose from the last
  ten; see [Connecting Strava](#connecting-strava).
- **Templates in Strava's style** with 1–6 stats (column, grid, bottom banner, profile, route
  only, row); afterwards every part is a layer of its own. The title is the activity's name with a
  symbol for the sport (ride, gravel, run, hike, ski tour, dive …) in front, or the symbol alone
  when the file has no name; the symbol can be changed (also to a map pin) or put in front of any
  text.
- **Editing by touch:** drag, pinch to scale and turn, a handle for the mouse, snapping to the
  centre lines, undo/redo, a full view on the phone (button or double tap) so the image is not
  small while you move things. Labels and values can be overwritten or typed in by hand, also without a file.
- **Export** as PNG or JPEG in 1080, 1440 or 2160 px (shorter side), with the photos or as a
  transparent overlay only; on the phone straight into the share sheet (Instagram, WhatsApp …).
- **Private:** everything happens in the browser. Photos and activities are never uploaded; the
  current work is kept on the device (IndexedDB) and survives a reload. The app contacts another
  server only if you connect Strava, and then only Strava.
- **English and German**, also for the labels in the image and the number formats
  (13.62 km / 13,62 km).

## Using it

1. **Background:** choose photos (several make a mosaic) and a format.
2. **Activity:** load the FIT/GPX/TCX file, or the activity from Strava. A template is applied
   right away.
3. **Layers:** pick another template, move things, add text, an overlay image or a chart.
4. **Export:** share or save.

**Getting the activity file**

- Garmin Connect (web): activity → gear icon → “Export Original” → load the ZIP.
- Strava (web): activity → ··· → “Export GPX”.
- Strava, without a file: connect it once, see [Connecting Strava](#connecting-strava).

**Install on the phone:** Android/Chrome: menu ⋮ → “Install app”. iPhone/Safari: Share → “Add to
Home Screen”.

**Share to Trackstamp (Android, installed app):** Trackstamp then appears in the share menu. Share
the downloaded ZIP/FIT/GPX from Files or Downloads, or photos from the gallery, and they open in
the app as if dropped on it. Safari on the iPhone does not offer this.

## Connecting Strava

Instead of loading a file, the app can fetch your activities from Strava. There is no server in
between and no shared key: you use an API application of your own, which needs a Strava
subscription.

1. Create the application at [strava.com/settings/api](https://www.strava.com/settings/api). As
   **Authorization Callback Domain** enter the domain Trackstamp runs on (without `https://` and
   path; the app shows it). `localhost` works without that.
2. In Trackstamp, tab **Activity** → **Connect Strava**: enter Client ID and Client Secret, then
   **Connect with Strava** and allow the access.
3. **Load latest activity**, or **Choose another** for the last ten. Nothing is fetched on its
   own; the loaded activity is kept like one from a file.

- Only read access is asked for (`activity:read`). “Also activities set to Only You” asks for
  `activity:read_all`; routes then include your hidden map areas, e.g. around your home.
- Client ID, Client Secret and the tokens are kept in this browser (localStorage) and sent to
  Strava only. Treat them like a password: do not connect on a shared device.
- **Disconnect** revokes the access; **Delete access data** also removes ID and Secret. “Start
  over” keeps the connection.
- Strava hands out no original file: route, stats and profiles come from its summary and data
  streams, so single values can differ from a FIT file. Power estimated by Strava is left out.

## Hosting it yourself

Any static web space with HTTPS will do (no PHP, no database, no Node on the server).

```bash
npm install
npm run build
```

Upload the contents of `dist/` (including `.htaccess`) to a folder on your web space. HTTPS is
needed for installing the app and for the share sheet.

- **Own app name:** `VITE_APP_NAME=...` in `.env.local` before building.
- `.htaccess` (Apache) redirects to HTTPS and sets a strict Content Security Policy; nothing is
  loaded from other servers (fonts are bundled). The one allowed connection is to
  `www.strava.com` for the Strava connection; remove it from `connect-src` to rule that out.
  On another web server, send the same headers (`connect-src 'self' https://www.strava.com`).

## Development

Requires Node.js 22.12 or newer.

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # unit tests (Vitest)
npm run check   # svelte-check, must report 0 errors
npm run build   # -> dist/
```

On Windows, run Vitest from a path with an upper-case drive letter (`W:\…`, not `w:\…`).

No credentials belong in this repository. `.env` is committed and only holds the default app name;
put your own settings into `.env.local`, which is ignored. Tests use synthetic files and made-up
Strava values.

**Translations** live in `src/lib/i18n.ts`: `en` defines every text, `de` is typed by it. To add a
language, add its object and register it in `Lang` and `STRINGS`.

More in [CLAUDE.md](CLAUDE.md).

## References and credits

- [Topside](https://github.com/oachkatzalschwoaf/subsurface_web) — the author's Subsurface dive-log app; the FIT decoder
  (`src/lib/fit.ts`), the PWA plugin (`pwa.ts`) and the test FIT builder come from there.
- [Strava](https://www.strava.com) — the share images that inspired the templates and the German
  stat labels. The optional connection uses Strava's [API](https://developers.strava.com) with an
  API application of your own, under Strava's API terms. Trackstamp is an independent project, not
  affiliated with or endorsed by Strava; “Strava” is a trademark of Strava, Inc. No Strava logo or
  artwork is used.
- [FIT protocol](https://developer.garmin.com/fit/protocol/) — the decoder is written from the
  public protocol description; Garmin's FIT SDK is not used.
- [Fontsource](https://fontsource.org): Montserrat, Bebas Neue, Anton, Archivo Black, Kanit — all
  under the SIL Open Font License 1.1.
- [fflate](https://github.com/101arrowz/fflate) (MIT) for Garmin's ZIP exports,
  [Svelte](https://svelte.dev) and [Vite](https://vite.dev).

## License

GPL-2.0-only, like Topside. See [LICENSE](LICENSE). Bundled fonts are under the SIL Open Font
License 1.1.
