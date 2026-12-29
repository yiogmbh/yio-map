import apply, { applyBackground, applyStyle } from 'ol-mapbox-style';
import Control from 'ol/control/Control.js';
import VectorTileLayer from 'ol/layer/VectorTile.js';
import LayerGroup from 'ol/layer/Group.js';
import { unByKey } from 'ol/Observable.js';
import positronThumbnail from '../assets/positron.jpg';
import orthoThumbnail from '../assets/ortho.jpg';
import katasterThumbnail from '../assets/kataster.jpg';

/**
 * @typedef {Object} LayerItem
 * @property {string} name
 * @property {string} image
 * @property {string} url the style URL, or for orthofoto also an XYZ tile URL template (see `basemapStyle()`)
 * @property {LayerGroup} layer the layer group the style is loaded into
 * @property {VectorTileLayer=} layerDark the dark variant: the style in its own canvas, darkened by the CSS filter
 *   of the class `yio-basemap-dark` (created when first shown)
 * @property {HTMLDivElement} thumbnailBox
 */

/** The names of the base maps, the first is the default. */
export const BASEMAPS = ['positron', 'orthofoto', 'kataster'];

/**
 * The base maps with a dark variant (darkened by a CSS filter), shown in the dark theme; on them the content uses
 * the colors of the dark mode (`theme=dark`), on the others (orthofoto) its regular colors.
 */
export const DARK_BASEMAPS = ['positron', 'kataster'];

/**
 * The default URLs of the base maps: a Mapbox/MapLibre style URL (positron, kataster) or an XYZ tile URL template
 * with `{z}`, `{x}` and `{y}` (orthofoto: basemap.at publishes no style for it). `basemapUrls` of the map
 * overrides them, e.g. with a caching proxy.
 */
export const BASEMAP_URLS = Object.freeze({
  positron: 'https://tiles.openfreemap.org/styles/positron',
  orthofoto:
    'https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpg',
  kataster: 'https://kataster.bev.gv.at/styles/kataster/style_basic.json',
});

/**
 * Source of the generated orthofoto style, as a style would describe the basemap.at orthophoto: its attribution,
 * the extent and the zoom levels of the layer `bmaporthofoto30cm` in the WMTS capabilities of basemap.at (tiles
 * outside the extent don't exist; beyond zoom 19 the map scales up the zoom 19 tiles).
 */
const ORTHOFOTO_SOURCE = Object.freeze({
  type: 'raster',
  tileSize: 256,
  minzoom: 0,
  maxzoom: 19,
  bounds: [8.782379, 46.35877, 17.5, 49.037872],
  attribution: '<a href="https://basemap.at">© basemap.at</a>',
});

/**
 * The style of a base map for `apply()` of `ol-mapbox-style`: its URL, or for an orthofoto tile URL template
 * (with `{z}`) a raster style generated from it, so all base maps load the same way. An orthofoto style URL (e.g.
 * of a proxy that serves one) is loaded as it is.
 * @param {string} name name of the base map
 * @param {string} url its style URL or (orthofoto) tile URL template
 * @returns {string|Object} style URL or style object
 */
export function basemapStyle(name, url) {
  if (name !== 'orthofoto' || !url.includes('{z}')) {
    return url;
  }
  return {
    version: 8,
    name: 'orthofoto',
    sources: { orthofoto: { ...ORTHOFOTO_SOURCE, tiles: [url] } },
    layers: [{ id: 'orthofoto', type: 'raster', source: 'orthofoto' }],
  };
}

export default class LayerControl extends Control {
  /**
   * @param {Object} [opt_options] Control options.
   * @param {import('ol/Map.js').default} [opt_options.map] The map (unused, the map sets itself).
   * @param {HTMLElement|string} [opt_options.target] Element to render the control into.
   * @param {string} [opt_options.webfonts] URL template for the web fonts of the base map styles.
   * @param {Object<string, string>} [opt_options.urls] URLs of the base maps by name, instead of the
   * defaults in `BASEMAP_URLS`; a missing name keeps its default.
   * @param {string} [opt_options.basemap] Name of the base map to show first (one of `BASEMAPS`).
   * @param {'light'|'dark'} [opt_options.theme] Theme: in `dark`, base maps with a dark variant show it.
   * @param {function(string): void} [opt_options.onBasemapChange] Called with the name of the base map
   * the user selected.
   */
  constructor(opt_options) {
    const options = opt_options || {};
    const activatorButton = document.createElement('button');
    activatorButton.innerHTML = `<div class="svgContainer"><svg width="22" height="22" viewBox="0 0 22 22" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
    <path d="M11 4.7 16.9 9.4 11 14.1 5.1 9.4 11 4.7ZM11 16.7 20.4 9.4 11 2.1 1.6 9.4 11 16.7M11 19.3 3.5 13.3 1.6 14.7 11 21.9 20.4 14.7 18.5 13.3 11 19.3"/>
      </svg></div>`;

    const element = document.createElement('div');
    element.className = 'layer-control ol-unselectable ol-control';
    element.appendChild(activatorButton);

    const container = document.createElement('div');
    container.classList.add('layer-selection', 'hidden');
    element.appendChild(container);

    super({
      element: element,
      target: options.target,
    });

    this.#webfonts = options.webfonts;
    this.baseLayers.forEach(item => {
      item.url = options.urls?.[item.name] || BASEMAP_URLS[item.name];
      item.layer = this.#createLayer(item);
      container.appendChild(item.thumbnailBox);
    });

    this.layerControlElement = container;
    this.#theme = options.theme === 'dark' ? 'dark' : 'light';
    this.#onBasemapChange = options.onBasemapChange;
    this.setBasemap(options.basemap || BASEMAPS[0]);
    // like the OpenLayers controls: the click must not follow a link around the map
    activatorButton.addEventListener(
      'click',
      e => {
        e.preventDefault();
        this.toggleLayerSelection();
      },
      false,
    );
  }

  baseLayers = [
    { name: 'positron', image: positronThumbnail },
    { name: 'orthofoto', image: orthoThumbnail },
    { name: 'kataster', image: katasterThumbnail },
  ].map(
    /**
     * The layers are created in the constructor, which knows the options (URLs, web fonts).
     * @param {Partial<LayerItem>} item
     * @returns {LayerItem}
     */
    item => {
      const thumbnailBox = document.createElement('div');
      thumbnailBox.classList.add('image-box');

      const img = document.createElement('img');
      img.src = item.image;
      img.alt = item.name;

      thumbnailBox.appendChild(img);
      thumbnailBox.addEventListener('click', e => {
        e.preventDefault();
        if (item.name !== this.#basemap) {
          this.setBasemap(item.name);
          this.#onBasemapChange?.(item.name);
        }
      });
      item.thumbnailBox = thumbnailBox;

      return /** @type {LayerItem} */ (item);
    },
  );

  /**
   * @type {LayerGroup} layer group containing all base layers
   */
  baseLayerGroup;

  /** @type {string} name of the visible base map */
  #basemap = null;

  /** @type {function(string): void|undefined} */
  #onBasemapChange = undefined;

  /** @type {'light'|'dark'} */
  #theme = 'light';

  /** @type {string|undefined} */
  #webfonts = undefined;

  /**
   * @returns {string} name of the visible base map
   */
  getBasemap() {
    return this.#basemap;
  }

  /**
   * Shows the base map and marks its thumbnail as selected.
   * @param {string} name one of `BASEMAPS`
   */
  setBasemap(name) {
    if (!BASEMAPS.includes(name)) {
      throw new Error(`Unknown base map '${name}'`);
    }
    this.#basemap = name;
    this.#updateVisibility();
  }

  /**
   * @returns {Object<string, string>} the URLs of the base maps by name, the defaults included
   */
  getUrls() {
    return Object.fromEntries(
      this.baseLayers.map(item => [item.name, item.url]),
    );
  }

  /**
   * Sets the URLs of the base maps; a missing name falls back to its default in `BASEMAP_URLS`. A changed URL is
   * loaded into a new layer (its dark variant is created again when needed).
   * @param {Object<string, string>|null} [urls] URLs by name
   */
  setUrls(urls) {
    const layers = this.baseLayerGroup?.getLayers();
    this.baseLayers.forEach(item => {
      const url = urls?.[item.name] || BASEMAP_URLS[item.name];
      if (url === item.url) {
        return;
      }
      item.url = url;
      const old = item.layer;
      item.layer = this.#createLayer(item);
      layers?.setAt(layers.getArray().indexOf(old), item.layer);
      old.dispose();
      if (item.layerDark) {
        layers?.remove(item.layerDark);
        item.layerDark.dispose();
        item.layerDark = undefined;
      }
    });
    this.#updateVisibility();
  }

  /**
   * @returns {'light'|'dark'}
   */
  getTheme() {
    return this.#theme;
  }

  /**
   * Sets the theme: in `dark`, a base map with a dark variant shows it instead.
   * @param {'light'|'dark'} theme
   */
  setTheme(theme) {
    this.#theme = theme === 'dark' ? 'dark' : 'light';
    this.#updateVisibility();
  }

  /**
   * @returns {boolean} whether the dark variant of the base map is shown
   */
  isDarkBasemap() {
    return this.#theme === 'dark' && DARK_BASEMAPS.includes(this.#basemap);
  }

  #updateVisibility() {
    const dark = this.isDarkBasemap();
    this.baseLayers.forEach(item => {
      const selected = item.name === this.#basemap;
      const showDark = selected && dark && DARK_BASEMAPS.includes(item.name);
      if (showDark && !item.layerDark) {
        item.layerDark = this.#createDarkLayer(item);
      }
      item.layer.setVisible(selected && !showDark);
      item.layerDark?.setVisible(showDark);
      item.thumbnailBox.classList.toggle('selected', selected);
    });
  }

  /**
   * The layer of a base map, hidden (`setBasemap()` shows it): a layer group its style is loaded into.
   * @param {LayerItem} item
   * @returns {LayerGroup}
   */
  #createLayer(item) {
    const layer = new LayerGroup({ visible: false });
    apply(layer, basemapStyle(item.name, item.url), {
      webfonts: this.#webfonts,
    }).catch(error => {
      console.error(`Error loading base map '${item.name}':`, error);
    });
    return layer;
  }

  /**
   * The dark variant of a base map: its style in an own canvas (classes `yio-basemap-dark` and
   * `yio-basemap-dark-<name>`), which the CSS filter
   * darkens without the content on top. Added to the base map group, so below the content.
   * @param {LayerItem} item
   * @returns {VectorTileLayer}
   */
  #createDarkLayer(item) {
    const layer = new VectorTileLayer({
      className: `yio-basemap-dark yio-basemap-dark-${item.name}`,
      declutter: true,
      visible: false,
    });
    Promise.all([
      applyStyle(layer, item.url, { webfonts: this.#webfonts }),
      applyBackground(layer, item.url),
    ]).catch(error => {
      console.error(`Error loading dark base map '${item.name}':`, error);
    });
    const layers = this.baseLayerGroup?.getLayers();
    layers?.insertAt(layers.getArray().indexOf(item.layer) + 1, layer);
    return layer;
  }

  setMap(map) {
    if (this.getMap()) {
      this.getMap().removeLayer(this.baseLayerGroup);
    }
    if (map) {
      this.baseLayerGroup = new LayerGroup({
        layers: this.baseLayers.flatMap(i =>
          i.layerDark ? [i.layer, i.layerDark] : [i.layer],
        ),
      });
      map.addLayer(this.baseLayerGroup);
    }
    super.setMap(map);
  }

  /**
   * @type {HTMLDivElement} layer control container
   */
  layerControlElement = null;

  /**
   * @param {boolean} visible set visibility of the layer selection
   */
  set displayLayerSelection(visible) {
    this.#removeCloseListeners();
    if (visible) {
      this.layerControlElement.classList.remove('hidden');
      const map = this.getMap();
      const target = map.getTargetElement();
      // close the layer selection on the next click anywhere on the map, or when the map moves
      const close = () => {
        this.displayLayerSelection = false;
      };
      // add the click listener after the ongoing click event
      const timeout = setTimeout(() => target.addEventListener('click', close));
      const moveendKey = map.once('moveend', close);
      this.#removeCloseListeners = () => {
        clearTimeout(timeout);
        target.removeEventListener('click', close);
        unByKey(moveendKey);
        this.#removeCloseListeners = () => {};
      };
    } else {
      this.fadeOutAndHide();
    }
  }

  /** Removes the listeners that close an open layer selection. */
  #removeCloseListeners = () => {};

  /**
   * @returns {boolean} true if the layer selection is displayed
   */
  get displayLayerSelection() {
    return !this.layerControlElement.classList.contains('hidden');
  }

  toggleLayerSelection() {
    this.displayLayerSelection = !this.displayLayerSelection;
  }

  /**
   * Hides the layer selection with a fade-out animation
   */
  fadeOutAndHide() {
    this.layerControlElement.classList.add('fade-out'); // Start fade-out animation

    setTimeout(() => {
      this.layerControlElement.classList.remove('fade-out'); // Remove fade-out class
      this.layerControlElement.classList.add('hidden'); // Set display: none after animation
    }, 150); // Match the transition duration (0.15s)
  }
}
