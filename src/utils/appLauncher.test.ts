import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyShortcutTarget,
  extractYoutubeId,
  isLikelyFrameBlocked,
  mapHandPointerToScreen,
} from './appLauncher';

test('extractYoutubeId handles watch, short, shorts, live, embed, and bare IDs', () => {
  assert.equal(extractYoutubeId('aqz-KE-bpKQ'), 'aqz-KE-bpKQ');
  assert.equal(extractYoutubeId('https://www.youtube.com/watch?v=aqz-KE-bpKQ'), 'aqz-KE-bpKQ');
  assert.equal(extractYoutubeId('https://m.youtube.com/watch?v=YE7VzlLtp-4&t=12s'), 'YE7VzlLtp-4');
  assert.equal(extractYoutubeId('https://youtu.be/LXb3EKWsInQ'), 'LXb3EKWsInQ');
  assert.equal(extractYoutubeId('https://www.youtube.com/shorts/LXb3EKWsInQ'), 'LXb3EKWsInQ');
  assert.equal(extractYoutubeId('https://www.youtube.com/live/YE7VzlLtp-4'), 'YE7VzlLtp-4');
  assert.equal(extractYoutubeId('https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ'), 'aqz-KE-bpKQ');
  assert.equal(extractYoutubeId('not-a-valid-video'), null);
});

test('classifyShortcutTarget opens YouTube inside media window and Maps inside maps window', () => {
  const ytHome = classifyShortcutTarget('https://www.youtube.com');
  assert.equal(ytHome.appId, 'media');
  assert.equal(ytHome.youtubeVideoId, undefined);

  const ytVid = classifyShortcutTarget('https://youtu.be/aqz-KE-bpKQ');
  assert.equal(ytVid.appId, 'media');
  assert.equal(ytVid.youtubeVideoId, 'aqz-KE-bpKQ');

  const maps = classifyShortcutTarget('https://maps.google.com');
  assert.equal(maps.appId, 'maps');

  const wiki = classifyShortcutTarget('https://ar.wikipedia.org');
  assert.equal(wiki.appId, 'browser');
  assert.equal(wiki.url, 'https://ar.wikipedia.org');
});

test('isLikelyFrameBlocked detects restricted sites accurately', () => {
  assert.equal(isLikelyFrameBlocked('https://mail.google.com'), true);
  assert.equal(isLikelyFrameBlocked('https://web.whatsapp.com'), true);
  assert.equal(isLikelyFrameBlocked('https://ar.wikipedia.org'), false);
  assert.equal(isLikelyFrameBlocked('https://archive.org'), false);
});

test('mapHandPointerToScreen keeps stereo pinches inside the interactive left eye', () => {
  const mono = mapHandPointerToScreen(0.8, 0.5, 1000, 600, false);
  assert.deepEqual(mono, { x: 800, y: 300 });

  const stereo = mapHandPointerToScreen(0.8, 0.5, 1000, 600, true);
  assert.deepEqual(stereo, { x: 400, y: 300 });
});
