import { it, describe, expect, afterEach, beforeEach, vi } from 'vitest';
import '../src/index.js';
import LayerControl from '../src/controls/LayerControl.js';

/** @typedef {import('../src/YioMap.js').YioMap} YioMap */

const EMPTY_STYLE = { version: 8, sources: {}, layers: [] };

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
 * @returns {boolean} whether the controls are in the dark colors
 */
function darkControls(el) {
  return el.shadowRoot.querySelector('.map').classList.contains('theme-dark');
}

/**
 * @param {LayerControl} control
 * @returns {string[]} the visible base map layers, `<name>-dark` for a dark variant
 */
function visibleLayers(control) {
  return control.baseLayers.flatMap(item => [
    ...(item.layer.getVisible() ? [item.name] : []),
    ...(item.layerDark?.getVisible() ? [`${item.name}-dark`] : []),
  ]);
}

function resetPageTheme() {
  document.documentElement.classList.remove('dark');
  document.documentElement.removeAttribute('data-theme');
}

describe('LayerControl theme', () => {
  it('shows the dark variant of positron in the dark theme', () => {
    const control = new LayerControl({ theme: 'dark' });

    expect(control.isDarkBasemap()).toBe(true);
    expect(visibleLayers(control)).toEqual(['positron-dark']);
  });

  it('renders the dark variant in its own canvas for the CSS filter', () => {
    const control = new LayerControl({ theme: 'dark' });
    const positron = control.baseLayers.find(item => item.name === 'positron');

    expect(positron.layerDark.getClassName()).toBe('yio-basemap-dark');
  });

  it('keeps orthofoto and kataster, they have no dark variant', () => {
    const control = new LayerControl({ theme: 'dark', basemap: 'orthofoto' });
    expect(control.isDarkBasemap()).toBe(false);
    expect(visibleLayers(control)).toEqual(['orthofoto']);

    control.setBasemap('kataster');
    expect(visibleLayers(control)).toEqual(['kataster']);

    control.setBasemap('positron');
    expect(visibleLayers(control)).toEqual(['positron-dark']);
  });

  it('switches between the light and the dark variant', () => {
    const control = new LayerControl();
    expect(visibleLayers(control)).toEqual(['positron']);

    control.setTheme('dark');
    expect(visibleLayers(control)).toEqual(['positron-dark']);

    control.setTheme('light');
    expect(visibleLayers(control)).toEqual(['positron']);
    expect(control.getBasemap()).toBe('positron');
  });
});

describe('YioMap theme', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    resetPageTheme();
    vi.restoreAllMocks();
  });

  it('is light on a page without a dark mode', async () => {
    const el = await fixture('<yio-map></yio-map>');

    expect(el.theme).toBe('auto');
    expect(el._getResolvedTheme()).toBe('light');
    expect(darkControls(el)).toBe(false);
  });

  it('follows the dark class of the page', async () => {
    document.documentElement.classList.add('dark');
    const el = await fixture('<yio-map></yio-map>');

    expect(el._getResolvedTheme()).toBe('dark');
    expect(darkControls(el)).toBe(true);
  });

  it('follows data-theme="dark" of the page', async () => {
    document.documentElement.setAttribute('data-theme', 'dark');
    const el = await fixture('<yio-map></yio-map>');

    expect(el._getResolvedTheme()).toBe('dark');
  });

  it('follows the page when it switches while the map is open', async () => {
    const el = await fixture('<yio-map></yio-map>');

    document.documentElement.classList.add('dark');
    await vi.waitFor(() => expect(darkControls(el)).toBe(true));

    document.documentElement.classList.remove('dark');
    await vi.waitFor(() => expect(darkControls(el)).toBe(false));
  });

  it('uses an explicit theme instead of the page', async () => {
    document.documentElement.classList.add('dark');
    const el = await fixture('<yio-map theme="light"></yio-map>');
    expect(el._getResolvedTheme()).toBe('light');

    resetPageTheme();
    el.theme = 'dark';
    expect(el._getResolvedTheme()).toBe('dark');
    expect(darkControls(el)).toBe(true);

    el.theme = 'auto';
    expect(el._getResolvedTheme()).toBe('light');
  });

  it('ignores an unknown theme', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = await fixture('<yio-map theme="dark"></yio-map>');

    el.theme = 'sepia';

    expect(el.theme).toBe('dark');
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/sepia/));
  });
});

describe('YioMap content theme', () => {
  /** @type {import('vitest').MockInstance} */
  let fetchSpy;

  beforeEach(() => {
    fetchSpy = vi.spyOn(window, 'fetch').mockImplementation(
      async () =>
        new Response(JSON.stringify(EMPTY_STYLE), {
          headers: { 'Content-Type': 'application/json' },
        }),
    );
  });

  afterEach(() => {
    document.body.innerHTML = '';
    resetPageTheme();
    vi.restoreAllMocks();
  });

  /**
   * @returns {string[]} the requested content style URLs (not the base maps)
   */
  function contentRequests() {
    return fetchSpy.mock.calls
      .map(([input]) => String(input instanceof Request ? input.url : input))
      .filter(url => url.includes('/content/style.json'));
  }

  it('loads the content with theme=dark on the dark positron, keeping its parameters', async () => {
    document.documentElement.classList.add('dark');
    await fixture(
      '<yio-map contentMap="/content/style.json?token=abc"></yio-map>',
    );

    await vi.waitFor(() => expect(contentRequests()).toHaveLength(1));
    const url = new URL(contentRequests()[0]);
    expect(url.searchParams.get('theme')).toBe('dark');
    expect(url.searchParams.get('token')).toBe('abc');
  });

  it('loads the content without theme in the light theme', async () => {
    await fixture('<yio-map contentMap="/content/style.json"></yio-map>');

    await vi.waitFor(() => expect(contentRequests()).toHaveLength(1));
    expect(new URL(contentRequests()[0]).searchParams.has('theme')).toBe(false);
  });

  it('reloads the content when the theme of the page switches', async () => {
    const el = await fixture(
      '<yio-map contentMap="/content/style.json"></yio-map>',
    );
    await vi.waitFor(() => expect(contentRequests()).toHaveLength(1));

    document.documentElement.classList.add('dark');

    await vi.waitFor(() => expect(contentRequests()).toHaveLength(2));
    expect(new URL(contentRequests()[1]).searchParams.get('theme')).toBe(
      'dark',
    );
    expect(el._getResolvedTheme()).toBe('dark');
  });

  it('uses the regular content colors on orthofoto and kataster', async () => {
    document.documentElement.classList.add('dark');
    const el = await fixture(
      '<yio-map contentMap="/content/style.json"></yio-map>',
    );
    await vi.waitFor(() => expect(contentRequests()).toHaveLength(1));

    el.basemap = 'orthofoto';
    await vi.waitFor(() => expect(contentRequests()).toHaveLength(2));
    expect(new URL(contentRequests()[1]).searchParams.has('theme')).toBe(false);

    // no reload between two base maps without a dark variant
    el.basemap = 'kataster';
    el.basemap = 'positron';
    await vi.waitFor(() => expect(contentRequests()).toHaveLength(3));
    expect(new URL(contentRequests()[2]).searchParams.get('theme')).toBe(
      'dark',
    );
  });

  it('keeps an inline content style as it is', async () => {
    document.documentElement.classList.add('dark');
    const el = await fixture(
      `<yio-map contentMap='${JSON.stringify(EMPTY_STYLE)}'></yio-map>`,
    );

    await el._getContentLayerPromise();
    expect(contentRequests()).toHaveLength(0);
    expect(el._getResolvedTheme()).toBe('dark');
  });
});
