import type {
  CustomShortcut,
  NoteItem,
  SpatialSettings,
  SpatialWindow,
} from '../types/spatial';
import {
  createDefaultBrowserSnapshot,
  type BrowserSnapshot,
} from './browserState';
import type { YoutubeVideo } from './youtubeParser';

export interface YoutubeLibrary {
  liked: YoutubeVideo[];
  watchLater: YoutubeVideo[];
  history: YoutubeVideo[];
}

const KEYS = {
  windows: 'vrpass_spatial_windows_v1',
  settings: 'vrpass_spatial_settings_v1',
  notes: 'vrpass_spatial_notes_v1',
  shortcuts: 'vrpass_spatial_shortcuts_v1',
  browser: 'vrpass_spatial_browser_v1',
  youtube: 'vrpass_spatial_youtube_v1',
};

export const DEFAULT_SETTINGS: SpatialSettings = {
  environment: 'room',
  immersion: 18,
  stereo: false,
  ipd: 14,
  headTracking: true,
  handTracking: false,
  cameraFacing: 'environment',
  gyroEnabled: false,
  spatialAudio: true,
  glassTheme: 'frosted',
  highFpsMode: true,
};

export const DEFAULT_WINDOWS: SpatialWindow[] = [
  {
    id: 'win-notes-default',
    appId: 'notes',
    title: 'الملاحظات',
    worldX: -14,
    worldY: 2,
    worldZ: -15,
    width: 470,
    height: 410,
    scale: 1,
    zIndex: 2,
    minimized: false,
    followHead: false,
    openedAt: Date.now(),
  },
  {
    id: 'win-direct-default',
    appId: 'direct',
    title: 'الوصول المباشر',
    worldX: 15,
    worldY: 2,
    worldZ: 10,
    width: 480,
    height: 495,
    scale: 1,
    zIndex: 1,
    minimized: false,
    followHead: false,
    openedAt: Date.now(),
  },
];

export const DEFAULT_NOTES: NoteItem[] = [
  {
    id: 'note-welcome',
    title: 'مرحباً بك في VRPass',
    content:
      'حرّك رأسك بالأسهم أو بسحب الخلفية — ستبقى النوافذ ثابتة في مكانها داخل الغرفة.\nاقرص الشريط السفلي لأي نافذة واسحبه معك إلى أي جهة تريدها، أو اضغط أيقونة الدبوس لتثبيتها مع حركة نظرك.',
    updatedAt: Date.now(),
  },
  {
    id: 'note-gestures',
    title: 'إيماءات اليد والاختصارات',
    content:
      'يد مفتوحة أو Space: قائمة التطبيقات\nقرصة: نقرة وتحديد\nقرصة مع سحب: نقل النافذة في المكان\nقبضة أو M: تصغير الكل\nالإبهام للجانب أو Esc: رجوع / إغلاق\nحرف S: وضع النظارة 3D SBS',
    updatedAt: Date.now() - 60000,
  },
];

export const DEFAULT_SHORTCUTS: CustomShortcut[] = [
  {
    id: 'sc-youtube',
    name: 'يوتيوب',
    url: 'https://www.youtube.com',
    accent: '#ef4444',
    category: 'media',
  },
  {
    id: 'sc-google',
    name: 'بحث جوجل',
    url: 'https://www.google.com',
    accent: '#3b82f6',
    category: 'tools',
  },
  {
    id: 'sc-gmail',
    name: 'Gmail',
    url: 'https://mail.google.com',
    accent: '#f97316',
    category: 'work',
  },
  {
    id: 'sc-maps',
    name: 'خرائط جوجل',
    url: 'https://maps.google.com',
    accent: '#10b981',
    category: 'tools',
  },
  {
    id: 'sc-whatsapp',
    name: 'واتساب ويب',
    url: 'https://web.whatsapp.com',
    accent: '#22c55e',
    category: 'social',
  },
  {
    id: 'sc-telegram',
    name: 'تيليجرام',
    url: 'https://web.telegram.org',
    accent: '#0ea5e9',
    category: 'social',
  },
  {
    id: 'sc-wikipedia',
    name: 'ويكيبيديا',
    url: 'https://ar.wikipedia.org',
    accent: '#64748b',
    category: 'work',
  },
  {
    id: 'sc-github',
    name: 'GitHub',
    url: 'https://github.com',
    accent: '#334155',
    category: 'work',
  },
];

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadWindows(): SpatialWindow[] {
  const saved = readJson<SpatialWindow[] | null>(KEYS.windows, null);
  return Array.isArray(saved) ? saved : DEFAULT_WINDOWS;
}

export function saveWindows(windows: SpatialWindow[]): void {
  writeJson(KEYS.windows, windows);
}

export function loadSettings(): SpatialSettings {
  const saved = readJson<Partial<SpatialSettings>>(KEYS.settings, {});
  // Never auto-enable live camera/gyro on boot without user intent
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    handTracking: false,
    gyroEnabled: false,
    environment: saved.environment === 'camera' ? 'room' : (saved.environment ?? 'room'),
  };
}

export function saveSettings(settings: SpatialSettings): void {
  writeJson(KEYS.settings, settings);
}

export function loadNotes(): NoteItem[] {
  const saved = readJson<NoteItem[] | null>(KEYS.notes, null);
  return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_NOTES;
}

export function saveNotes(notes: NoteItem[]): void {
  writeJson(KEYS.notes, notes);
}

export function loadShortcuts(): CustomShortcut[] {
  const saved = readJson<CustomShortcut[] | null>(KEYS.shortcuts, null);
  return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_SHORTCUTS;
}

export function saveShortcuts(shortcuts: CustomShortcut[]): void {
  writeJson(KEYS.shortcuts, shortcuts);
}

export function loadBrowserState(): BrowserSnapshot {
  const saved = readJson<Partial<BrowserSnapshot> | null>(KEYS.browser, null);
  if (!saved || !Array.isArray(saved.tabs) || saved.tabs.length === 0) {
    return createDefaultBrowserSnapshot();
  }
  const fallback = createDefaultBrowserSnapshot();
  return {
    tabs: saved.tabs,
    activeTabId:
      saved.activeTabId && saved.tabs.some((t) => t.id === saved.activeTabId)
        ? saved.activeTabId
        : saved.tabs[0].id,
    bookmarks:
      Array.isArray(saved.bookmarks) && saved.bookmarks.length > 0
        ? saved.bookmarks
        : fallback.bookmarks,
    history: Array.isArray(saved.history) ? saved.history : [],
  };
}

export function saveBrowserState(snapshot: BrowserSnapshot): void {
  writeJson(KEYS.browser, snapshot);
}

export function loadYoutubeLibrary(): YoutubeLibrary {
  const saved = readJson<Partial<YoutubeLibrary> | null>(KEYS.youtube, null);
  return {
    liked: Array.isArray(saved?.liked) ? saved.liked : [],
    watchLater: Array.isArray(saved?.watchLater) ? saved.watchLater : [],
    history: Array.isArray(saved?.history) ? saved.history : [],
  };
}

export function saveYoutubeLibrary(lib: YoutubeLibrary): void {
  writeJson(KEYS.youtube, lib);
}
