import Interaction from 'ol/interaction/Interaction.js';
import VectorLayer from 'ol/layer/Vector.js';
import VectorSource from 'ol/source/Vector.js';
import { Feature } from 'ol';
import { Point } from 'ol/geom.js';
import { toLonLat } from 'ol/proj.js';
import { pinSelectableStyle, pinStyle } from '../constants.js';
import { getSelectableFeaturesAtPixel } from './selectableFeatures.js';

/**
 * @typedef {Object} Options
 * @property {import('../YioMap.js').YioMap} yioMap
 */

export default class UserPinInteraction extends Interaction {
  /** @type {import('../YioMap.js').YioMap} */
  #yioMap = null;

  #layer = new VectorLayer({
    source: new VectorSource(),
  });

  /**
   * @param {Options} options
   */
  constructor(options) {
    super();
    this.#yioMap = options.yioMap;
    this.setActive(false);
  }

  setMap(map) {
    const currentMap = this.getMap();
    if (currentMap) {
      currentMap.removeLayer(this.#layer);
    }
    if (map) {
      map.addLayer(this.#layer);
    }
    super.setMap(map);
  }

  /**
   * @param {Array<number>} coordinate - coordinate in EPSG:3857
   * @param {boolean} [selectable] - whether the pin marks a selectable feature
   */
  #placePin(coordinate, selectable = false) {
    const source = this.#layer.getSource();
    source.clear();
    const feature = new Feature(new Point(coordinate));
    feature.setStyle(selectable ? pinSelectableStyle : pinStyle);
    source.addFeature(feature);

    this.#yioMap.dispatchEvent(
      new CustomEvent('pin', {
        composed: true,
        bubbles: true,
        detail: { coordinate: toLonLat(coordinate), selectable },
      }),
    );
  }

  /**
   * @param {import('ol').MapBrowserEvent} event
   */
  #handleClick(event) {
    // Every click moves the pin, also onto selected features: the pin marks the clicked point, which the
    // `click` event and the selection refer to.
    // The pin interaction handles the click before the select interaction, so it doesn't wait for `userSelect`
    // but runs the same synchronous hit test. Following `userSelect` instead would also color a pin placed by
    // `setPin()` (e.g. an address search) while an earlier selection is still there.
    const selectable =
      !!this.#yioMap.enableSelect &&
      getSelectableFeaturesAtPixel(
        this.getMap(),
        this.#yioMap._getContentLayer(),
        event.pixel,
      ).length > 0;
    this.#placePin(event.coordinate, selectable);
  }

  /**
   * Show the pin as a plain point, e.g. when the selection is switched off. The pin stays where it is.
   */
  resetSelectable() {
    for (const feature of this.#layer.getSource().getFeatures()) {
      feature.setStyle(pinStyle);
    }
  }

  setActive(active) {
    if (!active) {
      this.#layer.getSource().clear();
    }
    super.setActive(active);
  }

  /**
   * Set the pin to a specific location, as a plain point.
   * @param {Array<number>} coordinate - coordinate in EPSG:3857
   */
  setPin(coordinate) {
    this.#placePin(coordinate);
  }

  /**
   * @param {import('ol/MapBrowserEvent.js').default} event
   * @returns {boolean}
   */
  handleEvent(event) {
    // singleclick is not fired for the clicks of a double click (zoom)
    if (event.type === 'singleclick') {
      this.#handleClick(event);
    }
    return true;
  }
}
