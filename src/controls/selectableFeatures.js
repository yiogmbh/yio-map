/**
 * The selectable features of the content map at a pixel: those with an `id` property.
 * They are reported in `userSelect`; other content features (e.g. a fill without `id`) are not selectable.
 * @param {import('ol/Map.js').default} map
 * @param {import('ol/layer/Group.js').default} contentLayer
 * @param {import('ol/pixel.js').Pixel} pixel
 * @returns {Array<import('ol/Feature.js').FeatureLike>}
 */
export function getSelectableFeaturesAtPixel(map, contentLayer, pixel) {
  return map
    .getFeaturesAtPixel(pixel, {
      layerFilter: layer => contentLayer.getLayers().getArray().includes(layer),
    })
    .filter(feature => feature.get('id') !== undefined);
}
