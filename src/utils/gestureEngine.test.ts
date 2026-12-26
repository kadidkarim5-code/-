import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adaptiveSmoothPoint,
  createGestureEngineState,
  detectTwoHandZoom,
  HAND_BONES,
  matchTrackedHands,
  processHandLandmarks,
  smoothLandmarks2D,
  smoothLandmarks3D,
} from './gestureEngine';
import type { Point2D, Point3D } from '../types/spatial';

function makeBaseHand() {
  const world: Point3D[] = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  const screen: Point2D[] = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  // Wrist -> middle MCP = palm size 1.0
  world[0] = { x: 0, y: 0, z: 0 };
  world[9] = { x: 0, y: 1, z: 0 };
  // MCP joints spaced naturally
  world[5] = { x: 0.3, y: 0.9, z: 0 };
  world[13] = { x: -0.25, y: 0.95, z: 0 };
  world[17] = { x: -0.45, y: 0.85, z: 0 };
  // Tucked thumb default
  world[4] = { x: 0.35, y: 0.85, z: 0 };
  return { world, screen };
}

function setFinger(world: Point3D[], mcp: number, pip: number, tip: number, extended: boolean, x: number) {
  world[mcp] = { x, y: 0.9, z: 0 };
  if (extended) {
    world[pip] = { x, y: 1.3, z: 0 };
    world[tip] = { x, y: 1.75, z: 0 };
  } else {
    world[pip] = { x, y: 1.1, z: 0 };
    world[tip] = { x, y: 0.65, z: 0 };
  }
}

function makeOpenPalm(palmScreenX = 0.5) {
  const { world, screen } = makeBaseHand();
  world[4] = { x: 1.2, y: 0.8, z: 0 };
  setFinger(world, 5, 6, 8, true, 0.3);
  setFinger(world, 9, 10, 12, true, 0);
  setFinger(world, 13, 14, 16, true, -0.25);
  setFinger(world, 17, 18, 20, true, -0.45);
  screen[0] = { x: 1 - palmScreenX, y: 0.6 };
  screen[9] = { x: 1 - palmScreenX, y: 0.4 };
  screen[5] = { x: 1 - palmScreenX, y: 0.45 };
  return { world, screen };
}

function makeFist() {
  const { world, screen } = makeBaseHand();
  setFinger(world, 5, 6, 8, false, 0.3);
  setFinger(world, 9, 10, 12, false, 0);
  setFinger(world, 13, 14, 16, false, -0.25);
  setFinger(world, 17, 18, 20, false, -0.45);
  return { world, screen };
}

function makePeaceSign() {
  const { world, screen } = makeBaseHand();
  setFinger(world, 5, 6, 8, true, 0.3);
  setFinger(world, 9, 10, 12, true, 0);
  setFinger(world, 13, 14, 16, false, -0.25);
  setFinger(world, 17, 18, 20, false, -0.45);
  return { world, screen };
}

function makeThreeFingers() {
  const { world, screen } = makeBaseHand();
  setFinger(world, 5, 6, 8, true, 0.3);
  setFinger(world, 9, 10, 12, true, 0);
  setFinger(world, 13, 14, 16, true, -0.25);
  setFinger(world, 17, 18, 20, false, -0.45);
  return { world, screen };
}

function makePinch(pinchScreenX = 0.5, pinchScreenY = 0.5) {
  const { world, screen } = makeBaseHand();
  world[5] = { x: 0.2, y: 0.8, z: 0 };
  world[6] = { x: 0.22, y: 1.0, z: 0 };
  world[8] = { x: 0.25, y: 1.2, z: 0 };
  world[4] = { x: 0.28, y: 1.15, z: 0 }; // gap ~ 0.06 < 0.27
  screen[4] = { x: 1 - pinchScreenX, y: pinchScreenY };
  screen[8] = { x: 1 - pinchScreenX, y: pinchScreenY };
  return { world, screen };
}

test('HAND_BONES connects valid landmark indices 0..20', () => {
  assert.ok(HAND_BONES.length >= 20);
  for (const [a, b] of HAND_BONES) {
    assert.ok(a >= 0 && a <= 20 && b >= 0 && b <= 20);
  }
});

test('adaptiveSmoothPoint stays steady on micro jitter and snappy on large fast moves', () => {
  const micro = adaptiveSmoothPoint({ x: 0.5, y: 0.5 }, { x: 0.502, y: 0.5 }, 16);
  const fast = adaptiveSmoothPoint({ x: 0.2, y: 0.5 }, { x: 0.6, y: 0.5 }, 16);
  const microRatio = (micro.x - 0.5) / 0.002;
  const fastRatio = (fast.x - 0.2) / 0.4;
  assert.ok(fastRatio > microRatio * 2, `Expected fast tracking (${fastRatio}) >> micro (${microRatio})`);
});

test('open palm held for 7 frames emits open_palm once with smooth progress 0..1', () => {
  let state = createGestureEngineState();
  const hand = makeOpenPalm();
  let fired = 0;
  for (let i = 0; i < 12; i += 1) {
    const res = processHandLandmarks(state, hand.screen, hand.world, i * 30);
    state = res.nextState;
    if (i === 3) assert.ok(state.poseProgress > 0.3 && state.poseProgress < 0.9);
    fired += res.events.filter((e) => e.name === 'open_palm').length;
  }
  assert.equal(fired, 1);
  assert.equal(state.poseProgress, 1);
});

test('fist, peace_sign, and three_fingers emit accurately once held', () => {
  const cases: Array<[ReturnType<typeof makeBaseHand>, string]> = [
    [makeFist(), 'home_fist'],
    [makePeaceSign(), 'peace_sign'],
    [makeThreeFingers(), 'three_fingers'],
  ];
  for (const [hand, expected] of cases) {
    let state = createGestureEngineState();
    let fired = 0;
    for (let i = 0; i < 10; i += 1) {
      const res = processHandLandmarks(state, hand.screen, hand.world, i * 30);
      state = res.nextState;
      fired += res.events.filter((e) => e.name === expected).length;
    }
    assert.equal(fired, 1, `expected ${expected} to fire exactly once`);
  }
});

test('quick pinch locks aim anchor and emits pinch_click immediately on release', () => {
  let state = createGestureEngineState();
  // Aim at 0.5, 0.5 first
  const aim = makeOpenPalm(0.5);
  for (let i = 0; i < 4; i++) {
    state = processHandLandmarks(state, aim.screen, aim.world, i * 16).nextState;
  }
  const pinch = makePinch(0.5, 0.5);
  state = processHandLandmarks(state, pinch.screen, pinch.world, 100).nextState;
  const lockedAnchor = state.clickAnchor;
  assert.ok(lockedAnchor, 'expected click anchor to be frozen on pinch start');

  const release = processHandLandmarks(state, aim.screen, aim.world, 210);
  const click = release.events.find((e) => e.name === 'pinch_click');
  assert.ok(click);
  assert.equal(click.x, lockedAnchor?.x);
  assert.equal(release.events.some((e) => e.name === 'drag_start'), false);
});

test('two quick pinches emit double_pinch and pinch+move emits drag_start', () => {
  let state = createGestureEngineState();
  const pinch = makePinch(0.4, 0.4);
  const open = makeOpenPalm(0.4);

  state = processHandLandmarks(state, pinch.screen, pinch.world, 100).nextState;
  state = processHandLandmarks(state, open.screen, open.world, 160).nextState;
  state = processHandLandmarks(state, pinch.screen, pinch.world, 300).nextState;
  const dbl = processHandLandmarks(state, open.screen, open.world, 380);
  assert.equal(dbl.events.some((e) => e.name === 'double_pinch'), true);

  let dragState = createGestureEngineState();
  const p1 = makePinch(0.4, 0.4);
  const p2 = makePinch(0.56, 0.45);
  dragState = processHandLandmarks(dragState, p1.screen, p1.world, 100).nextState;
  const drag = processHandLandmarks(dragState, p2.screen, p2.world, 200);
  assert.equal(drag.events.some((e) => e.name === 'drag_start'), true);
  const move = drag.events.find((e) => e.name === 'drag_move');
  assert.ok(move && (move.dx ?? 0) > 0.1);
});

test('fast horizontal open-hand swipe emits swipe_right / swipe_left', () => {
  let state = createGestureEngineState();
  const xs = [0.3, 0.42, 0.56];
  let swiped = '';
  xs.forEach((x, idx) => {
    const h = makeOpenPalm(x);
    const res = processHandLandmarks(state, h.screen, h.world, 100 + idx * 50);
    state = res.nextState;
    const sw = res.events.find((e) => e.name === 'swipe_right' || e.name === 'swipe_left');
    if (sw) swiped = sw.name;
  });
  assert.equal(swiped, 'swipe_right');
});

test('detectTwoHandZoom emits positive delta when spreading pinched hands apart', () => {
  const a1 = makePinch(0.35, 0.5);
  const b1 = makePinch(0.65, 0.5);
  const start = detectTwoHandZoom(null, a1, b1);
  assert.equal(start.scaleDelta, 0);
  assert.ok(start.nextSpan !== null);

  const a2 = makePinch(0.25, 0.5);
  const b2 = makePinch(0.75, 0.5);
  const spread = detectTwoHandZoom(start.nextSpan, a2, b2);
  assert.ok(spread.scaleDelta > 0.1, `expected positive zoom delta, got ${spread.scaleDelta}`);
});

test('smoothLandmarks2D & smoothLandmarks3D damp jitter while following fast movements', () => {
  const base2d = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  const jitter2d = base2d.map((p, i) => ({ x: p.x + (i === 8 ? 0.004 : 0), y: p.y }));
  const fast2d = base2d.map((p, i) => ({ x: p.x + (i === 8 ? 0.35 : 0), y: p.y }));
  const smJ = smoothLandmarks2D(base2d, jitter2d, 33);
  const smF = smoothLandmarks2D(base2d, fast2d, 33);
  assert.ok((smJ[8].x - 0.5) / 0.004 < (smF[8].x - 0.5) / 0.35 * 0.5);

  const base3d = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  const fast3d = base3d.map((p, i) => ({ x: i === 8 ? 0.25 : 0, y: 0, z: 0 }));
  const sm3 = smoothLandmarks3D(base3d, fast3d, 33);
  assert.ok(sm3[8].x > 0.18, 'Fast 3D finger movement must stay snappy');
});

test('matchTrackedHands preserves primary and secondary hand identities when MediaPipe swaps indices', () => {
  const hLeft = makeOpenPalm(0.3);
  const hRight = makeOpenPalm(0.7);
  const init = matchTrackedHands(
    { primaryPalm: null, secondaryPalm: null },
    [hLeft.screen, hRight.screen],
    [hLeft.world, hRight.world],
  );
  // Swap array order in next frame (simulating overlapping hands)
  const swapped = matchTrackedHands(
    init.nextTrack,
    [hRight.screen, hLeft.screen],
    [hRight.world, hLeft.world],
  );
  assert.ok(swapped.primary2d !== null && swapped.secondary2d !== null);
  assert.equal(swapped.primary2d[0].x, hLeft.screen[0].x);
  assert.equal(swapped.secondary2d[0].x, hRight.screen[0].x);
});

test('static complex pose tolerates a single blurry drop frame without losing progress', () => {
  let state = createGestureEngineState();
  const peace = makePeaceSign();
  const blurry = makeFist();
  let fired = 0;
  for (let i = 0; i < 4; i++) {
    const res = processHandLandmarks(state, peace.screen, peace.world, i * 33);
    state = res.nextState;
    fired += res.events.filter((e) => e.name === 'peace_sign').length;
  }
  // Inject 1 blurry frame
  state = processHandLandmarks(state, blurry.screen, blurry.world, 150).nextState;
  assert.equal(state.pose, 'peace_sign', 'Single noisy frame must not reset complex pose hold');
  for (let i = 5; i < 10; i++) {
    const res = processHandLandmarks(state, peace.screen, peace.world, i * 33);
    state = res.nextState;
    fired += res.events.filter((e) => e.name === 'peace_sign').length;
  }
  assert.equal(fired, 1);
});
