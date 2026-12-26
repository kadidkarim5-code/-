import { extractYoutubeId } from './appLauncher';

export const NEW_TAB_URL = 'chrome://newtab';
export const SEARCH_PREFIX = 'chrome://search?q=';

export interface BrowserTab {
  id: string;
  title: string;
  url: string;
  history: string[];
  historyIndex: number;
  incognito?: boolean;
}

export function isSearchUrl(url: string): boolean {
  return url.startsWith(SEARCH_PREFIX);
}

export function makeSearchUrl(query: string): string {
  const clean = query.trim().slice(0, 120);
  if (!clean) return NEW_TAB_URL;
  return `${SEARCH_PREFIX}${encodeURIComponent(clean)}`;
}

export function extractSearchQuery(url: string): string {
  if (!isSearchUrl(url)) return '';
  try {
    return decodeURIComponent(url.slice(SEARCH_PREFIX.length));
  } catch {
    return url.slice(SEARCH_PREFIX.length);
  }
}

export interface BrowserBookmark {
  id: string;
  title: string;
  url: string;
  accent?: string;
}

export interface BrowserHistoryEntry {
  id: string;
  title: string;
  url: string;
  visitedAt: number;
}

export interface BrowserSnapshot {
  tabs: BrowserTab[];
  activeTabId: string;
  bookmarks: BrowserBookmark[];
  history: BrowserHistoryEntry[];
}

export const DEFAULT_BOOKMARKS: BrowserBookmark[] = [
  { id: 'bm-wiki', title: 'ويكيبيديا', url: 'https://ar.wikipedia.org', accent: '#64748b' },
  {
    id: 'bm-yt',
    title: 'يوتيوب',
    url: 'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?rel=0&modestbranding=1',
    accent: '#ef4444',
  },
  {
    id: 'bm-osm',
    title: 'الخرائط الحرة',
    url: 'https://www.openstreetmap.org/export/embed.html?bbox=46.5,24.6,46.9,24.85&layer=mapnik',
    accent: '#10b981',
  },
  { id: 'bm-archive', title: 'أرشيف الويب', url: 'https://archive.org', accent: '#f59e0b' },
  { id: 'bm-mdn', title: 'MDN', url: 'https://developer.mozilla.org/ar/', accent: '#3b82f6' },
  { id: 'bm-openlib', title: 'المكتبة المفتوحة', url: 'https://openlibrary.org', accent: '#8b5cf6' },
];

export function isSafeBrowserUrl(raw: string): boolean {
  const t = raw.trim();
  if (t === NEW_TAB_URL || isSearchUrl(t)) return true;
  try {
    const u = new URL(t);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Resolves any user Omnibox input into a safe URL suitable for the in-app Chrome window.
 * Automatically converts YouTube video links to embeddable URLs so they play inside the tab.
 */
export function resolveOmniboxInput(raw: string): string {
  const t = raw.trim();
  if (!t || t === NEW_TAB_URL) return NEW_TAB_URL;
  if (isSearchUrl(t)) return makeSearchUrl(extractSearchQuery(t));

  const ytId = extractYoutubeId(t);
  if (ytId && /(?:youtube\.com|youtu\.be)/i.test(t)) {
    return `https://www.youtube-nocookie.com/embed/${ytId}?rel=0&modestbranding=1`;
  }

  if (/^(javascript|data|vbscript):/i.test(t)) {
    return NEW_TAB_URL;
  }

  if (/^https?:\/\//i.test(t)) {
    return isSafeBrowserUrl(t) ? t : NEW_TAB_URL;
  }

  if (t.includes('.') && !t.includes(' ')) {
    const candidate = `https://${t}`;
    return isSafeBrowserUrl(candidate) ? candidate : NEW_TAB_URL;
  }

  return makeSearchUrl(t);
}

export function formatTabTitle(url: string): string {
  if (!url || url === NEW_TAB_URL) return 'علامة تبويب جديدة';
  if (isSearchUrl(url)) {
    const q = extractSearchQuery(url);
    return q ? `بحث: ${q}` : 'بحث الويب';
  }
  if (url.includes('youtube-nocookie.com/embed') || url.includes('youtube.com')) return 'يوتيوب';
  if (url.includes('openstreetmap.org')) return 'الخرائط الحرة';
  if (url.includes('ar.wikipedia.org')) return 'ويكيبيديا';
  if (url.includes('archive.org')) return 'أرشيف الويب';
  if (url.includes('openlibrary.org')) return 'المكتبة المفتوحة';
  if (url.includes('developer.mozilla.org')) return 'MDN';
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return 'صفحة ويب';
  }
}

export function createBrowserTab(
  rawUrl: string = NEW_TAB_URL,
  id?: string,
  incognito = false,
): BrowserTab {
  const url = resolveOmniboxInput(rawUrl);
  return {
    id: id ?? `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: formatTabTitle(url),
    url,
    history: [url],
    historyIndex: 0,
    ...(incognito ? { incognito: true } : {}),
  };
}

export function navigateTab(tab: BrowserTab, rawUrl: string): BrowserTab {
  const url = resolveOmniboxInput(rawUrl);
  const current = tab.history[tab.historyIndex];
  if (current === url) {
    return { ...tab, url, title: formatTabTitle(url) };
  }
  const truncated = tab.history.slice(0, tab.historyIndex + 1);
  const nextHistory = [...truncated, url].slice(-40);
  return {
    ...tab,
    url,
    title: formatTabTitle(url),
    history: nextHistory,
    historyIndex: nextHistory.length - 1,
  };
}

export function goBackTab(tab: BrowserTab): BrowserTab {
  if (tab.historyIndex <= 0) return tab;
  const nextIndex = tab.historyIndex - 1;
  const nextUrl = tab.history[nextIndex];
  return {
    ...tab,
    url: nextUrl,
    title: formatTabTitle(nextUrl),
    historyIndex: nextIndex,
  };
}

export function goForwardTab(tab: BrowserTab): BrowserTab {
  if (tab.historyIndex >= tab.history.length - 1) return tab;
  const nextIndex = tab.historyIndex + 1;
  const nextUrl = tab.history[nextIndex];
  return {
    ...tab,
    url: nextUrl,
    title: formatTabTitle(nextUrl),
    historyIndex: nextIndex,
  };
}

export function appendBrowserHistory(
  history: BrowserHistoryEntry[],
  url: string,
  title?: string,
): BrowserHistoryEntry[] {
  if (!url || url === NEW_TAB_URL || isSearchUrl(url)) return history;
  const filtered = history.filter((h) => h.url !== url);
  const entry: BrowserHistoryEntry = {
    id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    title: title || formatTabTitle(url),
    url,
    visitedAt: Date.now(),
  };
  return [entry, ...filtered].slice(0, 50);
}

export function createDefaultBrowserSnapshot(): BrowserSnapshot {
  const firstTab = createBrowserTab(NEW_TAB_URL, 'tab-home');
  return {
    tabs: [firstTab],
    activeTabId: firstTab.id,
    bookmarks: DEFAULT_BOOKMARKS,
    history: [],
  };
}
