import { it, describe, expect, afterEach, vi } from 'vitest';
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

/**
 * @param {string} markup
 * @returns {Promise<YioMap[]>}
 */
async function fixture(markup) {
  document.body.innerHTML = markup;
  const elements = /** @type {YioMap[]} */ ([
    ...document.body.querySelectorAll('yio-map'),
  ]);
  await vi.waitFor(() =>
    elements.forEach(el =>
      expect(el.shadowRoot?.querySelector('.ol-viewport')).toBeTruthy(),
    ),
  );
  return elements;
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

describe('YioMap lifecycle', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('detaches the map when removed and reattaches when inserted again', async () => {
    const [el] = await fixture('<yio-map></yio-map>');

    el.remove();
    expect(el.shadowRoot.querySelector('.ol-viewport')).toBeNull();

    document.body.appendChild(el);
    await vi.waitFor(() =>
      expect(el.shadowRoot.querySelector('.ol-viewport')).toBeTruthy(),
    );
  });

  it('gives every map its own attribution control', async () => {
    const maps = await fixture('<yio-map></yio-map><yio-map></yio-map>');

    for (const el of maps) {
      expect(el.shadowRoot.querySelector('.ol-attribution')).toBeTruthy();
    }
  });

  it('removes the close listener of the layer selection when the map moves', async () => {
    const [el] = await fixture(
      '<yio-map center="[16, 48]" zoom="10"></yio-map>',
    );
    const target = el.shadowRoot.querySelector('.map');
    const selection = el.shadowRoot.querySelector('.layer-selection');
    const removeSpy = vi.spyOn(target, 'removeEventListener');

    /** @type {HTMLButtonElement} */ (
      el.shadowRoot.querySelector('.layer-control button')
    ).click();
    expect(selection.classList.contains('hidden')).toBe(false);
    await wait(10);

    el.center = [16.5, 48.5];
    await vi.waitFor(() =>
      expect(selection.classList.contains('hidden')).toBe(true),
    );
    expect(removeSpy).toHaveBeenCalledWith('click', expect.any(Function));
  });

  it('does not follow an enclosing link on clicks in the layer control', async () => {
    const [el] = await fixture(
      '<a href="#followed"><yio-map center="[16, 48]" zoom="10"></yio-map></a>',
    );
    history.replaceState(null, '', location.pathname + location.search);
    const button = /** @type {HTMLButtonElement} */ (
      el.shadowRoot.querySelector('.layer-control button')
    );
    const thumbnails = /** @type {NodeListOf<HTMLElement>} */ (
      el.shadowRoot.querySelectorAll('.layer-selection .image-box')
    );

    button.click();
    expect(
      el.shadowRoot
        .querySelector('.layer-selection')
        .classList.contains('hidden'),
    ).toBe(false);
    thumbnails[1].click();
    expect(thumbnails[1].classList.contains('selected')).toBe(true);

    await wait(10);
    expect(location.hash).toBe('');
  });

  it('applies only the latest of two quick contentMap changes', async () => {
    const [el] = await fixture('<yio-map></yio-map>');

    el.contentMap = JSON.stringify(geojsonStyle);
    el.contentMap = JSON.stringify(geojsonStyle);

    await vi.waitFor(() =>
      expect(el._getContentLayer().getLayers().getLength()).toBeGreaterThan(0),
    );
    await wait(300);
    expect(el._getContentLayer().getLayers().getLength()).toBe(1);
  });
});

describe('AddressSearch distance sorting', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('sends the map center as pt (lat,lon)', async () => {
    const fetchMock = vi.fn(async (/** @type {RequestInfo | URL} */ _url) =>
      Response.json({ response: { numFound: 0, docs: [] } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    document.body.innerHTML = '<yio-address-search></yio-address-search>';
    const el =
      /** @type {import('../src/controls/AddressSearch.js').AddressSearch} */ (
        document.body.querySelector('yio-address-search')
      );
    el.sortByDistance = true;
    el.mapCenter = [16.37, 48.21];
    await el.updateComplete;

    const input = /** @type {HTMLInputElement} */ (
      el.shadowRoot.querySelector('input.search-input')
    );
    input.value = 'Stephansplatz';
    input.dispatchEvent(new Event('input'));

    // other requests (e.g. base map styles of earlier tests) may hit the stub too
    const searchUrls = () =>
      fetchMock.mock.calls
        .map(call => new URL(String(call[0]), location.href))
        .filter(url => /\/geo\/$/.test(url.pathname));
    await vi.waitFor(() => expect(searchUrls()).toHaveLength(1));
    expect(searchUrls()[0].searchParams.get('pt')).toBe('48.21,16.37');
  });

  it('keeps mapCenter in lon/lat after the map moves', async () => {
    const [el] = await fixture(
      '<yio-map enableSearch center="[16, 48]" zoom="10"></yio-map>',
    );
    el.center = [16.5, 48.5];

    const search =
      /** @type {import('../src/controls/AddressSearch.js').AddressSearch} */ (
        el.shadowRoot.querySelector('yio-address-search')
      );
    await vi.waitFor(() => {
      expect(search.mapCenter[0]).toBeCloseTo(16.5, 3);
      expect(search.mapCenter[1]).toBeCloseTo(48.5, 3);
    });
  });
});
