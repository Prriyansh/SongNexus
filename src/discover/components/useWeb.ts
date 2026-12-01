"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clampWebZoom, WEB_ZOOM_MS, webZoomAt } from "@/shared/web-zoom";
import {
  ease,
  fitView,
  growWeb,
  layoutWeb,
  mixPoints,
  mixViews,
  pointInView,
  startWeb,
  viewZoom,
  zoomView,
  type Point,
  type Size,
  type View,
  type Web,
} from "../lib/layout";
import type { GraphData } from "../lib/types";

const MOVE_MS = 550;

type Scene = { web: Web; points: Map<string, Point> };

/** The web as first shown: the starting artist, and anyone the address says was opened. */
function firstScene(start: GraphData, opened: GraphData[]): Scene {
  let scene: Scene = { web: startWeb(start), points: layoutWeb(startWeb(start)) };
  for (const data of opened) {
    const web = growWeb(scene.web, data);
    scene = { web, points: layoutWeb(web, scene.points) };
  }
  return scene;
}

function animate(duration: number, draw: (progress: number) => void) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    draw(1);
    return null;
  }
  const began = performance.now();
  let frame = requestAnimationFrame(step);
  draw(0);
  function step(now: number) {
    const progress = Math.max(0, Math.min(1, (now - began) / duration));
    draw(progress);
    if (progress < 1) frame = requestAnimationFrame(step);
  }
  return () => cancelAnimationFrame(frame);
}

/** A connection web that grows, can be undone, and moves smoothly from one layout to the next. */
export function useWeb(start: GraphData, opened: GraphData[]) {
  const [history, setHistory] = useState<Scene[]>(() => [firstScene(start, opened)]);
  const scene = history[history.length - 1];
  const fitted = useMemo(() => fitView(scene.points.values()), [scene]);
  const [points, setPoints] = useState(scene.points);
  const [view, setShownView] = useState(fitted);
  const currentPoints = useRef(points);
  const currentView = useRef(view);
  const layoutMotion = useRef<(() => void) | null>(null);
  const viewMotion = useRef<(() => void) | null>(null);
  const targetZoom = useRef<number | null>(null);

  const showView = useCallback((next: View) => {
    currentView.current = next;
    setShownView(next);
  }, []);

  const stopView = useCallback(() => {
    viewMotion.current?.();
    viewMotion.current = null;
    targetZoom.current = null;
  }, []);

  useEffect(() => () => {
    stopView();
    layoutMotion.current?.();
  }, [stopView]);

  const animateView = useCallback((duration: number, sample: (t: number) => View, target?: number) => {
    stopView();
    targetZoom.current = target ?? null;
    viewMotion.current = animate(duration, (t) => {
      showView(sample(t));
      if (t === 1) targetZoom.current = null;
    });
  }, [showView, stopView]);

  /** Animate the layout separately so taking over the camera cannot strand artists mid-move. */
  const glide = useCallback((to: Scene, origin: Point) => {
    layoutMotion.current?.();
    const before = currentPoints.current;
    layoutMotion.current = animate(MOVE_MS, (t) => {
      const next = t === 1 ? to.points : mixPoints(before, to.points, ease(t), origin);
      currentPoints.current = next;
      setPoints(next);
    });
    const start = currentView.current;
    const target = fitView(to.points.values());
    animateView(MOVE_MS, (t) => t === 1 ? target : mixViews(start, target, ease(t)));
  }, [animateView]);

  const grow = useCallback(
    (data: GraphData) => {
      const web = growWeb(scene.web, data);
      const next = { web, points: layoutWeb(web, scene.points) };
      setHistory((past) => [...past, next]);
      glide(next, scene.points.get(data.center)!); // only artists already on the web open
      return web;
    },
    [scene, glide],
  );

  const undo = useCallback(() => {
    if (history.length < 2) return null;
    const previous = history[history.length - 2];
    setHistory(history.slice(0, -1));
    glide(previous, { x: 0, y: 0 });
    return previous.web;
  }, [history, glide]);

  const setView = useCallback((change: (view: View) => View) => {
    stopView();
    showView(change(currentView.current));
  }, [showView, stopView]);

  const zoomBy = useCallback((factor: number, focal: Point, size: Size) => {
    const start = currentView.current;
    const zoom = viewZoom(start, fitted, size);
    const pending = targetZoom.current;
    // Repeated input in the same direction accumulates, even between animation frames.
    const base = pending !== null && (pending - zoom) * (factor - 1) > 0 ? pending : zoom;
    const target = clampWebZoom(base * factor);
    if (target === zoom) {
      stopView();
      return;
    }
    const around = pointInView(start, size, focal);
    animateView(WEB_ZOOM_MS, (t) => zoomView(start, zoom / webZoomAt(zoom, target, t), around), target);
  }, [animateView, fitted, stopView]);

  const fit = useCallback(() => setView(() => fitted), [fitted, setView]);

  return {
    web: scene.web,
    points,
    view,
    fitted,
    canUndo: history.length > 1,
    grow,
    undo,
    fit,
    setView,
    zoomBy,
  };
}
