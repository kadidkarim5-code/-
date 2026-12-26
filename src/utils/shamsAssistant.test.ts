import test from 'node:test';
import assert from 'node:assert/strict';
import {
  describeActionArabic,
  detectWakeWord,
  normalizeArabic,
  parseLocalSpatialCommand,
  sanitizeShamsResponse,
} from './shamsAssistant';

test('normalizeArabic strips diacritics and unifies letter forms', () => {
  assert.equal(normalizeArabic('يَا شَمْسُ الدِّينِ، أَفْتَحُ مَلَاحِظَةً'), 'يا شمس الدين افتح ملاحظه');
  assert.equal(normalizeArabic('إلى الكاميرا الخلفية؟'), 'الي الكاميرا الخلفيه');
});

test('detectWakeWord catches Arabic and English wake word variants and extracts trailing command', () => {
  assert.deepEqual(detectWakeWord('يا شمس الدين افتح يوتيوب'), {
    triggered: true,
    command: 'افتح يوتيوب',
  });
  assert.deepEqual(detectWakeWord('شمس الدين'), {
    triggered: true,
    command: '',
  });
  assert.deepEqual(detectWakeWord('شمسدين شغل الكاميرا'), {
    triggered: true,
    command: 'شغل الكاميرا',
  });
  assert.deepEqual(detectWakeWord('Hey Shams open chrome'), {
    triggered: true,
    command: 'open chrome',
  });
  assert.deepEqual(detectWakeWord('مرحبا كيف حالك اليوم'), {
    triggered: false,
    command: '',
  });
});

test('parseLocalSpatialCommand routes app launches, searches, notes, and headset modes', () => {
  assert.deepEqual(parseLocalSpatialCommand('افتح يوتيوب'), { type: 'open_app', target: 'media' });
  assert.deepEqual(parseLocalSpatialCommand('افتح متصفح كروم'), { type: 'open_app', target: 'browser' });
  assert.deepEqual(parseLocalSpatialCommand('ابحث في يوتيوب عن فضاء'), {
    type: 'search_youtube',
    value: 'فضاء',
  });
  assert.deepEqual(parseLocalSpatialCommand('اكتب ملاحظة اشتري حليب'), {
    type: 'create_note',
    value: 'اشتري حليب',
  });
  assert.deepEqual(parseLocalSpatialCommand('شغل وضع الخوذة'), { type: 'enter_headset_ar' });
  assert.deepEqual(parseLocalSpatialCommand('صغر الكل'), { type: 'minimize_all' });
  assert.deepEqual(parseLocalSpatialCommand('افتح الرسم في الهواء'), {
    type: 'toggle_air_write',
    target: 'draw',
    enabled: true,
  });
  assert.deepEqual(parseLocalSpatialCommand('ما هي عاصمة فرنسا'), { type: 'none' });
});

test('sanitizeShamsResponse validates AI action enums and rejects unknown app IDs', () => {
  const valid = sanitizeShamsResponse({
    reply: 'تفضل، فتحت لك يوتيوب.',
    action: { type: 'open_app', target: 'media' },
  });
  assert.equal(valid.reply, 'تفضل، فتحت لك يوتيوب.');
  assert.deepEqual(valid.action, { type: 'open_app', target: 'media' });
  assert.equal(describeActionArabic(valid.action), 'تم فتح يوتيوب.');

  const invalidApp = sanitizeShamsResponse({
    reply: 'تم',
    action: { type: 'open_app', target: 'malware_app' },
  });
  assert.deepEqual(invalidApp.action, { type: 'none' });
});
