export type WeaponType = 'pistol' | 'knife';

/**
 * Realistic 3-stage pistol reload flow:
 *  - 'ready'       : Ready to fire normally
 *  - 'need_eject'  : Magazine needs to be dropped (hand drops downward ↓)
 *  - 'need_insert' : Fresh magazine needs to be inserted (hand rises upward ↑)
 *  - 'need_rack'   : Slide is locked back on empty; must rack slide (hand pulls horizontally ↔)
 */
export type ReloadStage = 'ready' | 'need_eject' | 'need_insert' | 'need_rack';

export type ReloadAction = 'eject' | 'insert' | 'rack';

export interface PistolAmmoState {
  magSize: number;
  magAmmo: number;
  /** True when a live round is chambered (allows 12+1 tactical reload without slide rack) */
  chambered: boolean;
  reserveMags: number;
  slideLockedBack: boolean;
  stage: ReloadStage;
  /** Progress 0..1 within current stage animation */
  stageProgress: number;
}

export interface HandReloadMotionState {
  history: Array<{ x: number; y: number; t: number; span?: number }>;
  cooldownUntil: number;
  lastIsSecondary?: boolean;
}

export interface GameHandPoint {
  x: number;
  y: number;
}

export interface GameHandSample {
  /** Normalized hand palm/pinch anchor X used for reload motions (0..1, mirrored when front camera) */
  x: number;
  /** Normalized hand palm/pinch anchor Y used for reload motions (0..1, 0 = top, 1 = bottom) */
  y: number;
  /** Dominant hand palm center X for smooth camera steering (0..1; >0.5 = right, <0.5 = left) */
  aimX?: number;
  /** Dominant hand palm center Y for smooth camera pitch & weapon elevation (0..1) */
  aimY?: number;
  /** Wrist roll angle in radians derived from MCP knuckles (tilts 3D weapon & hands) */
  aimRoll?: number;
  /** Off-hand normalized palm center when both hands are visible */
  offHandX?: number;
  offHandY?: number;
  /** Normalized palm-to-palm distance when two hands are visible (used for real two-hand mag eject/insert) */
  handSpan?: number;
  /** Full mirrored 21-point landmarks of the dominant hand for live in-game hand display */
  primaryLandmarks?: GameHandPoint[];
  /** Full mirrored 21-point landmarks of the secondary hand for live in-game two-hand display */
  secondaryLandmarks?: GameHandPoint[];
  /** Total visible hands (1 or 2) */
  handCount?: number;
  /** Continuous real-world index-finger trigger squeeze ratio (0 = straight/safe, 1 = fully squeezed) */
  triggerPull?: number;
  /** Normalized thumb-hammer drop ratio (0 = thumb raised straight up, 1 = dropped down toward index knuckle) */
  thumbHammerDrop?: number;
  pinching: boolean;
  /** True when the player's second hand is detected (preferred for reload motions) */
  isSecondaryHand?: boolean;
  /** Active timestamp in ms */
  t: number;
}

export interface LearnedVector {
  dx: number;
  dy: number;
  magnitude: number;
}

export interface HandGestureProfile {
  /** Index finger curl ratio threshold (0.3..0.85) learned for firing */
  triggerFireThreshold: number;
  /** Learned motion vector for stage 1: eject magazine */
  eject: LearnedVector;
  /** Learned motion vector for stage 2: insert fresh magazine */
  insert: LearnedVector;
  /** Learned motion vector for stage 3: rack slide */
  rack: LearnedVector;
  /** True if user completed custom calibration */
  calibrated: boolean;
}

export const DEFAULT_GESTURE_PROFILE: HandGestureProfile = {
  triggerFireThreshold: 0.46,
  eject: { dx: 0, dy: 1, magnitude: 0.105 },
  insert: { dx: 0, dy: -1, magnitude: 0.105 },
  rack: { dx: -1, dy: 0, magnitude: 0.105 },
  calibrated: false,
};

export interface TriggerPullState {
  pulled: boolean;
  cooldownUntil: number;
}

export function createTriggerPullState(): TriggerPullState {
  return { pulled: false, cooldownUntil: 0 };
}

/**
 * Estimates how far the dominant hand's index finger is curled like squeezing a gun trigger.
 * Prefers MediaPipe 3D world landmarks (wrist=0, index MCP=5, PIP=6, TIP=8, middle MCP=9)
 * and falls back cleanly to 2D normalized screen landmarks if worldLandmarks are absent.
 * Returns 0.0 for a straight finger and 1.0 for a fully squeezed trigger finger.
 */
export function computeIndexTriggerPull(
  world: Array<{ x: number; y: number; z: number }> | null,
  screenFallback?: Array<{ x: number; y: number; z?: number }> | null,
): number {
  const pts =
    world && world.length >= 10
      ? world
      : screenFallback && screenFallback.length >= 10
        ? screenFallback.map((p) => ({ x: p.x, y: p.y, z: typeof p.z === 'number' ? p.z : 0 }))
        : null;
  if (!pts) return 0;

  const isWorld = Boolean(world && world.length >= 10);
  const v1x = pts[5].x - pts[6].x;
  const v1y = pts[5].y - pts[6].y;
  const v1z = isWorld ? pts[5].z - pts[6].z : 0;
  const v2x = pts[8].x - pts[6].x;
  const v2y = pts[8].y - pts[6].y;
  const v2z = isWorld ? pts[8].z - pts[6].z : 0;
  const mag = (Math.hypot(v1x, v1y, v1z) * Math.hypot(v2x, v2y, v2z)) || 0.00001;
  // Straight finger: cosAngle ~ -0.95..-0.75; Curled trigger pull: cosAngle ~ -0.15..+0.75
  const cosAngle = (v1x * v2x + v1y * v2y + v1z * v2z) / mag;
  const angleRatio = (cosAngle - (-0.82)) / (0.42 - (-0.82));

  // Blend with normalized tip-to-wrist proximity ratio (works reliably even when camera views index straight-on!)
  const palm =
    Math.hypot(
      pts[0].x - pts[9].x,
      pts[0].y - pts[9].y,
      isWorld ? pts[0].z - pts[9].z : 0,
    ) || 0.0001;
  const tipToWrist =
    Math.hypot(
      pts[8].x - pts[0].x,
      pts[8].y - pts[0].y,
      isWorld ? pts[8].z - pts[0].z : 0,
    ) / palm;
  // Straight index ~ 1.85..2.05; curled trigger index ~ 1.05..1.45
  const distRatio = (1.82 - tipToWrist) / (1.82 - 1.15);

  // Use the slightly stronger signal in 2D fallback mode so foreshortened curls still register
  const blended = isWorld
    ? angleRatio * 0.65 + distRatio * 0.35
    : Math.max(angleRatio * 0.55 + distRatio * 0.45, distRatio * 0.9);
  return Math.max(0, Math.min(1, blended));
}

/**
 * Hysteresis trigger-squeeze detector: fires exactly ONE shot when the player squeezes
 * past their learned `threshold`, and requires releasing below `threshold - 0.16` before
 * the next pull can fire (just like a real single-action pistol trigger reset!).
 */
export function processTriggerPullState(
  prev: TriggerPullState,
  pullRatio: number,
  nowMs: number,
  threshold = DEFAULT_GESTURE_PROFILE.triggerFireThreshold,
): { next: TriggerPullState; fired: boolean } {
  const fireAt = Math.max(0.28, Math.min(0.88, threshold));
  const resetAt = Math.max(0.12, fireAt - 0.16);

  if (!prev.pulled && pullRatio >= fireAt && nowMs >= prev.cooldownUntil) {
    return {
      next: { pulled: true, cooldownUntil: nowMs + 145 },
      fired: true,
    };
  }
  if (prev.pulled && pullRatio <= resetAt) {
    return {
      next: { pulled: false, cooldownUntil: prev.cooldownUntil },
      fired: false,
    };
  }
  return { next: prev, fired: false };
}

/** Extracts a clean normalized direction vector & magnitude from a calibration motion trail */
export function learnMotionFromHistory(
  history: Array<{ x: number; y: number; t: number }>,
  minDistance = 0.09,
): LearnedVector | null {
  if (history.length < 2) return null;
  const start = history[0];
  const end = history[history.length - 1];
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.hypot(dx, dy);
  if (dist < minDistance) return null;
  return {
    dx: dx / dist,
    dy: dy / dist,
    magnitude: Math.max(0.1, Math.min(0.28, dist * 0.68)),
  };
}

/** Validates a persisted gesture profile loaded from localStorage */
export function sanitizeGestureProfile(raw: unknown): HandGestureProfile {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_GESTURE_PROFILE };
  const p = raw as Partial<HandGestureProfile>;
  const validVec = (v: unknown, fallback: LearnedVector): LearnedVector => {
    if (!v || typeof v !== 'object') return fallback;
    const lv = v as Partial<LearnedVector>;
    if (
      typeof lv.dx === 'number' &&
      typeof lv.dy === 'number' &&
      typeof lv.magnitude === 'number' &&
      Number.isFinite(lv.dx) &&
      Number.isFinite(lv.dy) &&
      Number.isFinite(lv.magnitude)
    ) {
      const m = Math.hypot(lv.dx, lv.dy) || 1;
      return {
        dx: lv.dx / m,
        dy: lv.dy / m,
        magnitude: Math.max(0.1, Math.min(0.28, lv.magnitude)),
      };
    }
    return fallback;
  };
  const thr =
    typeof p.triggerFireThreshold === 'number' && Number.isFinite(p.triggerFireThreshold)
      ? Math.max(0.32, Math.min(0.88, p.triggerFireThreshold))
      : DEFAULT_GESTURE_PROFILE.triggerFireThreshold;

  return {
    triggerFireThreshold: thr,
    eject: validVec(p.eject, DEFAULT_GESTURE_PROFILE.eject),
    insert: validVec(p.insert, DEFAULT_GESTURE_PROFILE.insert),
    rack: validVec(p.rack, DEFAULT_GESTURE_PROFILE.rack),
    calibrated: Boolean(p.calibrated),
  };
}

export interface HandSteeringResult {
  /** Yaw delta in radians for Three.js Y-up camera (negative = turn RIGHT, positive = turn LEFT) */
  yawDelta: number;
  /** Subtle target pitch offset in radians (negative = look down, positive = look up) */
  pitchTarget: number;
  /** Normalized turn intensity (-1 left .. 0 center .. +1 right) for HUD feedback */
  turnStrength: number;
}

/**
 * Estimates thumb-hammer drop ratio when holding a front-facing finger-gun pose.
 * MediaPipe landmarks: wrist=0, thumb TIP=4, index MCP=5, middle MCP=9.
 * Returns 0.0 when thumb is raised upright (cocked) and 1.0 when snapped down toward the knuckle.
 */
export function computeThumbHammerDrop(
  screen: Array<{ x: number; y: number; z?: number }> | null,
  world?: Array<{ x: number; y: number; z: number }> | null,
): number {
  const pts = screen && screen.length >= 10 ? screen : world && world.length >= 10 ? world : null;
  if (!pts) return 0;
  const palm = Math.hypot(pts[0].x - pts[9].x, pts[0].y - pts[9].y) || 0.0001;
  // Relative height of thumb tip ABOVE index MCP (positive when thumb is raised upright on top of grip)
  const liftAboveIndex = (pts[5].y - pts[4].y) / palm;
  // Raised hammer ~ 0.65..1.05; dropped hammer ~ -0.05..0.28
  const dropRatio = (0.68 - liftAboveIndex) / (0.68 - 0.14);
  return Math.max(0, Math.min(1, dropRatio));
}

export type GunFireReason = 'trigger' | 'thumb' | 'flick' | 'pinch' | null;

export interface GunFireState {
  trigger: TriggerPullState;
  thumbDropped: boolean;
  lastPinch: boolean;
  aimHistory: Array<{ x: number; y: number; span?: number; t: number }>;
  flickCooldownUntil: number;
}

export function createGunFireState(): GunFireState {
  return {
    trigger: createTriggerPullState(),
    thumbDropped: false,
    lastPinch: false,
    aimHistory: [],
    flickCooldownUntil: 0,
  };
}

/**
 * Multi-modal front-facing finger-gun firing detector tuned for two-handed webcam play:
 * 1) Index-finger trigger curl (`triggerPull` >= learned threshold)
 * 2) Thumb-hammer drop snap (thumb drops quickly toward index knuckle after being raised)
 * 3) Velocity-normalized upward muzzle recoil flick (guarded against lateral aiming sweeps & reload hand separation)
 * 4) Quick thumb-index pinch fallback
 */
export function processGunFireGesture(
  prev: GunFireState,
  sample: GameHandSample,
  triggerThreshold = DEFAULT_GESTURE_PROFILE.triggerFireThreshold,
): { next: GunFireState; fired: boolean; reason: GunFireReason } {
  const t = sample.t;
  const pull = sample.triggerPull ?? 0;
  const trig = processTriggerPullState(prev.trigger, pull, t, triggerThreshold);

  const thumbDrop = sample.thumbHammerDrop ?? 0;
  let nextThumbDropped = prev.thumbDropped;
  let thumbFired = false;
  if (!prev.thumbDropped && thumbDrop >= 0.72 && t >= prev.flickCooldownUntil) {
    nextThumbDropped = true;
    thumbFired = true;
  } else if (prev.thumbDropped && thumbDrop <= 0.36) {
    nextThumbDropped = false;
  }

  // Track short aim window for velocity-based crisp muzzle recoil flick
  const aimX = sample.aimX ?? sample.x;
  const aimY = sample.aimY ?? sample.y;
  const aimHistory = prev.aimHistory
    .filter((p) => t - p.t <= 220)
    .concat({ x: aimX, y: aimY, span: sample.handSpan, t })
    .slice(-12);

  let flickFired = false;
  let nextFlickCooldown = prev.flickCooldownUntil;
  if (t >= prev.flickCooldownUntil && aimHistory.length >= 2) {
    let bestPt = aimHistory[0];
    for (let i = 1; i < aimHistory.length - 1; i++) {
      if (aimHistory[i].y > bestPt.y) bestPt = aimHistory[i];
    }
    const upwardSnap = bestPt.y - aimY;
    const lateralMove = Math.abs(aimX - bestPt.x);
    const dtSec = Math.max(0.03, (t - bestPt.t) / 1000);
    const upSpeed = upwardSnap / dtSec;
    const spanChanged =
      typeof sample.handSpan === 'number' &&
      typeof bestPt.span === 'number' &&
      Math.abs(sample.handSpan - bestPt.span) > 0.08;

    // Require predominantly vertical upward recoil snap with steady hand span (never fires during side sweeps or mag reloads!)
    if (!spanChanged && upwardSnap >= 0.075 && upSpeed >= 0.58 && upwardSnap > lateralMove * 1.15) {
      flickFired = true;
      nextFlickCooldown = t + 320;
    }
  }

  const pinchFired = sample.pinching && !prev.lastPinch;

  let reason: GunFireReason = null;
  if (trig.fired) reason = 'trigger';
  else if (flickFired) reason = 'flick';
  else if (thumbFired) reason = 'thumb';
  else if (pinchFired) reason = 'pinch';

  if (reason && reason !== 'flick') {
    nextFlickCooldown = Math.max(nextFlickCooldown, t + 240);
  }

  return {
    next: {
      trigger: trig.next,
      thumbDropped: nextThumbDropped,
      lastPinch: sample.pinching,
      aimHistory: reason === 'flick' ? [] : aimHistory,
      flickCooldownUntil: nextFlickCooldown,
    },
    fired: reason !== null,
    reason,
  };
}

export const HAND_STEER_DEADZONE = 0.075;
export const HAND_STEER_MAX_YAW_SPEED = 2.65; // rad/sec when hand is pushed to the side edge
export const HAND_STEER_MAX_PITCH = 0.62; // rad max vertical pitch from hand height

/**
 * Converts normalized mirrored hand position (0 = left, 1 = right) into smooth Three.js camera steering.
 * Strictly honors the user's natural mapping:
 *  - Hand moved RIGHT (aimX > 0.5 + deadzone) -> turn RIGHT (yawDelta < 0)
 *  - Hand moved LEFT  (aimX < 0.5 - deadzone) -> turn LEFT  (yawDelta > 0)
 */
export function computeHandCameraSteering(
  aimX: number,
  aimY: number,
  dtSec: number,
  options: { deadzone?: number; maxYawSpeed?: number; maxPitch?: number } = {},
): HandSteeringResult {
  const deadzone = options.deadzone ?? HAND_STEER_DEADZONE;
  const maxYawSpeed = options.maxYawSpeed ?? HAND_STEER_MAX_YAW_SPEED;
  const maxPitch = options.maxPitch ?? HAND_STEER_MAX_PITCH;

  const dx = aimX - 0.5;
  const absDx = Math.abs(dx);
  let turnStrength = 0;
  if (absDx > deadzone) {
    const norm = Math.min(1, (absDx - deadzone) / Math.max(0.01, 0.46 - deadzone));
    // Smooth exponential curve: fine headshot precision near center, brisk turn at edges
    turnStrength = Math.sign(dx) * Math.pow(norm, 1.35);
  }

  // In Three.js Y-up right-handed coords, decreasing yaw turns RIGHT, increasing yaw turns LEFT
  const clampedDt = Math.max(0, Math.min(0.1, dtSec));
  const yawDelta = turnStrength === 0 ? 0 : -turnStrength * maxYawSpeed * clampedDt;

  const dy = 0.5 - aimY; // positive when hand rises above center
  const absDy = Math.abs(dy);
  let pitchTarget = 0;
  if (absDy > 0.08) {
    const pNorm = Math.min(1, (absDy - 0.08) / 0.4);
    pitchTarget = Math.sign(dy) * Math.pow(pNorm, 1.15) * maxPitch;
  }

  return { yawDelta, pitchTarget, turnStrength };
}

/**
 * Synchronizes the 3D weapon & gloved hands with real hand position, wrist tilt,
 * and upward/backward firing recoil shockwave.
 * Two-handed grip stabilizes recoil by 32% just like real marksmanship!
 */
export function computeHandWeaponOffset(
  aimX: number,
  aimY: number,
  aimRoll: number,
  recoilImpulse: number,
  twoHandedGrip: boolean,
): { x: number; y: number; z: number; rotX: number; rotY: number; rotZ: number; recoilScale: number } {
  const recoilScale = twoHandedGrip ? 0.68 : 1.0;
  const effRecoil = Math.max(0, recoilImpulse) * recoilScale;
  const offsetX = Math.max(-0.11, Math.min(0.11, (aimX - 0.5) * 0.22));
  const offsetY = Math.max(-0.08, Math.min(0.09, (0.52 - aimY) * 0.18));
  const clampedRoll = Math.max(-0.42, Math.min(0.42, aimRoll));

  return {
    x: offsetX,
    y: offsetY + effRecoil * 0.022,
    z: effRecoil * 0.072,
    rotX: effRecoil * 0.26 + offsetY * 0.65,
    rotY: -offsetX * 0.85,
    rotZ: clampedRoll * 0.55,
    recoilScale,
  };
}

export const DEFAULT_MAG_SIZE = 12;
export const DEFAULT_RESERVE_MAGS = 5;
export const RELOAD_MOTION_MIN_DELTA = 0.105;
export const RELOAD_MOTION_WINDOW_MS = 680;
export const RELOAD_MOTION_COOLDOWN_MS = 400;

export function createInitialAmmoState(
  magSize = DEFAULT_MAG_SIZE,
  reserveMags = DEFAULT_RESERVE_MAGS,
): PistolAmmoState {
  return {
    magSize,
    magAmmo: magSize,
    chambered: true,
    reserveMags,
    slideLockedBack: false,
    stage: 'ready',
    stageProgress: 0,
  };
}

export function createHandReloadMotionState(): HandReloadMotionState {
  return {
    history: [],
    cooldownUntil: 0,
  };
}

/** Total live rounds immediately fireable (mag + chambered round if tactical reload) */
export function getTotalLoadedRounds(state: PistolAmmoState): number {
  return state.magAmmo + (state.chambered && state.stage === 'ready' ? 0 : 0);
}

export function getDisplayAmmo(state: PistolAmmoState): { loaded: number; chamberBonus: boolean } {
  if (state.stage !== 'ready') {
    return {
      loaded: state.chambered ? 1 : 0,
      chamberBonus: state.chambered,
    };
  }
  return {
    loaded: state.magAmmo,
    chamberBonus: state.chambered && state.magAmmo > state.magSize,
  };
}

/** Attempts to fire one round from the pistol. Locks the slide back when hitting 0. */
export function firePistolRound(state: PistolAmmoState): {
  next: PistolAmmoState;
  fired: boolean;
  emptyClick: boolean;
  lockedBack: boolean;
} {
  if (state.stage !== 'ready') {
    return { next: state, fired: false, emptyClick: true, lockedBack: false };
  }
  if (state.magAmmo <= 0 || !state.chambered) {
    const next: PistolAmmoState = {
      ...state,
      magAmmo: 0,
      chambered: false,
      slideLockedBack: true,
    };
    return { next, fired: false, emptyClick: true, lockedBack: true };
  }

  const remaining = state.magAmmo - 1;
  if (remaining === 0) {
    return {
      next: {
        ...state,
        magAmmo: 0,
        chambered: false,
        slideLockedBack: true,
      },
      fired: true,
      emptyClick: false,
      lockedBack: true,
    };
  }

  return {
    next: {
      ...state,
      magAmmo: remaining,
      chambered: true,
      slideLockedBack: false,
    },
    fired: true,
    emptyClick: false,
    lockedBack: false,
  };
}

/** Enters realistic reload mode (preserves chambered round for tactical +1 reload). */
export function beginReloadSequence(state: PistolAmmoState): {
  next: PistolAmmoState;
  started: boolean;
  reason?: 'already_reloading' | 'no_reserve' | 'full';
} {
  if (state.stage !== 'ready') {
    return { next: state, started: false, reason: 'already_reloading' };
  }
  if (state.reserveMags <= 0) {
    return { next: state, started: false, reason: 'no_reserve' };
  }
  if (state.magAmmo >= state.magSize + 1) {
    return { next: state, started: false, reason: 'full' };
  }

  return {
    next: {
      ...state,
      stage: 'need_eject',
      stageProgress: 0,
    },
    started: true,
  };
}

/**
 * Advances the physical reload sequence when the player performs the matching step:
 *  - 'eject'  -> magazine drops out (moves to 'need_insert')
 *  - 'insert' -> fresh magazine seats in grip (goes directly to 'ready' if +1 chambered, else 'need_rack')
 *  - 'rack'   -> slide pulls back and snaps forward, chambering round (moves to 'ready')
 */
export function applyReloadAction(
  state: PistolAmmoState,
  action: ReloadAction,
): {
  next: PistolAmmoState;
  accepted: boolean;
  completed: boolean;
} {
  if (state.stage === 'need_eject' && action === 'eject') {
    return {
      next: {
        ...state,
        stage: 'need_insert',
        stageProgress: 0,
        magAmmo: 0,
      },
      accepted: true,
      completed: false,
    };
  }

  if (state.stage === 'need_insert' && action === 'insert') {
    if (state.reserveMags <= 0) {
      return { next: state, accepted: false, completed: false };
    }
    const reserveAfter = state.reserveMags - 1;
    // Tactical reload: round stayed in the chamber, so no slide rack needed!
    if (state.chambered && !state.slideLockedBack) {
      return {
        next: {
          ...state,
          reserveMags: reserveAfter,
          magAmmo: state.magSize + 1,
          chambered: true,
          slideLockedBack: false,
          stage: 'ready',
          stageProgress: 0,
        },
        accepted: true,
        completed: true,
      };
    }

    // Empty reload: mag is seated, slide is still locked back -> require rack!
    return {
      next: {
        ...state,
        reserveMags: reserveAfter,
        magAmmo: state.magSize,
        stage: 'need_rack',
        stageProgress: 0,
      },
      accepted: true,
      completed: false,
    };
  }

  if (state.stage === 'need_rack' && action === 'rack') {
    return {
      next: {
        ...state,
        chambered: true,
        slideLockedBack: false,
        stage: 'ready',
        stageProgress: 0,
      },
      accepted: true,
      completed: true,
    };
  }

  return { next: state, accepted: false, completed: false };
}

/**
 * Maps a live camera hand movement into a realistic reload gesture action based on the current stage:
 *  - 'need_eject'  : brisk downward motion (dy > +threshold) drops the empty magazine
 *  - 'need_insert' : brisk upward motion (dy < -threshold) slaps the new magazine in
 *  - 'need_rack'   : brisk horizontal pull (|dx| > threshold) racks the steel slide back
 */
export function detectHandReloadAction(
  motion: HandReloadMotionState,
  sample: GameHandSample | null,
  stage: ReloadStage,
  profile: HandGestureProfile = DEFAULT_GESTURE_PROFILE,
): { nextMotion: HandReloadMotionState; action: ReloadAction | null } {
  if (!sample || stage === 'ready') {
    return {
      nextMotion: {
        history: [],
        cooldownUntil: motion.cooldownUntil,
        lastIsSecondary: undefined,
      },
      action: null,
    };
  }

  // If the tracked hand flipped between primary and secondary (common with clasped two-hand grips!),
  // reset history so we never read a phantom jump between hands as a reload swipe.
  const isSec = Boolean(sample.isSecondaryHand);
  const baseHistory =
    motion.lastIsSecondary !== undefined && motion.lastIsSecondary !== isSec ? [] : motion.history;

  const recent = baseHistory
    .filter((p) => sample.t - p.t <= RELOAD_MOTION_WINDOW_MS)
    .concat({ x: sample.x, y: sample.y, t: sample.t, span: sample.handSpan })
    .slice(-22);

  if (sample.t < motion.cooldownUntil || recent.length < 3) {
    return {
      nextMotion: { history: recent, cooldownUntil: motion.cooldownUntil, lastIsSecondary: isSec },
      action: null,
    };
  }

  const first = recent[0];
  const dx = sample.x - first.x;
  const dy = sample.y - first.y;
  const dist = Math.hypot(dx, dy);

  // Measure palm-to-palm separation/closing delta when both hands are visible
  let spanDelta: number | null = null;
  if (typeof sample.handSpan === 'number') {
    const firstSpan = recent.find((p) => typeof p.span === 'number')?.span;
    if (typeof firstSpan === 'number') {
      spanDelta = sample.handSpan - firstSpan;
    }
  }

  let matched: ReloadAction | null = null;
  if (stage === 'need_eject') {
    const target = profile.eject;
    const minDist = profile.calibrated ? target.magnitude : RELOAD_MOTION_MIN_DELTA;
    const cos = dist > 0.001 ? (dx * target.dx + dy * target.dy) / dist : 0;
    const downwardMatch =
      dist >= minDist &&
      (cos >= 0.58 || (!profile.calibrated && dy >= RELOAD_MOTION_MIN_DELTA && Math.abs(dy) > Math.abs(dx) * 1.05));
    const twoHandOpen = spanDelta !== null && spanDelta >= 0.1;
    if (downwardMatch || twoHandOpen) {
      matched = 'eject';
    }
  } else if (stage === 'need_insert') {
    const target = profile.insert;
    const minDist = profile.calibrated ? target.magnitude : RELOAD_MOTION_MIN_DELTA;
    const cos = dist > 0.001 ? (dx * target.dx + dy * target.dy) / dist : 0;
    const upwardMatch =
      dist >= minDist &&
      (cos >= 0.58 || (!profile.calibrated && dy <= -RELOAD_MOTION_MIN_DELTA && Math.abs(dy) > Math.abs(dx) * 1.05));
    const twoHandClose = spanDelta !== null && spanDelta <= -0.09;
    if (upwardMatch || twoHandClose) {
      matched = 'insert';
    }
  } else if (stage === 'need_rack') {
    const target = profile.rack;
    const minDist = profile.calibrated ? target.magnitude : RELOAD_MOTION_MIN_DELTA;
    const absCos = dist > 0.001 ? Math.abs(dx * target.dx + dy * target.dy) / dist : 0;
    const horizontalMatch =
      dist >= minDist &&
      (absCos >= 0.58 || (!profile.calibrated && Math.abs(dx) >= RELOAD_MOTION_MIN_DELTA && Math.abs(dx) > Math.abs(dy) * 1.05));
    const slidePullApart = spanDelta !== null && Math.abs(spanDelta) >= 0.11;
    if (horizontalMatch || slidePullApart) {
      matched = 'rack';
    }
  }

  if (matched) {
    return {
      nextMotion: {
        history: [],
        cooldownUntil: sample.t + RELOAD_MOTION_COOLDOWN_MS,
        lastIsSecondary: isSec,
      },
      action: matched,
    };
  }

  return {
    nextMotion: { history: recent, cooldownUntil: motion.cooldownUntil, lastIsSecondary: isSec },
    action: null,
  };
}

export function computeDamage(
  weapon: WeaponType,
  hitZone: 'head' | 'body',
  heavyAttack = false,
): number {
  if (weapon === 'knife') {
    if (heavyAttack) return 120;
    return hitZone === 'head' ? 95 : 68;
  }
  return hitZone === 'head' ? 115 : 38;
}

export function getWaveEnemyCount(wave: number): number {
  return Math.min(14, 3 + wave * 2);
}

export function getWaveEnemyHp(wave: number, isRusher: boolean): number {
  const base = isRusher ? 75 : 100;
  return Math.round(base + Math.max(0, wave - 1) * 12);
}

export function getReloadStagePromptAr(stage: ReloadStage): {
  step: number;
  title: string;
  gesture: string;
  keyHint: string;
} | null {
  switch (stage) {
    case 'need_eject':
      return {
        step: 1,
        title: 'أخرج المخزن',
        gesture: '↓ أنزل يدك للأسفل',
        keyHint: 'R / ↓',
      };
    case 'need_insert':
      return {
        step: 2,
        title: 'أدخل مخزناً جديداً',
        gesture: '↑ ارفع يدك للأعلى',
        keyHint: 'R / ↑',
      };
    case 'need_rack':
      return {
        step: 3,
        title: 'اسحب الأجزاء',
        gesture: '↔ اسحب يدك جانباً',
        keyHint: 'R / →',
      };
    default:
      return null;
  }
}
