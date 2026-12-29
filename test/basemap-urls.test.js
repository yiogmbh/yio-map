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
const {
  default: LayerControl,
  BASEMAP_URLS,
  basemapStyle,
} = await import('../src/controls/LayerControl.js');

const { default: Map } = await import('ol/Map.js');

/** @typedef {import('../src/YioMap.js').YioMap} YioMap */

const PROXY_POSITRON = 'https://ofm.tiles.example.org/styles/positron';
const PROXY_KATASTER = 'https://kataster.example.org/style_basic.json';
const PROXY_ORTHOFOTO = 'https://ortho.example.org/{z}/{y}/{x}.jpg';
const PROXY_ORTHOFOTO_STYLE = 'https://ortho.example.org/style.json';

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
 * @returns {string[]} what apply() loaded: the style URLs, and for a generated orthofoto style its tile URL
 * template
 */
function appliedUrls() {
  return apply.mock.calls.map(call =>
    typeof call[1] === 'string' ? call[1] : call[1].sources.orthofoto.tiles[0],
  );
}

beforeEach(() => {
  apply.mockClear();
});

describe('basemapStyle', () => {
  it('wraps an orthofoto tile URL template into a raster style', () => {
    expect(basemapStyle('orthofoto', PROXY_ORTHOFOTO)).toEqual({
      version: 8,
      name: 'orthofoto',
      sources: {
        orthofoto: {
          type: 'raster',
          tiles: [PROXY_ORTHOFOTO],
          tileSize: 256,
          minzoom: 0,
          maxzoom: 19,
          bounds: [8.782379, 46.35877, 17.5, 49.037872],
          attribution: '<a href="https://basemap.at">© basemap.at</a>',
        },
      },
      layers: [{ id: 'orthofoto', type: 'raster', source: 'orthofoto' }],
    });
  });

  it('keeps style URLs', () => {
    expect(basemapStyle('orthofoto', PROXY_ORTHOFOTO_STYLE)).toBe(
      PROXY_ORTHOFOTO_STYLE,
    );
    expect(basemapStyle('positron', PROXY_POSITRON)).toBe(PROXY_POSITRON);
    expect(basemapStyle('kataster', BASEMAP_URLS.kataster)).toBe(
      BASEMAP_URLS.kataster,
    );
  });
});

describe('LayerControl base map URLs', () => {
  it('loads all base maps as styles from the default URLs', () => {
    const control = new LayerControl();

    expect(control.getUrls()).toEqual(BASEMAP_URLS);
    expect(appliedUrls()).toEqual([
      BASEMAP_URLS.positron,
      BASEMAP_URLS.orthofoto,
      BASEMAP_URLS.kataster,
    ]);
    // orthofoto: the raster style generated from the basemap.at template
    expect(apply.mock.calls[1][1]).toEqual(
      basemapStyle('orthofoto', BASEMAP_URLS.orthofoto),
    );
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
    expect(appliedUrls()).toEqual([
      PROXY_POSITRON,
      PROXY_ORTHOFOTO,
      BASEMAP_URLS.kataster,
    ]);
  });

  it('loads an orthofoto style URL as it is', () => {
    new LayerControl({ urls: { orthofoto: PROXY_ORTHOFOTO_STYLE } });

    expect(apply.mock.calls[1][1]).toBe(PROXY_ORTHOFOTO_STYLE);
  });

  it('loads a changed orthofoto into a new layer, and keeps it visible', () => {
    const control = new LayerControl({ basemap: 'orthofoto' });
    const old = control.baseLayers[1].layer;
    apply.mockClear();

    control.setUrls({ orthofoto: PROXY_ORTHOFOTO_STYLE });

    expect(appliedUrls()).toEqual([PROXY_ORTHOFOTO_STYLE]);
    expect(control.baseLayers[1].layer).not.toBe(old);
    expect(control.baseLayers[1].layer.getVisible()).toBe(true);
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
    apply.mockClear();

    control.setUrls(null);

    expect(control.getUrls()).toEqual(BASEMAP_URLS);
    expect(appliedUrls()).toEqual([
      BASEMAP_URLS.positron,
      BASEMAP_URLS.orthofoto,
    ]);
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
