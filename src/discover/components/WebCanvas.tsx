"use client";

import { Expand, Minus, Plus, Undo2 } from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  clampWebZoom,
  MAX_WEB_ZOOM,
  MIN_WEB_ZOOM,
  WEB_ZOOM_STEP,
  webWheelUnit,
  webWheelZoom,
} from "@/shared/web-zoom";
import { photoAt } from "../lib/images";
import {
  ARROWS,
  edgeKey,
  nextInDirection,
  panView,
  pointInView,
  radiusOf,
  viewCenter,
  viewUnit,
  viewZoom,
  visibleLabels,
  zoomView,
  type Label,
  type Point,
  type Size,
  type View,
  type Web,
} from "../lib/layout";
import { CATEGORY_LABELS } from "../lib/types";
import { initialsOf } from "./parts";

const LABEL_PX = 12;
const GRID_PX = 25;
const DRAG_PX = 4;

type Props = {
  web: Web;
  points: ReadonlyMap<string, Point>;
  view: View;
  fitted: View;
  selected: string;
  opening: string | null;
  canUndo: boolean;
  onSelect: (id: string) => void;
  onOpen: (id: string) => void;
  onUndo: () => void;
  onFit: () => void;
  onView: (change: (view: View) => View) => void;
  onZoom: (factor: number, focal: Point, size: Size) => void;
};

const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** The drawing of a connection web: drag to move, scroll or pinch to zoom, arrow keys to walk. */
export default function WebCanvas(props: Props) {
  const { web, points, view, fitted, selected, opening, canUndo } = props;
  const { onSelect, onOpen, onUndo, onFit, onView, onZoom } = props;
  const clip = useId();
  const svg = useRef<SVGSVGElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const moved = useRef(false);
  const [box, setBox] = useState({ width: 800, height: 620 });
  const [panning, setPanning] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const focus = hovered ?? selected;

  useEffect(() => {
    const element = svg.current!;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setBox({ width, height });
    });
    observer.observe(element);
    const endGesture = () => {
      pointers.current.clear();
      setPanning(false);
    };
    window.addEventListener("blur", endGesture);
    return () => {
      observer.disconnect();
      window.removeEventListener("blur", endGesture);
    };
  }, []);

  useEffect(() => {
    const element = svg.current!;
    // React listens to the wheel passively, so zooming without scrolling the page needs its own.
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const bounds = element.getBoundingClientRect();
      const multiplier = webWheelUnit(event.deltaMode, bounds.height);
      if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        onView((v) => panView(v, box, -(event.deltaX || event.deltaY) * multiplier, 0));
      } else if (event.deltaY) {
        element.focus({ preventScroll: true });
        const at = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
        onZoom(webWheelZoom(event.deltaY * multiplier, event.ctrlKey), at, box);
      }
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [box, onView, onZoom]);

  const unit = viewUnit(view, box);
  const scale = viewZoom(view, fitted, box);
  const zoomPercent = Math.round(scale * 100);
  // Only spacing changes with zoom. Photos, rings and names keep their screen size.
  const markerScale = 1 / scale;
  const fontSize = LABEL_PX * unit;
  const center = viewCenter(view);
  const gridSize = GRID_PX * scale;

  const near = useMemo(() => {
    const ids = new Set([focus]);
    for (const e of web.edges) if (e.a === focus || e.b === focus) ids.add(e.a).add(e.b);
    return ids;
  }, [web, focus]);

  const labels = useMemo(() => {
    const all: Label[] = web.nodes.map((node, i) => ({
      id: node.id,
      text: node.name,
      ...points.get(node.id)!,
      radius: radiusOf(node, web.center) * markerScale,
      priority: (near.has(node.id) ? 1000 : 0) - i,
      always: node.id === focus || node.id === web.center,
    }));
    return visibleLabels(all, fontSize);
  }, [web, points, focus, near, fontSize, markerScale]);

  const strongest = Math.max(1, ...web.edges.map((e) => e.strength));
  const used = [...new Set(web.edges.map((e) => e.category))];

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 || pointers.current.size >= 2) return;
    if (!pointers.current.size) moved.current = false;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if ((event.target as Element).closest(".dx-node")) return;
    if (event.pointerType !== "touch") event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const before = pointers.current.get(event.pointerId);
    if (!before) return;
    const element = event.currentTarget;
    const now = { x: event.clientX, y: event.clientY };
    const other = [...pointers.current.values()].find((point) => point !== before);
    if (!other && !moved.current && distance(now, before) < DRAG_PX) return;
    if (!moved.current) {
      moved.current = true;
      setPanning(true);
      setHovered(null);
      if (event.pointerType !== "touch") element.focus({ preventScroll: true });
    }
    element.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, now);
    if (other) {
      const from = midpoint(before, other);
      const to = midpoint(now, other);
      const { left, top } = element.getBoundingClientRect();
      const factor = Math.max(1, distance(now, other)) / Math.max(1, distance(before, other));
      onView((v) => {
        const zoom = viewZoom(v, fitted, box);
        const next = clampWebZoom(zoom * factor);
        const around = pointInView(v, box, { x: from.x - left, y: from.y - top });
        return panView(zoomView(v, zoom / next, around), box, to.x - from.x, to.y - from.y);
      });
    } else {
      onView((v) => panView(v, box, now.x - before.x, now.y - before.y));
    }
  };

  const release = (event: PointerEvent) => {
    if (pointers.current.delete(event.pointerId) && !pointers.current.size) setPanning(false);
  };

  const zoom = (factor: number) => onZoom(factor, { x: box.width / 2, y: box.height / 2 }, box);

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const arrow = ARROWS[event.key];
    const next = arrow && nextInDirection(points, selected, arrow);
    if (next) {
      onSelect(next);
      svg.current?.querySelector<SVGGElement>(`[data-id="${next}"]`)?.focus();
    } else if (event.key === "Enter") onOpen(selected);
    else if (event.key === "+" || event.key === "=") zoom(WEB_ZOOM_STEP);
    else if (event.key === "-") zoom(1 / WEB_ZOOM_STEP);
    else if (event.key === "0") onFit();
    else if (!arrow) return;
    event.preventDefault();
  };
  return (
    <div className="dx-web">
      <div
        className="dx-web-grid"
        aria-hidden="true"
        style={{
          backgroundPosition: `${box.width / 2 - center.x / unit}px ${box.height / 2 - center.y / unit}px`,
          backgroundSize: `${gridSize}px ${gridSize}px`,
        }}
      />
      <svg
        ref={svg}
        viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
        style={{ "--dx-marker-scale": markerScale } as CSSProperties}
        role="group"
        tabIndex={-1}
        aria-label="Connection web. Drag to pan, scroll or pinch to zoom. Arrow keys move between artists, Enter opens one, plus and minus zoom, and zero fits everyone. The list after it has the same content."
        data-focused={hovered !== null || undefined}
        data-panning={panning || undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={release}
        onLostPointerCapture={(event) => {
          if (event.target === event.currentTarget) release(event);
        }}
        onClickCapture={(event) => {
          if (moved.current && event.detail > 0) event.stopPropagation();
        }}
        onKeyDown={onKeyDown}
      >
        <defs>
          <clipPath id={clip} clipPathUnits="objectBoundingBox">
            <circle cx=".5" cy=".5" r=".5" />
          </clipPath>
        </defs>
        {web.edges.map((e) => {
          const [p, q] = [points.get(e.a)!, points.get(e.b)!];
          return (
            <line
              key={edgeKey(e)}
              className="dx-edge"
              data-category={e.category}
              data-on={e.a === focus || e.b === focus || undefined}
              x1={p.x}
              y1={p.y}
              x2={q.x}
              y2={q.y}
              strokeWidth={(1 + 5 * Math.sqrt(e.strength / strongest)) * markerScale}
            />
          );
        })}
        {web.nodes.map((node) => {
          const p = points.get(node.id)!;
          const radius = radiusOf(node, web.center);
          const r = radius * markerScale;
          return (
            <g
              key={node.id}
              className="dx-node"
              data-id={node.id}
              data-center={node.id === web.center || undefined}
              data-opened={web.opened.includes(node.id) || undefined}
              data-selected={node.id === selected || undefined}
              data-near={near.has(node.id) || undefined}
              data-opening={node.id === opening || undefined}
              transform={`translate(${p.x} ${p.y})`}
              role="button"
              tabIndex={node.id === selected ? 0 : -1}
              aria-pressed={node.id === selected}
              aria-label={node.name}
              onClick={() => onSelect(node.id)}
              onDoubleClick={() => onOpen(node.id)}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse" && !panning) setHovered(node.id);
              }}
              onPointerLeave={() => setHovered(null)}
            >
              <circle className="dx-node-face" r={r} />
              {node.photo ? (
                <image
                  href={photoAt(node.photo, radius * 2)}
                  x={-r}
                  y={-r}
                  width={r * 2}
                  height={r * 2}
                  clipPath={`url(#${clip})`}
                  preserveAspectRatio="xMidYMin slice"
                />
              ) : (
                <text className="dx-node-initials" dy=".35em" fontSize={r * 0.72}>
                  {initialsOf(node.name)}
                </text>
              )}
              <circle className="dx-node-ring" r={r} />
            </g>
          );
        })}
        {web.nodes.map((node) => {
          if (!labels.has(node.id)) return null;
          const p = points.get(node.id)!;
          return (
            <text
              key={node.id}
              className="dx-node-name"
              data-near={near.has(node.id) || undefined}
              x={p.x}
              y={p.y + radiusOf(node, web.center) * markerScale + fontSize * 1.15}
              fontSize={fontSize}
              strokeWidth={fontSize / 3}
            >
              {node.name}
            </text>
          );
        })}
      </svg>
      <div className="dx-web-tools" role="group" aria-label="Map controls">
        <button
          type="button"
          onClick={() => zoom(1 / WEB_ZOOM_STEP)}
          disabled={zoomPercent <= MIN_WEB_ZOOM * 100}
          aria-label="Zoom out"
          title="Zoom out"
        >
          <Minus size={17} aria-hidden="true" />
        </button>
        <output aria-label="Map zoom" aria-live="off">{zoomPercent}%</output>
        <button
          type="button"
          onClick={() => zoom(WEB_ZOOM_STEP)}
          disabled={zoomPercent >= MAX_WEB_ZOOM * 100}
          aria-label="Zoom in"
          title="Zoom in"
        >
          <Plus size={17} aria-hidden="true" />
        </button>
        <button type="button" onClick={onFit} aria-label="Show everyone" title="Show everyone">
          <Expand size={17} aria-hidden="true" />
        </button>
        <button type="button" onClick={onUndo} disabled={!canUndo} aria-label="Undo" title="Undo">
          <Undo2 size={17} aria-hidden="true" />
        </button>
      </div>
      <ul className="dx-legend" aria-label="Line colors">
        {used.map((category) => (
          <li key={category} data-category={category}>
            {CATEGORY_LABELS[category]}
          </li>
        ))}
      </ul>
    </div>
  );
}
