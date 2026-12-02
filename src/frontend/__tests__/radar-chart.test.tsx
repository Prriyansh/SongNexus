// @vitest-environment jsdom
// New change: the song comparison's spider graphs, drawn on their own and inside the analysis: the
// sound profile (instead of bars) and the lyric emotions, which only appear when there are any.
import { act } from 'react';
import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SoundComparison, SoundResult } from '@/lib/sound';
import { RadarChart } from '../components/RadarChart';
import { SongAnalysis } from '../components/SongAnalysis';
import { opheliaDetails, soundOk, vampireDetails } from './fixtures';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let host: HTMLElement;
afterEach(async () => { await act(async () => root?.unmount()); root = null; host?.remove(); });

async function show(element: ReactElement) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(element));
  return host;
}

const ok = soundOk as Extract<SoundResult, { status: 'ok' }>;
const analysis = (c: SoundComparison) =>
  <SongAnalysis sound={{ data: { ...ok, comparison: c }, loading: false, retry: vi.fn() }} songs={[vampireDetails, opheliaDetails]} onPickSimilar={vi.fn()} />;
const points = (el: Element | null) => el!.getAttribute('points')!.split(' ');

describe('the spider graph', () => {
  const axes = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'].map((label, i) => ({ label, a: i / 6, b: 1.5 }));

  it('draws rings, spokes, both songs and a label per axis, described for screen readers', async () => {
    await show(<RadarChart axes={axes} label="Test chart" />);
    const svg = host.querySelector('svg.radar-chart')!;
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe('Test chart');
    expect(svg.querySelector('title')!.textContent).toBe('Test chart');
    expect(svg.querySelectorAll('.radar-ring')).toHaveLength(4);
    expect(svg.querySelectorAll('.radar-spoke')).toHaveLength(7);
    expect(svg.querySelector('.radar-area-a')).not.toBeNull();
    expect([...svg.querySelectorAll('.radar-label')].map(t => t.textContent)).toEqual(axes.map(a => a.label));
  });

  it('places labels around the centre and keeps values between the centre and the edge', async () => {
    await show(<RadarChart axes={axes} label="Test chart" />);
    const anchors = [...host.querySelectorAll('.radar-label')].map(t => t.getAttribute('text-anchor'));
    expect(anchors[0]).toBe('middle');                 // the first axis points straight up
    expect(anchors).toContain('start');
    expect(anchors).toContain('end');
    // A value above 1 is drawn on the outer ring, and 0 at the centre.
    expect(points(host.querySelector('.radar-area-b'))).toEqual(points(host.querySelectorAll('.radar-ring')[3]));
    expect(points(host.querySelector('.radar-area-a'))[0]).toBe('240.0,160.0');
  });
});

describe('the song analysis’s spider graphs', () => {
  const section = (title: string) => [...host.querySelectorAll('section')].find(s => s.querySelector('h3')?.textContent === title)!;
  const withEmotions = (t: SoundComparison['a'], emotions: Record<string, number>) => ({ ...t, lyrics: { ...t.lyrics!, emotions } });

  it('shows the sound profile as a spider graph with both songs’ numbers, not bars', async () => {
    await show(analysis(ok.comparison));
    const sound = section('How they sound');
    expect(sound.querySelector('svg.radar-chart')!.getAttribute('aria-label')).toContain('Sound profile of');
    expect(sound.querySelectorAll('.radar-label')).toHaveLength(7);
    expect(sound.querySelector('.audio-bar')).toBeNull();
    expect(sound.textContent).toContain('Energy43 / 68');
  });

  it('draws no emotion graph when the lyrics have no emotion words', async () => {
    await show(analysis(ok.comparison));               // the fixture's emotions are empty
    expect(section('What they’re about').querySelector('svg.radar-chart')).toBeNull();
  });

  it('draws both songs’ lyric emotions, scaled to the stronger song', async () => {
    const c = { ...ok.comparison, a: withEmotions(ok.comparison.a, { sadness: 2, love: 1 }), b: withEmotions(ok.comparison.b, { joy: 4 }) };
    await show(analysis(c));
    const lyrics = section('What they’re about');
    const chart = lyrics.querySelector('svg.radar-chart')!;
    expect(chart.getAttribute('aria-label')).toContain('Lyric emotions of');
    expect([...chart.querySelectorAll('.radar-label')].map(t => t.textContent)).toEqual(['Sadness', 'Hope', 'Love', 'Anger', 'Joy', 'Fear']);
    expect(lyrics.textContent).toContain('scaled so the stronger song reaches the edge');
    // Joy has the highest count, so it reaches the outer ring.
    expect(points(chart.querySelector('.radar-area-b'))[4]).toBe(points(chart.querySelectorAll('.radar-ring')[3])[4]);
  });
});
