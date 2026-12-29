# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.20.0] - 2026-12-29

### Added

- New `static` attribute for non-interactive maps, e.g. small previews on detail pages: no pan and zoom (also not by mouse wheel or keyboard), no selection, pinning or editing, and no controls except the attribution. A click on the map reaches an enclosing link or a `click` handler of the page, so a wrapper with `pointer-events: none` is no longer needed. It can be switched at any time, e.g. to turn a preview into a full map in place; the pin, the selection and the edits are kept. See "Static map" in the README.
- New `controls` attribute: the controls shown on a `static` map, `zoom` and / or `focus` separated by spaces (default: none). `focus` needs `focusExtent`. Clicks on these buttons don't follow an enclosing link. An unknown name is ignored with a console warning; without `static`, the attribute has no effect.
- New `basemapUrls` attribute: an object with URLs by base map name (`positron`, `orthofoto`, `kataster`) that replaces some or all of the default third-party URLs, e.g. with a caching proxy. Each takes a Mapbox/MapLibre style URL; `orthofoto` also takes a tile URL template with `{z}`, `{x}` and `{y}`. It can be changed at any time. An unknown name or a URL that isn't a string is ignored with a console warning. See "Base map URLs" in the README.

### Changed

- The `orthofoto` base map no longer requests tiles outside the area covered by the basemap.at orthophoto (Austria), and its attribution is shown only while the view overlaps that area.

## [0.19.0] - 2026-12-16

### Changed

- yio-map is now released under the yio-map License instead of the MIT License. It keeps the MIT permissions and adds one condition: the yio attribution (the yio logo and the "yio gmbh" link to https://yio.at in the map's attribution control) must not be removed or changed, and on a website or in an application it must stay fully visible, not hidden, made transparent, reduced in size, otherwise obscured or overlapped by other elements. See "License" in the README. Versions up to 0.18.0 remain under the MIT License.
- The `license` field in `package.json` is now `SEE LICENSE IN LICENSE` instead of `MIT`; license scanners that expect an SPDX identifier may report the package as having an unknown or custom license.

## [0.18.0] - 2026-12-14

### Added

- New `focusExtent` attribute (`[west, south, east, north]` in EPSG:4326): shows a focus button directly below zoom in and out, in the same control, so it is laid out together with them, also on touch devices where the buttons are larger. A click fits the view to the extent. An invalid value is ignored with a console warning; removing the attribute removes the button.
- New `focusextent` event, fired on a click of the focus button before the view is fitted, with `extent` in `detail`. It can be canceled with `preventDefault()`, so a page can handle the focus itself (e.g. with its own animation). See "Focus button" in the README.
- New `theme` attribute: `auto` (default), `light` or `dark`. With `auto` the map follows the page: dark while `<html>` has the class `dark` or `data-theme="dark"`, also when the page switches while the map is open, and light otherwise. The operating system setting is not used, so a page without a dark mode keeps a light map. See "Dark mode" in the README.
- Dark theme: the controls (zoom, focus, attribution, layer control) are dark, and the `positron` and `kataster` base maps are darkened by a CSS filter on the base map only, not on the content. The filter can be adjusted with the CSS custom property `--yio-map-dark-filter`, the one of a single base map with `--yio-map-dark-filter-<name>` (e.g. `--yio-map-dark-filter-kataster`). `orthofoto` stays unchanged.
- Dark theme on `positron` and `kataster`: a `contentMap` URL is loaded with the query parameter `theme=dark` (other parameters are kept), so the server can return the colors of the dark mode. It is reloaded when the theme or the base map changes; on `orthofoto` the content keeps its regular colors. An inline style (JSON instead of a URL) is used as it is.

### Changed

- The tips of the zoom in and out buttons follow the UI language (`lang`, `<html lang>`), e.g. "Vergrößern" and "Verkleinern" in German; previously they were always English.
- As `theme` defaults to `auto`, a page that sets the class `dark` or `data-theme="dark"` on `<html>` now gets a dark map, and its `contentMap` URL is requested with `theme=dark` on `positron` and `kataster`. The server of the content style must accept (or ignore) that parameter. Set `theme="light"` to keep the previous light map.

## [0.17.0] - 2026-12-09

### Added

- New `basemap` attribute to select the base map: `positron` (default), `orthofoto` or `kataster`. It reflects the base map the user picks in the layer control, so an app can preselect a base map or carry the user's choice over to another page. An unknown value is ignored with a console warning; removing the attribute shows `positron`.
- New `webfonts` attribute: a URL template for the label fonts of the base maps and the `contentMap`, e.g. `/static/fonts/{font-family}/{fontweight}{-fontstyle}.css`, so an app can serve the fonts itself instead of loading them from the fontsource CDN. See "Fonts" in the README.

### Changed

- The `change` event also fires when the user picks a base map in the layer control, with `basemap` in `detail.changedProperties`. Listeners that expect only map moves (`center`, `zoom`) should check `changedProperties`.

### Fixed

- A click on the layer control (the layer button or a base map thumbnail) no longer follows a link around the map, e.g. a small map preview linking to a full map page. It switches the base map, as the zoom and attribution controls already behaved.

## [0.16.0] - 2026-12-01

### Added

- With `enablePinning` and `enableSelect`, a click on a selectable feature (with an `id`) shows the pin in blue instead of red, so the marker tells whether the click hit something selectable. A pin placed with `setPin()` (e.g. by the address search) is always red, and switching `enableSelect` off turns a blue pin red.
- The `pin` event detail has a new `selectable` field: `true` when the click hit a selectable feature, `false` otherwise.

### Changed

- The pin has a thin white outline, so it stays visible on dark maps (e.g. the orthophoto) and on symbols of a similar color.

## [0.15.2] - 2026-11-30

### Fixed

- With `enablePinning`, every click moves the pin to the clicked point, also on content features. Previously a click on any content feature left the pin in place, even when that feature wasn't selectable (no `id`) or was already selected, so the pin and the `click` event could refer to different points. Selection is unchanged.

## [0.15.1] - 2026-11-30

### Fixed

- A `geojsonSources` entry whose source isn't used by any layer of the `contentMap` no longer stops the other sources from updating. It is ignored, with one console warning per content map. If one source fails to load, the others still update.

## [0.15.0] - 2026-11-29

### Added

- GitHub releases include the UMD build (`yio-map.umd.cjs`) in addition to the IIFE build.

### Changed

- **Breaking:** Raise the minimum peer dependency versions to `ol` `^10.11.0` and `ol-mapbox-style` `^13.9.0`. Projects that install `yio-map` via npm must upgrade both packages.
- **Breaking:** A `contentMap` style containing a layer without a `type` property no longer loads; the error is logged to the console and no content layers are shown. Add a valid `type` (e.g. `circle`, `line`, `fill`) to every style layer. This also applies to the CDN (IIFE) bundle, which now ships `ol-mapbox-style` 13.9.
- Placing a pin (`enablePinning`) and selecting features (`enableSelect`) respond to single clicks only: a double click to zoom no longer places a pin, selects features or dispatches `click`. Single clicks are reported after the double-click delay of about 250 ms, so `pin` and `click` events arrive slightly later.

### Removed

- The npm package no longer contains test vector tiles (`dist/tiles/`).

### Fixed

- Updating `geojsonSources` updates all style layers of a GeoJSON source; layers separated by layers of other sources kept their old data.
- A `<yio-map>` element removed from the page releases its map, so it can be garbage collected; inserting the element again restores the map.
- With several maps on a page, every map shows the attribution, not only the last one.
- Distance sorting in the address search uses the current map center after the map has moved.
- Setting `contentMap` several times in quick succession applies only the latest style instead of loading styles twice.
- Base map styles that fail to load log an error instead of causing unhandled promise rejections.
- Edit mode no longer throws errors when `editModify` is an empty list, when `editCreate` is cleared before editing was active, or when the style has no vector tile layers. If `editCreate` or `editModify` is set before `contentMap`, editing starts once the style has loaded.
- Edit mode adds its own point layers only for `circle` and `symbol` layers of vector sources, instead of for every vector layer.
- Address search results whose coordinates are given only as a WKT string can be selected.
