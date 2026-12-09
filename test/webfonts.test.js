import { it, describe, expect, afterEach, vi } from 'vitest';

vi.mock('ol-mapbox-style', async importOriginal => {
  const original = /** @type {typeof import('ol-mapbox-style')} */ (
    await importOriginal()
  );
  return { ...original, default: vi.fn(original.default) };
});

const apply = vi.mocked((await import('ol-mapbox-style')).default);
await import('../src/index.js');

/** @typedef {import('../src/YioMap.js').YioMap} YioMap */

const POSITRON = 'https://tiles.openfreemap.org/styles/positron';
const KATASTER = 'https://kataster.bev.gv.at/styles/kataster/style_basic.json';

/**
 * A GeoJSON style with one labelled point at [16, 48], in a font family not installed anywhere.
 * @param {string} family
 */
function labelStyle(family) {
  return {
    version: 8,
    sources: {
      labels: {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { name: 'Label' },
              geometry: { type: 'Point', coordinates: [16, 48] },
            },
          ],
        },
      },
    },
    layers: [
      {
        id: 'labels',
        type: 'symbol',
        source: 'labels',
        layout: {
          'text-field': '{name}',
          'text-font': [`${family} Bold Italic`],
        },
      },
    ],
  };
}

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

/** @param {string} url */
function styleApplied(url) {
  return apply.mock.calls.filter(call => call[1] === url);
}

describe('YioMap webfonts', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    apply.mockClear();
  });

  it('passes the webfonts template as absolute URL to the base maps', async () => {
    await fixture(
      '<yio-map webfonts="/fonts/{font-family}/{fontweight}{-fontstyle}.css"></yio-map>',
    );

    const expected = `${location.origin}/fonts/{font-family}/{fontweight}{-fontstyle}.css`;
    for (const url of [POSITRON, KATASTER]) {
      expect(styleApplied(url)).toHaveLength(1);
      expect(styleApplied(url)[0][2]).toEqual({ webfonts: expected });
    }
  });

  it('leaves the default (fontsource CDN) without webfonts', async () => {
    await fixture('<yio-map></yio-map>');

    expect(styleApplied(POSITRON)[0][2]).toEqual({ webfonts: undefined });
  });

  it('loads the fonts of the content map from the webfonts template', async () => {
    const family = 'Yio Webfonts Test';
    const el = await fixture(
      '<yio-map center="[16, 48]" zoom="10" webfonts="fonts/{font-family}/{fontweight}{-fontstyle}.css"></yio-map>',
    );
    el.contentMap = /** @type {*} */ (labelStyle(family));

    const href = new URL(
      'fonts/yio-webfonts-test/700-italic.css',
      document.baseURI,
    ).href;
    await vi.waitFor(
      () =>
        expect(
          document.head.querySelector(`link[rel="stylesheet"][href="${href}"]`),
        ).toBeTruthy(),
      { timeout: 5000 },
    );
  });
});
