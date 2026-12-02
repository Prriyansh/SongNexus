// New change: a spider (radar) chart drawn in plain SVG, used by the song comparison to show both
// songs on several measures at once. Values run from 0 (centre) to 1 (edge); the first song is pink
// and the second purple, the same colours as the comparison's bars and key.

export type RadarAxis = { label: string; a: number; b: number };

const WIDTH = 480;
const HEIGHT = 320;
const CX = WIDTH / 2;
const CY = HEIGHT / 2;
const RADIUS = 110;
const RINGS = [0.25, 0.5, 0.75, 1];

/** Where axis `i` of `n` is at distance `r` from the centre; the first axis points straight up. */
function point(i: number, n: number, r: number): [number, number] {
  const angle = -Math.PI / 2 + (2 * Math.PI * i) / n;
  return [CX + r * Math.cos(angle), CY + r * Math.sin(angle)];
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const outline = (values: number[]) =>
  values.map((v, i) => point(i, values.length, RADIUS * clamp(v)).map(c => c.toFixed(1)).join(',')).join(' ');

/** A spider graph of two songs; `label` describes it for screen readers. */
export function RadarChart({ axes, label }: { axes: RadarAxis[]; label: string }) {
  const n = axes.length;
  return <svg className="radar-chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label}>
    <title>{label}</title>
    {RINGS.map(r => <polygon key={r} className="radar-ring" points={outline(axes.map(() => r))} />)}
    {axes.map((axis, i) => {
      const [x, y] = point(i, n, RADIUS);
      return <line key={axis.label} className="radar-spoke" x1={CX} y1={CY} x2={x.toFixed(1)} y2={y.toFixed(1)} />;
    })}
    <polygon className="radar-area-a" points={outline(axes.map(axis => axis.a))} />
    <polygon className="radar-area-b" points={outline(axes.map(axis => axis.b))} />
    {axes.map((axis, i) => {
      const [x, y] = point(i, n, RADIUS + 14);
      // Labels left of the centre end at their point, labels right of it start there, and the
      // ones straight above or below are centred on it.
      const anchor = Math.abs(x - CX) < 1 ? 'middle' : x > CX ? 'start' : 'end';
      return <text key={axis.label} className="radar-label" x={x.toFixed(1)} y={y.toFixed(1)} textAnchor={anchor} dominantBaseline="middle">{axis.label}</text>;
    })}
  </svg>;
}
