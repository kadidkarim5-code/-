import type { GestureEvent, Point2D, Point3D } from '../types/spatial';

export const QUICK_PINCH_MAX_MS = 320;
export const DRAG_HOLD_MS = 380;
export const DRAG_MOVE_THRESHOLD = 0.045;
export const DOUBLE_PINCH_WINDOW_MS = 350;
export const CLICK_COOLDOWN_MS = 220;
export const POSE_HOLD_FRAMES = 7;
export const SWIPE_MIN_DX = 0.19;
export const SWIPE_WINDOW_MS = 360;
export const SWIPE_COOLDOWN_MS = 650;

export type StaticPose = 'back_thumb' | 'home_fist' | 'open_palm' | 'peace_sign' | 'three_fingers' | '';

/** Standard MediaPipe 21-landmark hand bone connections for 60 FPS skeleton visualization */
export const HAND_BONES: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],       // Index
  [5, 9], [9, 10], [10, 11], [11, 12],  // Middle
  [9, 13], [13, 14], [14, 15], [15, 16],// Ring
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20], // Pinky & Palm
];

export interface GestureEngineState {
  pinching: boolean;
  dragging: boolean;
  pinchStartAt: number;
  /** Pointer coordinate frozen when pinch formation starts to prevent click drift */
  clickAnchor: Point2D | null;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  /** Timestamp of the last quick single click, used to detect rapid double-pinch without delaying the click */
  lastQuickClickAt: number;
  pose: StaticPose;
  poseFrames: number;
  /** Progress ratio 0..1 toward triggering the currently held static pose */
  poseProgress: number;
  /** Consecutive noisy/mismatched frames tolerated before clearing an in-progress complex pose */
  poseMisses: number;
  poseFired: boolean;
  cooldownUntil: number;
  swipeCooldownUntil: number;
  pointer: Point2D;
  lastUpdateAt: number;
  /** Rolling palm history for fast horizontal swipe detection */
  palmHistory: Array<{ x: number; y: number; t: number }>;
  /** Normalized thumb-index gap divided by palm size (lower = closer to pinch) */
  pinchGap: number;
  /** Previous frame's two-hand pinch span for relative zoom deltas */
  twoHandSpan: number | null;
}

export interface HandIdentityTrack {
  primaryPalm: Point2D | null;
  secondaryPalm: Point2D | null;
}

export interface LandmarkSmootherState {
  points2d: Point2D[] | null;
  points3d: Point3D[] | null;
  lastAt: number;
}

export function createLandmarkSmootherState(): LandmarkSmootherState {
  return { points2d: null, points3d: null, lastAt: 0 };
}

/**
 * Realistic low-latency adaptive 21-point landmark smoother:
 * kills sensor shimmer when aiming still while snapping near 1:1 to real hand movements,
 * with optional pre-allocated `out` buffer for zero GC pressure at 60 FPS.
 */
export function smoothLandmarks2D(
  prev: Point2D[] | null,
  next: Point2D[],
  dtMs: number,
  options: { minAlpha?: number; maxAlpha?: number; velocityGain?: number; out?: Point2D[] } = {},
): Point2D[] {
  const { minAlpha = 0.42, maxAlpha = 0.96, velocityGain = 3.2 } = options;
  if (!prev || prev.length !== next.length) {
    if (options.out && options.out.length === next.length) {
      for (let i = 0; i < next.length; i++) {
        options.out[i].x = next[i].x;
        options.out[i].y = next[i].y;
      }
      return options.out;
    }
    return next.map((p) => ({ x: p.x, y: p.y }));
  }
  const dtSec = Math.max(0.008, Math.min(0.12, dtMs / 1000));
  const target =
    options.out && options.out.length === next.length
      ? options.out
      : new Array<Point2D>(next.length);
  for (let i = 0; i < next.length; i++) {
    const px = prev[i].x;
    const py = prev[i].y;
    const nx = next[i].x;
    const ny = next[i].y;
    const speed = Math.hypot(nx - px, ny - py) / dtSec;
    const alpha = minAlpha + (maxAlpha - minAlpha) * Math.min(1, speed / velocityGain);
    const x = px + (nx - px) * alpha;
    const y = py + (ny - py) * alpha;
    if (options.out && options.out.length === next.length) {
      target[i].x = x;
      target[i].y = y;
    } else {
      target[i] = { x, y };
    }
  }
  return target;
}

export function smoothLandmarks3D(
  prev: Point3D[] | null,
  next: Point3D[],
  dtMs: number,
  options: { minAlpha?: number; maxAlpha?: number; velocityGain?: number; out?: Point3D[] } = {},
): Point3D[] {
  const { minAlpha = 0.44, maxAlpha = 0.96, velocityGain = 0.85 } = options;
  if (!prev || prev.length !== next.length) {
    if (options.out && options.out.length === next.length) {
      for (let i = 0; i < next.length; i++) {
        options.out[i].x = next[i].x;
        options.out[i].y = next[i].y;
        options.out[i].z = next[i].z;
      }
      return options.out;
    }
    return next.map((p) => ({ x: p.x, y: p.y, z: p.z }));
  }
  const dtSec = Math.max(0.008, Math.min(0.12, dtMs / 1000));
  const target =
    options.out && options.out.length === next.length
      ? options.out
      : new Array<Point3D>(next.length);
  for (let i = 0; i < next.length; i++) {
    const px = prev[i].x;
    const py = prev[i].y;
    const pz = prev[i].z;
    const nx = next[i].x;
    const ny = next[i].y;
    const nz = next[i].z;
    const speed = Math.hypot(nx - px, ny - py, nz - pz) / dtSec;
    const alpha = minAlpha + (maxAlpha - minAlpha) * Math.min(1, speed / velocityGain);
    const x = px + (nx - px) * alpha;
    const y = py + (ny - py) * alpha;
    const z = pz + (nz - pz) * alpha;
    if (options.out && options.out.length === next.length) {
      target[i].x = x;
      target[i].y = y;
      target[i].z = z;
    } else {
      target[i] = { x, y, z };
    }
  }
  return target;
}

function palmCenter2D(lm: Point2D[]): Point2D {
  return { x: (lm[0].x + lm[9].x) * 0.5, y: (lm[0].y + lm[9].y) * 0.5 };
}

/**
 * Keeps primary and secondary hand identities locked across frames even when MediaPipe
 * swaps landmarks[0] and landmarks[1] during overlapping two-hand grips or fast reloads.
 */
export function matchTrackedHands(
  prev: HandIdentityTrack,
  raw2d: Point2D[][],
  raw3d: Point3D[][],
): {
  primary2d: Point2D[] | null;
  primary3d: Point3D[] | null;
  secondary2d: Point2D[] | null;
  secondary3d: Point3D[] | null;
  nextTrack: HandIdentityTrack;
} {
  const valid = raw2d
    .map((lm, i) => ({ lm, wlm: raw3d[i] ?? null }))
    .filter((h) => h.lm && h.lm.length >= 21);

  if (valid.length === 0) {
    return {
      primary2d: null,
      primary3d: null,
      secondary2d: null,
      secondary3d: null,
      nextTrack: { primaryPalm: null, secondaryPalm: null },
    };
  }

  if (valid.length === 1) {
    const c = palmCenter2D(valid[0].lm);
    return {
      primary2d: valid[0].lm,
      primary3d: valid[0].wlm,
      secondary2d: null,
      secondary3d: null,
      nextTrack: { primaryPalm: c, secondaryPalm: null },
    };
  }

  const c0 = palmCenter2D(valid[0].lm);
  const c1 = palmCenter2D(valid[1].lm);

  let swap = false;
  if (prev.primaryPalm && prev.secondaryPalm) {
    const keepCost =
      Math.hypot(c0.x - prev.primaryPalm.x, c0.y - prev.primaryPalm.y) +
      Math.hypot(c1.x - prev.secondaryPalm.x, c1.y - prev.secondaryPalm.y);
    const swapCost =
      Math.hypot(c1.x - prev.primaryPalm.x, c1.y - prev.primaryPalm.y) +
      Math.hypot(c0.x - prev.secondaryPalm.x, c0.y - prev.secondaryPalm.y);
    swap = swapCost + 0.015 < keepCost;
  } else if (prev.primaryPalm) {
    const d0 = Math.hypot(c0.x - prev.primaryPalm.x, c0.y - prev.primaryPalm.y);
    const d1 = Math.hypot(c1.x - prev.primaryPalm.x, c1.y - prev.primaryPalm.y);
    swap = d1 + 0.015 < d0;
  }

  const primary = swap ? valid[1] : valid[0];
  const secondary = swap ? valid[0] : valid[1];
  return {
    primary2d: primary.lm,
    primary3d: primary.wlm,
    secondary2d: secondary.lm,
    secondary3d: secondary.wlm,
    nextTrack: {
      primaryPalm: swap ? c1 : c0,
      secondaryPalm: swap ? c0 : c1,
    },
  };
}

export function createGestureEngineState(): GestureEngineState {
  return {
    pinching: false,
    dragging: false,
    pinchStartAt: 0,
    clickAnchor: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    lastQuickClickAt: 0,
    pose: '',
    poseFrames: 0,
    poseProgress: 0,
    poseMisses: 0,
    poseFired: false,
    cooldownUntil: 0,
    swipeCooldownUntil: 0,
    pointer: { x: 0.5, y: 0.5 },
    lastUpdateAt: 0,
    palmHistory: [],
    pinchGap: 1,
    twoHandSpan: null,
  };
}

function dist3D(a: Point3D, b: Point3D): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * Computes cosine of the joint angle at `vertex` formed by vectors (a - vertex) and (b - vertex).
 * Returns -1 for a perfectly straight joint and +1 for a fully folded joint.
 */
export function jointAngleCosine(a: Point3D, vertex: Point3D, b: Point3D): number {
  const v1x = a.x - vertex.x;
  const v1y = a.y - vertex.y;
  const v1z = a.z - vertex.z;
  const v2x = b.x - vertex.x;
  const v2y = b.y - vertex.y;
  const v2z = b.z - vertex.z;
  const mag = (Math.hypot(v1x, v1y, v1z) * Math.hypot(v2x, v2y, v2z)) || 0.00001;
  return (v1x * v2x + v1y * v2y + v1z * v2z) / mag;
}

/**
 * Orientation-invariant finger extension detector combining wrist-distance ratio
 * AND PIP joint straightness angle — stays accurate even when the hand tilts toward the camera.
 */
export function isFingerExtended(world: Point3D[], mcp: number, pip: number, tip: number): boolean {
  const wrist = world[0];
  const distRatio = dist3D(world[tip], wrist) > dist3D(world[pip], wrist) * 1.1;
  const cosAngle = jointAngleCosine(world[mcp], world[pip], world[tip]);
  // Straight finger: cosAngle < -0.35 (angle > ~110°); folded finger: cosAngle > -0.15
  const angleStraight = cosAngle < -0.35;
  const distanceClearlyOpen = dist3D(world[tip], wrist) > dist3D(world[pip], wrist) * 1.18;
  return (distRatio && angleStraight) || distanceClearlyOpen;
}

/**
 * Adaptive velocity-sensitive low-pass filter (inspired by the One-Euro filter):
 * rock-steady precision when holding still to pinch a tiny key/button,
 * snappy zero-lag tracking when moving the hand rapidly across the room.
 */
export function adaptiveSmoothPoint(
  prev: Point2D,
  target: Point2D,
  dtMs: number,
  options: { minAlpha?: number; maxAlpha?: number; velocityGain?: number } = {},
): Point2D {
  const { minAlpha = 0.14, maxAlpha = 0.72, velocityGain = 14 } = options;
  const dtSec = Math.max(0.008, Math.min(0.1, dtMs / 1000));
  const move = Math.hypot(target.x - prev.x, target.y - prev.y);
  const speed = move / dtSec; // normalized screen units per second
  const t = Math.min(1, (speed / velocityGain));
  const alpha = minAlpha + (maxAlpha - minAlpha) * t;
  return {
    x: prev.x + (target.x - prev.x) * alpha,
    y: prev.y + (target.y - prev.y) * alpha,
  };
}

/**
 * Computes normalized two-hand pinch span and relative zoom delta when both hands
 * pinch simultaneously — spread hands apart to enlarge a spatial window, bring closer to shrink.
 */
export function detectTwoHandZoom(
  prevSpan: number | null,
  handA: { world: Point3D[]; screen: Point2D[] } | null,
  handB: { world: Point3D[]; screen: Point2D[] } | null,
  mirrorX = true,
): { nextSpan: number | null; scaleDelta: number } {
  if (!handA || !handB || handA.world.length < 21 || handB.world.length < 21) {
    return { nextSpan: null, scaleDelta: 0 };
  }
  const palmA = dist3D(handA.world[0], handA.world[9]) || 0.0001;
  const palmB = dist3D(handB.world[0], handB.world[9]) || 0.0001;
  const pinchA = dist3D(handA.world[4], handA.world[8]) / palmA < 0.34;
  const pinchB = dist3D(handB.world[4], handB.world[8]) / palmB < 0.34;
  if (!pinchA || !pinchB) {
    return { nextSpan: null, scaleDelta: 0 };
  }
  const mapX = (x: number) => (mirrorX ? 1 - x : x);
  const ax = (mapX(handA.screen[4].x) + mapX(handA.screen[8].x)) / 2;
  const ay = (handA.screen[4].y + handA.screen[8].y) / 2;
  const bx = (mapX(handB.screen[4].x) + mapX(handB.screen[8].x)) / 2;
  const by = (handB.screen[4].y + handB.screen[8].y) / 2;
  const span = Math.hypot(ax - bx, ay - by);
  if (prevSpan === null) {
    return { nextSpan: span, scaleDelta: 0 };
  }
  const rawDelta = (span - prevSpan) * 2.2;
  // Filter tiny hand tremor
  const scaleDelta = Math.abs(rawDelta) > 0.012 ? Math.max(-0.25, Math.min(0.25, rawDelta)) : 0;
  return { nextSpan: span, scaleDelta };
}

/**
 * Spatial hand-gesture state machine inspired by Apple Vision Pro:
 * - Adaptive velocity smoothing + pre-pinch pointer freeze (eliminates missed clicks).
 * - Quick pinch-and-release (<= 320ms): INSTANT `pinch_click` with zero lag.
 * - Two quick pinches within 350ms: emits `double_pinch` on the second release.
 * - Pinch held (> 380ms) or dragged (> 0.045): emits `drag_start` / `drag_move` / `drag_end`.
 * - Angle + distance hybrid static poses (7 frames with live 0..1 hold progress):
 *   `open_palm`, `home_fist`, `back_thumb`, `peace_sign`, `three_fingers`.
 * - Fast open-palm horizontal swipe: `swipe_left` / `swipe_right`.
 */
export function processHandLandmarks(
  state: GestureEngineState,
  landmarks: Point2D[] | null,
  worldLandmarks: Point3D[] | null,
  now: number,
  options: { mirrorX?: boolean; smoothing?: number } = {},
): { nextState: GestureEngineState; events: GestureEvent[] } {
  const { mirrorX = true } = options;
  const events: GestureEvent[] = [];
  const next: GestureEngineState = {
    ...state,
    pointer: { ...state.pointer },
    clickAnchor: state.clickAnchor ? { ...state.clickAnchor } : null,
    palmHistory: state.palmHistory.slice(-12),
  };

  const dtMs = next.lastUpdateAt > 0 ? now - next.lastUpdateAt : 33;
  next.lastUpdateAt = now;

  if (!landmarks || landmarks.length < 21 || !worldLandmarks || worldLandmarks.length < 21) {
    if (next.dragging) {
      events.push({ name: 'drag_end', x: next.pointer.x, y: next.pointer.y });
    }
    next.pinching = false;
    next.dragging = false;
    next.clickAnchor = null;
    next.pose = '';
    next.poseFrames = 0;
    next.poseProgress = 0;
    next.poseMisses = 0;
    next.poseFired = false;
    next.palmHistory = [];
    next.pinchGap = 1;
    return { nextState: next, events };
  }

  const w = worldLandmarks;
  const p = landmarks.map((q) => ({ x: mirrorX ? 1 - q.x : q.x, y: q.y }));

  const palm = dist3D(w[0], w[9]) || 0.0001;
  const indexExt = isFingerExtended(w, 5, 6, 8);
  const middleExt = isFingerExtended(w, 9, 10, 12);
  const ringExt = isFingerExtended(w, 13, 14, 16);
  const pinkyExt = isFingerExtended(w, 17, 18, 20);
  const ext = [indexExt, middleExt, ringExt, pinkyExt];
  const thumbOut = dist3D(w[4], w[5]) > palm * 0.68 || dist3D(w[4], w[17]) > palm * 1.15;
  const curled = !ext.some(Boolean);

  const gap = dist3D(w[4], w[8]) / palm;
  next.pinchGap = gap;

  // Hysteresis prevents rapid chatter near the pinch threshold
  const isPinching = next.pinching
    ? gap < 0.42
    : gap < 0.27 && dist3D(w[8], w[0]) > dist3D(w[5], w[0]) * 1.08;

  const pinchX = (p[4].x + p[8].x) / 2;
  const pinchY = (p[4].y + p[8].y) / 2;

  if (isPinching) {
    if (!next.pinching) {
      next.pinching = true;
      next.pinchStartAt = now;
      // Lock the exact pointer the user was aiming at right as fingers close
      next.clickAnchor = { x: next.pointer.x, y: next.pointer.y };
      next.startX = next.lastX = pinchX;
      next.startY = next.lastY = pinchY;
      next.palmHistory = [];
    }

    const activePt = next.clickAnchor ?? next.pointer;
    if (
      !next.dragging &&
      (now - next.pinchStartAt > DRAG_HOLD_MS ||
        Math.hypot(pinchX - next.startX, pinchY - next.startY) > DRAG_MOVE_THRESHOLD)
    ) {
      next.dragging = true;
      next.lastQuickClickAt = 0;
      events.push({ name: 'drag_start', x: activePt.x, y: activePt.y });
    }

    if (next.dragging) {
      const dx = pinchX - next.lastX;
      const dy = pinchY - next.lastY;
      events.push({ name: 'drag_move', dx, dy, x: next.pointer.x, y: next.pointer.y });
      next.pointer = adaptiveSmoothPoint(next.pointer, { x: p[5].x, y: p[5].y }, dtMs, {
        minAlpha: 0.25,
        maxAlpha: 0.8,
      });
    }

    next.lastX = pinchX;
    next.lastY = pinchY;
    next.poseFrames = 0;
    next.poseProgress = 0;
    next.poseFired = false;
    return { nextState: next, events };
  }

  if (next.pinching) {
    const heldMs = now - next.pinchStartAt;
    const firePt = next.clickAnchor ?? next.pointer;
    next.pinching = false;
    next.clickAnchor = null;

    if (next.dragging) {
      next.cooldownUntil = now + 350;
      next.lastQuickClickAt = 0;
      events.push({ name: 'drag_end', x: next.pointer.x, y: next.pointer.y });
    } else if (next.lastQuickClickAt > 0 && now - next.lastQuickClickAt <= DOUBLE_PINCH_WINDOW_MS) {
      next.cooldownUntil = now + 350;
      next.lastQuickClickAt = 0;
      events.push({ name: 'double_pinch', x: firePt.x, y: firePt.y });
    } else if (heldMs <= QUICK_PINCH_MAX_MS) {
      next.cooldownUntil = now + CLICK_COOLDOWN_MS;
      next.lastQuickClickAt = now;
      events.push({ name: 'pinch_click', x: firePt.x, y: firePt.y });
    } else {
      next.cooldownUntil = now + CLICK_COOLDOWN_MS;
      next.lastQuickClickAt = 0;
      events.push({ name: 'pinch_click', x: firePt.x, y: firePt.y });
    }
    next.dragging = false;
  }

  // Adaptive smoothing with pre-pinch stability lock-on when fingertips approach each other
  const prePinchDamp = gap < 0.42 ? 0.35 : 1.0;
  const targetPt = { x: p[5].x, y: p[5].y };
  if (typeof options.smoothing === 'number') {
    const alpha = options.smoothing * prePinchDamp;
    next.pointer = {
      x: next.pointer.x + (targetPt.x - next.pointer.x) * alpha,
      y: next.pointer.y + (targetPt.y - next.pointer.y) * alpha,
    };
  } else {
    next.pointer = adaptiveSmoothPoint(next.pointer, targetPt, dtMs, {
      minAlpha: 0.14 * prePinchDamp,
      maxAlpha: 0.72 * (gap < 0.42 ? 0.5 : 1),
    });
  }

  // Track palm center history for fast open-hand horizontal swipes
  const palmCenter = { x: (p[0].x + p[9].x) / 2, y: (p[0].y + p[9].y) / 2, t: now };
  if (ext.filter(Boolean).length >= 3) {
    next.palmHistory.push(palmCenter);
    next.palmHistory = next.palmHistory.filter((item) => now - item.t <= SWIPE_WINDOW_MS);
    if (next.palmHistory.length >= 3 && now >= next.swipeCooldownUntil && now >= next.cooldownUntil) {
      const oldest = next.palmHistory[0];
      const dx = palmCenter.x - oldest.x;
      const dy = palmCenter.y - oldest.y;
      if (Math.abs(dx) >= SWIPE_MIN_DX && Math.abs(dx) > Math.abs(dy) * 2.1) {
        events.push({ name: dx > 0 ? 'swipe_right' : 'swipe_left', dx, x: next.pointer.x, y: next.pointer.y });
        next.swipeCooldownUntil = now + SWIPE_COOLDOWN_MS;
        next.palmHistory = [];
        next.pose = '';
        next.poseFrames = 0;
        next.poseProgress = 0;
        return { nextState: next, events };
      }
    }
  } else {
    next.palmHistory = [];
  }

  if (now < next.cooldownUntil) {
    next.poseProgress = 0;
    return { nextState: next, events };
  }

  const thumbDx = p[4].x - p[2].x;
  const thumbDy = p[4].y - p[2].y;
  const cur: StaticPose =
    curled && thumbOut && Math.abs(thumbDx) > Math.abs(thumbDy) * 1.65
      ? 'back_thumb'
      : curled && !thumbOut
        ? 'home_fist'
        : indexExt && middleExt && !ringExt && !pinkyExt
          ? 'peace_sign'
          : indexExt && middleExt && ringExt && !pinkyExt
            ? 'three_fingers'
            : ext.every(Boolean) && thumbOut
              ? 'open_palm'
              : '';

  if (cur !== next.pose) {
    // Tolerate up to 2 transient blurry frames during complex fast movements before resetting hold!
    if (next.pose && next.poseMisses < 2) {
      next.poseMisses += 1;
      return { nextState: next, events };
    }
    next.pose = cur;
    next.poseFrames = 0;
    next.poseMisses = 0;
    next.poseFired = false;
  } else {
    next.poseMisses = 0;
  }

  next.poseFrames += 1;
  next.poseProgress = cur ? Math.min(1, next.poseFrames / POSE_HOLD_FRAMES) : 0;

  if (next.poseFrames >= POSE_HOLD_FRAMES && !next.poseFired) {
    next.poseFired = true;
    next.poseProgress = 1;
    if (cur) {
      events.push({ name: cur, x: next.pointer.x, y: next.pointer.y });
    }
  }

  return { nextState: next, events };
}
