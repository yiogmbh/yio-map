import { it, describe, expect, afterEach, vi } from 'vitest';
import '../src/index.js';

/** @typedef {import('../src/YioMap.js').YioMap} YioMap */

/** Lower Austria, [west, south, east, north] */
const EXTENT = [14.4, 47.4, 17.1, 49.0];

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
 * Wait until the initial view animation (center / zoom) has finished, like a user clicking later.
 * @returns {Promise<void>}
 */
function settled() {
  return new Promise(resolve => setTimeout(resolve, 700));
}

/**
 * @param {YioMap} el
 * @param {string} selector
 * @returns {string}
 */
function tip(el, selector) {
  return /** @type {HTMLElement} */ (el.shadowRoot.querySelector(selector))
    .title;
}

/**
 * @param {YioMap} el
 * @returns {HTMLButtonElement|null}
 */
function focusButton(el) {
  return el.shadowRoot.querySelector('.ol-zoom-focus');
}

/**
 * @param {YioMap} el
 * @returns {string[]} the classes of the buttons in the zoom control, in order
 */
function zoomButtons(el) {
  return [...el.shadowRoot.querySelectorAll('.ol-zoom button')].map(
    button => button.className,
  );
}

describe('YioMap focus button', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('is not shown without focusExtent', async () => {
    const el = await fixture('<yio-map></yio-map>');

    expect(focusButton(el)).toBeNull();
    expect(zoomButtons(el)).toEqual(['ol-zoom-in', 'ol-zoom-out']);
  });

  it('is rendered in the zoom control, below zoom out', async () => {
    const el = await fixture(
      `<yio-map lang="en" focusExtent="${JSON.stringify(EXTENT)}"></yio-map>`,
    );

    expect(zoomButtons(el)).toEqual([
      'ol-zoom-in',
      'ol-zoom-out',
      'ol-zoom-focus',
    ]);
    expect(focusButton(el).title).toBe('Focus');
    expect(focusButton(el).getAttribute('aria-label')).toBe('Focus');
  });

  it('fits the view to the extent on click', async () => {
    const el = await fixture(
      `<yio-map center="[0, 0]" zoom="2" focusExtent="${JSON.stringify(EXTENT)}"></yio-map>`,
    );
    const changes = vi.fn();
    el.addEventListener('focusextent', changes);
    await settled();

    focusButton(el).click();

    expect(changes).toHaveBeenCalledOnce();
    expect(changes.mock.calls[0][0].detail.extent).toEqual(EXTENT);
    await vi.waitFor(
      () => {
        const [lon, lat] = el.center;
        expect(lon).toBeGreaterThan(EXTENT[0]);
        expect(lon).toBeLessThan(EXTENT[2]);
        expect(lat).toBeGreaterThan(EXTENT[1]);
        expect(lat).toBeLessThan(EXTENT[3]);
      },
      { timeout: 3000 },
    );
  });

  it('does not fit the view when the focusextent event is canceled', async () => {
    const el = await fixture(
      `<yio-map center="[0, 0]" zoom="2" focusExtent="${JSON.stringify(EXTENT)}"></yio-map>`,
    );
    el.addEventListener('focusextent', event => event.preventDefault());
    await settled();
    const changes = vi.fn();
    el.addEventListener('change', changes);

    focusButton(el).click();

    await new Promise(resolve => setTimeout(resolve, 800));
    expect(changes).not.toHaveBeenCalled();
    expect(el.center).toEqual([0, 0]);
  });

  it('uses the new extent when focusExtent changes', async () => {
    const el = await fixture(
      `<yio-map center="[0, 0]" zoom="2" focusExtent="[0, 0, 1, 1]"></yio-map>`,
    );

    await settled();

    el.focusExtent = EXTENT;
    focusButton(el).click();

    await vi.waitFor(() => expect(el.center[0]).toBeGreaterThan(EXTENT[0]), {
      timeout: 3000,
    });
  });

  it('is removed when focusExtent is cleared', async () => {
    const el = await fixture(
      `<yio-map focusExtent="${JSON.stringify(EXTENT)}"></yio-map>`,
    );

    el.removeAttribute('focusExtent');

    await vi.waitFor(() => expect(focusButton(el)).toBeNull());
    expect(zoomButtons(el)).toEqual(['ol-zoom-in', 'ol-zoom-out']);
  });

  it('ignores an invalid extent', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = await fixture('<yio-map focusExtent="[1, 2, 3]"></yio-map>');

    expect(focusButton(el)).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/focusExtent/));
  });
});

describe('YioMap control tips', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('are translated', async () => {
    const el = await fixture(
      `<yio-map lang="de" focusExtent="${JSON.stringify(EXTENT)}"></yio-map>`,
    );

    expect(tip(el, '.ol-zoom-in')).toBe('Vergrößern');
    expect(tip(el, '.ol-zoom-out')).toBe('Verkleinern');
    expect(focusButton(el).title).toBe('Fokus');
  });

  it('follow a change of lang', async () => {
    const el = await fixture(
      `<yio-map lang="de" focusExtent="${JSON.stringify(EXTENT)}"></yio-map>`,
    );

    el.lang = 'en';

    expect(tip(el, '.ol-zoom-in')).toBe('Zoom in');
    expect(tip(el, '.ol-zoom-out')).toBe('Zoom out');
    expect(focusButton(el).title).toBe('Focus');
  });
});
