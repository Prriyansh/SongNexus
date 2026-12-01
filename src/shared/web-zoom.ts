export const MIN_WEB_ZOOM = 0.62;
export const MAX_WEB_ZOOM = 4;
export const WEB_ZOOM_STEP = 1.35;
export const WEB_ZOOM_MS = 180;

export const clampWebZoom = (zoom: number) => Math.max(MIN_WEB_ZOOM, Math.min(MAX_WEB_ZOOM, zoom));

export function webZoomAt(start: number, target: number, progress: number) {
  const t = Math.max(0, Math.min(1, progress));
  return start + (target - start) * (1 - (1 - t) ** 3);
}

export function webWheelUnit(mode: number, height: number) {
  return mode === 1 ? 16 : mode === 2 ? height || 500 : 1;
}

export function webWheelZoom(delta: number, ctrlKey: boolean) {
  return Math.exp(-delta * (ctrlKey ? 0.006 : 0.0015));
}
