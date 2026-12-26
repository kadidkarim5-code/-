import type { HeadPose } from '../types/spatial';

/**
 * Minimum angular delta (degrees) required before committing a head-pose update
 * to React state, avoiding wasted re-renders on imperceptible sensor noise.
 */
export function shouldCommitPose(
  prev: HeadPose,
  next: HeadPose,
  epsilon = 0.05,
): boolean {
  return Math.abs(next.yaw - prev.yaw) >= epsilon || Math.abs(next.pitch - prev.pitch) >= epsilon;
}

/**
 * Wraps a horizontal panorama offset into [-tileWidth, 0) so a GPU-composited
 * `translate3d(x, y, 0)` layer can scroll seamlessly 360° without repainting
 * `background-position-x`.
 */
export function computeWrappedPanoramaOffset(rawOffsetPx: number, tileWidthPx: number): number {
  if (!Number.isFinite(rawOffsetPx) || !Number.isFinite(tileWidthPx) || tileWidthPx <= 0) {
    return 0;
  }
  const mod = rawOffsetPx % tileWidthPx;
  return mod > 0 ? mod - tileWidthPx : mod;
}

/**
 * Decides whether a gaze `document.elementFromPoint` hit-test should execute on
 * the current video frame, reducing synchronous layout flushes during fast tracking.
 */
export function shouldRunHitTest(
  lastX: number,
  lastY: number,
  x: number,
  y: number,
  lastAtMs: number,
  nowMs: number,
  minIntervalMs = 32,
  minMovePx = 2,
): boolean {
  if (lastAtMs <= 0) return true;
  if (nowMs - lastAtMs >= minIntervalMs) return true;
  return Math.hypot(x - lastX, y - lastY) >= minMovePx;
}

/**
 * Coalesces high-frequency events (e.g., 120Hz–240Hz pointermove / gyroscope)
 * into at most one callback flush per animation frame.
 */
export function createRafBatcher<T>(
  onFlush: (value: T) => void,
  schedule: (cb: () => void) => number = (cb) => window.requestAnimationFrame(cb),
  cancel: (id: number) => void = (id) => window.cancelAnimationFrame(id),
): {
  push: (value: T) => void;
  flushNow: () => void;
  cancel: () => void;
} {
  let pending = false;
  let hasValue = false;
  let latest: T;
  let rafId = 0;

  const flush = () => {
    pending = false;
    rafId = 0;
    if (!hasValue) return;
    hasValue = false;
    onFlush(latest);
  };

  return {
    push(value: T) {
      latest = value;
      hasValue = true;
      if (!pending) {
        pending = true;
        rafId = schedule(flush);
      }
    },
    flushNow() {
      if (pending && rafId) {
        cancel(rafId);
      }
      flush();
    },
    cancel() {
      if (pending && rafId) {
        cancel(rafId);
      }
      pending = false;
      hasValue = false;
      rafId = 0;
    },
  };
}
