export type AirKeyboardLang = 'ar' | 'en' | 'num';
export type AirWriteMode = 'keyboard' | 'draw';

export interface InkPoint {
  x: number;
  y: number;
}

export interface InkStroke {
  id: number;
  color: string;
  width: number;
  points: InkPoint[];
}

export const AR_KEY_ROWS: string[][] = [
  ['ض', 'ص', 'ث', 'ق', 'ف', 'غ', 'ع', 'ه', 'خ', 'ح', 'ج', 'د'],
  ['ش', 'س', 'ي', 'ب', 'ل', 'ا', 'ت', 'ن', 'م', 'ك', 'ط'],
  ['ئ', 'ء', 'ؤ', 'ر', 'لا', 'ى', 'ة', 'و', 'ز', 'ظ', 'ذ'],
];

export const EN_KEY_ROWS: string[][] = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', '.', ','],
];

export const NUM_KEY_ROWS: string[][] = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['@', '#', '$', '%', '&', '*', '-', '+', '=', '/'],
  ['؟', '!', ':', ';', '"', "'", '(', ')', '.', ','],
];

export function getKeyboardRows(lang: AirKeyboardLang, shift = false): string[][] {
  if (lang === 'ar') return AR_KEY_ROWS;
  if (lang === 'num') return NUM_KEY_ROWS;
  if (!shift) return EN_KEY_ROWS;
  return EN_KEY_ROWS.map((row) => row.map((k) => k.toUpperCase()));
}

export type AirKeyAction =
  | { type: 'char'; value: string }
  | { type: 'space' }
  | { type: 'backspace' }
  | { type: 'clear' }
  | { type: 'newline' };

/**
 * Pure text editor reducer for the floating spatial Air Keyboard.
 */
export function applyAirKey(current: string, action: AirKeyAction): string {
  switch (action.type) {
    case 'char':
      return current + action.value;
    case 'space':
      return current + ' ';
    case 'newline':
      return current + '\n';
    case 'backspace': {
      // Properly delete full Unicode grapheme/surrogate pair
      const chars = Array.from(current);
      chars.pop();
      return chars.join('');
    }
    case 'clear':
      return '';
  }
}

/**
 * Appends an air-writing point only if it moved past `minDistPx` from the last
 * sample, keeping 60 FPS ink strokes smooth and compact in memory.
 */
export function shouldAppendInkPoint(
  points: InkPoint[],
  next: InkPoint,
  minDistPx = 3,
): boolean {
  if (points.length === 0) return true;
  const last = points[points.length - 1];
  return Math.hypot(next.x - last.x, next.y - last.y) >= minDistPx;
}

/**
 * Writes a new value directly into a React-controlled <input> or <textarea>
 * by invoking the native prototype setter and bubbling an `input` event.
 */
export function setControlledInputValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  nextValue: string,
): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor?.set) {
    descriptor.set.call(el, nextValue);
  } else {
    el.value = nextValue;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

export const AIR_INK_COLORS = [
  { id: 'sky', value: '#38bdf8', label: 'أزرق سماوي' },
  { id: 'white', value: '#f8fafc', label: 'أبيض مضيء' },
  { id: 'emerald', value: '#34d399', label: 'أخضر' },
  { id: 'amber', value: '#fbbf24', label: 'ذهبي' },
  { id: 'rose', value: '#fb7185', label: 'وردي' },
] as const;
