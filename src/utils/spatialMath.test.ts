import test from 'node:test';
import assert from 'node:assert/strict';
import {
  anchorWindowInWorld,
  clampHeadPose,
  computeEnvironmentParallax,
  computeSpatialPan,
  formatCompassDirection,
  normalizeYaw360,
  projectWindowToScreen,
  screenDeltaToWorldDelta,
  shortestAngleDelta,
  wrapAngle180,
} from './spatialMath';

test('world-anchored window shifts opposite to head yaw so it stays fixed in the room', () => {
  const win = { worldX: 0, worldY: 0, worldZ: 0, scale: 1, followHead: false };
  const center = projectWindowToScreen(win, { yaw: 0, pitch: 0 }, 1440, 900);
  const lookedRight = projectWindowToScreen(win, { yaw: 20, pitch: 0 }, 1440, 900);
  const lookedLeft = projectWindowToScreen(win, { yaw: -20, pitch: 0 }, 1440, 900);

  assert.equal(center.tx, 0);
  assert.ok(lookedRight.tx < 0, 'Looking right should move anchored window to the left on screen');
  assert.ok(lookedLeft.tx > 0, 'Looking left should move anchored window to the right on screen');
});

test('360° wraparound keeps window placed behind user (180°) visible across the ±180 seam', () => {
  const behindWin = { worldX: 175, worldY: 0, worldZ: 0, scale: 1, followHead: false };
  const fromFront = projectWindowToScreen(behindWin, { yaw: 0, pitch: 0 }, 1440, 900);
  const turnedAround = projectWindowToScreen(behindWin, { yaw: -175, pitch: 0 }, 1440, 900);
  const fullSpin = projectWindowToScreen(behindWin, { yaw: 175, pitch: 0 }, 1440, 900);

  assert.equal(fromFront.inView, false);
  assert.equal(turnedAround.inView, true);
  assert.ok(turnedAround.tx < 0, '175° window seen from -175° is only 10° to the left');
  assert.equal(fullSpin.tx, 0);
  assert.equal(fullSpin.inView, true);
});

test('carried or followHead window travels with the user when head turns 360°', () => {
  const win = { worldX: 4, worldY: 0, worldZ: 0, scale: 1, followHead: true };
  const center = projectWindowToScreen(win, { yaw: 0, pitch: 0 }, 1440, 900);
  const turned = projectWindowToScreen(win, { yaw: 155, pitch: -10 }, 1440, 900);
  assert.equal(center.tx, turned.tx);
  assert.equal(center.ty, turned.ty);

  const carried = projectWindowToScreen(
    { ...win, followHead: false },
    { yaw: -140, pitch: 15 },
    1440,
    900,
    { isCarried: true },
  );
  assert.equal(center.tx, carried.tx);
  assert.equal(center.ty, carried.ty);
});

test('stereo parallax shifts left and right eyes oppositely and scales with depth', () => {
  const nearWin = { worldX: 0, worldY: 0, worldZ: -160, scale: 1, followHead: false };
  const farWin = { worldX: 0, worldY: 0, worldZ: 160, scale: 1, followHead: false };

  const leftNear = projectWindowToScreen(nearWin, { yaw: 0, pitch: 0 }, 720, 900, { eye: -1, ipd: 14 });
  const rightNear = projectWindowToScreen(nearWin, { yaw: 0, pitch: 0 }, 720, 900, { eye: 1, ipd: 14 });
  const leftFar = projectWindowToScreen(farWin, { yaw: 0, pitch: 0 }, 720, 900, { eye: -1, ipd: 14 });

  assert.ok(leftNear.stereoOffsetX > 0);
  assert.ok(rightNear.stereoOffsetX < 0);
  assert.ok(Math.abs(leftNear.stereoOffsetX) > Math.abs(leftFar.stereoOffsetX));
});

test('re-anchoring carried window wraps across 360° so user can drop windows behind them', () => {
  const dropped = anchorWindowInWorld(20, -3, { yaw: 170, pitch: 10 });
  assert.equal(dropped.worldX, -170);
  assert.equal(dropped.worldY, 7);
});

test('angle wrapping helpers handle full multi-turn rotations cleanly', () => {
  assert.equal(wrapAngle180(360), 0);
  assert.equal(wrapAngle180(190), -170);
  assert.equal(wrapAngle180(-190), 170);
  assert.equal(normalizeYaw360(-90), 270);
  assert.equal(shortestAngleDelta(175, -175), -10);
  assert.equal(formatCompassDirection(0), 'الأمام');
  assert.equal(formatCompassDirection(90), 'اليمين');
  assert.equal(formatCompassDirection(180), 'الخلف');
  assert.equal(formatCompassDirection(270), 'اليسار');
});

test('screenDeltaToWorldDelta converts drag pixels inversely to depth factor', () => {
  const nearDelta = screenDeltaToWorldDelta(120, 0, 1440, 900, -200);
  const farDelta = screenDeltaToWorldDelta(120, 0, 1440, 900, 200);
  assert.ok(farDelta.dWorldX > nearDelta.dWorldX);
  assert.ok(nearDelta.dWorldX > 0);
});

test('computeSpatialPan rotates smoothly in 360° using sine of relative angle', () => {
  assert.ok(Math.abs(computeSpatialPan(0, 0, false)) < 0.001);
  assert.ok(Math.abs(computeSpatialPan(90, 0, false) - 1) < 0.001);
  assert.ok(Math.abs(computeSpatialPan(-90, 0, false) + 1) < 0.001);
  assert.ok(Math.abs(computeSpatialPan(180, 0, false)) < 0.001);
  assert.equal(computeSpatialPan(90, 40, true), 1);
});

test('clampHeadPose wraps yaw in full 360° and clamps extreme pitch only', () => {
  const clamped = clampHeadPose({ yaw: 450, pitch: -999 });
  assert.equal(clamped.yaw, 90);
  assert.equal(clamped.pitch, -78);
  const parallax = computeEnvironmentParallax({ yaw: 90, pitch: -10 });
  assert.equal(parallax.bgPercentX, 25);
  assert.ok(parallax.y < 0);
});
