// @vitest-environment jsdom
// The walkthrough in a page: opening by itself once, the Tour button, lighting up each step's part
// and following it, moving between pages, the keys, and every way of closing.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Tour, { FIRST_VISIT_DELAY_MS, TARGET_WAIT_MS } from '../components/Tour';
import { TOUR_EVENT, TOUR_SEEN_KEY, TOUR_STEP_KEY, TOUR_STEPS } from '../tour';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
const app = () => document.getElementById('root');
const dialog = () => document.querySelector<HTMLElement>('.tour-bubble');
const spot = () => document.querySelector<HTMLElement>('.tour-spot');
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('.tour button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name)!;
const wait = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const press = (key: string) => act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
const click = (el: Element) => act(async () => void (el as HTMLElement).click());
const stepAt = (title: string) => TOUR_STEPS.findIndex((s) => s.title === title);
const shown = () => dialog()?.querySelector('h2')?.textContent;

/** A stand-in page with every part Discover's steps light up, at made-up places on the screen. */
function discoverPage() {
  app()!.innerHTML = `
    <aside class="sidebar"><div class="sidebar-navigation">${['Library', 'You'].map((n) => `<a aria-label="${n}" href="#">${n}</a>`).join('')}</div></aside>
    <div class="dx-hero"><form class="dx-search"><input aria-label="Search"></form></div>
    <a class="dx-today" href="#">Today</a>
    <div class="dx-cards">
      <a class="dx-card" href="/discover/six-degrees">Six Degrees</a>
      <a class="dx-card" href="/discover/ask">Ask</a>
      <a class="dx-card" href="/discover/games">Games</a>
      <a class="dx-card" href="/discover/around">Around You</a>
    </div>
    <button class="tour-button">Tour</button>`;
  for (const [i, el] of [...app()!.querySelectorAll('a, form, button')].entries()) at(el, { top: 40 + i * 50, left: 300, width: 200, height: 40 });
}

function at(el: Element, box: { top: number; left: number; width: number; height: number }) {
  el.getBoundingClientRect = () => ({ ...box, right: box.left + box.width, bottom: box.top + box.height, x: box.left, y: box.top, toJSON: () => box }) as DOMRect;
}

async function open(path: string, step?: number) {
  window.history.replaceState(null, '', path);
  if (step !== undefined) sessionStorage.setItem(TOUR_STEP_KEY, String(step));
  root = createRoot(document.getElementById('tour')!);
  await act(async () => root!.render(<Tour />));
  await wait();
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div id="root"></div><div id="tour"></div>';
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('opening', () => {
  it('opens by itself once, on a first visit to a home page, darkening the page', async () => {
    await open('/discover');
    expect(dialog()).toBeNull();
    await wait(FIRST_VISIT_DELAY_MS);
    await wait();
    expect(shown()).toBe('Welcome to Song Nexus');
    expect(dialog()!.getAttribute('role')).toBe('dialog');
    expect(dialog()!.textContent).toContain(`1 of ${TOUR_STEPS.length}`);
    expect(button('Start the tour')).toBe(document.activeElement);
    expect(document.querySelector('.tour-blocker')!.classList.contains('dim')).toBe(true);
    expect(dialog()!.dataset.side).toBe('center');
    expect(app()!.hasAttribute('inert')).toBe(true);
    expect(localStorage.getItem(TOUR_SEEN_KEY)).toBe('1');
    await act(async () => root!.unmount());
    root = null;
    expect(app()!.hasAttribute('inert')).toBe(false);
    sessionStorage.clear();
    await open('/discover');
    await wait(FIRST_VISIT_DELAY_MS);
    expect(dialog()).toBeNull();
  });

  it('waits for first-visit setup in the app, stays shut on other pages, and opens from a Tour button', async () => {
    await open('/');
    await wait(FIRST_VISIT_DELAY_MS);
    expect(dialog()).toBeNull(); // setup comes first, and starts the tour itself
    await act(async () => root!.unmount());
    await open('/discover/games');
    await wait(FIRST_VISIT_DELAY_MS);
    expect(dialog()).toBeNull();
    await act(async () => void window.dispatchEvent(new Event(TOUR_EVENT)));
    await wait();
    expect(shown()).toBe('Welcome to Song Nexus');
  });

  it('opens by itself in the app once setup is done', async () => {
    localStorage.setItem('song-nexus-setup', JSON.stringify({ done: true, name: '', discover: '' }));
    await open('/about');
    await wait(FIRST_VISIT_DELAY_MS);
    expect(shown()).toBe('Welcome to Song Nexus');
  });

  it('carries on where it was after a page load', async () => {
    discoverPage();
    await open('/discover', stepAt('Games'));
    await wait();
    expect(shown()).toBe('Games');
  });
});

describe('a step', () => {
  it('lights up its part and puts the bubble beside it, scrolling only to what is off the screen', async () => {
    discoverPage();
    const today = app()!.querySelector('.dx-today')!;
    at(today, { top: 2000, left: 300, width: 200, height: 40 });
    await open('/discover', stepAt('Discover'));
    await wait();
    const search = app()!.querySelector('.dx-search')!;
    const searchBox = search.getBoundingClientRect();
    expect(search.scrollIntoView).not.toHaveBeenCalled();
    expect(spot()!.style.top).toBe(`${searchBox.top - 8}px`);
    expect(spot()!.style.width).toBe('216px');
    expect(document.querySelector('.tour-blocker')!.classList.contains('dim')).toBe(false);
    expect(dialog()!.dataset.side).toBe('below');
    expect(dialog()!.style.top).toBe(`${searchBox.bottom + 8 + 14}px`);
    // Measured again a moment later, nothing has moved, so nothing is redrawn.
    const before = spot();
    await wait(250);
    expect(spot()).toBe(before);
    expect(spot()!.style.top).toBe(`${searchBox.top - 8}px`);
    await press('ArrowRight');
    await wait();
    // At once, so it is lit where it lands.
    expect(today.scrollIntoView).toHaveBeenCalledWith({ block: 'center', inline: 'nearest', behavior: 'instant' });
  });

  it('always brings a sidebar link into view, as it can be on the screen yet scrolled out of sight', async () => {
    discoverPage();
    await open('/discover', stepAt('You'));
    await wait();
    const you = app()!.querySelector('[aria-label="You"]')!;
    expect(you.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  });

  it('lights the menu instead on a phone, where the sidebar is tucked away, and says so', async () => {
    discoverPage();
    at(app()!.querySelector('[aria-label="Library"]')!, { top: 100, left: -260, width: 230, height: 40 });
    const menu = document.createElement('button');
    menu.className = 'mobile-menu';
    at(menu, { top: 20, left: 16, width: 40, height: 40 });
    app()!.append(menu);
    await open('/discover', stepAt('Library'));
    await wait();
    expect(spot()!.style.left).toBe('8px');
    expect(dialog()!.querySelector('.tour-where')!.textContent).toBe('Open the menu to find it.');
    // A step without that way round says nothing of the menu.
    await press('ArrowLeft');
    await wait();
    expect(shown()).toBe('Games');
    expect(dialog()!.querySelector('.tour-where')).toBeNull();
  });

  it('moves with Next, Back, the arrow keys and a click on the lit part, and ignores other keys', async () => {
    discoverPage();
    const first = stepAt('Discover');
    await open('/discover', first);
    await click(button('Next'));
    await wait();
    expect(shown()).toBe(TOUR_STEPS[first + 1].title);
    expect(sessionStorage.getItem(TOUR_STEP_KEY)).toBe(String(first + 1));
    await click(button('Back'));
    await wait();
    expect(shown()).toBe(TOUR_STEPS[first].title);
    await press('ArrowRight');
    await wait();
    expect(shown()).toBe(TOUR_STEPS[first + 1].title);
    await press('ArrowLeft');
    await wait();
    expect(shown()).toBe(TOUR_STEPS[first].title);
    await click(spot()!);
    await wait();
    expect(shown()).toBe(TOUR_STEPS[first + 1].title);
    await press('Enter');
    expect(shown()).toBe(TOUR_STEPS[first + 1].title);
  });

  it('can’t go back from the first step', async () => {
    await open('/discover', 0);
    await press('ArrowLeft');
    expect(shown()).toBe('Welcome to Song Nexus');
  });

  it('shows in the middle when its part doesn’t come, or is off the screen', async () => {
    await open('/discover', stepAt('Today’s story'));
    expect(dialog()!.style.visibility).toBe('hidden');
    await wait(TARGET_WAIT_MS);
    expect(dialog()!.dataset.side).toBe('center');
    expect(spot()).toBeNull();
    discoverPage();
    at(app()!.querySelector('.dx-card[href="/discover/ask"]')!, { top: 2000, left: 300, width: 230, height: 40 });
    await press('ArrowRight');
    await press('ArrowRight');
    await wait();
    expect(shown()).toBe('Ask');
    expect([spot(), dialog()!.dataset.side]).toEqual([null, 'center']);
  });

  it('follows its part as the page moves, and finds it again when the page draws it anew', async () => {
    discoverPage();
    await open('/discover', stepAt('Today’s story'));
    await wait();
    const today = app()!.querySelector('.dx-today')!;
    at(today, { top: 400, left: 100, width: 200, height: 40 });
    await act(async () => void window.dispatchEvent(new Event('scroll')));
    expect(spot()!.style.top).toBe('392px');
    at(today, { top: 300, left: 100, width: 200, height: 40 });
    await act(async () => void window.dispatchEvent(new Event('resize')));
    expect(spot()!.style.top).toBe('292px');
    today.remove();
    const drawn = document.createElement('a');
    drawn.className = 'dx-today';
    at(drawn, { top: 500, left: 100, width: 200, height: 40 });
    app()!.append(drawn);
    await wait(250);
    expect(spot()!.style.top).toBe('492px');
  });

});

describe('moving between pages', () => {
  it('goes to the app’s pages without a reload, and to Discover with one, carrying on there', async () => {
    const heard = vi.fn();
    window.addEventListener('popstate', heard);
    const compare = stepAt('Compare');
    await open('/about', compare - 1);
    await press('ArrowRight');
    await wait();
    expect(window.location.pathname).toBe('/compare/artists');
    expect(heard).toHaveBeenCalledTimes(1);
    window.removeEventListener('popstate', heard);
    // Discover is another set of pages: the tour saves where it is and loads it, carrying on there.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const discover = stepAt('Discover');
    await act(async () => root!.unmount());
    await open('/friends', discover - 1);
    await press('ArrowRight');
    await wait();
    expect(sessionStorage.getItem(TOUR_STEP_KEY)).toBe(String(discover));
    // jsdom can't load pages (a browser would now be on /discover), so nothing here is lit.
    expect([window.location.pathname, spot()]).toEqual(['/friends', null]);
  });
});

describe('closing', () => {
  it.each([
    ['✕', () => click(button('Close the tour'))],
    ['Esc', () => press('Escape')],
    ['Not now', () => click(button('Not now'))],
  ])('closes with %s, handing back the app and focus', async (_how, close) => {
    const tourButton = document.createElement('button');
    app()!.append(tourButton);
    tourButton.focus();
    await open('/discover/games');
    await act(async () => void window.dispatchEvent(new Event(TOUR_EVENT)));
    await wait();
    expect(app()!.hasAttribute('inert')).toBe(true);
    await close();
    expect(dialog()).toBeNull();
    expect(app()!.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(tourButton);
    expect(sessionStorage.getItem(TOUR_STEP_KEY)).toBeNull();
  });

  it('finishes on the last step', async () => {
    discoverPage();
    await open('/discover', TOUR_STEPS.length - 1);
    await wait();
    expect(shown()).toBe('That’s the tour');
    await click(button('Finish'));
    expect([dialog(), sessionStorage.getItem(TOUR_STEP_KEY)]).toEqual([null, null]);
  });

  it('leaves focus alone when what started it has gone', async () => {
    const gone = document.createElement('button');
    app()!.append(gone);
    gone.focus();
    await open('/discover/games');
    await act(async () => void window.dispatchEvent(new Event(TOUR_EVENT)));
    await wait();
    gone.remove();
    await press('Escape');
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it('runs on a page without the app around it', async () => {
    document.getElementById('root')!.remove();
    await open('/discover/games', 0);
    expect(shown()).toBe('Welcome to Song Nexus');
    await press('Escape');
    expect(dialog()).toBeNull();
  });
});
