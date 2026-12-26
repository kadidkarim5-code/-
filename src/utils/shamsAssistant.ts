import type { AppId, EnvironmentId } from '../types/spatial';

export type ShamsActionType =
  | 'none'
  | 'open_app'
  | 'search_youtube'
  | 'search_web'
  | 'create_note'
  | 'open_launcher'
  | 'close_launcher'
  | 'close_top'
  | 'minimize_all'
  | 'enter_headset_ar'
  | 'toggle_stereo'
  | 'toggle_camera'
  | 'switch_camera'
  | 'toggle_hands'
  | 'toggle_air_write'
  | 'recenter'
  | 'reset_layout'
  | 'set_env'
  | 'set_high_fps'
  | 'rotate_head';

export interface ShamsAction {
  type: ShamsActionType;
  target?: string;
  value?: string;
  enabled?: boolean;
}

export interface ShamsTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface ShamsApiResponse {
  reply: string;
  action: ShamsAction;
}

const VALID_ACTION_TYPES = new Set<ShamsActionType>([
  'none',
  'open_app',
  'search_youtube',
  'search_web',
  'create_note',
  'open_launcher',
  'close_launcher',
  'close_top',
  'minimize_all',
  'enter_headset_ar',
  'toggle_stereo',
  'toggle_camera',
  'switch_camera',
  'toggle_hands',
  'toggle_air_write',
  'recenter',
  'reset_layout',
  'set_env',
  'set_high_fps',
  'rotate_head',
]);

const VALID_APPS = new Set<AppId>([
  'notes',
  'browser',
  'media',
  'photos',
  'music',
  'maps',
  'calculator',
  'clock',
  'direct',
  'settings',
]);

const VALID_ENVS = new Set<EnvironmentId>(['room', 'alpine', 'desert', 'camera']);

/**
 * Normalizes Arabic text for resilient wake-word & voice-command matching:
 * removes diacritics/tatweel, unifies alef/taa marbuta/yaa forms, and trims spaces.
 */
export function normalizeArabic(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // tashkeel & tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[.,،؟?!؛:«»"'()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const WAKE_PATTERNS: RegExp[] = [
  /(?:^|\s)(?:يا\s+)?شمس\s*الدين(?:\s+|$)/i,
  /(?:^|\s)(?:يا\s+)?شمس\s+دين(?:\s+|$)/i,
  /(?:^|\s)(?:يا\s+)?شمسدين(?:\s+|$)/i,
  /(?:^|\s)(?:hey\s+|ok\s+|hi\s+)?shams(?:\s+(?:al|el)\s*din)?(?:\s+|$)/i,
];

/**
 * Detects whether a transcript invokes the wake word "شمس الدين" and returns
 * the trailing command/question text (if spoken in the same breath).
 */
export function detectWakeWord(rawTranscript: string): {
  triggered: boolean;
  command: string;
} {
  const norm = normalizeArabic(rawTranscript);
  if (!norm) return { triggered: false, command: '' };

  for (const re of WAKE_PATTERNS) {
    const match = re.exec(norm);
    if (match) {
      const afterIndex = match.index + match[0].length;
      const command = norm.slice(afterIndex).trim();
      return { triggered: true, command };
    }
  }
  return { triggered: false, command: '' };
}

/**
 * Parses common Arabic/English spatial OS voice commands instantly with zero
 * network latency. Returns `{ type: 'none' }` for open-ended AI questions.
 */
export function parseLocalSpatialCommand(rawText: string): ShamsAction {
  const text = normalizeArabic(rawText);
  if (!text) return { type: 'none' };

  // Strip optional leading polite verb
  const clean = text.replace(/^(?:لو سمحت|من فضلك|ممكن|اريد ان|اريد|ابي|عايز|بليز|please)\s+/, '');

  // YouTube search
  const ytSearch = clean.match(/^(?:ابحث|دور|شغل|افتح)\s+(?:في\s+)?(?:يوتيوب|اليوتيوب|youtube)\s+(?:عن\s+)?(.+)$/);
  if (ytSearch?.[1]) {
    return { type: 'search_youtube', value: ytSearch[1].trim() };
  }

  // Web search
  const webSearch = clean.match(/^(?:ابحث|دور|فتش)\s+(?:في\s+)?(?:كروم|المتصفح|قوقل|جوجل|النت|الانترنت|google|chrome)\s+(?:عن\s+)?(.+)$/);
  if (webSearch?.[1]) {
    return { type: 'search_web', value: webSearch[1].trim() };
  }

  // Create note
  const noteMatch = clean.match(/^(?:اكتب|سجل|احفظ|اضف)\s+(?:ملاحظه|ملاحظات)\s+(.+)$/);
  if (noteMatch?.[1]) {
    return { type: 'create_note', value: noteMatch[1].trim() };
  }

  // Headset AR combo mode
  if (/(?:وضع\s+الخوذه|شغل\s+الخوذه|خوذه\s+ar|الواقع\s+المعزز|headset\s+ar)/.test(clean)) {
    return { type: 'enter_headset_ar' };
  }

  // Air writing / keyboard
  if (/(?:رسم\s+في\s+الهواء|ارسم\s+في\s+الهواء|لوحه\s+رسم)/.test(clean)) {
    return { type: 'toggle_air_write', target: 'draw', enabled: true };
  }
  if (/(?:اغلق|اقفل|اوقف)\s+(?:الكتابه\s+في\s+الهواء|لوحه\s+المفاتيح|الرسم)/.test(clean)) {
    return { type: 'toggle_air_write', target: 'keyboard', enabled: false };
  }
  if (/(?:الكتابه\s+في\s+الهواء|لوحه\s+المفاتيح|اكتب\s+في\s+الهواء|air\s+write)/.test(clean)) {
    return { type: 'toggle_air_write', target: 'keyboard', enabled: true };
  }

  // Launcher open/close
  if (/(?:افتح|اظهر|اعرض)\s+(?:قائمه\s+)?التطبيقات/.test(clean)) {
    return { type: 'open_launcher' };
  }
  if (/(?:اغلق|اقفل|اخف)\s+(?:قائمه\s+)?التطبيقات/.test(clean)) {
    return { type: 'close_launcher' };
  }

  // Window control
  if (/(?:صغر|اخف)\s+(?:الكل|جميع\s+النوافذ|كل\s+النوافذ|النوافذ)/.test(clean)) {
    return { type: 'minimize_all' };
  }
  if (/(?:اغلق|اقفل|سكر)\s+(?:هذه\s+)?النافذه/.test(clean) || clean === 'اغلق' || clean === 'اقفل' || clean === 'رجوع') {
    return { type: 'close_top' };
  }
  if (/(?:اعد\s+ترتيب|ترتيب\s+النوافذ|استعاده\s+الترتيب)/.test(clean)) {
    return { type: 'reset_layout' };
  }
  if (/(?:اعد\s+تمركز|تمركز|توسيط\s+النظر|recenter)/.test(clean)) {
    return { type: 'recenter' };
  }

  // Stereo 3D mode
  if (/(?:اغلق|اقفل|اوقف)\s+(?:وضع\s+)?(?:النظاره|3d|ثلاثي\s+الابعاد|sbs)/.test(clean)) {
    return { type: 'toggle_stereo', enabled: false };
  }
  if (/(?:شغل|افتح|فعل)\s+(?:وضع\s+)?(?:النظاره|3d|ثلاثي\s+الابعاد|sbs)/.test(clean)) {
    return { type: 'toggle_stereo', enabled: true };
  }

  // Hand tracking
  if (/(?:اوقف|اغلق|اقفل)\s+(?:تتبع\s+)?اليد/.test(clean)) {
    return { type: 'toggle_hands', enabled: false };
  }
  if (/(?:شغل|فعل|افتح)\s+(?:تتبع\s+)?(?:اليد|الايماءات)/.test(clean)) {
    return { type: 'toggle_hands', enabled: true };
  }

  // Camera controls
  if (/(?:بدل|غير|اعكس|اقلب)\s+(?:الكاميرا|العدسه)/.test(clean)) {
    return { type: 'switch_camera' };
  }
  if (/(?:اوقف|اغلق|اقفل)\s+الكاميرا/.test(clean)) {
    return { type: 'toggle_camera', enabled: false };
  }
  if (/(?:شغل|افتح|فعل)\s+الكاميرا|رؤيه\s+امامي/.test(clean)) {
    return { type: 'toggle_camera', enabled: true };
  }

  // Environments
  if (/(?:بيئه|غير\s+الي|انتقل\s+الي)\s+(?:الجبال|الالب|جبل)/.test(clean)) {
    return { type: 'set_env', target: 'alpine' };
  }
  if (/(?:بيئه|غير\s+الي|انتقل\s+الي)\s+(?:الصحراء|صحراء|الغروب)/.test(clean)) {
    return { type: 'set_env', target: 'desert' };
  }
  if (/(?:بيئه|غير\s+الي|عوده\s+الي|ارجع\s+الي)\s+الغرفه/.test(clean)) {
    return { type: 'set_env', target: 'room' };
  }

  // 60 FPS mode
  if (/(?:60\s*fps|وضع\s+السلاسه|السلاسه)/.test(clean)) {
    const off = /(?:اوقف|اغلق|تعطيل)/.test(clean);
    return { type: 'set_high_fps', enabled: !off };
  }

  // Head rotation commands
  if (/(?:التفت|لف|دور|انظر)\s+(?:الي\s+)?اليمين|يمين/.test(clean) && clean.length < 24) {
    return { type: 'rotate_head', target: 'right' };
  }
  if (/(?:التفت|لف|دور|انظر)\s+(?:الي\s+)?اليسار|يسار/.test(clean) && clean.length < 24) {
    return { type: 'rotate_head', target: 'left' };
  }
  if (/(?:التفت|انظر)\s+(?:الي\s+)?(?:الاعلي|فوق)/.test(clean)) {
    return { type: 'rotate_head', target: 'up' };
  }
  if (/(?:التفت|انظر)\s+(?:الي\s+)?(?:الاسفل|تحت)/.test(clean)) {
    return { type: 'rotate_head', target: 'down' };
  }

  // Direct app launches (only when clearly phrased as open/launch command)
  if (/^(?:افتح|شغل|اظهر|اعرض|open|launch)\s+/.test(clean)) {
    if (/(?:يوتيوب|اليوتيوب|youtube|فيديو|السينما)/.test(clean)) return { type: 'open_app', target: 'media' };
    if (/(?:كروم|متصفح|المتصفح|chrome|browser|قوقل|جوجل|ويب)/.test(clean)) return { type: 'open_app', target: 'browser' };
    if (/(?:ملاحظات|الملاحظات|ملاحظه|notes)/.test(clean)) return { type: 'open_app', target: 'notes' };
    if (/(?:خرائط|الخرائط|خريطه|maps)/.test(clean)) return { type: 'open_app', target: 'maps' };
    if (/(?:موسيقي|الموسيقي|صوت|الصوت|music)/.test(clean)) return { type: 'open_app', target: 'music' };
    if (/(?:صور|الصور|معرض|photos)/.test(clean)) return { type: 'open_app', target: 'photos' };
    if (/(?:حاسبه|الحاسبه|اله\s+حاسبه|calculator)/.test(clean)) return { type: 'open_app', target: 'calculator' };
    if (/(?:ساعه|الساعه|مؤقت|المؤقت|clock|timer)/.test(clean)) return { type: 'open_app', target: 'clock' };
    if (/(?:اختصارات|وصول\s+مباشر|المباشر|direct)/.test(clean)) return { type: 'open_app', target: 'direct' };
    if (/(?:اعدادات|الاعدادات|الضبط|settings)/.test(clean)) return { type: 'open_app', target: 'settings' };
  }

  return { type: 'none' };
}

/**
 * Safely validates and sanitizes a JSON payload returned by the AI model.
 */
export function sanitizeShamsResponse(raw: unknown): ShamsApiResponse {
  if (!raw || typeof raw !== 'object') {
    return { reply: '', action: { type: 'none' } };
  }
  const obj = raw as Record<string, unknown>;
  const reply = typeof obj.reply === 'string' ? obj.reply.trim().slice(0, 1800) : '';
  const act = obj.action as Record<string, unknown> | undefined;
  const rawType = typeof act?.type === 'string' ? (act.type as ShamsActionType) : 'none';
  const type: ShamsActionType = VALID_ACTION_TYPES.has(rawType) ? rawType : 'none';

  const action: ShamsAction = { type };
  if (typeof act?.target === 'string' && act.target.trim()) {
    const t = act.target.trim().toLowerCase();
    if (type === 'open_app' && !VALID_APPS.has(t as AppId)) {
      return { reply, action: { type: 'none' } };
    }
    if (type === 'set_env' && !VALID_ENVS.has(t as EnvironmentId)) {
      return { reply, action: { type: 'none' } };
    }
    action.target = t;
  }
  if (typeof act?.value === 'string' && act.value.trim()) {
    action.value = act.value.trim().slice(0, 500);
  }
  if (typeof act?.enabled === 'boolean') {
    action.enabled = act.enabled;
  }

  return { reply, action };
}

/**
 * Returns a concise Arabic confirmation phrase for local instant spatial commands.
 */
export function describeActionArabic(action: ShamsAction): string {
  switch (action.type) {
    case 'open_app': {
      const names: Record<string, string> = {
        media: 'يوتيوب',
        browser: 'متصفح كروم',
        notes: 'الملاحظات',
        maps: 'الخرائط',
        music: 'الصوت المكاني',
        photos: 'الصور',
        calculator: 'الحاسبة',
        clock: 'الساعة والمؤقت',
        direct: 'الوصول المباشر',
        settings: 'الإعدادات',
      };
      return `تم فتح ${names[action.target ?? ''] ?? 'التطبيق'}.`;
    }
    case 'search_youtube':
      return `أبحث لك في يوتيوب عن ${action.value ?? ''}.`;
    case 'search_web':
      return `أبحث لك في كروم عن ${action.value ?? ''}.`;
    case 'create_note':
      return `تمت إضافة ملاحظتك: ${action.value ?? ''}.`;
    case 'open_launcher':
      return 'فتحت قائمة التطبيقات.';
    case 'close_launcher':
      return 'أغلقت قائمة التطبيقات.';
    case 'close_top':
      return 'تم إغلاق النافذة الحالية.';
    case 'minimize_all':
      return 'تم تصغير جميع النوافذ.';
    case 'enter_headset_ar':
      return 'تم تفعيل وضع الخوذة AR بالكاميرا الخلفية وتتبع اليد.';
    case 'toggle_stereo':
      return action.enabled === false ? 'تم إيقاف وضع النظارة.' : 'تم تفعيل وضع النظارة ثلاثي الأبعاد.';
    case 'toggle_camera':
      return action.enabled === false ? 'تم إيقاف الكاميرا والعودة للغرفة.' : 'تم تشغيل الكاميرا الخلفية.';
    case 'switch_camera':
      return 'تم تبديل عدسة الكاميرا.';
    case 'toggle_hands':
      return action.enabled === false ? 'تم إيقاف تتبع اليد.' : 'تم تفعيل تتبع اليد بالإيماءات.';
    case 'toggle_air_write':
      if (action.enabled === false) return 'تم إغلاق الكتابة في الهواء.';
      return action.target === 'draw' ? 'فتحت وضع الرسم في الهواء.' : 'فتحت لوحة الكتابة في الهواء.';
    case 'recenter':
      return 'تمت إعادة تمركز النظر.';
    case 'reset_layout':
      return 'تمت استعادة ترتيب النوافذ الافتراضي.';
    case 'set_env':
      return 'تم تغيير البيئة المكانية.';
    case 'set_high_fps':
      return action.enabled === false ? 'تم إيقاف وضع السلاسة.' : 'تم تفعيل وضع 60 إطاراً في الثانية.';
    case 'rotate_head':
      return 'تم تحريك زاوية النظر.';
    default:
      return '';
  }
}
