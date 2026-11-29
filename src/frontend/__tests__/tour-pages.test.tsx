// @vitest-environment jsdom
// The walkthrough against the real pages: every step's part is on its page, so a change to a page
// can't leave the tour pointing at nothing, and both top bars' Tour buttons start it.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/discover' }));

import DiscoverHome from '@/app/discover/page';
import DiscoverShell from '@/discover/components/DiscoverShell';
import { renderPage } from '@/discover/__tests__/render';
import { TOUR_EVENT, TOUR_STEPS } from '../tour';
import { click, render, settle } from './app-harness';

const stepsOn = (path: string) => TOUR_STEPS.filter((s) => s.path === path);
const APP_PAGES = [...new Set(TOUR_STEPS.flatMap((s) => (s.path && s.path !== '/discover' ? [s.path] : [])))];

describe('every step’s part is on its page', () => {
  it.each(APP_PAGES)('%s', async (path) => {
    await render(path);
    await settle(20);
    for (const step of stepsOn(path)) expect(document.querySelector(step.target!), step.title).not.toBeNull();
  });

  it('/discover', async () => {
    document.body.innerHTML = await renderPage(
      <DiscoverShell>
        <DiscoverHome />
      </DiscoverShell>,
    );
    for (const step of stepsOn('/discover')) {
      expect(document.querySelector(step.target!), step.title).not.toBeNull();
      if (step.fallback) expect(document.querySelector(step.fallback), step.title).not.toBeNull();
    }
  });
});

describe('the Tour buttons', () => {
  const listen = () => {
    const heard = vi.fn();
    window.addEventListener(TOUR_EVENT, heard);
    return { heard, stop: () => window.removeEventListener(TOUR_EVENT, heard) };
  };

  it('start the tour from the app’s top bar', async () => {
    const { heard, stop } = listen();
    await render('/compare/artists');
    await click(document.querySelector('.tour-button')!);
    stop();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.tour-button')!.getAttribute('aria-label')).toBe('Take the tour');
  });

  it('start it from Discover’s top bar with the same event', async () => {
    const { heard, stop } = listen();
    const host = document.createElement('div');
    document.body.append(host);
    const shell = createRoot(host);
    await act(async () => shell.render(<DiscoverShell>page</DiscoverShell>));
    await act(async () => host.querySelector<HTMLButtonElement>('.tour-button')!.click());
    await act(async () => shell.unmount());
    stop();
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
