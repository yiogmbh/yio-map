import { it, describe, expect, afterEach, vi } from 'vitest';
import '../src/index.js';
import LayerControl, { BASEMAPS } from '../src/controls/LayerControl.js';
import { transformExtent } from 'ol/proj.js';

/** @typedef {import('../src/YioMap.js').YioMap} YioMap */

/**
 * @param {string} markup
 * @returns {Promise<YioMap>}
 */
async function fixture(markup) {
  document.body.innerHTML = markup;
  const el = /** @type {YioMap} */ (document.body.querySelector('yio-map'));
  await vi.waitFor(() =>
    expect(el.shadowRoot?.querySelector('.ol-viewport')).toBeTruthy(),
  );
  return el;
}

/**
 * @param {YioMap} el
 * @returns {string[]} names of the thumbnails marked as selected
 */
function selectedThumbnails(el) {
  return [...el.shadowRoot.querySelectorAll('.image-box.selected img')].map(
    img => /** @type {HTMLImageElement} */ (img).alt,
  );
}

/**
 * @param {LayerControl} control
 * @returns {string[]} names of the visible base map layers
 */
function visibleLayers(control) {
  return control.baseLayers
    .filter(item => item.layer.getVisible())
    .map(item => item.name);
}

describe('LayerControl base maps', () => {
  it('shows positron by default', () => {
    const control = new LayerControl();

    expect(control.getBasemap()).toBe('positron');
    expect(visibleLayers(control)).toEqual(['positron']);
  });

  it('shows the given base map, one at a time', () => {
    const control = new LayerControl({ basemap: 'kataster' });
    expect(visibleLayers(control)).toEqual(['kataster']);

    control.setBasemap('orthofoto');
    expect(control.getBasemap()).toBe('orthofoto');
    expect(visibleLayers(control)).toEqual(['orthofoto']);
  });

  it('rejects an unknown base map', () => {
    const control = new LayerControl();

    expect(() => control.setBasemap('satellite')).toThrow(/satellite/);
    expect(visibleLayers(control)).toEqual(['positron']);
  });

  it('allows positron, orthofoto and kataster', () => {
    expect(BASEMAPS).toEqual(['positron', 'orthofoto', 'kataster']);
  });

  it('loads the orthofoto as a raster layer with the extent and attribution of basemap.at', async () => {
    const control = new LayerControl();
    const orthofoto = control.baseLayers.find(
      item => item.name === 'orthofoto',
    );

    // the generated style needs no network: apply() builds the layer, then sets its source
    const source = await vi.waitFor(() => {
      const [tileLayer] = orthofoto.layer.getLayers().getArray();
      const tileSource =
        /** @type {import('ol/source/TileJSON.js').default} */ (
          /** @type {import('ol/layer/Tile.js').default} */ (
            tileLayer
          )?.getSource()
        );
      expect(tileSource?.getState()).toBe('ready');
      return tileSource;
    });

    const [west, south, east, north] = transformExtent(
      source.getTileGrid().getExtent(),
      'EPSG:3857',
      'EPSG:4326',
    );
    expect([west, south, east, north].map(v => v.toFixed(3))).toEqual([
      '8.782',
      '46.359',
      '17.500',
      '49.038',
    ]);
    expect(source.getTileGrid().getMaxZoom()).toBe(19);
    expect(source.getTileUrlFunction()([12, 2234, 1419], 1, null)).toBe(
      'https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/12/1419/2234.jpg',
    );
    // the attribution shows while the view overlaps the extent of the orthophoto
    const attributionsAt = (/** @type {number[]} */ lonLatExtent) =>
      source.getAttributions()(
        /** @type {any} */ ({
          extent: transformExtent(lonLatExtent, 'EPSG:4326', 'EPSG:3857'),
        }),
      );
    expect(String(attributionsAt([16.3, 48.1, 16.5, 48.3]))).toContain(
      'basemap.at',
    );
    expect(attributionsAt([2.2, 48.8, 2.4, 48.9])).toBeNull();
  });
});

describe('YioMap basemap', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('defaults to positron', async () => {
    const el = await fixture('<yio-map></yio-map>');

    expect(el.basemap).toBe('positron');
    expect(selectedThumbnails(el)).toEqual(['positron']);
  });

  it('starts with the base map of the attribute', async () => {
    const el = await fixture('<yio-map basemap="orthofoto"></yio-map>');

    expect(el.basemap).toBe('orthofoto');
    expect(selectedThumbnails(el)).toEqual(['orthofoto']);
  });

  it('switches the base map when the property changes, without a change event', async () => {
    const el = await fixture('<yio-map></yio-map>');
    const onchange = vi.fn();
    el.addEventListener('change', onchange);

    el.basemap = 'kataster';
    await el.updateComplete;

    expect(selectedThumbnails(el)).toEqual(['kataster']);
    expect(el.getAttribute('basemap')).toBe('kataster');
    expect(onchange).not.toHaveBeenCalled();
  });

  it('ignores an unknown base map with a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = await fixture('<yio-map basemap="kataster"></yio-map>');

    el.basemap = 'satellite';
    await el.updateComplete;

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('satellite'));
    expect(el.basemap).toBe('kataster');
    expect(selectedThumbnails(el)).toEqual(['kataster']);
  });

  it('falls back to positron when the attribute is removed', async () => {
    const el = await fixture('<yio-map basemap="kataster"></yio-map>');

    el.removeAttribute('basemap');
    await el.updateComplete;

    expect(el.basemap).toBe('positron');
    expect(selectedThumbnails(el)).toEqual(['positron']);
  });

  it('dispatches a change event when the user selects a base map', async () => {
    const el = await fixture('<yio-map></yio-map>');
    const onchange = vi.fn();
    el.addEventListener('change', onchange);

    // the image has pointer-events: none, so a click hits its thumbnail box
    /** @type {HTMLElement} */ (
      el.shadowRoot
        .querySelector('.image-box img[alt="orthofoto"]')
        .closest('.image-box')
    ).click();
    await el.updateComplete;

    expect(el.basemap).toBe('orthofoto');
    expect(el.getAttribute('basemap')).toBe('orthofoto');
    expect(selectedThumbnails(el)).toEqual(['orthofoto']);
    expect(onchange).toHaveBeenCalledTimes(1);
    const { changedProperties } = onchange.mock.calls[0][0].detail;
    expect(changedProperties.has('basemap')).toBe(true);
  });
});
