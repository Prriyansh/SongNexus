'use client';

// The walkthrough: the page goes dark except for the part a step is about, with a bubble beside it
// saying what it does. It moves between pages itself (the app's own without a reload, Discover's
// with one, carrying on where it was), and opens by itself once, on a first visit to a home page.
// Rendered once, in the root layout, next to the app rather than inside it, so it can make the app
// inert while it runs.
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { readStoredProfile } from '../profile';
import { needsSetup, readSetup } from '../setup';
import {
  isHome,
  isOn,
  markTourSeen,
  placeBubble,
  savedStep,
  saveStep,
  sideOf,
  spotlightOf,
  tourSeen,
  TOUR_EVENT,
  TOUR_STEPS,
  type Box,
  type Placement,
} from '../tour';

/** How long a step waits for what it lights up (a page still loading) before showing without it. */
export const TARGET_WAIT_MS = 5000;
const POLL_MS = 100;
/** A first visit's tour waits this long, so the page is there before the tour covers it. */
export const FIRST_VISIT_DELAY_MS = 800;

/** Where the step's part is lit and its bubble goes; `elsewhere` when the way to it is lit instead. */
type Layout = { spot: Box | null; place: Placement; elsewhere: boolean };
const sameBox = (a: Box | null, b: Box | null) =>
  a === b || (!!a && !!b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height);
const sameLayout = (a: Layout, b: Layout) =>
  sameBox(a.spot, b.spot) &&
  a.place.top === b.place.top &&
  a.place.left === b.place.left &&
  a.place.side === b.place.side &&
  a.elsewhere === b.elsewhere;

/** Goes to a step's page: the app's pages without a reload (it follows the address), anything else with one. */
function goTo(path: string): 'here' | 'leaving' {
  if (sideOf(window.location.pathname) === 'app' && sideOf(path) === 'app') {
    window.history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
    return 'here';
  }
  window.location.assign(path);
  return 'leaving';
}

export default function Tour() {
  const [step, setStep] = useState<number | null>(null);
  const [layout, setLayout] = useState<Layout | null>(null);
  const target = useRef<Element | null>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(null);

  // Carries on in this tab after a page load; otherwise opens once on a first visit to a home page
  // (after first-visit setup, which starts it itself). A Tour button starts it any time.
  useEffect(() => {
    const start = () => {
      markTourSeen();
      opener.current = document.activeElement;
      setStep(0);
    };
    const resume = savedStep();
    const path = window.location.pathname;
    const first = resume === null && !tourSeen() && isHome(path) && !(sideOf(path) === 'app' && needsSetup(readStoredProfile(), readSetup()));
    const timer = resume !== null ? window.setTimeout(() => setStep(resume), 0) : first ? window.setTimeout(start, FIRST_VISIT_DELAY_MS) : undefined;
    window.addEventListener(TOUR_EVENT, start);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(TOUR_EVENT, start);
    };
  }, []);

  // Each step: go to its page, wait for what it lights up, bring that into view, then follow it as
  // the page moves (scrolling, resizing, content arriving).
  useEffect(() => {
    if (step === null) return;
    saveStep(step);
    const { path, target: selector, fallback } = TOUR_STEPS[step];
    // A step without a page is on every page, so one that isn't here has a page to go to.
    if (!isOn(TOUR_STEPS[step], window.location.pathname) && goTo(path!) === 'leaving') return;
    target.current = null;
    const find = () => (selector ? document.querySelector(selector) : null);
    const measure = () => {
      if (!target.current?.isConnected) target.current = find();
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const lit = (el: Element | null | undefined) => (el ? spotlightOf(el.getBoundingClientRect(), viewport) : null);
      // Off the screen (the sidebar on a phone): the way to it, if the step has one.
      const shown = lit(target.current);
      const instead = !shown && fallback ? lit(document.querySelector(fallback)) : null;
      const spot = shown ?? instead;
      // Only measured while the bubble is showing: the timers stop when the tour closes.
      const size = { width: bubble.current!.offsetWidth, height: bubble.current!.offsetHeight };
      const next = { spot, place: placeBubble(spot, size, viewport), elsewhere: instead !== null };
      setLayout((current) => (current && sameLayout(current, next) ? current : next));
    };
    let waited = 0;
    let follow: number | undefined;
    const settle = () => {
      const found = find();
      if (selector && !found && waited < TARGET_WAIT_MS) {
        waited += POLL_MS;
        follow = window.setTimeout(settle, POLL_MS);
        return;
      }
      target.current = found;
      // Scrolled to only if it isn't all on the screen already (a sticky bar always is).
      const box = found?.getBoundingClientRect();
      const onScreen = !box || (box.top >= 0 && box.left >= 0 && box.bottom <= window.innerHeight && box.right <= window.innerWidth);
      // At once, so it's lit where it lands rather than where it was mid-scroll.
      // The sidebar's links scroll inside it, so one can be on the screen yet scrolled out of sight.
      const inSidebar = !!found?.closest('.sidebar-navigation');
      if (!onScreen || inSidebar) found!.scrollIntoView({ block: inSidebar ? 'nearest' : 'center', inline: 'nearest', behavior: 'instant' });
      measure();
      follow = window.setInterval(measure, 250);
    };
    const first = window.setTimeout(settle, 0);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(follow);
      window.clearInterval(follow);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step]);

  // Focus goes to each step's main button once its bubble shows: a hidden one can't take it.
  const focused = useRef<number | null>(null);
  useEffect(() => {
    if (step === null || layout === null || focused.current === step) return;
    focused.current = step;
    primary.current!.focus();
  });

  const open = step !== null;
  const close = () => {
    saveStep(null);
    setStep(null);
    setLayout(null);
    focused.current = null;
  };
  const next = () => (step! + 1 < TOUR_STEPS.length ? setStep(step! + 1) : close());
  const back = () => step! > 0 && setStep(step! - 1);

  // While it runs, the app behind can't be reached, and the keys move through it. Closing hands
  // focus back to whatever started it.
  useEffect(() => {
    if (!open) return;
    const root = document.getElementById('root');
    root?.setAttribute('inert', '');
    return () => {
      root?.removeAttribute('inert');
      const returnTo = opener.current;
      opener.current = null;
      if (returnTo instanceof HTMLElement && returnTo.isConnected) returnTo.focus();
    };
  }, [open]);

  useEffect(() => {
    if (step === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      else if (event.key === 'ArrowRight') next();
      else if (event.key === 'ArrowLeft') back();
      else return;
      event.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  if (step === null) return null;
  const { title, body } = TOUR_STEPS[step];
  const last = step === TOUR_STEPS.length - 1;
  const spot = layout?.spot ?? null;
  return (
    <div className="tour">
      <div className={`tour-blocker ${spot ? '' : 'dim'}`} aria-hidden="true" />
      {spot && (
        // The lit-up part: clicking it moves on, as Next does.
        <div className="tour-spot" style={spot} aria-hidden="true" onClick={next} />
      )}
      <div
        key={step}
        ref={bubble}
        className="tour-bubble"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        data-side={layout?.place.side ?? 'center'}
        style={layout ? { top: layout.place.top, left: layout.place.left } : { visibility: 'hidden' }}
      >
        <button type="button" className="tour-close" onClick={close} aria-label="Close the tour">
          <X size={18} aria-hidden="true" />
        </button>
        <p className="tour-count">
          {step + 1} of {TOUR_STEPS.length}
        </p>
        <h2 id="tour-title">{title}</h2>
        <p id="tour-body">{body}</p>
        {layout?.elsewhere && <p className="tour-where">Open the menu to find it.</p>}
        <div className="tour-progress" aria-hidden="true">
          <span style={{ width: `${((step + 1) / TOUR_STEPS.length) * 100}%` }} />
        </div>
        <div className="tour-actions">
          {step > 0 ? (
            <button type="button" className="tour-secondary" onClick={back}>
              Back
            </button>
          ) : (
            <button type="button" className="tour-secondary" onClick={close}>
              Not now
            </button>
          )}
          <button type="button" ref={primary} className="tour-primary" onClick={next}>
            {last ? 'Finish' : step === 0 ? 'Start the tour' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
}
