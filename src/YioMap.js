import { css, html, LitElement, unsafeCSS } from 'lit';
import style from 'ol/ol.css?inline';
import layerControlStyle from './controls/LayerControl.css?inline';

import Map from 'ol/Map.js';
import GeoJSON from 'ol/format/GeoJSON.js';
import { fromLonLat, toLonLat } from 'ol/proj.js';
import LayerControl, {
  BASEMAPS,
  DARK_BASEMAPS,
} from './controls/LayerControl.js';
import UserSelectInteraction from './controls/UserSelectInteraction.js';
import UserEditInteraction from './controls/UserEditInteraction.js';
import LayerGroup from 'ol/layer/Group.js';
import apply, {
  getLayers,
  getSource,
  updateMapboxLayer,
  updateMapboxSource,
} from 'ol-mapbox-style';
import UserPinInteraction from './controls/UserPinInteraction.js';
import { defaults as defaultControls } from 'ol/control/defaults.js';
import { createYioAttribution } from './controls/YioAttribution.js';
import AddressSearchControl from './controls/AddressSearchControl.js';
import FocusControl from './controls/FocusControl.js';
import { getTranslations } from './i18n.js';

/** The names of the controls that `controls` can show on a static map. */
const STATIC_CONTROLS = ['zoom', 'focus'];

/**
 * An OpenLayers map whose user input can be switched off as a whole. The interactions stay as they are (active or
 * not), so the pin, the selection and the edits are kept while the map is static.
 */
class SwitchableMap extends Map {
  /** @type {boolean} whether map events of the user are ignored */
  inputDisabled = false;

  /**
   * @param {import('ol/MapBrowserEvent.js').default} event
   */
  handleMapBrowserEvent(event) {
    // pointerup passes, so that a drag that is under way when the map becomes static ends properly
    if (this.inputDisabled && event.type !== 'pointerup') {
      return;
    }
    super.handleMapBrowserEvent(event);
  }
}

export class YioMap extends LitElement {
  static styles = [
    unsafeCSS(style),
    unsafeCSS(layerControlStyle),
    css`
      :host {
        display: block;
        height: 200px;
        container-type: size;
      }

      .map {
        width: 100%;
        height: 100%;
      }

      /* dark theme: the colors of the OpenLayers controls (zoom, focus, attribution, layer control) */
      .map.theme-dark {
        --ol-background-color: #1f2937;
        --ol-accent-background-color: #374151;
        --ol-partial-background-color: rgba(31, 41, 55, 0.75);
        --ol-foreground-color: #f3f4f6;
        --ol-subtle-foreground-color: #d1d5db;
        --yio-map-panel-border-color: #4b5563;
      }

      /* the dark variant of a base map: the light style in its own canvas, darkened (not the content);
         --yio-map-dark-filter adjusts the filter, --yio-map-dark-filter-<name> the one of a base map */
      .yio-basemap-dark-positron {
        filter: var(
          --yio-map-dark-filter-positron,
          var(
            --yio-map-dark-filter,
            invert(0.9) hue-rotate(180deg) saturate(0.8) brightness(0.95)
          )
        );
      }

      .yio-basemap-dark-kataster {
        filter: var(
          --yio-map-dark-filter-kataster,
          var(
            --yio-map-dark-filter,
            invert(0.9) hue-rotate(180deg) saturate(0.8) brightness(0.95)
          )
        );
      }

      /* the thumbnails of positron and kataster stand for their dark variants */
      .map.theme-dark .image-box img[alt='positron'],
      .map.theme-dark .image-box img[alt='kataster'] {
        filter: invert(0.9) hue-rotate(180deg);
      }

      .cursor-pointer {
        cursor: pointer;
      }

      .cursor-move {
        cursor: move;
      }

      .cursor-pointer.cursor-move {
        cursor: grab;
      }

      /* the focus button is rendered in the zoom control, below zoom out */
      .ol-zoom .ol-zoom-out:not(:last-child) {
        border-radius: 0;
      }

      .ol-zoom .ol-zoom-focus {
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 0 0 2px 2px;
      }

      .ol-zoom .ol-zoom-focus svg {
        width: 0.6em;
        height: 0.6em;
      }

      .ol-address-search {
        top: 0.5em;
        left: 2.5em;
        max-height: 50%;
        max-width: 300px;
        background-color: transparent;
      }

      /* static: clicks go to the element itself, so they reach an enclosing link or a click handler of the page;
         only the buttons and the links of the attribution stay clickable
         (!important: OpenLayers sets pointer-events on its controls inline) */
      .map.static,
      .map.static .ol-control {
        pointer-events: none !important;
      }

      .map.static .ol-control button,
      .map.static .ol-control a {
        pointer-events: auto;
      }

      .map.static .layer-control,
      .map.static .ol-address-search,
      .map.static .ol-rotate,
      .map.static:not(.show-zoom, .show-focus) .ol-zoom,
      .map.static:not(.show-zoom) .ol-zoom-in,
      .map.static:not(.show-zoom) .ol-zoom-out,
      .map.static:not(.show-focus) .ol-zoom-focus {
        display: none;
      }

      .map.static:not(.show-focus) .ol-zoom .ol-zoom-out {
        border-radius: 0 0 2px 2px;
      }

      .map.static:not(.show-zoom) .ol-zoom .ol-zoom-focus {
        border-radius: 2px;
      }
    `,
  ];

  static properties = {
    center: { type: Array, reflect: true },
    zoom: { type: Number, reflect: true },
    contentMap: { type: String },
    editCreate: { type: String },
    editModify: { type: Array },
    enablePinning: { type: Boolean },
    enableSelect: { type: Boolean },
    enableSearch: { type: Boolean },
    lang: { type: String },
    geojsonSources: { type: Object },
    editFeatures: { attribute: false },
    lastClickCoordinate: { type: Array, attribute: false },
    userSelect: { attribute: false },
    sourceLayerVisibility: { type: Object },
    webfonts: { type: String },
    basemap: { type: String, reflect: true },
    basemapUrls: { type: Object },
    focusExtent: { type: Array },
    theme: { type: String },
    static: { type: Boolean },
    controls: { type: String },
  };

  /** @type {boolean} */
  notifyNextChange = false;

  /** @type {SwitchableMap} */
  #map = null;

  /**
   * @type {string} Mapbox / MapLibre style, or URL to style
   */
  #contentMap = '';

  /** @type {LayerGroup} */
  #contentLayer = new LayerGroup();

  /**
   * @type {UserEditInteraction}
   */
  #userEditInteraction = null;

  /**
   * @type {UserSelectInteraction}
   */
  #userSelectInteraction = null;

  /**
   * @type {UserPinInteraction}
   */
  #userPinInteraction = null;

  /**
   * @type {Promise}
   */
  #contentLayerPromise = null;

  /**
   * Incremented on every contentMap change, so that only the latest change is applied.
   * @type {number}
   */
  #contentMapVersion = 0;

  /**
   * @type {string} Source layer to create features on. If not set, feature creation is disabled.
   */
  #editCreate = null;

  /**
   * @type {Array<number>} Feature ids enabled for editing. If not set, feature modification is disabled.
   */
  #editModify = null;

  /**
   * @type {boolean} User selection is enabled.
   */
  #enableUserSelect = false;

  /**
   * @type {boolean} whether pinning is enabled
   */
  #enablePinning = false;

  /**
   * @type {Object|string} GeoJSON data or URL to overlay on the map
   */
  #geojsonSources = null;

  /**
   * @type {Set<string>} keys of `geojsonSources` without a layer in the content map, warned about once per content map
   */
  #missingGeojsonSources = new Set();

  #sourceLayerVisibility = null;

  /**
   * @type {boolean} whether search is enabled
   */
  #enableSearch = false;

  /**
   * @type {string|null}
   */
  #lang = null;

  /**
   * @type {string|null} URL template for the web fonts of the content and base maps
   */
  #webfonts = null;

  /**
   * @type {AddressSearchControl}
   */
  #addressSearchControl = null;

  /**
   * @type {string} name of the visible base map
   */
  #basemap = BASEMAPS[0];

  /**
   * @type {Object<string, string>|null} URLs of the base maps by name, overriding the defaults
   */
  #basemapUrls = null;

  /**
   * @type {LayerControl}
   */
  #layerControl = null;

  /**
   * @type {Array<number>|null} [west, south, east, north] in EPSG:4326 of the focus button
   */
  #focusExtent = null;

  /**
   * @type {FocusControl}
   */
  #focusControl = null;

  /**
   * @type {boolean} whether the map ignores user input, e.g. as a preview
   */
  #static = false;

  /**
   * @type {string[]} names of the controls shown on a static map
   */
  #controls = [];

  /**
   * @type {'auto'|'light'|'dark'} the theme attribute
   */
  #theme = 'auto';

  /**
   * @type {'light'|'dark'} the theme in effect (`auto` resolved)
   */
  #resolvedTheme = 'light';

  /**
   * @type {'light'|'dark'|null} the theme of the applied content map
   */
  #contentTheme = null;

  /**
   * @type {MutationObserver} follows the theme of the page (`auto`)
   */
  #themeObserver = new MutationObserver(() => this.#updateTheme());

  constructor() {
    super();
    this.#resolvedTheme = this.#detectTheme();
    this.center = [0, 0];
    this.zoom = 2;
    this.userSelect = [];
    this.#userEditInteraction = new UserEditInteraction({
      yioMap: this,
    });
    this.#userSelectInteraction = new UserSelectInteraction({
      yioMap: this,
    });
    this.#userPinInteraction = new UserPinInteraction({
      yioMap: this,
    });
  }

  /**
   * @returns {LayerGroup}
   */
  _getContentLayer() {
    return this.#contentLayer;
  }

  /**
   * @returns {Promise<LayerGroup>}
   */
  _getContentLayerPromise() {
    return this.#contentLayerPromise;
  }

  /**
   * @param {Event} event
   */
  _handleClick(event) {
    if (event instanceof PointerEvent) {
      this.lastClickCoordinate = toLonLat(this.#map.getEventCoordinate(event));
    }
    this.dispatchEvent(new PointerEvent('click', event));
  }

  get contentMap() {
    return this.#contentMap;
  }

  set contentMap(value) {
    this.#contentMap = value;
    this.#applyContentMap();
  }

  get editCreate() {
    return this.#editCreate;
  }

  set editCreate(value) {
    this.#editCreate = value;
    this.#userEditInteraction.setCreateEnabled(value);
  }

  set editModify(value) {
    this.#editModify = value;
    this.#userEditInteraction.setModifyEnabled(value);
  }

  get editModify() {
    return this.#editModify;
  }

  get enableSelect() {
    return this.#enableUserSelect;
  }

  set enableSelect(value) {
    this.#enableUserSelect = value;
    this.#userSelectInteraction.setActive(!!this.#enableUserSelect);
    // without selection, nothing the pin marks is selected
    if (!this.#enableUserSelect) {
      this.#userPinInteraction.resetSelectable();
    }
  }

  get enablePinning() {
    return this.#enablePinning;
  }

  set enablePinning(value) {
    this.#enablePinning = value;
    this.#userPinInteraction.setActive(!!this.#enablePinning);
  }

  get geojsonSources() {
    return this.#geojsonSources;
  }

  set geojsonSources(value) {
    this.#geojsonSources = value;
  }

  get sourceLayerVisibility() {
    return this.#sourceLayerVisibility;
  }

  set sourceLayerVisibility(value) {
    this.#sourceLayerVisibility = value;
  }

  get enableSearch() {
    return this.#enableSearch;
  }

  set enableSearch(value) {
    this.#enableSearch = value;
    this.#updateAddressSearchControl();
  }

  get lang() {
    return this.#lang;
  }

  set lang(value) {
    this.#lang = value;
    if (this.#addressSearchControl) {
      this.#addressSearchControl.lang = value;
    }
    this.#updateControlLabels();
  }

  get theme() {
    return this.#theme;
  }

  /**
   * The color theme: `light`, `dark`, or `auto` (default) to follow the page: dark while `<html>` has the class
   * `dark` or `data-theme="dark"`, light otherwise (the operating system setting is not used, so a page without
   * a dark mode keeps a light map).
   * @param {string|null} value
   */
  set theme(value) {
    const theme = value || 'auto';
    if (!['auto', 'light', 'dark'].includes(theme)) {
      console.warn(
        `Unknown theme '${value}', expected auto, light or dark; ignored.`,
      );
      return;
    }
    this.#theme = /** @type {'auto'|'light'|'dark'} */ (theme);
    this.#updateTheme();
  }

  /**
   * @returns {'light'|'dark'} the theme in effect
   */
  _getResolvedTheme() {
    return this.#resolvedTheme;
  }

  /**
   * @returns {'light'|'dark'}
   */
  #detectTheme() {
    if (this.#theme !== 'auto') {
      return this.#theme;
    }
    const root = document.documentElement;
    return root.classList.contains('dark') ||
      root.getAttribute('data-theme') === 'dark'
      ? 'dark'
      : 'light';
  }

  #updateTheme() {
    this.#resolvedTheme = this.#detectTheme();
    this.#layerControl?.setTheme(this.#resolvedTheme);
    this.shadowRoot
      ?.querySelector('.map')
      ?.classList.toggle('theme-dark', this.#resolvedTheme === 'dark');
    this.#updateContentTheme();
  }

  /**
   * @returns {'light'|'dark'} the theme of the content: dark only on a base map with a dark variant (on the
   *   orthofoto or the kataster, the regular colors stay)
   */
  #getContentTheme() {
    return this.#resolvedTheme === 'dark' &&
      DARK_BASEMAPS.includes(this.#basemap)
      ? 'dark'
      : 'light';
  }

  /**
   * @param {'light'|'dark'} theme
   * @returns {string} the content map, a URL with `theme=dark` in the dark theme
   */
  #getContentMapUrl(theme) {
    if (theme !== 'dark' || !this.#isContentMapUrl()) {
      return this.contentMap;
    }
    const url = new URL(this.contentMap, document.baseURI);
    url.searchParams.set('theme', 'dark');
    return url.href;
  }

  /**
   * @returns {boolean} whether the content map is a URL (not an inline style)
   */
  #isContentMapUrl() {
    return !!this.contentMap && !this.contentMap.trim().startsWith('{');
  }

  /**
   * Reloads a content map URL when its theme changed (theme or base map).
   */
  #updateContentTheme() {
    if (
      this.#isContentMapUrl() &&
      this.#contentTheme !== null &&
      this.#contentTheme !== this.#getContentTheme()
    ) {
      this.#applyContentMap();
    }
  }

  get focusExtent() {
    return this.#focusExtent;
  }

  /**
   * Show a focus button below zoom in / out that fits the view to this extent.
   * @param {Array<number>|null} value [west, south, east, north] in EPSG:4326; empty to remove the button
   */
  set focusExtent(value) {
    if (value == null) {
      this.#focusExtent = null;
    } else if (
      Array.isArray(value) &&
      value.length === 4 &&
      value.every(Number.isFinite) &&
      value[0] <= value[2] &&
      value[1] <= value[3]
    ) {
      this.#focusExtent = value;
    } else {
      console.warn(
        `Invalid focusExtent ${JSON.stringify(value)}, expected [west, south, east, north]; ignored.`,
      );
      return;
    }
    this.#updateFocusControl();
    this.#updateStatic();
  }

  get static() {
    return this.#static;
  }

  /**
   * A map without user input, e.g. a preview in a link: no pan, zoom, selection, pinning or editing, and no
   * controls except the attribution and those in `controls`. Can be switched at any time; the pin, the selection
   * and the edits are kept.
   * @param {boolean} value
   */
  set static(value) {
    this.#static = !!value;
    this.#updateStatic();
  }

  get controls() {
    return this.#controls;
  }

  /**
   * The controls shown on a static map (without `static`, it has no effect).
   * @param {string|string[]|null} value `zoom` and / or `focus`, as an array or separated by spaces
   */
  set controls(value) {
    const names = Array.isArray(value)
      ? value
      : (value ?? '').split(/\s+/).filter(Boolean);
    this.#controls = names.filter(name => {
      const known = STATIC_CONTROLS.includes(name);
      if (!known) {
        console.warn(
          `Unknown control '${name}' in controls, expected ${STATIC_CONTROLS.join(' or ')}; ignored.`,
        );
      }
      return known;
    });
    this.#updateStatic();
  }

  /**
   * Applies `static` and `controls`. The controls are hidden by CSS, not removed: the layer control also holds the
   * base maps, and the focus button is part of the zoom control.
   */
  #updateStatic() {
    if (!this.#map) return;

    this.#map.inputDisabled = this.#static;
    if (this.#static && this.#layerControl.displayLayerSelection) {
      this.#layerControl.displayLayerSelection = false;
    }
    const classList = this.shadowRoot.querySelector('.map').classList;
    classList.toggle('static', this.#static);
    classList.toggle('show-zoom', this.#controls.includes('zoom'));
    classList.toggle(
      'show-focus',
      this.#controls.includes('focus') && !!this.#focusExtent,
    );
  }

  get webfonts() {
    return this.#webfonts;
  }

  set webfonts(value) {
    this.#webfonts = value || null;
  }

  /**
   * The `webfonts` template as absolute URL, for `apply()` of `ol-mapbox-style`.
   * @returns {string|undefined}
   */
  _getWebfontsUrl() {
    if (!this.#webfonts) {
      return undefined;
    }
    // URL() encodes the placeholder braces, decodeURI() restores them (as ol-mapbox-style does)
    return decodeURI(new URL(this.#webfonts, document.baseURI).href);
  }

  get basemap() {
    return this.#basemap;
  }

  set basemap(value) {
    const name = value || BASEMAPS[0];
    if (!BASEMAPS.includes(name)) {
      console.warn(
        `Unknown basemap '${value}', expected one of ${BASEMAPS.join(', ')}; ignored.`,
      );
      return;
    }
    this.#basemap = name;
    this.#layerControl?.setBasemap(name);
    this.#updateContentTheme();
  }

  get basemapUrls() {
    return this.#basemapUrls;
  }

  set basemapUrls(value) {
    if (value == null) {
      this.#basemapUrls = null;
    } else if (typeof value !== 'object' || Array.isArray(value)) {
      console.warn(
        `Invalid basemapUrls ${JSON.stringify(value)}, expected an object with URLs by base map name; ignored.`,
      );
      return;
    } else {
      /** @type {Object<string, string>} */
      const urls = {};
      for (const [name, url] of Object.entries(value)) {
        if (!BASEMAPS.includes(name)) {
          console.warn(
            `Unknown base map '${name}' in basemapUrls, expected one of ${BASEMAPS.join(', ')}; ignored.`,
          );
        } else if (typeof url === 'string' && url !== '') {
          urls[name] = url;
        } else if (url != null && url !== '') {
          console.warn(
            `Invalid URL ${JSON.stringify(url)} of '${name}' in basemapUrls, expected a string; ignored.`,
          );
        }
      }
      this.#basemapUrls = urls;
    }
    this.#layerControl?.setUrls(this.#basemapUrls);
  }

  get editFeatures() {
    const features = this.#userEditInteraction
      .getEditLayer()
      ?.getSource()
      ?.getFeatures();
    if (!features) {
      return null;
    }
    const geojsonFormat = new GeoJSON();

    return geojsonFormat.writeFeaturesObject(features, {
      dataProjection: 'EPSG:4326',
      featureProjection: 'EPSG:3857',
    });
  }

  async #applyContentMap() {
    const version = ++this.#contentMapVersion;
    await this.#contentLayerPromise;
    if (version !== this.#contentMapVersion) {
      // a newer contentMap was set while waiting; that call applies it
      return;
    }
    this.#contentLayer.getLayers().clear();
    this.#contentLayerPromise = null;
    this.#missingGeojsonSources.clear();
    if (this.contentMap) {
      const theme = this.#getContentTheme();
      this.#contentTheme = theme;
      this.#contentLayerPromise = apply(
        this.#contentLayer,
        this.#getContentMapUrl(theme),
        { webfonts: this._getWebfontsUrl() },
      ).catch(error => {
        console.error('Error applying content to yiomap:', error);
      });
      await this.#contentLayerPromise;
      if (version !== this.#contentMapVersion) {
        return;
      }
      await this.#updateSourceLayerVisibility();
      await this.#updateGeojsonSources();
    }
    // editing may have waited for the content map, or still uses the layers of the previous one
    await this.#userEditInteraction.contentChanged();
  }

  async #updateGeojsonSources() {
    if (!this.#geojsonSources) {
      return;
    }
    const layer = await this.#contentLayerPromise;
    if (!layer) {
      return;
    }
    const sources = Object.keys(this.#geojsonSources);

    // each source on its own: a source that is missing or fails to load doesn't stop the others
    await Promise.all(
      sources.map(async source => {
        // a source without a style layer (not in the style, or not used by any layer) has no OL source
        if (!getSource(layer, source)) {
          if (!this.#missingGeojsonSources.has(source)) {
            this.#missingGeojsonSources.add(source);
            console.warn(
              `Geojson source '${source}' is not used by any layer of the content map, ignored.`,
            );
          }
          return;
        }
        try {
          const newSource = await updateMapboxSource(layer, source, {
            type: 'geojson',
            data: this.#geojsonSources[source],
          });
          // ol-mapbox-style creates one OL layer (with its own source) per run of adjacent style layers
          // of a source, but updateMapboxSource only updates the layers sharing the first one's source
          getLayers(layer, source).forEach(sourceLayer => {
            if (sourceLayer.getSource() !== newSource) {
              sourceLayer.setSource(newSource);
            }
          });
        } catch (error) {
          console.error(`Error updating GeoJSON source '${source}':`, error);
        }
      }),
    );
  }

  async #updateSourceLayerVisibility() {
    if (!this.#sourceLayerVisibility) {
      return;
    }

    const layer = await this.#contentLayerPromise;
    if (!layer) {
      return;
    }

    const style = layer.get('mapbox-style');
    const layerIds = Object.keys(style.layers);
    try {
      await Promise.all(
        layerIds.map(layerId => {
          const mapboxLayer = style.layers[layerId];
          const sourceLayer = mapboxLayer['source-layer'];
          if (!sourceLayer || !(sourceLayer in this.#sourceLayerVisibility)) {
            return;
          }
          const visibility = this.#sourceLayerVisibility[sourceLayer]
            ? 'visible'
            : 'none';
          updateMapboxLayer(layer, {
            ...mapboxLayer,
            layout: { ...mapboxLayer.layout, visibility },
          });
        }),
      );
    } catch (error) {
      console.error('Error updating source layer visibility:', error);
    }
  }

  /**
   * creates the map instance and essential layers and interactions
   */
  #createMap() {
    const labels = getTranslations('controls', this.#lang);
    this.#map = new SwitchableMap({
      controls: defaultControls({
        attribution: false,
        zoomOptions: {
          zoomInTipLabel: labels.zoomIn,
          zoomOutTipLabel: labels.zoomOut,
        },
      }),
    });
    this.#map.addControl(createYioAttribution());
    this.#layerControl = new LayerControl({
      map: this.#map,
      webfonts: this._getWebfontsUrl(),
      urls: this.#basemapUrls,
      basemap: this.#basemap,
      theme: this.#resolvedTheme,
      onBasemapChange: name => {
        this.notifyNextChange = true;
        this.basemap = name;
      },
    });
    this.#map.addControl(this.#layerControl);
    this.#updateAddressSearchControl();
    this.#updateFocusControl();

    this.#map.addLayer(this.#contentLayer);

    this.#map.addInteraction(this.#userSelectInteraction);
    this.#userSelectInteraction.setActive(this.#enableUserSelect);
    this.#map.addInteraction(this.#userPinInteraction);
    this.#userPinInteraction.setActive(this.#enablePinning);
    this.#map.addInteraction(this.#userEditInteraction);
    this.#userEditInteraction.setActive(!!this.editCreate || !!this.editModify);

    let firstMove = true;

    this.#map.on('moveend', () => {
      if (firstMove) {
        firstMove = false;
        return;
      }
      const view = this.#map.getView();
      this.notifyNextChange = true;
      this.center = toLonLat(view.getCenter());
      this.zoom = view.getZoom();
    });
  }

  firstUpdated(changedProperties) {
    super.firstUpdated(changedProperties);
    this.#createMap();
    const target = /** @type {HTMLElement} */ (
      this.shadowRoot.querySelector('.map')
    );
    this.shadowRoot.addEventListener('click', event => event.stopPropagation());
    this.#map.setTarget(target);
    this.#updateTheme();
    this.#updateStatic();
  }

  connectedCallback() {
    super.connectedCallback();
    // auto: follow the theme of the page (class or data-theme on <html>), also when it switches
    this.#themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });
    this.#updateTheme();
    // reattach a map that was detached by disconnectedCallback (element moved in the DOM)
    if (this.#map && !this.#map.getTarget()) {
      this.#map.setTarget(
        /** @type {HTMLElement} */ (this.shadowRoot.querySelector('.map')),
      );
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#themeObserver.disconnect();
    // release the viewport, its DOM and browser listeners, so a removed element can be garbage collected
    this.#map?.setTarget(null);
  }

  updated(changedProperties) {
    super.updated(changedProperties);

    if (
      changedProperties.has('sourceLayerVisibility') &&
      !changedProperties.has('contentMap') &&
      this.#contentLayerPromise
    ) {
      this.#updateSourceLayerVisibility();
    }

    if (
      changedProperties.has('geojsonSources') &&
      !changedProperties.has('contentMap') &&
      this.#contentLayerPromise
    ) {
      this.#updateGeojsonSources();
    }

    if (
      !this.notifyNextChange &&
      (changedProperties.has('center') || changedProperties.has('zoom'))
    ) {
      this.#map.getView().animate({
        center: fromLonLat(this.center),
        zoom: this.zoom,
        duration: 500,
      });
    }
    if (!this.notifyNextChange) {
      return;
    }
    this.notifyNextChange = false;
    this.dispatchEvent(
      new CustomEvent('change', {
        composed: true,
        bubbles: true,
        detail: { changedProperties },
      }),
    );
  }

  #handleSearchSelect = e => {
    const { coordinates } = e.detail;
    const center = toLonLat(coordinates);
    if (coordinates) {
      this.center = center;
      this.zoom = 18;
    }
    if (this.enablePinning) {
      this.setPin(center);
    }
  };

  /**
   * Set the pin to a specific location.
   * @param {Array<number>} lonLat - [longitude, latitude] in EPSG:4326
   */
  setPin(lonLat) {
    this.#userPinInteraction.setPin(fromLonLat(lonLat));
  }

  #updateAddressSearchControl() {
    if (!this.#map) return;

    if (this.#enableSearch && !this.#addressSearchControl) {
      this.#addressSearchControl = new AddressSearchControl({
        onSelect: this.#handleSearchSelect,
      });
      if (this.#lang) {
        this.#addressSearchControl.lang = this.#lang;
      }
      this.#map.addControl(this.#addressSearchControl);
    } else if (!this.#enableSearch && this.#addressSearchControl) {
      this.#map.removeControl(this.#addressSearchControl);
      this.#addressSearchControl = null;
    }
  }

  /**
   * Called on a click of the focus button: dispatches the cancelable `focusextent` event; a page that handles the focus
   * itself (e.g. with its own animation) cancels it with `preventDefault()`, then the view is not fitted.
   * @param {Array<number>} extent
   * @returns {boolean} whether to fit the view
   */
  #handleFocus = extent =>
    this.dispatchEvent(
      new CustomEvent('focusextent', {
        bubbles: true,
        composed: true,
        cancelable: true,
        detail: { extent },
      }),
    );

  #updateFocusControl() {
    if (!this.#map) return;

    if (this.#focusExtent && !this.#focusControl) {
      this.#focusControl = new FocusControl({
        target: this.#zoomElement(),
        extent: this.#focusExtent,
        tipLabel: getTranslations('controls', this.#lang).focus,
        onFocus: this.#handleFocus,
      });
      this.#map.addControl(this.#focusControl);
    } else if (this.#focusExtent) {
      this.#focusControl.setExtent(this.#focusExtent);
    } else if (this.#focusControl) {
      this.#map.removeControl(this.#focusControl);
      this.#focusControl = null;
    }
  }

  /**
   * @returns {HTMLElement|undefined} the element of the zoom control (zoom in / out)
   */
  #zoomElement() {
    return /** @type {HTMLElement|undefined} */ (
      this.#map?.getViewport().querySelector('.ol-zoom') ?? undefined
    );
  }

  /**
   * The tips of zoom in / out and focus in the current language.
   */
  #updateControlLabels() {
    const labels = getTranslations('controls', this.#lang);
    const zoom = this.#zoomElement();
    zoom?.querySelector('.ol-zoom-in')?.setAttribute('title', labels.zoomIn);
    zoom?.querySelector('.ol-zoom-out')?.setAttribute('title', labels.zoomOut);
    this.#focusControl?.setTipLabel(labels.focus);
  }

  render() {
    return html`<div class="map"></div>`;
  }
}

window.customElements.define('yio-map', YioMap);
