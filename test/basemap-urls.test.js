import { it, describe, expect, afterEach, beforeEach, vi } from 'vitest';

vi.mock('ol-mapbox-style', async importOriginal => {
  const original = /** @type {typeof import('ol-mapbox-style')} */ (
    await importOriginal()
  );
  // no network: the base map styles (and the dark variants) are not loaded
  return {
    ...original,
    default: vi.fn(() => Promise.resolve()),
    applyStyle: vi.fn(() => Promise.resolve()),
    applyBackground: vi.fn(() => Promise.resolve()),
  };
});

const apply = vi.mocked((await import('ol-mapbox-style')).default);
await import('../src/index.js');
const { default: LayerControl, BASEMAP_URLS } =
  await import('../src/controls/LayerControl.js');

const { default: Map } = await import('ol/Map.js');

/** @typedef {import('../src/YioMap.js').YioMap} YioMap */
/** @typedef {import('ol/layer/Tile.js').default} TileLayer */
/** @typedef {import('ol/source/ImageTile.js').default} ImageTile */

const PROXY_POSITRON = 'https://ofm.tiles.example.org/styles/positron';
const PROXY_KATASTER = 'https://kataster.example.org/style_basic.json';
const PROXY_ORTHOFOTO = 'https://ortho.example.org/{z}/{y}/{x}.jpg';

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

/** @returns {string[]} the style URLs passed to apply() */
function appliedUrls() {
  return apply.mock.calls.map(call => /** @type {string} */ (call[1]));
}

/**
 * @param {InstanceType<typeof LayerControl>} control
 * @returns {ImageTile} the tile source of the orthofoto layer (it has no getter for its URL)
 */
function orthofotoSource(control) {
  const item = control.baseLayers.find(i => i.name === 'orthofoto');
  return /** @type {ImageTile} */ (
    /** @type {TileLayer} */ (item.layer).getSource()
  );
}

beforeEach(() => {
  apply.mockClear();
});

describe('LayerControl base map URLs', () => {
  it('uses the default URLs', () => {
    const control = new LayerControl();

    expect(control.getUrls()).toEqual(BASEMAP_URLS);
    expect(appliedUrls()).toEqual([
      BASEMAP_URLS.positron,
      BASEMAP_URLS.kataster,
    ]);
  });

  it('overrides some URLs and keeps the defaults of the others', () => {
    const control = new LayerControl({
      urls: { positron: PROXY_POSITRON, orthofoto: PROXY_ORTHOFOTO },
    });

    expect(control.getUrls()).toEqual({
      positron: PROXY_POSITRON,
      orthofoto: PROXY_ORTHOFOTO,
      kataster: BASEMAP_URLS.kataster,
    });
    expect(appliedUrls()).toEqual([PROXY_POSITRON, BASEMAP_URLS.kataster]);
  });

  it('changes only the tile source of the orthofoto', () => {
    const control = new LayerControl({ basemap: 'orthofoto' });
    const layer = control.baseLayers[1].layer;
    const setUrl = vi.spyOn(orthofotoSource(control), 'setUrl');
    apply.mockClear();

    control.setUrls({ orthofoto: PROXY_ORTHOFOTO });

    expect(setUrl).toHaveBeenCalledExactlyOnceWith(PROXY_ORTHOFOTO);
    expect(control.baseLayers[1].layer).toBe(layer);
    expect(layer.getVisible()).toBe(true);
    expect(apply).not.toHaveBeenCalled();
  });

  it('loads only a changed style again, and keeps the visible base map', () => {
    const control = new LayerControl({ basemap: 'kataster' });
    const positron = control.baseLayers[0].layer;
    apply.mockClear();

    control.setUrls({ kataster: PROXY_KATASTER });

    expect(appliedUrls()).toEqual([PROXY_KATASTER]);
    expect(control.baseLayers[0].layer).toBe(positron);
    const kataster = control.baseLayers.find(i => i.name === 'kataster');
    expect(kataster.layer.getVisible()).toBe(true);
  });

  it('replaces the layer and drops the dark variant in the map', () => {
    const map = new Map({});
    const control = new LayerControl({ theme: 'dark' });
    map.addControl(control);
    const positron = control.baseLayers.find(i => i.name === 'positron');
    const old = positron.layer;
    const oldDark = positron.layerDark;
    expect(oldDark).toBeTruthy();

    control.setUrls({ positron: PROXY_POSITRON });

    const layers = control.baseLayerGroup.getLayers().getArray();
    expect(layers).toContain(positron.layer);
    expect(layers).not.toContain(old);
    expect(layers).not.toContain(oldDark);
    // the dark variant of the new style replaces the old one, directly above its layer
    expect(positron.layerDark).toBeTruthy();
    expect(positron.layerDark).not.toBe(oldDark);
    expect(layers.indexOf(positron.layerDark)).toBe(
      layers.indexOf(positron.layer) + 1,
    );
    expect(positron.layerDark.getVisible()).toBe(true);
    map.dispose();
  });

  it('falls back to the defaults when the URLs are removed', () => {
    const control = new LayerControl({
      urls: { positron: PROXY_POSITRON, orthofoto: PROXY_ORTHOFOTO },
    });
    const setUrl = vi.spyOn(orthofotoSource(control), 'setUrl');
    apply.mockClear();

    control.setUrls(null);

    expect(control.getUrls()).toEqual(BASEMAP_URLS);
    expect(appliedUrls()).toEqual([BASEMAP_URLS.positron]);
    expect(setUrl).toHaveBeenCalledExactlyOnceWith(BASEMAP_URLS.orthofoto);
  });
});

describe('YioMap basemapUrls', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('loads the base maps from the URLs of the attribute', async () => {
    const el = await fixture(
      `<yio-map basemapUrls='{"positron": "${PROXY_POSITRON}"}'></yio-map>`,
    );

    expect(el.basemapUrls).toEqual({ positron: PROXY_POSITRON });
    expect(appliedUrls()).toContain(PROXY_POSITRON);
    expect(appliedUrls()).not.toContain(BASEMAP_URLS.positron);
    expect(appliedUrls()).toContain(BASEMAP_URLS.kataster);
  });

  it('loads the new style when the property changes', async () => {
    const el = await fixture('<yio-map></yio-map>');
    apply.mockClear();

    el.basemapUrls = { positron: PROXY_POSITRON };
    await el.updateComplete;

    expect(appliedUrls()).toEqual([PROXY_POSITRON]);
    // positron is the visible base map: its new layer is shown
    expect(
      /** @type {import('ol/layer/Group.js').default} */ (
        apply.mock.calls[0][0]
      ).getVisible(),
    ).toBe(true);
  });

  it('ignores unknown base maps and invalid URLs with a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = await fixture('<yio-map></yio-map>');

    el.basemapUrls = /** @type {any} */ ({
      positron: PROXY_POSITRON,
      satellite: 'https://example.org/{z}/{x}/{y}.png',
      kataster: 42,
    });
    await el.updateComplete;

    expect(el.basemapUrls).toEqual({ positron: PROXY_POSITRON });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('satellite'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('kataster'));
  });

  it('ignores a value that is not an object with a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = await fixture(
      `<yio-map basemapUrls='{"positron": "${PROXY_POSITRON}"}'></yio-map>`,
    );

    el.basemapUrls = /** @type {any} */ (['https://example.org']);
    await el.updateComplete;

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Invalid basemapUrls'),
    );
    expect(el.basemapUrls).toEqual({ positron: PROXY_POSITRON });
  });
});
