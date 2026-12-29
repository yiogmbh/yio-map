# yio-map

Web component for interactive maps built on [LitElement](https://lit.dev/) and [OpenLayers](https://openlayers.org/).

## Usage

### CDN

```html
<yio-map
  style="width: 100%; height: 500px;"
  contentMap="/path/to/style.json"
  center="[14.5, 47.5]"
  zoom="8"
></yio-map>
<script src="https://cdn.jsdelivr.net/npm/yio-map@0/dist/yio-map.iife.js"></script>
```

The IIFE bundle includes all dependencies and registers `<yio-map>` as a custom element.

### npm

```bash
npm i yio-map
```

```js
import 'yio-map';
```

When using a bundler, `ol` (`^10.11.0`) and `ol-mapbox-style` (`^13.9.0`) are expected as peer dependencies.

### Style requirements

Every layer in the `contentMap` style must declare a valid `type` (e.g. `circle`, `line`, `fill`). Since `ol-mapbox-style` 13.9, a single layer without a `type` makes the whole style fail to load; the error is logged to the console.

See [CHANGELOG.md](CHANGELOG.md) for breaking changes between versions.

### Fonts

`ol-mapbox-style` loads a label font that the page doesn't provide (checked with `document.fonts.load()`) as a stylesheet from a URL template, by default from the fontsource CDN (`https://cdn.jsdelivr.net/npm/@fontsource/{font-family}/{fontweight}{-fontstyle}.css`). The base maps need Noto Sans Regular, Bold and Italic (positron) and Roboto Bold (kataster).

To serve the fonts yourself, set `webfonts` to a template in the `@fontsource` layout, e.g.

```html
<yio-map webfonts="/static/fonts/{font-family}/{fontweight}{-fontstyle}.css"></yio-map>
```

which loads `/static/fonts/noto-sans/400.css`, `400-italic.css`, `700.css` and `/static/fonts/roboto/700.css`. The template is resolved against the page URL. Placeholders: `{font-family}` (`noto-sans`), `{Font+Family}` (`Noto+Sans`), `{fontweight}` (`400`), `{-fontstyle}` (empty or `-italic`), `{fontstyle}` (`normal`, `italic`).

- It applies to the base maps and to every `contentMap`; an `ol:webfonts` entry in the `metadata` of a style takes precedence.
- Set it in the HTML: the base maps are loaded when the map is created, a later change only affects the next `contentMap`.
- `ol-mapbox-style` loads each font family once per page, so with several maps the first one to use a font decides where it comes from.
- On other sites (embeds), the stylesheets and font files need CORS headers (`Access-Control-Allow-Origin`).

### Base map

The map starts on `positron`; `basemap` selects another one, and follows the user's choice in the layer control:

```html
<yio-map basemap="orthofoto" center="[16.37, 48.21]" zoom="17"></yio-map>
```

When the user picks a base map, `change` fires with `basemap` in `detail.changedProperties` (it also fires for map moves, so check it):

```js
const map = document.querySelector('yio-map');
map.addEventListener('change', event => {
  if (event.detail.changedProperties.has('basemap')) {
    sessionStorage.setItem('basemap', map.basemap);
  }
});
// on the next page
map.basemap = sessionStorage.getItem('basemap') ?? 'positron';
```

#### Base map URLs

The base maps load from third-party servers by default:

| Base map | Default URL | Kind |
|---|---|---|
| `positron` | `https://tiles.openfreemap.org/styles/positron` | style URL (OpenFreeMap) |
| `orthofoto` | `https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpg` | XYZ tile URL template (basemap.at, which publishes no style for it) |
| `kataster` | `https://kataster.bev.gv.at/styles/kataster/style_basic.json` | style URL (BEV) |

`basemapUrls` replaces some or all of them with the same map from another server, e.g. a caching proxy; a base map not listed keeps its default:

```html
<yio-map
  basemapUrls='{"positron": "https://ofm.tiles.example.org/styles/positron"}'
></yio-map>
```

- Every base map takes a Mapbox/MapLibre style URL. `orthofoto` also takes a tile URL template with `{z}`, `{x}` and `{y}`: yio-map wraps it into a raster style with the attribution, extent and zoom levels (0–19) of the basemap.at orthophoto. Relative URLs are resolved against the page.
- The attributions come from the styles; that of the orthophoto shows while the view overlaps Austria.
- Meant for the same maps: the thumbnails of the layer control, and the dark variants of `positron` and `kataster`, are made for them.
- It can change at any time: a changed style is loaded again, the base map shown stays selected.
- An unknown base map name or a URL that isn't a string is ignored with a console warning; `null` or an empty string keeps the default.

### Focus button

`focusExtent` adds a focus button directly below zoom in and out, in the same control (laid out together with them, also on touch devices). A click fits the view to the extent, given as `[west, south, east, north]` in EPSG:4326:

```html
<yio-map focusExtent="[14.4, 47.4, 17.1, 49.0]"></yio-map>
```

Before the view is fitted, the cancelable `focusextent` event fires with the extent in `detail.extent`. A page that handles the focus itself (e.g. its own animation, or its own extent with a margin) cancels it:

```js
const map = document.querySelector('yio-map');
map.addEventListener('focusextent', event => {
  event.preventDefault(); // yio-map does not fit the view
  zoomToMyData(event.detail.extent);
});
```

Setting `focusExtent` again changes the extent; removing it removes the button. The button's tip ("Focus", German "Fokus") follows `lang`, like the tips of zoom in and out.

### Dark mode

`theme` sets the color theme: `light`, `dark`, or `auto` (default). With `auto` the map follows the page: dark while `<html>` has the class `dark` (e.g. Tailwind's class strategy) or `data-theme="dark"`, light otherwise, also when the page switches while the map is open. The operating system setting is not used, so a page without a dark mode keeps a light map.

```html
<html class="dark">
  <yio-map contentMap="/tiles/style.json"></yio-map>
  <!-- or independent of the page -->
  <yio-map theme="dark"></yio-map>
</html>
```

In the dark theme:

- the controls (zoom, focus, attribution, layer control) are dark
- `positron` and `kataster` are darkened by a CSS filter on the base map only (its own canvas, the content is not filtered); `orthofoto` (aerial imagery) stays unchanged
- on `positron` and `kataster`, a `contentMap` URL is loaded with `theme=dark` (other query parameters are kept), so the server can return the colors of the dark mode; on `orthofoto` the content keeps its regular colors. An inline style is used as it is.

The filter can be adjusted with the CSS custom property `--yio-map-dark-filter`, the one of a single base map with `--yio-map-dark-filter-<name>` (falls back to `--yio-map-dark-filter`):

```css
yio-map {
  --yio-map-dark-filter: invert(0.9) hue-rotate(180deg) saturate(0.8)
    brightness(0.95); /* the default */
  /* e.g. a calmer kataster only */
  --yio-map-dark-filter-kataster: invert(0.9) hue-rotate(180deg) saturate(0.5);
}
```

### Static map

`static` turns the map into a non-interactive one, e.g. a small preview on a detail page: no pan and zoom (also not by keyboard or mouse wheel), no selection, pinning or editing, and no controls except the attribution. `controls` shows the zoom buttons, the focus button (needs `focusExtent`), or both:

```html
<yio-map static></yio-map>
<yio-map static controls="zoom focus" focusExtent="[14.4, 47.4, 17.1, 49.0]"></yio-map>
```

- A click on the map is a regular `click` on the element, which bubbles to an enclosing link or a handler of the page. Clicks on the zoom and focus buttons do neither.
- Properties still apply when set by the page (`center`, `zoom`, `basemap`, `theme`, `geojsonSources`, ...), as does `setPin()`.
- `static` can be switched at any time, e.g. to turn a preview into a full map in place. The pin, the selection and the edits are kept.
- `controls` has no effect without `static`.

### Map preview inside a link

A small static map can serve as a link to a full map page, on the same base map:

```html
<a href="/map?basemap=orthofoto">
  <yio-map
    static
    basemap="orthofoto"
    center="[16.37, 48.21]"
    zoom="15"
    style="height: 200px"
  ></yio-map>
</a>
```

The map page then passes the query parameter on, e.g. `<yio-map basemap="orthofoto">` from the server, or `map.basemap = new URLSearchParams(location.search).get('basemap')` (no parameter falls back to `positron`).

## Attributes

| Attribute | Type | Description |
|---|---|---|
| `contentMap` | `string` | URL to a Mapbox/MapLibre style JSON |
| `center` | `[lon, lat]` | Initial map center in EPSG:4326 |
| `zoom` | `number` | Initial zoom level (1 -- 22) |
| `enableSearch` | `boolean` | Show address search input |
| `enablePinning` | `boolean` | Allow placing markers on the map: every click moves the marker to the clicked point, also when it selects features. With `enableSelect`, a click on a selectable feature shows the marker in blue instead of red |
| `enableSelect` | `boolean` | Enable feature selection on click/hover; only content features with an `id` property are selectable |
| `editCreate` | `string` | Source layer name to draw new features on |
| `editModify` | `number[]` | Feature IDs enabled for editing |
| `geojsonSources` | `object\|string` | GeoJSON data or URL to overlay, by source id of the content map. A source without a layer in the content map is ignored with a console warning (once per content map). |
| `sourceLayerVisibility` | `object` | Toggle visibility of source layers |
| `lang` | `string` | Override UI language (defaults to `<html lang>`, then browser language, then `en`) of the address search and the control tips. Supported: `en`, `de` |
| `webfonts` | `string` | URL template for the label fonts of the content and base maps, see [Fonts](#fonts) |
| `basemap` | `string` | Base map below the content map: `positron` (default), `orthofoto` or `kataster`. Reflects the user's choice in the layer control; an unknown value is ignored with a console warning |
| `basemapUrls` | `object` | URLs of the base maps by name, replacing the defaults (e.g. with a caching proxy), see [Base map URLs](#base-map-urls) |
| `theme` | `string` | Color theme: `auto` (default, follows the class `dark` or `data-theme="dark"` on `<html>`), `light` or `dark`, see [Dark mode](#dark-mode); an unknown value is ignored with a console warning |
| `focusExtent` | `[west, south, east, north]` | Show a focus button below zoom in and out that fits the view to this extent (EPSG:4326), see [Focus button](#focus-button); an invalid value is ignored with a console warning |
| `static` | `boolean` | Non-interactive map, e.g. for a preview: no user input and no controls except the attribution, see [Static map](#static-map) |
| `controls` | `string` | Controls shown on a `static` map, separated by spaces: `zoom`, `focus` (default: none). As a property also an array; an unknown name is ignored with a console warning |

## Events

| Event | Detail | Description |
|---|---|---|
| `change` | `{ changedProperties }` | Map state changed by the user (center, zoom, features, basemap) |
| `click` | PointerEvent | Click on the map (with `enableSelect`) |
| `focusextent` | `{ extent: [west, south, east, north] }` | Focus button clicked (with `focusExtent`), before the view is fitted; cancelable: `preventDefault()` keeps the view, e.g. to handle the focus yourself |
| `pin` | `{ coordinate: [lon, lat], selectable: boolean }` | Marker placed (with `enablePinning`); `selectable` is `true` when the click hit a selectable feature (with `enableSelect`), always `false` for `setPin()` |

## Development

Requires a `.env` file for API proxying (copy from `.env.example`).

```bash
npm start           # Dev server with demo (index.html)
npm test            # Tests (Vitest + Playwright)
npm run test:watch  # Interactive test mode
npm run lint        # ESLint + Prettier check
npm run format      # Auto-fix lint/format
npm run build       # Production build (ES + IIFE + UMD + types)
npm run storybook   # Component stories
```

## Release

```bash
npm version patch   # or minor / major
git push --follow-tags
```

Pushing a version tag triggers CI to run tests, build, publish to npm, and create a GitHub release.

## License

yio-map is released under the [yio-map License](LICENSE): the MIT License with one additional condition. You may use, copy, modify and distribute yio-map, also commercially, as long as the copyright notice is kept and the yio attribution stays intact:

- The code that shows the yio logo and the "yio gmbh" link to https://yio.at in the map's attribution control must not be removed or changed.
- On your page, the attribution must stay fully visible: do not hide it, make it transparent or translucent, shrink it, or cover it with other elements.

Versions up to 0.18.0 were released under the MIT License. If you need different terms, contact yio gmbh at https://yio.at.
