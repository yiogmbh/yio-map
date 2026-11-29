import Control from 'ol/control/Control.js';
import { toLonLat } from 'ol/proj.js';
import { unByKey } from 'ol/Observable.js';
// registers <yio-address-search>
import './AddressSearch.js';

/** @typedef {import('./AddressSearch.js').AddressSearch} AddressSearch */

export default class AddressSearchControl extends Control {
  /** @type {AddressSearch} */
  searchElement;

  constructor(options = {}) {
    const element = /** @type {AddressSearch} */ (
      document.createElement('yio-address-search')
    );
    element.className = 'ol-address-search ol-unselectable ol-control';

    super({ element, target: options.target });

    this.searchElement = element;

    if (options.onSelect) {
      element.addEventListener('select', options.onSelect);
    }
  }

  set lang(value) {
    this.searchElement.lang = value;
  }

  /** @type {import('ol/events.js').EventsKey | null} */
  #centerListenerKey = null;

  setMap(map) {
    super.setMap(map);
    if (this.#centerListenerKey) {
      unByKey(this.#centerListenerKey);
      this.#centerListenerKey = null;
    }
    if (map) {
      const view = map.getView();
      const updateMapCenter = () => {
        const center = view.getCenter();
        if (center) {
          // the search expects [lon, lat], the view uses EPSG:3857
          this.searchElement.mapCenter = toLonLat(center);
        }
      };
      updateMapCenter();
      this.#centerListenerKey = view.on('change:center', updateMapCenter);
    }
  }
}
