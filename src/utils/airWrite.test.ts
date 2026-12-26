import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAirKey,
  getKeyboardRows,
  shouldAppendInkPoint,
} from './airWrite';

test('applyAirKey edits Arabic and English text accurately', () => {
  let text = '';
  text = applyAirKey(text, { type: 'char', value: 'م' });
  text = applyAirKey(text, { type: 'char', value: 'ر' });
  text = applyAirKey(text, { type: 'char', value: 'ح' });
  text = applyAirKey(text, { type: 'char', value: 'ب' });
  text = applyAirKey(text, { type: 'char', value: 'ا' });
  assert.equal(text, 'مرحبا');

  text = applyAirKey(text, { type: 'space' });
  text = applyAirKey(text, { type: 'char', value: 'V' });
  text = applyAirKey(text, { type: 'char', value: 'R' });
  assert.equal(text, 'مرحبا VR');

  text = applyAirKey(text, { type: 'backspace' });
  assert.equal(text, 'مرحبا V');

  text = applyAirKey(text, { type: 'newline' });
  text = applyAirKey(text, { type: 'char', value: '1' });
  assert.equal(text, 'مرحبا V\n1');

  text = applyAirKey(text, { type: 'clear' });
  assert.equal(text, '');
});

test('getKeyboardRows returns Arabic, English lowercase/uppercase, and numeric layouts', () => {
  const ar = getKeyboardRows('ar');
  assert.equal(ar.length, 3);
  assert.ok(ar[0].includes('ض'));

  const enLower = getKeyboardRows('en', false);
  assert.ok(enLower[0].includes('q'));

  const enUpper = getKeyboardRows('en', true);
  assert.ok(enUpper[0].includes('Q'));

  const num = getKeyboardRows('num');
  assert.ok(num[0].includes('5'));
  assert.ok(num[2].includes('؟'));
});

test('shouldAppendInkPoint filters tiny jitter for smooth 60 FPS strokes', () => {
  assert.equal(shouldAppendInkPoint([], { x: 10, y: 10 }), true);
  assert.equal(shouldAppendInkPoint([{ x: 10, y: 10 }], { x: 11, y: 11 }), false);
  assert.equal(shouldAppendInkPoint([{ x: 10, y: 10 }], { x: 14, y: 10 }), true);
  assert.equal(shouldAppendInkPoint([{ x: 10, y: 10 }], { x: 10, y: 14 }), true);
});
