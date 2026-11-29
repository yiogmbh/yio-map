import Interaction from 'ol/interaction/Interaction.js';
import RenderFeature, { toFeature } from 'ol/render/Feature.js';
import Draw from 'ol/interaction/Draw.js';
import Modify from 'ol/interaction/Modify.js';
import { defaultStyles } from '../constants.js';
import { addMapboxLayer, getLayers } from 'ol-mapbox-style';
import { noModifierKeys, primaryAction } from 'ol/events/condition.js';
import VectorTileLayer from 'ol/layer/VectorTile.js';

/**
 * @typedef {Object} Options
 * @property {import('../YioMap.js').YioMap} yioMap
 */

export default class UserEditInteraction extends Interaction {
  /**
   * @type {import('../YioMap.js').YioMap}
   */
  #yioMap = null;

  /**
   * @type {import('ol/layer/Vector.js').default | null} layer for temporary features of the draw / modify interactions
   */
  #editLayer = null;

  /**
   * @type {VectorTileLayer | null} VectorTileLayer of the content map which contains the editable features.
   */
  #editableContentLayer = null;

  getEditLayer() {
    return this.#editLayer;
  }

  /**
   * clears features that were modified
   */
  clearModifiedFeatures() {
    this.#modifiedFeatureIDs.clear();
    if (!this.#editLayer) {
      return;
    }
    const source = this.#editLayer.getSource();
    const featuresToRemove = source
      .getFeatures()
      .filter(feature => feature.get('id') !== undefined);
    source.removeFeatures(featuresToRemove);
  }

  /**
   * Clears features that were created
   */
  clearCreatedFeatures() {
    if (!this.#editLayer) {
      return;
    }
    const source = this.#editLayer.getSource();
    const featuresToRemove = source
      .getFeatures()
      .filter(feature => feature.get('id') === undefined);
    source.removeFeatures(featuresToRemove);
  }

  /**
   * source-layer to set on created features
   * @type {string}
   */
  #editSourceLayer;

  /**
   * IDs of features that can be modified
   * @type {Array<number> | null}
   */
  #editIds = null;

  /**
   * IDs of features that were modified
   * @type {Set<number>}
   */
  #modifiedFeatureIDs = new Set();

  /**
   * @param {Options} options
   */
  constructor(options) {
    super();
    this.#yioMap = options.yioMap;
  }

  drawInteraction;

  modifyInteraction;

  /**
   * @param {import('ol/MapBrowserEvent.js').default} event
   */
  #handleClick(event) {
    this.#yioMap._handleClick(event.originalEvent);
  }

  /**
   * original style of the content layer
   */
  #originalStyle = null;

  #hasEligibleFeature = false;

  #addInteractions() {
    this.drawInteraction = new Draw({
      source: this.#editLayer.getSource(),
      condition: event => {
        if (!noModifierKeys(event)) {
          return false;
        }
        return this.createEnabled && !this.#hasEligibleFeature;
      },
      type: 'Point',
      style: () => {
        return this.#hasEligibleFeature ? null : defaultStyles;
      },
    });
    this.getMap().addInteraction(this.drawInteraction);
    this.drawInteraction.on('drawend', event => {
      const feature = event.feature;
      feature.set('mvt:layer', this.#editSourceLayer);
    });
    this.modifyInteraction = new Modify({
      source: this.#editLayer.getSource(),
      condition: event => {
        if (!primaryAction(event)) {
          return false;
        }
        return this.modifyEnabled;
      },
      style: () => {
        return this.#hasEligibleFeature ? null : defaultStyles;
      },
    });
    this.getMap().addInteraction(this.modifyInteraction);
  }

  #removeInteractions() {
    if (this.drawInteraction) {
      this.drawInteraction.setMap(null);
      this.drawInteraction = null;
    }
    if (this.modifyInteraction) {
      this.modifyInteraction.setMap(null);
      this.modifyInteraction = null;
    }
  }

  /**
   * Pending activation change; changes are applied one after another, because activating waits for the
   * content map.
   * @type {Promise<void>}
   */
  #activation = Promise.resolve();

  /**
   * @param {boolean} active
   * @returns {Promise<void>}
   */
  setActive(active) {
    // also called by the Interaction constructor, before the private fields exist
    if (!this.getMap()) {
      return Promise.resolve();
    }
    this.#activation = this.#activation
      .then(() => this.#applyActive(active))
      .catch(error => console.error('Error toggling edit mode:', error));
    return this.#activation;
  }

  /**
   * Re-activates editing for a new content map, or activates it if it waited for the first one.
   * @returns {Promise<void>}
   */
  async contentChanged() {
    const layerGroup = await this.#yioMap._getContentLayerPromise();
    if (
      this.#editLayer &&
      layerGroup?.getLayers().getArray().includes(this.#editLayer)
    ) {
      return;
    }
    if (this.getActive()) {
      await this.setActive(false);
    }
    this.#editLayer = null;
    this.#editableContentLayer = null;
    this.#modifiedFeatureIDs.clear();
    await this.setActive(this.createEnabled || this.modifyEnabled);
  }

  /**
   * @param {boolean} active
   */
  async #applyActive(active) {
    if (active === !!this.getActive()) {
      return;
    }
    const map = this.getMap();
    if (!map) {
      return;
    }
    if (active) {
      const layerGroup = await this.#yioMap._getContentLayerPromise();
      if (!layerGroup) {
        // no content map (yet); YioMap calls contentChanged() once one is applied
        return;
      }
      const layers = getLayers(layerGroup, 'edits');
      if (!layers.length) {
        console.warn(
          'No edits source found in content layer. Please add a source with key "edits" and at least one layer that uses it.',
        );
        const mapboxStyle = layerGroup.get('mapbox-style');
        mapboxStyle.sources.edits = {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: [],
          },
        };
        const editStyleLayers = [];
        for (const layer of mapboxStyle.layers) {
          // one edit layer per point layer of a vector source, so created features get its source-layer
          if (
            mapboxStyle.sources[layer.source]?.type !== 'vector' ||
            (layer.type !== 'circle' && layer.type !== 'symbol')
          ) {
            continue;
          }
          editStyleLayers.push({
            id: 'edits-' + layer.id,
            'source-layer': layer['source-layer'],
          });
        }
        if (!editStyleLayers.length) {
          // no vector point layers: one edit layer for all edited features
          editStyleLayers.push({ id: 'edits' });
        }
        for (const layer of editStyleLayers) {
          await addMapboxLayer(layerGroup, {
            ...layer,
            source: 'edits',
            type: 'circle',
            paint: {
              'circle-radius': 5,
              'circle-color': '#ff0000',
              'circle-stroke-width': 1,
            },
          });
        }
      }
      this.#editLayer = /** @type {import('ol/layer/Vector.js').default} */ (
        getLayers(layerGroup, 'edits')[0]
      );
      this.#editableContentLayer = this.#yioMap
        ._getContentLayer()
        .getLayers()
        .getArray()
        .filter(l => l instanceof VectorTileLayer)
        .pop();

      // without a vector tile layer there are no existing features to modify, only new ones
      if (this.#editableContentLayer && !this.#originalStyle) {
        this.#originalStyle = this.#editableContentLayer.getStyle();
        this.#editableContentLayer.setStyle((feature, resolution) => {
          if (this.#modifiedFeatureIDs.has(feature.get('id'))) {
            return;
          }
          return this.#originalStyle(feature, resolution);
        });
      }
      if (!this.#pointerMoveListener) {
        this.#pointerMoveListener = e => {
          if (!this.modifyEnabled) {
            map.getTargetElement().style.cursor = '';
            this.#hasEligibleFeature = false;
            return null;
          }
          this.#hasEligibleFeature = !!this.#getEligibleFeatureAtPixel(e.pixel);
          if (this.#hasEligibleFeature) {
            map.getTargetElement().classList.add('cursor-move');
          } else {
            map.getTargetElement().classList.remove('cursor-move');
          }
        };
        map.on('pointermove', this.#pointerMoveListener);
      }
      this.#addInteractions();
    } else {
      if (this.#originalStyle) {
        this.#editableContentLayer?.setStyle(this.#originalStyle);
        this.#originalStyle = null;
      }
      if (this.#pointerMoveListener) {
        map.un('pointermove', this.#pointerMoveListener);
        this.#pointerMoveListener = null;
      }
      this.#removeInteractions();
    }
    super.setActive(active);
  }

  get createEnabled() {
    return !!this.#editSourceLayer;
  }

  async setCreateEnabled(value) {
    this.#editSourceLayer = value || undefined;
    if (!value) {
      this.clearCreatedFeatures();
      this.#editableContentLayer?.getSource().refresh();
    }
    await this.setActive(!!value || !!this.#editIds);
    if (this.drawInteraction) {
      this.drawInteraction.setMap(value ? this.getMap() : null);
    }
    if (this.modifyInteraction) {
      this.modifyInteraction.setMap(
        !!value || !!this.#editIds ? this.getMap() : null,
      );
    }
  }

  get modifyEnabled() {
    return !!this.#editIds || !!this.#editSourceLayer;
  }

  async setModifyEnabled(ids) {
    if (ids && ids.length === 0) {
      ids = null;
    }
    if (!ids) {
      this.clearModifiedFeatures();
      this.#editableContentLayer?.getSource().refresh();
    }
    this.#editIds = ids;
    await this.setActive(!!ids || !!this.#editSourceLayer);
    if (this.modifyInteraction) {
      this.modifyInteraction.setMap(
        !!ids || !!this.#editSourceLayer ? this.getMap() : null,
      );
    }
  }

  #pointerMoveListener = null;

  /**
   * gets the feature at the given pixel that is eligible for modification.
   * @param {import("ol/pixel.js").Pixel} pixel
   * @returns {import('ol/Feature.js').FeatureLike | null}
   */
  #getEligibleFeatureAtPixel(pixel) {
    const map = this.getMap();
    const existingFeatures = map
      .getFeaturesAtPixel(pixel, {
        layerFilter: l =>
          l === this.#editLayer || l == this.#editableContentLayer,
      })
      .filter(f => {
        return (
          f.getGeometry().getType() === 'Point' &&
          (this.#editLayer.getSource().hasFeature(f) ||
            this.#editIds?.includes(f.get('id')))
        );
      });
    return existingFeatures.length ? existingFeatures[0] : null;
  }

  /**
   * @param {import('ol/MapBrowserEvent.js').default} event
   * @returns {boolean}
   */
  handleEvent(event) {
    let propagateEvent = true;

    if (event.type === 'pointerdown') {
      const existingFeature = this.#getEligibleFeatureAtPixel(event.pixel);
      if (
        existingFeature &&
        existingFeature instanceof RenderFeature &&
        this.modifyEnabled
      ) {
        const existingFeatureId = existingFeature.get('id');
        if (!this.#modifiedFeatureIDs.has(existingFeatureId)) {
          this.#modifiedFeatureIDs.add(existingFeatureId);
        }
        this.#editableContentLayer.changed();
        const newFeature = toFeature(existingFeature);
        this.#editLayer.getSource().addFeature(newFeature);
      }
    }

    if (propagateEvent && this.modifyEnabled) {
      propagateEvent = this.modifyInteraction.handleEvent(event);
    }
    if (propagateEvent && this.createEnabled) {
      propagateEvent = this.drawInteraction.handleEvent(event);
    }

    if (propagateEvent && event.type === 'click') {
      this.#handleClick(event);
    }

    return propagateEvent;
  }
}
