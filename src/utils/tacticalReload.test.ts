import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GESTURE_PROFILE,
  applyReloadAction,
  beginReloadSequence,
  computeDamage,
  computeHandCameraSteering,
  computeHandWeaponOffset,
  computeIndexTriggerPull,
  computeThumbHammerDrop,
  createGunFireState,
  createHandReloadMotionState,
  createInitialAmmoState,
  createTriggerPullState,
  detectHandReloadAction,
  firePistolRound,
  getWaveEnemyCount,
  getWaveEnemyHp,
  learnMotionFromHistory,
  processGunFireGesture,
  processTriggerPullState,
  sanitizeGestureProfile,
} from './tacticalReload';

test('firing all 12 rounds locks the slide back and emits emptyClick on next pull', () => {
  let state = createInitialAmmoState(12, 3);
  for (let i = 0; i < 12; i++) {
    const res = firePistolRound(state);
    assert.equal(res.fired, true);
    state = res.next;
  }
  assert.equal(state.magAmmo, 0);
  assert.equal(state.chambered, false);
  assert.equal(state.slideLockedBack, true);

  const dry = firePistolRound(state);
  assert.equal(dry.fired, false);
  assert.equal(dry.emptyClick, true);
});

test('empty reload requires all 3 physical stages: eject -> insert -> rack', () => {
  let state = createInitialAmmoState(2, 2);
  state = firePistolRound(state).next;
  state = firePistolRound(state).next;
  assert.equal(state.slideLockedBack, true);

  const start = beginReloadSequence(state);
  assert.equal(start.started, true);
  assert.equal(start.next.stage, 'need_eject');

  // Out-of-order actions must be rejected
  assert.equal(applyReloadAction(start.next, 'insert').accepted, false);
  assert.equal(applyReloadAction(start.next, 'rack').accepted, false);

  const ejected = applyReloadAction(start.next, 'eject');
  assert.equal(ejected.accepted, true);
  assert.equal(ejected.completed, false);
  assert.equal(ejected.next.stage, 'need_insert');

  const inserted = applyReloadAction(ejected.next, 'insert');
  assert.equal(inserted.accepted, true);
  assert.equal(inserted.completed, false);
  assert.equal(inserted.next.stage, 'need_rack');
  assert.equal(inserted.next.reserveMags, 1);

  const racked = applyReloadAction(inserted.next, 'rack');
  assert.equal(racked.accepted, true);
  assert.equal(racked.completed, true);
  assert.equal(racked.next.stage, 'ready');
  assert.equal(racked.next.magAmmo, 2);
  assert.equal(racked.next.chambered, true);
  assert.equal(racked.next.slideLockedBack, false);
});

test('tactical reload with round in chamber completes in 2 stages with +1 bonus round', () => {
  let state = createInitialAmmoState(12, 3);
  state = firePistolRound(state).next; // 11 left, still chambered
  const start = beginReloadSequence(state);
  const ejected = applyReloadAction(start.next, 'eject');
  const inserted = applyReloadAction(ejected.next, 'insert');

  assert.equal(inserted.completed, true);
  assert.equal(inserted.next.stage, 'ready');
  assert.equal(inserted.next.magAmmo, 13); // 12+1!
  assert.equal(inserted.next.chambered, true);
});

test('detectHandReloadAction reads downward eject, upward insert, and horizontal rack motions', () => {
  // 1. Eject (hand drops down)
  let m = createHandReloadMotionState();
  m = detectHandReloadAction(m, { x: 0.5, y: 0.35, pinching: true, t: 0 }, 'need_eject').nextMotion;
  m = detectHandReloadAction(m, { x: 0.5, y: 0.45, pinching: true, t: 80 }, 'need_eject').nextMotion;
  const eject = detectHandReloadAction(m, { x: 0.51, y: 0.62, pinching: true, t: 160 }, 'need_eject');
  assert.equal(eject.action, 'eject');

  // 2. Insert (hand rises up)
  let m2 = createHandReloadMotionState();
  m2 = detectHandReloadAction(m2, { x: 0.5, y: 0.72, pinching: true, t: 0 }, 'need_insert').nextMotion;
  m2 = detectHandReloadAction(m2, { x: 0.5, y: 0.60, pinching: true, t: 80 }, 'need_insert').nextMotion;
  const insert = detectHandReloadAction(m2, { x: 0.49, y: 0.46, pinching: true, t: 160 }, 'need_insert');
  assert.equal(insert.action, 'insert');

  // 3. Rack (hand pulls sideways)
  let m3 = createHandReloadMotionState();
  m3 = detectHandReloadAction(m3, { x: 0.62, y: 0.45, pinching: true, t: 0 }, 'need_rack').nextMotion;
  m3 = detectHandReloadAction(m3, { x: 0.51, y: 0.46, pinching: true, t: 90 }, 'need_rack').nextMotion;
  const rack = detectHandReloadAction(m3, { x: 0.40, y: 0.45, pinching: true, t: 180 }, 'need_rack');
  assert.equal(rack.action, 'rack');

  // Jitter below threshold must NOT trigger
  let jitter = createHandReloadMotionState();
  jitter = detectHandReloadAction(jitter, { x: 0.5, y: 0.5, pinching: false, t: 0 }, 'need_eject').nextMotion;
  jitter = detectHandReloadAction(jitter, { x: 0.51, y: 0.52, pinching: false, t: 80 }, 'need_eject').nextMotion;
  const none = detectHandReloadAction(jitter, { x: 0.51, y: 0.54, pinching: false, t: 160 }, 'need_eject');
  assert.equal(none.action, null);
});

test('computeIndexTriggerPull & processTriggerPullState detect curled trigger squeeze with reset hysteresis', () => {
  // Straight index finger (wrist -> MCP -> PIP -> TIP straight)
  const straight = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  straight[0] = { x: 0, y: 0, z: 0 };
  straight[9] = { x: 0, y: -0.09, z: 0 };
  straight[5] = { x: 0.02, y: -0.09, z: 0 };
  straight[6] = { x: 0.02, y: -0.13, z: 0 };
  straight[8] = { x: 0.02, y: -0.18, z: 0 };
  const straightRatio = computeIndexTriggerPull(straight);

  // Curled trigger finger (TIP curled sharply inward toward palm)
  const curled = straight.map((p) => ({ ...p }));
  curled[8] = { x: 0.02, y: -0.11, z: 0.03 };
  const curledRatio = computeIndexTriggerPull(curled);

  assert.ok(curledRatio > straightRatio + 0.45, `Expected curled (${curledRatio}) >> straight (${straightRatio})`);

  let ts = createTriggerPullState();
  const s1 = processTriggerPullState(ts, 0.72, 100, 0.56);
  assert.equal(s1.fired, true);
  // Holding squeezed does NOT double-fire
  const s2 = processTriggerPullState(s1.next, 0.75, 400, 0.56);
  assert.equal(s2.fired, false);
  // Releasing resets trigger
  const s3 = processTriggerPullState(s2.next, 0.25, 500, 0.56);
  assert.equal(s3.next.pulled, false);
  // Next squeeze fires cleanly
  const s4 = processTriggerPullState(s3.next, 0.7, 650, 0.56);
  assert.equal(s4.fired, true);
});

test('learnMotionFromHistory teaches custom diagonal reload motions recognized by detectHandReloadAction', () => {
  const learnedEject = learnMotionFromHistory([
    { x: 0.4, y: 0.3, t: 0 },
    { x: 0.52, y: 0.48, t: 160 },
  ]);
  assert.ok(learnedEject !== null);
  const customProfile = sanitizeGestureProfile({
    ...DEFAULT_GESTURE_PROFILE,
    eject: learnedEject!,
    calibrated: true,
  });

  let m = createHandReloadMotionState();
  m = detectHandReloadAction(m, { x: 0.42, y: 0.32, pinching: false, t: 0 }, 'need_eject', customProfile).nextMotion;
  m = detectHandReloadAction(m, { x: 0.48, y: 0.41, pinching: false, t: 80 }, 'need_eject', customProfile).nextMotion;
  const hit = detectHandReloadAction(m, { x: 0.55, y: 0.51, pinching: false, t: 160 }, 'need_eject', customProfile);
  assert.equal(hit.action, 'eject');
});

test('computeHandCameraSteering turns right on right hand, left on left hand, and ignores deadzone jitter', () => {
  const center = computeHandCameraSteering(0.52, 0.5, 0.016);
  assert.equal(center.yawDelta, 0);
  assert.equal(center.turnStrength, 0);

  const right = computeHandCameraSteering(0.82, 0.5, 0.016);
  assert.ok(right.yawDelta < 0, 'Moving hand right must decrease yaw to turn right in Three.js');
  assert.ok(right.turnStrength > 0.4);

  const left = computeHandCameraSteering(0.18, 0.5, 0.016);
  assert.ok(left.yawDelta > 0, 'Moving hand left must increase yaw to turn left in Three.js');
  assert.ok(left.turnStrength < -0.4);

  const farRight = computeHandCameraSteering(0.95, 0.5, 0.016);
  assert.ok(Math.abs(farRight.yawDelta) > Math.abs(right.yawDelta), 'Stronger edge deflection turns faster');
});

test('computeHandWeaponOffset synchronizes recoil kick and reduces kick with two-handed grip', () => {
  const oneHand = computeHandWeaponOffset(0.65, 0.45, 0.2, 1.0, false);
  const twoHand = computeHandWeaponOffset(0.65, 0.45, 0.2, 1.0, true);
  assert.ok(oneHand.x > 0);
  assert.ok(oneHand.rotX > 0.2);
  assert.ok(twoHand.z < oneHand.z, 'Two-handed grip stabilizes backward recoil kick');
  assert.equal(twoHand.recoilScale, 0.68);
});

test('combat damage and wave progression scale cleanly', () => {
  assert.ok(computeDamage('pistol', 'head') > computeDamage('pistol', 'body') * 2);
  assert.ok(computeDamage('knife', 'body', true) >= 100);
  assert.ok(getWaveEnemyCount(3) > getWaveEnemyCount(1));
  assert.ok(getWaveEnemyHp(3, false) > getWaveEnemyHp(1, false));
});

test('computeIndexTriggerPull supports 2D landmark fallback when worldLandmarks are unavailable', () => {
  const straight2d = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  straight2d[0] = { x: 0.5, y: 0.72 };
  straight2d[9] = { x: 0.5, y: 0.56 };
  straight2d[5] = { x: 0.52, y: 0.56 };
  straight2d[6] = { x: 0.52, y: 0.48 };
  straight2d[8] = { x: 0.52, y: 0.39 };
  const sRatio = computeIndexTriggerPull(null, straight2d);

  const curled2d = straight2d.map((p) => ({ ...p }));
  curled2d[8] = { x: 0.52, y: 0.55 };
  const cRatio = computeIndexTriggerPull(null, curled2d);

  assert.ok(cRatio > sRatio + 0.45, `Expected 2D curled (${cRatio}) >> straight (${sRatio})`);
});

test('computeThumbHammerDrop & processGunFireGesture detect thumb snap and upward muzzle flick firing', () => {
  const cocked = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  cocked[0] = { x: 0.5, y: 0.75 };
  cocked[9] = { x: 0.5, y: 0.55 };
  cocked[5] = { x: 0.52, y: 0.55 };
  cocked[4] = { x: 0.52, y: 0.38 }; // raised upright
  const raisedDrop = computeThumbHammerDrop(cocked);

  const dropped = cocked.map((p) => ({ ...p }));
  dropped[4] = { x: 0.52, y: 0.55 }; // snapped down onto knuckle
  const snappedDrop = computeThumbHammerDrop(dropped);
  assert.ok(snappedDrop > raisedDrop + 0.65);

  // Thumb snap fires once and holds cleanly until raised back up
  let gs = createGunFireState();
  const r1 = processGunFireGesture(gs, { x: 0.5, y: 0.5, thumbHammerDrop: snappedDrop, pinching: false, t: 100 });
  assert.equal(r1.fired, true);
  assert.equal(r1.reason, 'thumb');
  const r2 = processGunFireGesture(r1.next, { x: 0.5, y: 0.5, thumbHammerDrop: snappedDrop, pinching: false, t: 500 });
  assert.equal(r2.fired, false);

  // Quick upward muzzle recoil flick fires once
  let gf = createGunFireState();
  gf = processGunFireGesture(gf, { x: 0.5, y: 0.62, aimY: 0.62, pinching: false, t: 0 }).next;
  gf = processGunFireGesture(gf, { x: 0.5, y: 0.60, aimY: 0.60, pinching: false, t: 60 }).next;
  const flick = processGunFireGesture(gf, { x: 0.5, y: 0.49, aimY: 0.49, pinching: false, t: 120 });
  assert.equal(flick.fired, true);
  assert.equal(flick.reason, 'flick');
});

test('detectHandReloadAction resets history on hand switch and detects two-hand separation eject & slap insert', () => {
  // Hand switch (clasped flicker) must NOT trigger a phantom eject
  let sw = createHandReloadMotionState();
  sw = detectHandReloadAction(sw, { x: 0.5, y: 0.35, isSecondaryHand: false, pinching: false, t: 0 }, 'need_eject').nextMotion;
  sw = detectHandReloadAction(sw, { x: 0.5, y: 0.36, isSecondaryHand: false, pinching: false, t: 60 }, 'need_eject').nextMotion;
  const jump = detectHandReloadAction(sw, { x: 0.5, y: 0.68, isSecondaryHand: true, pinching: false, t: 120 }, 'need_eject');
  assert.equal(jump.action, null);

  // Two-hand separation ejects magazine
  let sp = createHandReloadMotionState();
  sp = detectHandReloadAction(sp, { x: 0.5, y: 0.5, handSpan: 0.08, isSecondaryHand: true, pinching: false, t: 0 }, 'need_eject').nextMotion;
  sp = detectHandReloadAction(sp, { x: 0.5, y: 0.5, handSpan: 0.14, isSecondaryHand: true, pinching: false, t: 70 }, 'need_eject').nextMotion;
  const sep = detectHandReloadAction(sp, { x: 0.5, y: 0.5, handSpan: 0.24, isSecondaryHand: true, pinching: false, t: 140 }, 'need_eject');
  assert.equal(sep.action, 'eject');

  // Two-hand slap together inserts fresh magazine
  let cl = createHandReloadMotionState();
  cl = detectHandReloadAction(cl, { x: 0.5, y: 0.5, handSpan: 0.26, isSecondaryHand: true, pinching: false, t: 0 }, 'need_insert').nextMotion;
  cl = detectHandReloadAction(cl, { x: 0.5, y: 0.5, handSpan: 0.20, isSecondaryHand: true, pinching: false, t: 70 }, 'need_insert').nextMotion;
  const slap = detectHandReloadAction(cl, { x: 0.5, y: 0.5, handSpan: 0.12, isSecondaryHand: true, pinching: false, t: 140 }, 'need_insert');
  assert.equal(slap.action, 'insert');
});

test('processGunFireGesture ignores upward drift during fast lateral aiming or two-hand reload separation', () => {
  // Fast side aim sweep with slight upward drift must NOT misfire
  let side = createGunFireState();
  side = processGunFireGesture(side, { x: 0.3, y: 0.55, aimX: 0.3, aimY: 0.55, pinching: false, t: 0 }).next;
  side = processGunFireGesture(side, { x: 0.45, y: 0.51, aimX: 0.45, aimY: 0.51, pinching: false, t: 60 }).next;
  const sideRes = processGunFireGesture(side, { x: 0.62, y: 0.46, aimX: 0.62, aimY: 0.46, pinching: false, t: 120 });
  assert.equal(sideRes.fired, false);

  // Hand separation (reload gesture) must NOT misfire
  let sep = createGunFireState();
  sep = processGunFireGesture(sep, { x: 0.5, y: 0.60, aimX: 0.5, aimY: 0.60, handSpan: 0.08, pinching: false, t: 0 }).next;
  sep = processGunFireGesture(sep, { x: 0.5, y: 0.56, aimX: 0.5, aimY: 0.56, handSpan: 0.15, pinching: false, t: 60 }).next;
  const sepRes = processGunFireGesture(sep, { x: 0.5, y: 0.48, aimX: 0.5, aimY: 0.48, handSpan: 0.24, pinching: false, t: 120 });
  assert.equal(sepRes.fired, false);
});
