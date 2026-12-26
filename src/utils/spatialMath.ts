import type { HeadPose, SpatialWindow } from '../types/spatial';

export const MAX_HEAD_PITCH = 78;
export const MAX_WORLD_X = 180;
export const MAX_WORLD_Y = 72;
export const MIN_WORLD_Z = -240;
export const MAX_WORLD_Z = 240;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Wraps any horizontal angle (degrees) into (-180, 180] for seamless 360° head tracking.
 */
export function wrapAngle180(deg: number): number {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  if (a === -180) a = 180;
  return a;
}

/**
 * Normalizes any horizontal angle (degrees) into [0, 360) for compass readout.
 */
export function normalizeYaw360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/**
 * Shortest signed angular delta from `fromDeg` to `targetDeg` in (-180, 180].
 * Prevents windows from disappearing across the +180° / -180° seam.
 */
export function shortestAngleDelta(targetDeg: number, fromDeg: number): number {
  return wrapAngle180(targetDeg - fromDeg);
}

/**
 * Returns the Arabic orientation label relative to the starting front direction (0°).
 */
export function formatCompassDirection(yawDeg: number): string {
  const a = normalizeYaw360(yawDeg);
  if (a >= 315 || a < 45) return 'الأمام';
  if (a >= 45 && a < 135) return 'اليمين';
  if (a >= 135 && a < 225) return 'الخلف';
  return 'اليسار';
}

/**
 * Keeps full 360° horizontal head freedom (no yaw wall!) while keeping pitch safe.
 */
export function clampHeadPose(pose: HeadPose): HeadPose {
  return {
    yaw: wrapAngle180(pose.yaw),
    pitch: clamp(pose.pitch, -MAX_HEAD_PITCH, MAX_HEAD_PITCH),
  };
}

export interface ProjectedWindow {
  /** Pixel offset relative to the center of the eye viewport */
  tx: number;
  /** Pixel offset relative to the center of the eye viewport */
  ty: number;
  /** Perspective yaw angle in degrees (tilts window gently to face the viewer like Vision Pro!) */
  rotateY: number;
  /** Perspective pitch angle in degrees */
  rotateX: number;
  /** Effective scale multiplier combining depth, user scale, and viewport scaling */
  effectiveScale: number;
  /** Extra horizontal offset applied for stereoscopic left/right eye depth */
  stereoOffsetX: number;
  /** Normalized opacity fade if window is far off-screen */
  opacity: number;
  /** Whether the window falls inside the comfortable visual frustum */
  inView: boolean;
}

/**
 * Projects a world-anchored spatial window into eye-space screen coordinates
 * across a full 360° horizontal cylinder around the viewer.
 *
 * When the user turns their head (`head.yaw` / `head.pitch`),
 * world-anchored windows (`followHead === false`) STAY fixed in the room around them
 * (front, left, right, or behind at 180°!) and move smoothly opposite to head rotation.
 */
export function projectWindowToScreen(
  win: Pick<SpatialWindow, 'worldX' | 'worldY' | 'worldZ' | 'scale' | 'followHead'>,
  head: HeadPose,
  eyeWidth: number,
  eyeHeight: number,
  options: {
    /** -1 for left eye, 0 for mono, +1 for right eye */
    eye?: -1 | 0 | 1;
    /** Stereo IPD separation strength in px */
    ipd?: number;
    /** True while actively pinched/carried by user */
    isCarried?: boolean;
  } = {},
): ProjectedWindow {
  const { eye = 0, ipd = 12, isCarried = false } = options;

  const isStereoEye = eye !== 0;
  const pxPerDegX = isStereoEye ? eyeWidth / 66 : eyeWidth < 640 ? eyeWidth / 82 : eyeWidth / 60;
  const pxPerDegY = isStereoEye ? eyeHeight / 48 : eyeHeight / 42;

  const isLockedToHead = win.followHead || isCarried;
  const relYaw = isLockedToHead
    ? wrapAngle180(win.worldX)
    : shortestAngleDelta(win.worldX, head.yaw);
  const relPitch = isLockedToHead ? win.worldY : win.worldY - head.pitch;

  const depthFactor = 1000 / (1000 + win.worldZ);

  const normalizedDepth = -win.worldZ / 240; // +1 near, -1 far
  const stereoOffsetX = eye === 0 ? 0 : -eye * ipd * (0.45 + normalizedDepth * 0.55);

  const tx = relYaw * pxPerDegX * depthFactor + stereoOffsetX;
  const ty = -relPitch * pxPerDegY * depthFactor;

  const rotateY = clamp(-relYaw * 0.36, -24, 24);
  const rotateX = clamp(relPitch * 0.28, -14, 14);

  const viewportScale = isStereoEye
    ? clamp(eyeWidth / 1280, 0.42, 0.72)
    : eyeWidth < 900
      ? clamp(eyeWidth / 900, 0.46, 0.94)
      : 1;
  const carryBoost = isCarried ? 1.03 : 1;
  const effectiveScale = clamp(win.scale * depthFactor * viewportScale * carryBoost, 0.38, 1.9);

  const angularDist = Math.hypot(relYaw * 0.85, relPitch);
  const inView = Math.abs(relYaw) < 76 && Math.abs(relPitch) < 62;
  const opacity = angularDist > 58 ? clamp(1 - (angularDist - 58) / 22, 0.15, 1) : 1;

  return {
    tx,
    ty,
    rotateY,
    rotateX,
    effectiveScale,
    stereoOffsetX,
    opacity,
    inView,
  };
}

/**
 * Converts a screen-space drag delta (px) into a world-space angular delta (degrees).
 */
export function screenDeltaToWorldDelta(
  dx: number,
  dy: number,
  eyeWidth: number,
  eyeHeight: number,
  worldZ: number,
  stereo = false,
): { dWorldX: number; dWorldY: number } {
  const pxPerDegX = stereo ? eyeWidth / 66 : eyeWidth < 640 ? eyeWidth / 82 : eyeWidth / 60;
  const pxPerDegY = stereo ? eyeHeight / 48 : eyeHeight / 42;
  const depthFactor = 1000 / (1000 + worldZ);

  return {
    dWorldX: dx / (pxPerDegX * depthFactor),
    dWorldY: -dy / (pxPerDegY * depthFactor),
  };
}

/**
 * Re-anchors a carried window anywhere around the full 360° room
 * so users can drop windows in front, beside, or behind them (180°).
 */
export function anchorWindowInWorld(
  relativeOffsetX: number,
  relativeOffsetY: number,
  head: HeadPose,
): { worldX: number; worldY: number } {
  return {
    worldX: wrapAngle180(relativeOffsetX + head.yaw),
    worldY: clamp(relativeOffsetY + head.pitch, -MAX_WORLD_Y, MAX_WORLD_Y),
  };
}

/**
 * Calculates real-time 360° Web Audio StereoPanner value (-1 left .. +1 right)
 * using shortest angular wrap so sound rotates smoothly behind the listener.
 */
export function computeSpatialPan(windowWorldX: number, headYaw: number, followHead: boolean): number {
  const rel = followHead ? wrapAngle180(windowWorldX) : shortestAngleDelta(windowWorldX, headYaw);
  return clamp(Math.sin((rel * Math.PI) / 180), -1, 1);
}

/**
 * Computes seamless 360° background panorama offsets (backgroundPosition X% wraps smoothly).
 */
export function computeEnvironmentParallax(head: HeadPose): {
  x: number;
  y: number;
  bgPercentX: number;
} {
  const norm = normalizeYaw360(head.yaw);
  return {
    x: -head.yaw * 2.4,
    y: clamp(head.pitch * 2.0, -140, 140),
    bgPercentX: (norm / 360) * 100,
  };
}
