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

    expect(positron.layerDark.getClassName()).toBe(
      'yio-basemap-dark yio-basemap-dark-positron',
    );
  });

  it('keeps orthofoto, it has no dark variant', () => {
    const control = new LayerControl({ theme: 'dark', basemap: 'orthofoto' });
    expect(control.isDarkBasemap()).toBe(false);
    expect(visibleLayers(control)).toEqual(['orthofoto']);
  });

  it('shows the dark variant of kataster in the dark theme', () => {
    const control = new LayerControl({ theme: 'dark', basemap: 'kataster' });
    expect(control.isDarkBasemap()).toBe(true);
    expect(visibleLayers(control)).toEqual(['kataster-dark']);
    const kataster = control.baseLayers.find(item => item.name === 'kataster');
    expect(kataster.layerDark.getClassName()).toBe(
      'yio-basemap-dark yio-basemap-dark-kataster',
    );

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

  it('uses the dark content colors on the dark base maps, the regular ones on orthofoto', async () => {
    document.documentElement.classList.add('dark');
    const el = await fixture(
      '<yio-map contentMap="/content/style.json"></yio-map>',
    );
    await vi.waitFor(() => expect(contentRequests()).toHaveLength(1));
    expect(new URL(contentRequests()[0]).searchParams.get('theme')).toBe(
      'dark',
    );

    el.basemap = 'orthofoto';
    await vi.waitFor(() => expect(contentRequests()).toHaveLength(2));
    expect(new URL(contentRequests()[1]).searchParams.has('theme')).toBe(false);

    el.basemap = 'kataster';
    await vi.waitFor(() => expect(contentRequests()).toHaveLength(3));
    expect(new URL(contentRequests()[2]).searchParams.get('theme')).toBe(
      'dark',
    );

    // no reload between two dark base maps
    el.basemap = 'positron';
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(contentRequests()).toHaveLength(3);
  });

  it('keeps the query parameters of the content URL on every change of the theme', async () => {
    const el = await fixture(
      '<yio-map contentMap="/content/style.json?token=abc&exclude=a&exclude=b"></yio-map>',
    );
    /**
     * @param {number} index
     * @returns {URLSearchParams}
     */
    const params = index => new URL(contentRequests()[index]).searchParams;
    /**
     * @param {URLSearchParams} search
     */
    const expectKept = search => {
      expect(search.get('token')).toBe('abc');
      expect(search.getAll('exclude')).toEqual(['a', 'b']);
    };
    await vi.waitFor(() => expect(contentRequests()).toHaveLength(1));
    expectKept(params(0));
    expect(params(0).has('theme')).toBe(false);

    // the page switches to dark
    document.documentElement.classList.add('dark');
    await vi.waitFor(() => expect(contentRequests()).toHaveLength(2));
    expectKept(params(1));
    expect(params(1).get('theme')).toBe('dark');

    // a base map without a dark variant
    el.basemap = 'orthofoto';
    await vi.waitFor(() => expect(contentRequests()).toHaveLength(3));
    expectKept(params(2));
    expect(params(2).has('theme')).toBe(false);

    // back to a dark base map, then the page switches to light
    el.basemap = 'positron';
    await vi.waitFor(() => expect(contentRequests()).toHaveLength(4));
    expectKept(params(3));
    expect(params(3).get('theme')).toBe('dark');

    document.documentElement.classList.remove('dark');
    await vi.waitFor(() => expect(contentRequests()).toHaveLength(5));
    expectKept(params(4));
    expect(params(4).has('theme')).toBe(false);
  });

  it('replaces a theme parameter of the content URL in the dark theme only', async () => {
    const el = await fixture(
      '<yio-map contentMap="/content/style.json?theme=light&token=abc"></yio-map>',
    );
    await vi.waitFor(() => expect(contentRequests()).toHaveLength(1));
    expect(new URL(contentRequests()[0]).searchParams.get('theme')).toBe(
      'light',
    );

    el.theme = 'dark';
    await vi.waitFor(() => expect(contentRequests()).toHaveLength(2));
    const dark = new URL(contentRequests()[1]).searchParams;
    expect(dark.getAll('theme')).toEqual(['dark']);
    expect(dark.get('token')).toBe('abc');

    // light again: the URL as given
    el.theme = 'light';
    await vi.waitFor(() => expect(contentRequests()).toHaveLength(3));
    expect(new URL(contentRequests()[2]).searchParams.get('theme')).toBe(
      'light',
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
