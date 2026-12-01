import { it, describe, expect, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import styleJson from './fixtures/styleJson.js';
import '../src/index.js';

describe('YioMap', () => {
  function getInsideYioMap() {
    return document.body
      .querySelector('yio-map')
      ?.shadowRoot?.querySelector('div');
  }

  /**
   * @param {string} markup
   * @returns {Promise<import('../src/YioMap.js').YioMap>}
   */
  async function fixture(markup) {
    document.body.innerHTML = markup;
    return new Promise(resolve => {
      const interval = setInterval(() => {
        if (getInsideYioMap()) {
          clearInterval(interval);
          resolve(
            /** @type {import('../src/YioMap.js').YioMap} */ (
              document.body.querySelector('yio-map')
            ),
          );
        }
      }, 100);
    });
  }

  it('has a default center [0, 0] and zoom 2', async () => {
    /** @type {import('../src/YioMap.js').YioMap} */
    const el = await fixture('<yio-map></yio-map>');

    expect(el.center).to.eql([0, 0]);
    expect(el.zoom).to.equal(2);
  });

  it('can set center and zoom via attribute', async () => {
    /** @type {import('../src/YioMap.js').YioMap} */
    const el = await fixture('<yio-map center="[16, 48]" zoom="12"></yio-map>');

    expect(el.center[0]).to.be.closeTo(16, 0.0001);
    expect(el.center[1]).to.be.closeTo(48, 0.0001);
    expect(el.zoom).to.equal(12);
  });

  it('dispatches a change event when user interacts with the map', async () => {
    /** @type {import('../src/YioMap.js').YioMap} */
    const el = await fixture('<yio-map tabindex="0"></yio-map>');

    const onchange = vi.fn(() => true);
    el.addEventListener('change', onchange);
    await new Promise(resolve => setTimeout(resolve, 500));
    await userEvent.dblClick(el);
    await new Promise(resolve => setTimeout(resolve, 500));
    expect(onchange).toHaveBeenCalled();
  });

  it('dispatches a click event with enableSelect', async () => {
    /** @type {import('../src/YioMap.js').YioMap} */
    const el = await fixture('<yio-map enableSelect tabindex="0"></yio-map>');

    const onclick = vi.fn(() => true);
    el.addEventListener('click', onclick);

    await page.elementLocator(el).click({ position: { x: 100, y: 100 } });
    // single clicks are reported after the double click delay
    await vi.waitFor(() => expect(onclick).toHaveBeenCalled());
  });

  it('draw dispatches a click event when editFeatures is updated with a user click', async () => {
    /** @type {import('../src/YioMap.js').YioMap} */
    const el = await fixture(
      `<yio-map tabindex="0" contentMap='${JSON.stringify(styleJson)}' editCreate="points"></yio-map>`,
    );

    const onclick = vi.fn(() => true);
    el.addEventListener('click', onclick);

    await page.elementLocator(el).click({ position: { x: 100, y: 100 } });
    expect(onclick).toHaveBeenCalled();
    expect(el.editFeatures.features.length).to.equal(1);
  });

  it('creates content layer with mapbox style', async () => {
    /** @type {import('../src/YioMap.js').YioMap} */
    const el = await fixture('<yio-map tabindex="0"></yio-map>');
    el.contentMap = JSON.stringify({
      version: 8,
      sources: {
        'simple-features': {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: [],
          },
        },
      },
      layers: [
        {
          id: 'point-layer',
          type: 'circle',
          source: 'simple-features',
        },
      ],
    });

    await vi.waitFor(() =>
      expect(el._getContentLayer().getLayers().getLength()).to.be.greaterThan(
        0,
      ),
    );
  });

  it('updates a geojson source used by non-adjacent style layers', async () => {
    /** @type {import('../src/YioMap.js').YioMap} */
    const el = await fixture('<yio-map tabindex="0"></yio-map>');
    const empty = { type: 'FeatureCollection', features: [] };
    // the vector layer in between splits the `highlight` style layers into two OL layers
    el.contentMap = JSON.stringify({
      version: 8,
      sources: {
        ...styleJson.sources,
        highlight: { type: 'geojson', data: empty },
      },
      layers: [
        { id: 'highlight-fill', type: 'fill', source: 'highlight' },
        ...styleJson.layers,
        { id: 'highlight-line', type: 'line', source: 'highlight' },
      ],
    });
    const contentLayer = await vi.waitFor(() => {
      const promise = el._getContentLayerPromise();
      expect(promise).toBeTruthy();
      return promise;
    });
    const highlightLayers = () =>
      contentLayer
        .getLayers()
        .getArray()
        .filter(layer => layer.get('mapbox-source') === 'highlight');
    expect(highlightLayers().length).to.equal(2);

    el.geojsonSources = {
      highlight: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [16, 48] },
            properties: {},
          },
        ],
      },
    };

    await vi.waitFor(() => {
      for (const layer of highlightLayers()) {
        const source = /** @type {import('ol/layer/Vector.js').default} */ (
          layer
        ).getSource();
        expect(source.getFeatures().length).to.equal(1);
      }
    });
  });

  it('updates the other geojson sources when one is not in the content map', async () => {
    /** @type {import('../src/YioMap.js').YioMap} */
    const el = await fixture('<yio-map tabindex="0"></yio-map>');
    const empty = { type: 'FeatureCollection', features: [] };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    el.contentMap = JSON.stringify({
      version: 8,
      sources: {
        ...styleJson.sources,
        // declared, but not used by any style layer
        unstyled: { type: 'geojson', data: empty },
        highlight: { type: 'geojson', data: empty },
      },
      layers: [
        ...styleJson.layers,
        { id: 'highlight-line', type: 'line', source: 'highlight' },
      ],
    });
    const contentLayer = await vi.waitFor(() => {
      const promise = el._getContentLayerPromise();
      expect(promise).toBeTruthy();
      return promise;
    });
    const highlightSource = () =>
      /** @type {import('ol/layer/Vector.js').default} */ (
        contentLayer
          .getLayers()
          .getArray()
          .find(layer => layer.get('mapbox-source') === 'highlight')
      ).getSource();
    const point = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [16, 48] },
          properties: {},
        },
      ],
    };

    // the sources missing in the content map come first
    el.geojsonSources = { missing: point, unstyled: point, highlight: point };
    await vi.waitFor(() => {
      expect(highlightSource().getFeatures().length).to.equal(1);
    });
    expect(warn).toHaveBeenCalledTimes(2);

    // warned once per content map and source
    el.geojsonSources = { missing: empty, unstyled: empty, highlight: empty };
    await vi.waitFor(() => {
      expect(highlightSource().getFeatures().length).to.equal(0);
    });
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it('places the pin on every click, also on content features and selected ones', async () => {
    /** @type {import('../src/YioMap.js').YioMap} */
    const el = await fixture(
      '<yio-map enableSelect enablePinning tabindex="0"></yio-map>',
    );
    /** @param {Object<string, *>} properties */
    const world = properties => ({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [-170, -80],
                [170, -80],
                [170, 80],
                [-170, 80],
                [-170, -80],
              ],
            ],
          },
          properties,
        },
      ],
    });
    el.contentMap = JSON.stringify({
      version: 8,
      sources: { area: { type: 'geojson', data: world({ kind: 'object' }) } },
      layers: [{ id: 'area-fill', type: 'fill', source: 'area' }],
    });
    await vi.waitFor(() => {
      expect(el._getContentLayerPromise()).toBeTruthy();
    });
    await el._getContentLayerPromise();
    const onpin = vi.fn();
    el.addEventListener('pin', onpin);

    // a feature without `id` (e.g. an object or a highlight fill) is not selected: the pin is placed
    await page.elementLocator(el).click({ position: { x: 100, y: 100 } });
    await vi.waitFor(() => expect(onpin).toHaveBeenCalledTimes(1));
    expect(el.userSelect).to.eql([]);

    // a selectable feature (with `id`) is selected, and the pin moves too
    el.geojsonSources = { area: world({ id: 1 }) };
    const contentLayer = await el._getContentLayerPromise();
    await vi.waitFor(() => {
      const source = /** @type {import('ol/layer/Vector.js').default} */ (
        contentLayer.getLayers().item(0)
      ).getSource();
      expect(source.getFeatures()[0]?.get('id')).to.equal(1);
    });
    // after the double click delay, so the two clicks don't make a double click
    await new Promise(resolve => setTimeout(resolve, 500));
    await page.elementLocator(el).click({ position: { x: 120, y: 120 } });
    await vi.waitFor(() => expect(el.userSelect?.length).to.equal(1));
    expect(onpin).toHaveBeenCalledTimes(2);
  });

  it('reports in the pin event whether the click hit a selectable feature', async () => {
    /** @type {import('../src/YioMap.js').YioMap} */
    const el = await fixture(
      '<yio-map enableSelect enablePinning tabindex="0"></yio-map>',
    );
    /** @param {Object<string, *>} properties */
    const world = properties => ({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [-170, -80],
                [170, -80],
                [170, 80],
                [-170, 80],
                [-170, -80],
              ],
            ],
          },
          properties,
        },
      ],
    });
    el.contentMap = JSON.stringify({
      version: 8,
      sources: { area: { type: 'geojson', data: world({ id: 1 }) } },
      layers: [{ id: 'area-fill', type: 'fill', source: 'area' }],
    });
    await vi.waitFor(() => {
      expect(el._getContentLayerPromise()).toBeTruthy();
    });
    await el._getContentLayerPromise();
    // wait until the feature is rendered, so the click hits it
    await new Promise(resolve => setTimeout(resolve, 500));
    const onpin = vi.fn();
    el.addEventListener('pin', onpin);

    await page.elementLocator(el).click({ position: { x: 100, y: 100 } });
    await vi.waitFor(() => expect(onpin).toHaveBeenCalledTimes(1));
    expect(onpin.mock.calls[0][0].detail.selectable).toBe(true);
    expect(el.userSelect?.length).to.equal(1);

    // without selection, the same click is a plain point
    el.enableSelect = false;
    await new Promise(resolve => setTimeout(resolve, 500));
    await page.elementLocator(el).click({ position: { x: 120, y: 120 } });
    await vi.waitFor(() => expect(onpin).toHaveBeenCalledTimes(2));
    expect(onpin.mock.calls[1][0].detail.selectable).toBe(false);

    // setPin always places a plain point
    el.setPin([10, 10]);
    expect(onpin).toHaveBeenCalledTimes(3);
    expect(onpin.mock.calls[2][0].detail.selectable).toBe(false);
  });
});
