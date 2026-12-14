import Control from 'ol/control/Control.js';
import { transformExtent } from 'ol/proj.js';

/** Four corners, like the "focus" icons of maps */
const ICON = `<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 128 128">
  <path d="M8.6 124C6.1 124 4 121.9 4 119.4V82.5c0-2.6 2.1-4.6 4.6-4.6s4.6 2.1 4.6 4.6v32.3h32.3c2.6 0 4.6 2.1 4.6 4.6S48.1 124 45.5 124Z"/>
  <path d="M119.4 124H82.5c-2.6 0-4.6-2.1-4.6-4.6s2.1-4.6 4.6-4.6h32.3V82.5c0-2.6 2.1-4.6 4.6-4.6s4.6 2.1 4.6 4.6v36.9c0 2.6-2.1 4.6-4.6 4.6Z"/>
  <path d="M119.4 50.2c-2.5 0-4.6-2.1-4.6-4.6V13.2H82.5c-2.6 0-4.6-2.1-4.6-4.6S79.9 4 82.5 4h36.9c2.6 0 4.6 2.1 4.6 4.6v36.9c0 2.6-2.1 4.6-4.6 4.6Z"/>
  <path d="M8.6 50.2C6.1 50.2 4 48.1 4 45.5V8.6C4 6.1 6.1 4 8.6 4h36.9c2.6 0 4.6 2.1 4.6 4.6s-2.1 4.6-4.6 4.6H13.2v32.3c0 2.6-2.1 4.6-4.6 4.6Z"/>
</svg>`;

/**
 * @typedef {Object} FocusControlOptions
 * @property {HTMLElement} [target] Element to render the button in: the element of the zoom control, so that the
 *   button is laid out together with zoom in / out (also on touch devices, where OpenLayers enlarges them).
 * @property {Array<number>|null} [extent] [west, south, east, north] in EPSG:4326
 * @property {string} [tipLabel] Text of the button tip
 * @property {(extent: Array<number>) => boolean} [onFocus] Called on click, before the view is fitted; returning
 *   `false` skips the fit (the page handles the focus itself).
 */

/**
 * A button below zoom in / out that fits the view to an extent ("focus").
 */
export default class FocusControl extends Control {
  /** @type {Array<number>|null} */
  #extent = null;

  /** @type {(extent: Array<number>) => boolean} */
  #onFocus;

  /**
   * @param {FocusControlOptions} [options]
   */
  constructor(options = {}) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ol-zoom-focus';
    button.innerHTML = ICON;

    super({ element: button, target: options.target });

    this.#extent = options.extent ?? null;
    this.#onFocus = options.onFocus ?? (() => true);
    this.setTipLabel(options.tipLabel ?? 'Focus');
    button.addEventListener('click', this.#handleClick);
  }

  /**
   * @param {string} label
   */
  setTipLabel(label) {
    this.element.title = label;
    this.element.setAttribute('aria-label', label);
  }

  /**
   * @param {Array<number>|null} extent [west, south, east, north] in EPSG:4326
   */
  setExtent(extent) {
    this.#extent = extent;
  }

  /**
   * @returns {Array<number>|null}
   */
  getExtent() {
    return this.#extent;
  }

  /**
   * Fit the view to the extent.
   */
  fit() {
    const map = this.getMap();
    if (!map || !this.#extent) {
      return;
    }
    const view = map.getView();
    view.fit(transformExtent(this.#extent, 'EPSG:4326', view.getProjection()), {
      duration: 500,
    });
  }

  /**
   * @param {MouseEvent} event
   */
  #handleClick = event => {
    event.preventDefault();
    if (this.#onFocus(this.#extent)) {
      this.fit();
    }
  };
}
