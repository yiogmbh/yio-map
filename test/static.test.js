import { it, describe, expect, afterEach, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import UserPinInteraction from '../src/controls/UserPinInteraction.js';
import '../src/index.js';

/** @typedef {import('../src/YioMap.js').YioMap} YioMap */

const EXTENT = '[14.4, 47.4, 17.1, 49.0]';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * @param {string} attributes
 * @param {(map: string) => string} [wrap]
 * @returns {Promise<YioMap>} the map, after its initial view animation
 */
async function fixture(attributes, wrap = map => map) {
  document.body.innerHTML = wrap(
    `<yio-map center="[16, 48]" zoom="10" ${attributes}></yio-map>`,
  );
  const el = /** @type {YioMap} */ (document.body.querySelector('yio-map'));
  await vi.waitFor(() =>
    expect(el.shadowRoot?.querySelector('.ol-viewport')).toBeTruthy(),
  );
  await wait(700);
  return el;
}

/**
 * @param {YioMap} el
 * @param {string} selector
 * @returns {HTMLElement}
 */
const query = (el, selector) => el.shadowRoot.querySelector(selector);

/**
 * @param {YioMap} el
 * @returns {string[]} the visible controls
 */
function visibleControls(el) {
  return [
    '.ol-zoom',
    '.ol-zoom-in',
    '.ol-zoom-out',
    '.ol-zoom-focus',
    '.layer-control',
    '.ol-address-search',
    '.ol-attribution',
  ].filter(selector => query(el, selector)?.checkVisibility());
}

/**
 * Real mouse click in the middle of the map.
 * @param {YioMap} el
 */
const clickMap = el => userEvent.click(page.elementLocator(el));

/**
 * @param {YioMap} el
 * @param {string} selector
 */
const clickButton = (el, selector) =>
  userEvent.click(page.elementLocator(query(el, selector)));

/**
 * Mouse wheel over the map.
 * @param {YioMap} el
 */
function wheel(el) {
  query(el, '.ol-viewport').dispatchEvent(
    new WheelEvent('wheel', {
      deltaY: -300,
      bubbles: true,
      cancelable: true,
      composed: true,
    }),
  );
}

describe('YioMap static', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    history.replaceState(null, '', location.pathname + location.search);
    vi.restoreAllMocks();
  });

  it('shows only the attribution by default', async () => {
    const el = await fixture(`static enableSearch focusExtent="${EXTENT}"`);
    expect(visibleControls(el)).toEqual(['.ol-attribution']);
  });

  it.each([
    ['zoom', ['.ol-zoom', '.ol-zoom-in', '.ol-zoom-out']],
    ['focus', ['.ol-zoom', '.ol-zoom-focus']],
    [
      'zoom focus',
      ['.ol-zoom', '.ol-zoom-in', '.ol-zoom-out', '.ol-zoom-focus'],
    ],
  ])('shows the controls "%s"', async (controls, expected) => {
    const el = await fixture(
      `static controls="${controls}" focusExtent="${EXTENT}"`,
    );
    expect(visibleControls(el)).toEqual([...expected, '.ol-attribution']);
  });

  it('shows no empty zoom control for focus without focusExtent', async () => {
    const el = await fixture('static controls="focus"');
    expect(visibleControls(el)).toEqual(['.ol-attribution']);
    el.focusExtent = JSON.parse(EXTENT);
    expect(visibleControls(el)).toContain('.ol-zoom-focus');
  });

  it('ignores controls without static', async () => {
    const el = await fixture('controls="zoom"');
    expect(visibleControls(el)).toContain('.layer-control');
  });

  it('ignores an unknown control with a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = await fixture('static');
    el.controls = 'zoom layers';
    expect(el.controls).toEqual(['zoom']);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("'layers'"));
    el.controls = null;
    expect(el.controls).toEqual([]);
  });

  it('follows an enclosing link and calls click handlers on a click', async () => {
    const el = await fixture(
      'static',
      map => `<a href="#followed" style="display: block">${map}</a>`,
    );
    const onClick = vi.fn();
    el.addEventListener('click', onClick);
    await clickMap(el);
    expect(onClick).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(location.hash).toBe('#followed'));
  });

  it('zooms and focuses without following the link or calling click handlers', async () => {
    const el = await fixture(
      `static controls="zoom focus" focusExtent="${EXTENT}"`,
      map => `<a href="#followed" style="display: block">${map}</a>`,
    );
    const onClick = vi.fn();
    el.addEventListener('click', onClick);
    await clickButton(el, '.ol-zoom-in');
    await vi.waitFor(() => expect(el.zoom).toBeCloseTo(11));
    await clickButton(el, '.ol-zoom-focus');
    await vi.waitFor(() => expect(el.zoom).toBeLessThan(9));
    expect(onClick).not.toHaveBeenCalled();
    expect(location.hash).toBe('');
  });

  it('ignores the mouse wheel, until static is switched off', async () => {
    const el = await fixture('static');
    wheel(el);
    await wait(600);
    expect(el.zoom).toBe(10);

    el.static = false;
    wheel(el);
    await vi.waitFor(() => expect(el.zoom).toBeGreaterThan(10));
  });

  it('can be switched at runtime and keeps the pin', async () => {
    const el = await fixture('enablePinning');
    const onPin = vi.fn();
    el.addEventListener('pin', onPin);
    await clickMap(el);
    await vi.waitFor(() => expect(onPin).toHaveBeenCalledTimes(1));

    // deactivating the interaction would clear the pin
    const setActive = vi.spyOn(UserPinInteraction.prototype, 'setActive');
    const map = query(el, '.map');
    el.setAttribute('static', '');
    expect(map.classList.contains('static')).toBe(true);
    expect(visibleControls(el)).toEqual(['.ol-attribution']);
    expect(el.enablePinning).toBe(true);
    await clickMap(el);
    await wait(400);
    expect(onPin).toHaveBeenCalledTimes(1);

    el.removeAttribute('static');
    expect(visibleControls(el)).toContain('.layer-control');
    expect(setActive).not.toHaveBeenCalled();
    await clickMap(el);
    await vi.waitFor(() => expect(onPin).toHaveBeenCalledTimes(2));
  });

  it('keeps the base map and applies a new one', async () => {
    const el = await fixture('static basemap="orthofoto"');
    const selected = () =>
      query(el, '.image-box.selected img').getAttribute('alt');
    expect(selected()).toBe('orthofoto');
    el.basemap = 'kataster';
    expect(selected()).toBe('kataster');
  });
});
