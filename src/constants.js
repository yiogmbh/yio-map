import { Circle, Fill, Icon, Stroke, Style } from 'ol/style.js';

const fill = new Fill({
  color: 'rgba(255,255,255,0.4)',
});
const stroke = new Stroke({
  color: '#3399CC',
  width: 1.25,
});
export const defaultStyles = [
  new Style({
    image: new Circle({
      fill: fill,
      stroke: stroke,
      radius: 5,
    }),
    fill: fill,
    stroke: stroke,
  }),
];

const PIN_PATH =
  'M11.906 1.994a8.002 8.002 0 0 1 8.09 8.421 7.996 7.996 0 0 1-1.297 3.957.996.996 0 0 1-.133.204l-.108.129c-.178.243-.37.477-.573.699l-5.112 6.224a1 1 0 0 1-1.545 0L5.982 15.26l-.002-.002a18.146 18.146 0 0 1-.309-.38l-.133-.163a.999.999 0 0 1-.13-.202 7.995 7.995 0 0 1 6.498-12.518ZM15 9.997a3 3 0 1 1-5.999 0 3 3 0 0 1 5.999 0Z';

/** Fill of the pin on a plain point (empty map, or content features that aren't selectable) */
const PIN_COLOR = '#dc4b6f';
/** Fill of the pin on a selectable feature: the blue of the lot highlight outline, so it reads as "selected" */
const PIN_COLOR_SELECTABLE = '#1D4ED8';

/**
 * A map pin icon with a thin white outline, so it stays visible on dark maps (orthophoto) and on symbols of a
 * similar color.
 * @param {string} color
 * @returns {Style}
 */
function createPinStyle(color) {
  const svg = `<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill-rule="evenodd" clip-rule="evenodd" fill="${color}" stroke="#ffffff" stroke-width="1.25" stroke-linejoin="round" paint-order="stroke" d="${PIN_PATH}"/></svg>`;
  return new Style({
    image: new Icon({
      opacity: 1,
      src: 'data:image/svg+xml;utf8,' + encodeURIComponent(svg),
      anchor: [0.5, 1],
    }),
  });
}

/** The pin on a plain point */
export const pinStyle = createPinStyle(PIN_COLOR);
/** The pin on a selectable feature (with `enableSelect`) */
export const pinSelectableStyle = createPinStyle(PIN_COLOR_SELECTABLE);

export const emptyGeojson = {
  type: 'FeatureCollection',
  features: [],
};
