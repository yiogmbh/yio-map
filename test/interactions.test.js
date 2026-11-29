import { it, describe, expect, vi, afterEach, beforeEach } from 'vitest';
import { page } from 'vitest/browser';
import Map from 'ol/Map.js';
import styleJson from './fixtures/styleJson.js';
import UserPinInteraction from '../src/controls/UserPinInteraction.js';
import UserSelectInteraction from '../src/controls/UserSelectInteraction.js';
import '../src/index.js';

/** @typedef {import('../src/YioMap.js').YioMap} YioMap */

const geojsonStyle = {
  version: 8,
  sources: {
    points: {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    },
  },
  layers: [{ id: 'points', type: 'circle', source: 'points' }],
};

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/** errors that escaped the component (uncaught exceptions and unhandled rejections) */
const errors = [];
const onRejection = (/** @type {PromiseRejectionEvent} */ e) => {
  errors.push(String(e.reason));
  e.preventDefault();
};
const onError = (/** @type {ErrorEvent} */ e) => {
  errors.push(String(e.error ?? e.message));
  e.preventDefault();
};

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
  await wait(300);
  return el;
}

beforeEach(() => {
  errors.length = 0;
  window.addEventListener('unhandledrejection', onRejection);
  window.addEventListener('error', onError);
});

afterEach(() => {
  document.body.innerHTML = '';
  window.removeEventListener('unhandledrejection', onRejection);
  window.removeEventListener('error', onError);
  vi.unstubAllGlobals();
});

describe('edit mode', () => {
  it('accepts an empty editModify before editing was active', async () => {
    await fixture(
      `<yio-map contentMap='${JSON.stringify(styleJson)}' editModify="[]"></yio-map>`,
    );
    expect(errors).toEqual([]);
  });

  it('accepts clearing editCreate before editing was active', async () => {
    const el = await fixture(
      `<yio-map contentMap='${JSON.stringify(styleJson)}'></yio-map>`,
    );
    el.editCreate = null;
    await wait(100);
    expect(errors).toEqual([]);
  });

  it('starts editing once a contentMap is set after editCreate', async () => {
    const el = await fixture('<yio-map editCreate="points"></yio-map>');
    expect(errors).toEqual([]);

    el.contentMap = JSON.stringify(styleJson);
    await vi.waitFor(() => expect(el.editFeatures).not.toBeNull());
    await page.elementLocator(el).click({ position: { x: 100, y: 100 } });
    expect(el.editFeatures.features.length).toBe(1);
  });

  it('creates features with a style without vector tile layers', async () => {
    const el = await fixture(
      `<yio-map contentMap='${JSON.stringify(geojsonStyle)}' editCreate="points"></yio-map>`,
    );
    expect(errors).toEqual([]);

    await page.elementLocator(el).click({ position: { x: 100, y: 100 } });
    expect(el.editFeatures.features.length).toBe(1);
  });

  it('adds edit layers only for point layers of vector sources', async () => {
    const style = /** @type {any} */ (structuredClone(styleJson));
    style.layers.push(
      {
        id: 'line-layer',
        type: 'line',
        source: 'dummy',
        'source-layer': 'lines',
      },
      {
        id: 'fill-layer',
        type: 'fill',
        source: 'dummy',
        'source-layer': 'areas',
      },
    );
    const el = await fixture(
      `<yio-map contentMap='${JSON.stringify(style)}' editCreate="points"></yio-map>`,
    );

    const mapboxStyle = el._getContentLayer().get('mapbox-style');
    const editLayerIds = mapboxStyle.layers
      .filter(layer => layer.source === 'edits')
      .map(layer => layer.id);
    expect(editLayerIds).toEqual(['edits-dummy-layer']);
  });
});

describe('clicks', () => {
  it('does not place a pin on a double click', async () => {
    const el = await fixture('<yio-map enablePinning></yio-map>');
    const onPin = vi.fn();
    el.addEventListener('pin', onPin);

    await page.elementLocator(el).dblClick({ position: { x: 100, y: 100 } });
    await wait(600);
    expect(onPin).not.toHaveBeenCalled();
  });

  it('places a pin on a single click', async () => {
    const el = await fixture('<yio-map enablePinning></yio-map>');
    const onPin = vi.fn();
    el.addEventListener('pin', onPin);

    await page.elementLocator(el).click({ position: { x: 100, y: 100 } });
    await vi.waitFor(() => expect(onPin).toHaveBeenCalledTimes(1));
  });

  it('does not select or dispatch click on a double click', async () => {
    const el = await fixture('<yio-map enableSelect></yio-map>');
    const onClick = vi.fn();
    el.addEventListener('click', onClick);

    await page.elementLocator(el).dblClick({ position: { x: 100, y: 100 } });
    await wait(600);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('interaction removal', () => {
  for (const Interaction of [UserPinInteraction, UserSelectInteraction]) {
    it(`${Interaction.name} forgets the map when removed`, () => {
      const yioMap = /** @type {YioMap} */ (
        /** @type {unknown} */ ({
          userSelect: [],
          _getContentLayer: () => null,
        })
      );
      const interaction = new Interaction({ yioMap });
      const map = new Map({});
      map.addInteraction(interaction);
      expect(interaction.getMap()).toBe(map);

      map.removeInteraction(interaction);
      expect(interaction.getMap()).toBeNull();
    });
  }
});

describe('address search results', () => {
  it('reads coordinates from a WKT string in geo', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          response: {
            numFound: 1,
            docs: [
              {
                type: 'adr',
                textsuggest: 'Somewhere 1',
                geo: 'POINT(1823000.5 6140000.25)',
              },
            ],
          },
        }),
      ),
    );
    document.body.innerHTML = '<yio-address-search></yio-address-search>';
    const el =
      /** @type {import('../src/controls/AddressSearch.js').AddressSearch} */ (
        document.body.querySelector('yio-address-search')
      );
    await el.updateComplete;
    const onSelect = vi.fn();
    el.addEventListener('select', onSelect);

    const input = /** @type {HTMLInputElement} */ (
      el.shadowRoot.querySelector('input.search-input')
    );
    input.value = 'Somewhere';
    input.dispatchEvent(new Event('input'));

    await vi.waitFor(() =>
      expect(el.shadowRoot.querySelector('.result-item')).toBeTruthy(),
    );
    /** @type {HTMLElement} */ (
      el.shadowRoot.querySelector('.result-item')
    ).click();
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0].detail.coordinates).toEqual([
      1823000.5, 6140000.25,
    ]);
  });
});
