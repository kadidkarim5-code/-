import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWrappedPanoramaOffset,
  createRafBatcher,
  shouldCommitPose,
  shouldRunHitTest,
} from './frameScheduler';

test('shouldCommitPose filters sub-epsilon sensor jitter', () => {
  assert.equal(shouldCommitPose({ yaw: 10, pitch: 2 }, { yaw: 10.02, pitch: 2.01 }), false);
  assert.equal(shouldCommitPose({ yaw: 10, pitch: 2 }, { yaw: 10.08, pitch: 2 }), true);
  assert.equal(shouldCommitPose({ yaw: 0, pitch: -5 }, { yaw: 0, pitch: -5.12 }), true);
});

test('computeWrappedPanoramaOffset wraps seamlessly into [-tileWidth, 0]', () => {
  assert.equal(computeWrappedPanoramaOffset(0, 1000), 0);
  assert.equal(computeWrappedPanoramaOffset(-250, 1000), -250);
  assert.equal(computeWrappedPanoramaOffset(-1250, 1000), -250);
  assert.equal(computeWrappedPanoramaOffset(150, 1000), -850);
  assert.equal(computeWrappedPanoramaOffset(1000, 1000), 0);
  assert.equal(computeWrappedPanoramaOffset(50, 0), 0);
});

test('shouldRunHitTest runs on first frame, after interval, or after pointer move', () => {
  assert.equal(shouldRunHitTest(0, 0, 10, 10, 0, 100), true);
  assert.equal(shouldRunHitTest(10, 10, 10.5, 10.5, 100, 110), false);
  assert.equal(shouldRunHitTest(10, 10, 10.5, 10.5, 100, 140), true);
  assert.equal(shouldRunHitTest(10, 10, 15, 10, 100, 110), true);
});

test('createRafBatcher coalesces multiple pushes into a single animation-frame flush', () => {
  const flushed: number[] = [];
  const callbacks: Array<() => void> = [];
  let cancelledId: number | null = null;

  const batcher = createRafBatcher<number>(
    (v) => flushed.push(v),
    (cb) => {
      callbacks.push(cb);
      return 42;
    },
    (id) => {
      cancelledId = id;
    },
  );

  batcher.push(1);
  batcher.push(2);
  batcher.push(3);
  assert.deepEqual(flushed, []);
  callbacks[0]?.();
  assert.deepEqual(flushed, [3]);

  batcher.push(9);
  batcher.cancel();
  assert.equal(cancelledId, 42);
  assert.deepEqual(flushed, [3]);
});
