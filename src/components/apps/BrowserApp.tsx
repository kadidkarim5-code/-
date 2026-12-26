import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  ExternalLink,
  EyeOff,
  Globe,
  Home,
  Lock,
  Plus,
  RotateCw,
  Search,
  Star,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { isLikelyFrameBlocked } from '../../utils/appLauncher';
import {
  appendBrowserHistory,
  createBrowserTab,
  extractSearchQuery,
  formatTabTitle,
  goBackTab,
  goForwardTab,
  isSearchUrl,
  navigateTab,
  NEW_TAB_URL,
  resolveOmniboxInput,
  type BrowserSnapshot,
} from '../../utils/browserState';
import { loadBrowserState, saveBrowserState } from '../../utils/storage';
import { BrowserSearchView } from './BrowserSearchView';

interface BrowserAppProps {
  stereo: boolean;
  isSecondaryEye?: boolean;
  externalUrl?: string;
  externalRequestKey?: number;
}

const ZOOM_STEPS = [75, 90, 100, 115, 130];

export function BrowserApp({
  stereo,
  isSecondaryEye = false,
  externalUrl,
  externalRequestKey,
}: BrowserAppProps) {
  const [snapshot, setSnapshot] = useState<BrowserSnapshot>(() => loadBrowserState());
  const [reloadKey, setReloadKey] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [zoom, setZoom] = useState(100);

  const [omniboxFocused, setOmniboxFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const omniboxRef = useRef<HTMLInputElement | null>(null);

  const activeTab = useMemo(
    () => snapshot.tabs.find((t) => t.id === snapshot.activeTabId) ?? snapshot.tabs[0],
    [snapshot],
  );

  const displayOmniboxValue = (url: string) => {
    if (url === NEW_TAB_URL) return '';
    if (isSearchUrl(url)) return extractSearchQuery(url);
    return url;
  };

  const [omnibox, setOmnibox] = useState(() => displayOmniboxValue(activeTab.url));
  const [newTabSearch, setNewTabSearch] = useState('');

  // Keep omnibox synced when switching tabs or stepping history
  useEffect(() => {
    setOmnibox(displayOmniboxValue(activeTab.url));
  }, [activeTab.id, activeTab.url]);

  // Persist non-incognito tabs, bookmarks, and history across sessions (primary eye only)
  useEffect(() => {
    if (isSecondaryEye) return;
    const publicTabs = snapshot.tabs.filter((t) => !t.incognito);
    if (publicTabs.length === 0) {
      const fresh = createBrowserTab(NEW_TAB_URL, 'tab-home');
      saveBrowserState({ ...snapshot, tabs: [fresh], activeTabId: fresh.id });
      return;
    }
    const safeActive = publicTabs.some((t) => t.id === snapshot.activeTabId)
      ? snapshot.activeTabId
      : publicTabs[0].id;
    saveBrowserState({ ...snapshot, tabs: publicTabs, activeTabId: safeActive });
  }, [snapshot, isSecondaryEye]);

  // Live Omnibox autocomplete suggestions (debounced)
  useEffect(() => {
    if (!omniboxFocused) return;
    const q = omnibox.trim();
    if (q.length < 2 || /^https?:\/\//i.test(q)) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`/api/web/suggest?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : { suggestions: [] }))
        .then((d) => {
          if (!controller.signal.aborted && Array.isArray(d?.suggestions)) {
            setSuggestions(d.suggestions.filter((s: unknown): s is string => typeof s === 'string'));
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setSuggestions([]);
        });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [omnibox, omniboxFocused]);

  // Open external shortcut requests directly in a new/active tab inside this Chrome window
  useEffect(() => {
    if (!externalUrl) return;
    const resolved = resolveOmniboxInput(externalUrl);
    setSnapshot((prev) => {
      const current = prev.tabs.find((t) => t.id === prev.activeTabId) ?? prev.tabs[0];
      if (current.url === NEW_TAB_URL) {
        const updated = navigateTab(current, resolved);
        return {
          ...prev,
          tabs: prev.tabs.map((t) => (t.id === updated.id ? updated : t)),
          history: current.incognito
            ? prev.history
            : appendBrowserHistory(prev.history, updated.url, updated.title),
        };
      }
      const nextTab = createBrowserTab(resolved);
      return {
        ...prev,
        tabs: [...prev.tabs, nextTab].slice(-8),
        activeTabId: nextTab.id,
        history: appendBrowserHistory(prev.history, nextTab.url, nextTab.title),
      };
    });
    setHistoryOpen(false);
  }, [externalUrl, externalRequestKey]);

  const navigateCurrentTab = (raw: string) => {
    const resolved = resolveOmniboxInput(raw);
    setSnapshot((prev) => {
      const current = prev.tabs.find((t) => t.id === prev.activeTabId) ?? prev.tabs[0];
      const updated = navigateTab(current, resolved);
      return {
        ...prev,
        tabs: prev.tabs.map((t) => (t.id === updated.id ? updated : t)),
        history: current.incognito
          ? prev.history
          : appendBrowserHistory(prev.history, updated.url, updated.title),
      };
    });
    setHistoryOpen(false);
    setOmniboxFocused(false);
    setSuggestions([]);
    omniboxRef.current?.blur();
  };

  const handleAddTab = (url: string = NEW_TAB_URL, incognito = false) => {
    const nextTab = createBrowserTab(url, undefined, incognito);
    setSnapshot((prev) => ({
      ...prev,
      tabs: [...prev.tabs, nextTab].slice(-8),
      activeTabId: nextTab.id,
    }));
    setHistoryOpen(false);
  };

  const handleCloseTab = (id: string) => {
    setSnapshot((prev) => {
      if (prev.tabs.length <= 1) {
        const fresh = createBrowserTab(NEW_TAB_URL, 'tab-home');
        return { ...prev, tabs: [fresh], activeTabId: fresh.id };
      }
      const idx = prev.tabs.findIndex((t) => t.id === id);
      const nextTabs = prev.tabs.filter((t) => t.id !== id);
      const nextActive =
        prev.activeTabId === id
          ? (nextTabs[Math.min(idx, nextTabs.length - 1)]?.id ?? nextTabs[0].id)
          : prev.activeTabId;
      return { ...prev, tabs: nextTabs, activeTabId: nextActive };
    });
  };

  const handleBack = () => {
    setSnapshot((prev) => ({
      ...prev,
      tabs: prev.tabs.map((t) => (t.id === prev.activeTabId ? goBackTab(t) : t)),
    }));
  };

  const handleForward = () => {
    setSnapshot((prev) => ({
      ...prev,
      tabs: prev.tabs.map((t) => (t.id === prev.activeTabId ? goForwardTab(t) : t)),
    }));
  };

  const isNewTab = activeTab.url === NEW_TAB_URL;
  const isSearchPage = isSearchUrl(activeTab.url);
  const searchQuery = isSearchPage ? extractSearchQuery(activeTab.url) : '';
  const isIncognito = Boolean(activeTab.incognito);

  const isBookmarked =
    !isNewTab &&
    !isSearchPage &&
    snapshot.bookmarks.some((b) => b.url === activeTab.url);

  const toggleBookmark = () => {
    if (isNewTab || isSearchPage) return;
    setSnapshot((prev) => {
      const exists = prev.bookmarks.some((b) => b.url === activeTab.url);
      if (exists) {
        return { ...prev, bookmarks: prev.bookmarks.filter((b) => b.url !== activeTab.url) };
      }
      return {
        ...prev,
        bookmarks: [
          {
            id: `bm-${Date.now()}`,
            title: formatTabTitle(activeTab.url),
            url: activeTab.url,
            accent: '#0ea5e9',
          },
          ...prev.bookmarks,
        ].slice(0, 12),
      };
    });
  };

  const handleOmniboxSubmit = (e: FormEvent) => {
    e.preventDefault();
    navigateCurrentTab(omnibox);
  };

  const handleNewTabSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!newTabSearch.trim()) return;
    navigateCurrentTab(newTabSearch);
    setNewTabSearch('');
  };

  const stepZoom = (dir: -1 | 1) => {
    const idx = ZOOM_STEPS.indexOf(zoom);
    const nextIdx = Math.max(0, Math.min(ZOOM_STEPS.length - 1, idx + dir));
    setZoom(ZOOM_STEPS[nextIdx]);
  };

  const likelyBlocked = !isNewTab && !isSearchPage && isLikelyFrameBlocked(activeTab.url);
  const canGoBack = activeTab.historyIndex > 0;
  const canGoForward = activeTab.historyIndex < activeTab.history.length - 1;
  const iframeSrc =
    isSecondaryEye &&
    activeTab.url.includes('youtube-nocookie.com/embed') &&
    !activeTab.url.includes('mute=1')
      ? `${activeTab.url}&mute=1`
      : activeTab.url;

  const matchingBookmarks = useMemo(() => {
    const q = omnibox.trim().toLowerCase();
    if (!q || !omniboxFocused) return [];
    return snapshot.bookmarks
      .filter((b) => b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q))
      .slice(0, 3);
  }, [omnibox, omniboxFocused, snapshot.bookmarks]);

  const showAutocomplete =
    omniboxFocused && (suggestions.length > 0 || matchingBookmarks.length > 0);

  return (
    <div className="flex h-full flex-col gap-1.5 text-white">
      {/* Chrome-Style Multi-Tab Strip */}
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto spatial-scroll">
        {snapshot.tabs.map((tab) => {
          const active = tab.id === activeTab.id;
          return (
            <div
              key={tab.id}
              className={`group flex h-8 max-w-[175px] min-w-[96px] shrink-0 items-center gap-1.5 rounded-t-xl px-2.5 text-xs transition-colors ${
                active
                  ? tab.incognito
                    ? 'bg-violet-950/95 text-violet-100 shadow-[inset_0_1px_0_rgba(196,181,253,0.4)]'
                    : 'bg-slate-900/90 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]'
                  : tab.incognito
                    ? 'bg-violet-950/50 text-violet-200/75 hover:bg-violet-950/80'
                    : 'bg-black/25 text-white/75 hover:bg-black/40 hover:text-white'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setSnapshot((prev) => ({ ...prev, activeTabId: tab.id }));
                  setHistoryOpen(false);
                }}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-right"
              >
                {tab.incognito ? (
                  <EyeOff className="h-3 w-3 shrink-0 text-violet-300" />
                ) : isSearchUrl(tab.url) ? (
                  <Search className="h-3 w-3 shrink-0 text-sky-300" />
                ) : (
                  <Globe className="h-3 w-3 shrink-0 text-sky-300" />
                )}
                <span className="truncate font-medium">{tab.title}</span>
              </button>
              <button
                type="button"
                onClick={() => handleCloseTab(tab.id)}
                aria-label={`إغلاق تبويب ${tab.title}`}
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-white/60 hover:bg-white/20 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => handleAddTab(NEW_TAB_URL, false)}
          aria-label="علامة تبويب جديدة"
          title="علامة تبويب جديدة"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/25"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => handleAddTab(NEW_TAB_URL, true)}
          aria-label="تبويب متخفي جديد"
          title="تصفح متخفي (لا يحفظ السجل)"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-violet-500/20 text-violet-200 hover:bg-violet-500/40"
        >
          <EyeOff className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Chrome Navigation Toolbar & Omnibox */}
      <div
        className={`relative z-20 flex shrink-0 items-center gap-1 rounded-xl p-1 ${
          isIncognito ? 'bg-violet-950/90' : 'bg-slate-900/75'
        }`}
      >
        <button
          type="button"
          onClick={handleBack}
          disabled={!canGoBack}
          aria-label="رجوع"
          title="رجوع"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/90 hover:bg-white/15 disabled:opacity-30"
        >
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={handleForward}
          disabled={!canGoForward}
          aria-label="إلى الأمام"
          title="إلى الأمام"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/90 hover:bg-white/15 disabled:opacity-30"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setReloadKey((k) => k + 1)}
          aria-label="إعادة تحميل"
          title="إعادة تحميل"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/90 hover:bg-white/15"
        >
          <RotateCw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => navigateCurrentTab(NEW_TAB_URL)}
          aria-label="الصفحة الرئيسية للمتصفح"
          title="الصفحة الرئيسية"
          className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/90 hover:bg-white/15 sm:flex"
        >
          <Home className="h-3.5 w-3.5" />
        </button>

        <form onSubmit={handleOmniboxSubmit} className="relative flex min-w-0 flex-1 items-center">
          <Lock className="pointer-events-none absolute left-2.5 h-3 w-3 text-emerald-300/80" />
          <input
            ref={omniboxRef}
            type="text"
            dir="auto"
            aria-label="شريط عنوان كروم"
            value={omnibox}
            onFocus={() => setOmniboxFocused(true)}
            onBlur={() => window.setTimeout(() => setOmniboxFocused(false), 140)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setOmniboxFocused(false);
                setSuggestions([]);
                omniboxRef.current?.blur();
              }
            }}
            onChange={(e) => setOmnibox(e.target.value)}
            placeholder="ابحث في الويب أو اكتب عنوان موقع..."
            className="h-8 w-full rounded-full bg-black/45 pr-9 pl-8 text-xs text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-sky-400/75"
          />
          <button
            type="button"
            onClick={toggleBookmark}
            disabled={isNewTab || isSearchPage}
            aria-label={isBookmarked ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
            title={isBookmarked ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
            className="absolute right-2 flex h-6 w-6 items-center justify-center rounded-full text-white/70 hover:bg-white/15 disabled:opacity-30"
          >
            <Star
              className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-amber-400 text-amber-400' : ''}`}
            />
          </button>

          {/* Live Autocomplete Dropdown */}
          {showAutocomplete && (
            <div className="absolute right-0 left-0 top-9 z-40 overflow-hidden rounded-2xl border border-white/20 bg-slate-950/95 py-1 shadow-2xl backdrop-blur-xl">
              {matchingBookmarks.map((bm) => (
                <button
                  key={bm.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    navigateCurrentTab(bm.url);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-right text-xs text-white hover:bg-white/12"
                >
                  <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400" />
                  <span className="truncate font-medium">{bm.title}</span>
                  <span dir="ltr" className="mr-auto truncate text-[10px] text-white/50">
                    {bm.url.replace(/^https?:\/\//, '')}
                  </span>
                </button>
              ))}
              {suggestions.map((item) => (
                <button
                  key={item}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    navigateCurrentTab(item);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-right text-xs text-white/90 hover:bg-white/12"
                >
                  <Search className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                  <span dir="auto" className="truncate">
                    {item}
                  </span>
                </button>
              ))}
            </div>
          )}
        </form>

        <div className="hidden items-center gap-0.5 rounded-lg bg-black/30 px-1 sm:flex">
          <button
            type="button"
            onClick={() => stepZoom(-1)}
            aria-label="تصغير الصفحة"
            className="flex h-6 w-6 items-center justify-center rounded text-white/80 hover:bg-white/15"
          >
            <ZoomOut className="h-3 w-3" />
          </button>
          <span className="w-8 text-center font-mono text-[10px] tabular-nums text-white/80">
            {zoom}%
          </span>
          <button
            type="button"
            onClick={() => stepZoom(1)}
            aria-label="تكبير الصفحة"
            className="flex h-6 w-6 items-center justify-center rounded text-white/80 hover:bg-white/15"
          >
            <ZoomIn className="h-3 w-3" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setHistoryOpen((v) => !v)}
          aria-label="سجل التصفح"
          aria-pressed={historyOpen}
          title="سجل التصفح"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
            historyOpen ? 'bg-sky-500 text-white' : 'text-white/90 hover:bg-white/15'
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
        </button>

        {!isNewTab && !isSearchPage && (
          <a
            href={activeTab.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="فتح الصفحة خارج التطبيق"
            title="فتح في متصفح الجهاز"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/90 hover:bg-white/15"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>

      {/* Bookmarks Bar */}
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto px-0.5 spatial-scroll">
        {snapshot.bookmarks.map((bm) => (
          <button
            key={bm.id}
            type="button"
            onClick={() => navigateCurrentTab(bm.url)}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
              activeTab.url === bm.url
                ? 'bg-white text-slate-950'
                : 'bg-black/28 text-white/85 hover:bg-black/45'
            }`}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: bm.accent ?? '#38bdf8' }}
            />
            {bm.title}
          </button>
        ))}
        {isIncognito && (
          <span className="mr-auto flex items-center gap-1 whitespace-nowrap rounded-full bg-violet-500/25 px-2 py-0.5 text-[10px] text-violet-100">
            <EyeOff className="h-3 w-3" />
            متخفي
          </span>
        )}
        {!isIncognito && stereo && (
          <span className="mr-auto whitespace-nowrap text-[10px] text-white/60">وضع النظارة</span>
        )}
      </div>

      {/* Main Viewport: History Drawer / New Tab / Live Search / Blocked Notice / Live Iframe */}
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-white/15 bg-slate-950/90">
        {historyOpen ? (
          <div className="flex h-full flex-col gap-2 p-4 text-white">
            <div className="flex shrink-0 items-center justify-between">
              <h3 className="text-sm font-semibold">سجل التصفح</h3>
              <div className="flex items-center gap-2">
                {snapshot.history.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSnapshot((prev) => ({ ...prev, history: [] }))}
                    className="flex items-center gap-1 rounded-lg bg-rose-500/25 px-2.5 py-1 text-xs font-medium text-rose-100 hover:bg-rose-500/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    مسح السجل
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setHistoryOpen(false)}
                  className="rounded-lg bg-white/15 px-2.5 py-1 text-xs hover:bg-white/25"
                >
                  إغلاق
                </button>
              </div>
            </div>
            {snapshot.history.length === 0 ? (
              <p className="py-12 text-center text-xs text-white/60">لا توجد صفحات محفوظة في السجل بعد.</p>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pl-2 pb-4 spatial-scroll">
                {snapshot.history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateCurrentTab(item.url)}
                    className="flex shrink-0 items-center justify-between gap-2 rounded-xl bg-white/8 px-3 py-2 text-right hover:bg-white/15"
                  >
                    <div className="min-w-0">
                      <p dir="auto" className="truncate text-xs font-semibold text-white">
                        {item.title}
                      </p>
                      <p className="truncate text-[10px] text-white/60" dir="ltr">
                        {item.url}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-white/55">
                      {new Date(item.visitedAt).toLocaleTimeString('ar-SA', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : isSearchPage ? (
          <BrowserSearchView query={searchQuery} onOpenUrl={navigateCurrentTab} />
        ) : isNewTab ? (
          <div
            className={`flex h-full flex-col items-center justify-center gap-5 overflow-y-auto p-5 text-center ${
              isIncognito
                ? 'bg-gradient-to-b from-violet-950/95 via-slate-950 to-slate-950'
                : 'bg-gradient-to-b from-slate-900/95 via-slate-950/95 to-slate-950'
            }`}
          >
            <div className="flex flex-col items-center gap-1">
              <div dir="ltr" className="flex items-center gap-0.5 text-2xl font-bold tracking-tight">
                {isIncognito ? (
                  <>
                    <EyeOff className="mr-2 h-6 w-6 text-violet-300" />
                    <span className="text-violet-200">Incognito</span>
                  </>
                ) : (
                  <>
                    <span className="text-sky-400">V</span>
                    <span className="text-rose-400">R</span>
                    <span className="text-amber-300">P</span>
                    <span className="text-emerald-400">a</span>
                    <span className="text-sky-400">s</span>
                    <span className="text-rose-400">s</span>
                    <span className="ml-2 text-lg font-medium text-white/85">Chrome</span>
                  </>
                )}
              </div>
              <p className="text-xs text-white/65">
                {isIncognito
                  ? 'التصفح المتخفي — لا يتم حفظ الصفحات في السجل'
                  : 'بحث حي في الويب والفيديو والموسوعة مع تبويبات متعددة داخل التطبيق'}
              </p>
            </div>

            <form
              onSubmit={handleNewTabSearchSubmit}
              className="flex w-full max-w-md items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2"
            >
              <Search className="h-4 w-4 shrink-0 text-white/60" />
              <input
                type="text"
                dir="auto"
                aria-label="بحث في الصفحة الجديدة"
                value={newTabSearch}
                onChange={(e) => setNewTabSearch(e.target.value)}
                placeholder="ابحث في الويب أو الصق رابط يوتيوب أو موقع..."
                className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder:text-white/50 focus:outline-none"
              />
              <button
                type="submit"
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold text-white ${
                  isIncognito ? 'bg-violet-500 hover:bg-violet-400' : 'bg-sky-500 hover:bg-sky-400'
                }`}
              >
                بحث
              </button>
            </form>

            <div className="grid w-full max-w-lg grid-cols-3 gap-3 sm:grid-cols-6">
              {snapshot.bookmarks.slice(0, 6).map((bm) => (
                <button
                  key={bm.id}
                  type="button"
                  onClick={() => navigateCurrentTab(bm.url)}
                  className="group flex flex-col items-center gap-1.5 rounded-2xl p-2 hover:bg-white/10"
                >
                  <span
                    className="vision-orb flex h-11 w-11 items-center justify-center rounded-full text-sm font-bold text-white"
                    style={{ backgroundColor: bm.accent ?? '#3b82f6' }}
                  >
                    {Array.from(bm.title)[0]}
                  </span>
                  <span className="max-w-full truncate text-[11px] text-white/85">{bm.title}</span>
                </button>
              ))}
            </div>

            <a
              href={`https://www.google.com/search?q=${encodeURIComponent(newTabSearch || '')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-[11px] text-white/80 hover:bg-white/20"
            >
              <ExternalLink className="h-3 w-3" />
              فتح بحث Google الكامل خارج التطبيق
            </a>
          </div>
        ) : likelyBlocked ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <AlertCircle className="h-10 w-10 text-amber-300" />
            <h3 className="text-sm font-semibold">هذا الموقع يمنع التضمين داخل الإطارات لأسباب أمنية</h3>
            <p className="max-w-sm text-xs leading-relaxed text-white/70">
              المواقع مثل Gmail وواتساب ويب وبحث جوجل لا تسمح لأي تطبيق بعرضها داخل نافذة مدمجة. يمكنك فتحها خارج التطبيق أو البحث عنها مباشرة من الشريط العلوي.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <a
                href={activeTab.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 rounded-full bg-sky-500 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-400"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                فتح في متصفح الجهاز
              </a>
              <button
                type="button"
                onClick={() => navigateCurrentTab(NEW_TAB_URL)}
                className="rounded-full bg-white/15 px-4 py-2 text-xs font-semibold text-white hover:bg-white/25"
              >
                تبويب جديد
              </button>
            </div>
          </div>
        ) : (
          <div className="h-full w-full overflow-hidden bg-white">
            <iframe
              key={`${activeTab.id}-${iframeSrc}-${reloadKey}-${isSecondaryEye ? 'r' : 'l'}`}
              title={`متصفح كروم — ${activeTab.title}`}
              src={iframeSrc}
              className={`border-0 ${isSecondaryEye ? 'pointer-events-none' : ''}`}
              style={{
                width: `${10000 / zoom}%`,
                height: `${10000 / zoom}%`,
                transform: `scale(${zoom / 100})`,
                transformOrigin: 'top left',
              }}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          </div>
        )}
      </div>
    </div>
  );
}
