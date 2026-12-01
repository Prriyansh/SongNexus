// @vitest-environment jsdom
// The walkthrough's steps and helpers: which page a step is on, where its bubble goes, what is kept.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isHome,
  isOn,
  markTourSeen,
  placeBubble,
  savedStep,
  saveStep,
  sideOf,
  spotlightOf,
  startTourOnce,
  TOUR_EVENT,
  TOUR_SEEN_KEY,
  TOUR_STEP_KEY,
  TOUR_STEPS,
  tourRunning,
  tourSeen,
} from '../tour';

afterEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('the steps', () => {
  it('fit in about two minutes, each saying something short, and end on the Tour button', () => {
    expect(TOUR_STEPS.length).toBeGreaterThanOrEqual(12);
    expect(TOUR_STEPS.length).toBeLessThanOrEqual(20);
    const words = TOUR_STEPS.reduce((n, s) => n + s.body.split(/\s+/).length, 0);
    // About 200 words a minute, read in passing.
    expect(words).toBeLessThan(420);
    for (const step of TOUR_STEPS) expect(step.body.split(/\s+/).length).toBeLessThanOrEqual(40);
    expect(TOUR_STEPS[0].path).toBeUndefined();
    expect(TOUR_STEPS.at(-1)!.target).toBe('.tour-button');
  });

  it('cover every part of the app, in the sidebar’s order', () => {
    const titles = TOUR_STEPS.map((s) => s.title).join(' | ');
    for (const part of ['About Me', 'Compare', 'Connection Web', 'Friends', 'Discover', 'Six Degrees', 'Ask', 'Games', 'Library', 'Around You', 'You'])
      expect(titles).toContain(part);
    const pages = [...new Set(TOUR_STEPS.flatMap((s) => (s.path ? [s.path] : [])))];
    expect(pages).toEqual(['/about', '/compare/artists', '/connections', '/friends', '/discover']);
  });
});

describe('pages', () => {
  it('knows the home pages, which side of the app a page is on, and whether a step is on it', () => {
    expect(['/', '/about', '/about/', '/discover'].every(isHome)).toBe(true);
    expect(['/compare/artists', '/discover/games'].some(isHome)).toBe(false);
    expect([sideOf('/discover'), sideOf('/discover/ask'), sideOf('/discovery'), sideOf('/friends')]).toEqual(['discover', 'discover', 'app', 'app']);
    expect(isOn({ title: '', body: '' }, '/anything')).toBe(true);
    expect(isOn({ path: '/about', title: '', body: '' }, '/')).toBe(true);
    expect(isOn({ path: '/about', title: '', body: '' }, '/about/')).toBe(true);
    expect(isOn({ path: '/discover', title: '', body: '' }, '/')).toBe(false);
  });
});

describe('what is kept', () => {
  it('keeps the step for this tab, checked when read, and whether the tour has opened before', () => {
    expect([savedStep(), tourRunning()]).toEqual([null, false]);
    saveStep(3);
    expect([savedStep(), tourRunning()]).toEqual([3, true]);
    for (const bad of ['-1', 'x', '2.5', String(TOUR_STEPS.length)]) {
      sessionStorage.setItem(TOUR_STEP_KEY, bad);
      expect(savedStep()).toBeNull();
    }
    saveStep(null);
    expect(sessionStorage.getItem(TOUR_STEP_KEY)).toBeNull();
    expect(tourSeen()).toBe(false);
    markTourSeen();
    expect([tourSeen(), localStorage.getItem(TOUR_SEEN_KEY)]).toEqual([true, '1']);
  });

  it('acts as if it has opened before, and isn’t running, when storage is refused', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect([tourSeen(), savedStep()]).toEqual([true, null]);
    expect(() => {
      saveStep(1);
      markTourSeen();
    }).not.toThrow();
  });

  it('opens by itself after setup only the first time', () => {
    const heard = vi.fn();
    window.addEventListener(TOUR_EVENT, heard);
    startTourOnce();
    markTourSeen();
    startTourOnce();
    window.removeEventListener(TOUR_EVENT, heard);
    expect(heard).toHaveBeenCalledTimes(1);
  });
});

describe('placing the bubble', () => {
  const size = { width: 300, height: 150 };
  const viewport = { width: 1200, height: 800 };
  const box = (top: number, left: number, width = 100, height = 40) => ({ top, left, width, height });

  it('goes below what it explains if it fits, then above, right, left, or inside its lower edge', () => {
    expect(placeBubble(box(100, 500), size, viewport)).toEqual({ top: 154, left: 400, side: 'below' });
    expect(placeBubble(box(700, 500), size, viewport)).toEqual({ top: 536, left: 400, side: 'above' });
    expect(placeBubble(box(100, 100, 200, 650), size, viewport)).toMatchObject({ left: 314, side: 'right' });
    expect(placeBubble(box(100, 800, 300, 650), size, viewport)).toMatchObject({ left: 486, side: 'left' });
    // A map filling the screen: the bubble sits inside it, at the bottom.
    expect(placeBubble(box(0, 0, 1200, 800), size, viewport)).toEqual({ top: 634, left: 450, side: 'inside' });
  });

  it('stays on screen, and sits in the middle without a target', () => {
    expect(placeBubble(box(100, 0, 20), size, viewport).left).toBe(16);
    expect(placeBubble(box(100, 1180, 20), size, viewport).left).toBe(884);
    expect(placeBubble(null, size, viewport)).toEqual({ top: 325, left: 450, side: 'center' });
    // A phone narrower than the bubble: it starts at the margin.
    expect(placeBubble(null, size, { width: 280, height: 500 }).left).toBe(16);
  });

  it('lights up the target with room around it, within the screen, and nothing that is off it', () => {
    expect(spotlightOf(box(100, 100), viewport)).toEqual({ top: 92, left: 92, width: 116, height: 56 });
    expect(spotlightOf(box(-20, -20), viewport)).toEqual({ top: 0, left: 0, width: 88, height: 28 });
    // The sidebar off the screen on a phone, something hidden, something scrolled away.
    expect(spotlightOf(box(100, -260, 230), viewport)).toBeNull();
    expect(spotlightOf(box(100, 100, 0, 0), viewport)).toBeNull();
    expect(spotlightOf(box(900, 100), viewport)).toBeNull();
  });
});
