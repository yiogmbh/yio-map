import { css, html, LitElement, unsafeCSS } from 'lit';
import style from 'ol/ol.css?inline';
import layerControlStyle from './controls/LayerControl.css?inline';

import Map from 'ol/Map.js';
import GeoJSON from 'ol/format/GeoJSON.js';
import { fromLonLat, toLonLat } from 'ol/proj.js';
import LayerControl, { BASEMAPS } from './controls/LayerControl.js';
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

      .cursor-pointer {
        cursor: pointer;
      }

      .cursor-move {
        cursor: move;
      }

      .cursor-pointer.cursor-move {
        cursor: grab;
      }

      .ol-address-search {
        top: 0.5em;
        left: 2.5em;
        max-height: 50%;
        max-width: 300px;
        background-color: transparent;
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
  };

  /** @type {boolean} */
  notifyNextChange = false;

  /** @type {Map} */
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
   * @type {LayerControl}
   */
  #layerControl = null;

  constructor() {
    super();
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
      this.#contentLayerPromise = apply(this.#contentLayer, this.contentMap, {
        webfonts: this._getWebfontsUrl(),
      }).catch(error => {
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
    this.#map = new Map({
      controls: defaultControls({ attribution: false }),
    });
    this.#map.addControl(createYioAttribution());
    this.#layerControl = new LayerControl({
      map: this.#map,
      webfonts: this._getWebfontsUrl(),
      basemap: this.#basemap,
      onBasemapChange: name => {
        this.notifyNextChange = true;
        this.basemap = name;
      },
    });
    this.#map.addControl(this.#layerControl);
    this.#updateAddressSearchControl();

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
  }

  connectedCallback() {
    super.connectedCallback();
    // reattach a map that was detached by disconnectedCallback (element moved in the DOM)
    if (this.#map && !this.#map.getTarget()) {
      this.#map.setTarget(
        /** @type {HTMLElement} */ (this.shadowRoot.querySelector('.map')),
      );
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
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

  render() {
    return html`<div class="map"></div>`;
  }
}

window.customElements.define('yio-map', YioMap);
