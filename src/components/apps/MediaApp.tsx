import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Clock,
  ExternalLink,
  Flame,
  Heart,
  Home,
  Loader2,
  Play,
  RotateCw,
  Search,
  SkipBack,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react';
import { extractYoutubeId } from '../../utils/appLauncher';
import {
  loadYoutubeLibrary,
  saveYoutubeLibrary,
  type YoutubeLibrary,
} from '../../utils/storage';
import type { YoutubeVideo } from '../../utils/youtubeParser';

interface MediaAppProps {
  stereo: boolean;
  /** True when rendering inside the non-interactive right eye in Stereo SBS mode */
  isSecondaryEye?: boolean;
  /** External video ID requested when clicking a YouTube shortcut inside the app */
  externalVideoId?: string;
  /** External search query triggered by Shams Al-Din voice assistant */
  externalSearchQuery?: string;
  /** Incremented on each external launch so re-selecting reloads cleanly */
  externalRequestKey?: number;
}

type YoutubeTab = 'home' | 'trending' | 'likes' | 'watchLater' | 'history';

const CATEGORIES = [
  { id: 'home', label: 'الكل' },
  { id: 'tech', label: 'تقنية' },
  { id: 'quran', label: 'تلاوات' },
  { id: 'documentary', label: 'وثائقيات' },
  { id: 'sports', label: 'رياضة' },
  { id: 'gaming', label: 'ألعاب' },
  { id: 'music', label: 'موسيقى' },
  { id: 'nature', label: 'طبيعة 4K' },
] as const;

const FALLBACK_VIDEOS: YoutubeVideo[] = [
  {
    id: 'aqz-KE-bpKQ',
    title: 'Big Buck Bunny 60fps 4K - Official Blender Short Film',
    channel: 'Blender',
    views: '22M views',
    duration: '10:35',
    published: '',
    thumbnail: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg',
  },
  {
    id: 'LXb3EKWsInQ',
    title: 'Costa Rica in 4K 60fps HDR (Ultra HD)',
    channel: 'Jacob + Katie Schwarz',
    views: '65M views',
    duration: '05:14',
    published: '',
    thumbnail: 'https://i.ytimg.com/vi/LXb3EKWsInQ/hqdefault.jpg',
  },
  {
    id: 'YE7VzlLtp-4',
    title: 'Big Buck Bunny - Classic HD',
    channel: 'Blender Foundation',
    views: '14M views',
    duration: '09:56',
    published: '',
    thumbnail: 'https://i.ytimg.com/vi/YE7VzlLtp-4/hqdefault.jpg',
  },
];

export function MediaApp({
  stereo,
  isSecondaryEye = false,
  externalVideoId,
  externalSearchQuery,
  externalRequestKey,
}: MediaAppProps) {
  const [activeTab, setActiveTab] = useState<YoutubeTab>('home');
  const [category, setCategory] = useState<string>('home');
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState<string | null>(null);

  const [feedVideos, setFeedVideos] = useState<YoutubeVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedError, setFeedError] = useState('');

  const [library, setLibrary] = useState<YoutubeLibrary>(() => loadYoutubeLibrary());
  const [playingVideo, setPlayingVideo] = useState<YoutubeVideo | null>(null);

  // Persist likes, watch-later, and history (primary eye only)
  useEffect(() => {
    if (!isSecondaryEye) {
      saveYoutubeLibrary(library);
    }
  }, [library, isSecondaryEye]);

  const loadFeed = useCallback(async (cat: string) => {
    setLoading(true);
    setFeedError('');
    try {
      const resp = await fetch(`/api/youtube/feed?category=${encodeURIComponent(cat)}`);
      if (!resp.ok) throw new Error('feed failed');
      const data = (await resp.json()) as { videos?: YoutubeVideo[] };
      const list = Array.isArray(data.videos) && data.videos.length > 0 ? data.videos : FALLBACK_VIDEOS;
      setFeedVideos(list);
    } catch {
      setFeedError('تعذّر تحديث القائمة المباشرة — يتم عرض فيديوهات مقترحة جاهزة.');
      setFeedVideos(FALLBACK_VIDEOS);
    } finally {
      setLoading(false);
    }
  }, []);

  const runSearch = useCallback(async (query: string) => {
    const q = query.trim();
    if (!q) return;

    // Paste-a-link shortcut: play directly inside the Theater view!
    const ytId = extractYoutubeId(q);
    if (ytId) {
      const fallback: YoutubeVideo = {
        id: ytId,
        title: 'فيديو يوتيوب',
        channel: 'يوتيوب',
        views: '',
        duration: '',
        published: '',
        thumbnail: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
      };
      setPlayingVideo(fallback);
      try {
        const infoResp = await fetch(`/api/youtube/info?id=${encodeURIComponent(ytId)}`);
        if (infoResp.ok) {
          const data = (await infoResp.json()) as { video?: YoutubeVideo };
          if (data.video) setPlayingVideo(data.video);
        }
      } catch {
        // Keep playing fallback info cleanly
      }
      return;
    }

    setActiveQuery(q);
    setPlayingVideo(null);
    setActiveTab('home');
    setLoading(true);
    setFeedError('');
    try {
      const resp = await fetch(`/api/youtube/search?q=${encodeURIComponent(q)}`);
      if (!resp.ok) throw new Error('search failed');
      const data = (await resp.json()) as { videos?: YoutubeVideo[] };
      const list = Array.isArray(data.videos) ? data.videos : [];
      setFeedVideos(list);
      if (list.length === 0) {
        setFeedError(`لم يتم العثور على نتائج مطابقة لـ «${q}».`);
      }
    } catch {
      setFeedError('تعذّر الاتصال بخدمة البحث في يوتيوب حالياً.');
      setFeedVideos([]);
    } finally {
      setLoading(false);
    }
  }, []);

  // Load initial Home feed once on mount
  useEffect(() => {
    loadFeed('home');
  }, [loadFeed]);

  // Honor external YouTube launch requests (from DirectAppsHub or HomeLauncher)
  useEffect(() => {
    if (!externalVideoId) return;
    const target: YoutubeVideo = {
      id: externalVideoId,
      title: 'فيديو يوتيوب',
      channel: 'يوتيوب',
      views: '',
      duration: '',
      published: '',
      thumbnail: `https://i.ytimg.com/vi/${externalVideoId}/hqdefault.jpg`,
    };
    setPlayingVideo(target);
    fetch(`/api/youtube/info?id=${encodeURIComponent(externalVideoId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.video) setPlayingVideo(data.video as YoutubeVideo);
      })
      .catch(() => {});
  }, [externalVideoId, externalRequestKey]);

  // Honor external YouTube search requests (from Shams Al-Din voice assistant)
  useEffect(() => {
    if (!externalSearchQuery) return;
    setSearchInput(externalSearchQuery);
    runSearch(externalSearchQuery);
  }, [externalSearchQuery, externalRequestKey, runSearch]);

  const handlePlay = useCallback((video: YoutubeVideo) => {
    setPlayingVideo(video);
    setLibrary((prev) => ({
      ...prev,
      history: [video, ...prev.history.filter((v) => v.id !== video.id)].slice(0, 40),
    }));
  }, []);

  const toggleLike = useCallback((video: YoutubeVideo) => {
    setLibrary((prev) => {
      const exists = prev.liked.some((v) => v.id === video.id);
      return {
        ...prev,
        liked: exists ? prev.liked.filter((v) => v.id !== video.id) : [video, ...prev.liked].slice(0, 60),
      };
    });
  }, []);

  const toggleWatchLater = useCallback((video: YoutubeVideo) => {
    setLibrary((prev) => {
      const exists = prev.watchLater.some((v) => v.id === video.id);
      return {
        ...prev,
        watchLater: exists
          ? prev.watchLater.filter((v) => v.id !== video.id)
          : [video, ...prev.watchLater].slice(0, 60),
      };
    });
  }, []);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    runSearch(searchInput);
  };

  const handleSelectTab = (tab: YoutubeTab) => {
    setActiveTab(tab);
    setPlayingVideo(null);
    if (tab === 'home') {
      setActiveQuery(null);
      setCategory('home');
      loadFeed('home');
    } else if (tab === 'trending') {
      setActiveQuery(null);
      loadFeed('trending');
    }
  };

  const handleSelectCategory = (catId: string) => {
    setCategory(catId);
    setActiveQuery(null);
    setActiveTab('home');
    setPlayingVideo(null);
    loadFeed(catId);
  };

  const displayedVideos = useMemo(() => {
    if (activeTab === 'likes') return library.liked;
    if (activeTab === 'watchLater') return library.watchLater;
    if (activeTab === 'history') return library.history;
    return feedVideos;
  }, [activeTab, feedVideos, library]);

  const queueIndex = playingVideo ? displayedVideos.findIndex((v) => v.id === playingVideo.id) : -1;
  const upNext = useMemo(() => {
    if (!playingVideo) return [];
    const pool = feedVideos.length > 0 ? feedVideos : FALLBACK_VIDEOS;
    return pool.filter((v) => v.id !== playingVideo.id).slice(0, 10);
  }, [playingVideo, feedVideos]);

  const isLiked = playingVideo ? library.liked.some((v) => v.id === playingVideo.id) : false;
  const isSavedLater = playingVideo
    ? library.watchLater.some((v) => v.id === playingVideo.id)
    : false;

  const embedSrc = playingVideo
    ? `https://www.youtube-nocookie.com/embed/${playingVideo.id}?autoplay=1&rel=0&modestbranding=1${
        isSecondaryEye ? '&mute=1' : ''
      }`
    : '';

  return (
    <div className="flex h-full flex-col gap-2 text-white">
      {/* YouTube Top Header with Live Search */}
      <header className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => handleSelectTab('home')}
          className="flex shrink-0 items-center gap-1.5 rounded-full bg-red-600/90 px-2.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-red-500"
        >
          <Play className="h-3.5 w-3.5 fill-white" />
          <span className="hidden sm:inline" dir="ltr">
            YouTube
          </span>
        </button>

        <form onSubmit={handleSearchSubmit} className="relative flex min-w-0 flex-1 items-center">
          <input
            type="text"
            dir="auto"
            aria-label="بحث في يوتيوب"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="ابحث في يوتيوب أو الصق رابط فيديو..."
            className="h-9 w-full rounded-full border border-white/15 bg-black/40 pr-4 pl-20 text-xs text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-red-400/70"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              aria-label="مسح البحث"
              className="absolute left-11 flex h-6 w-6 items-center justify-center rounded-full text-white/60 hover:bg-white/15 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="submit"
            aria-label="تنفيذ البحث في يوتيوب"
            className="absolute left-1 flex h-7 w-9 items-center justify-center rounded-full bg-white/15 text-white hover:bg-red-500"
          >
            <Search className="h-3.5 w-3.5" />
          </button>
        </form>

        <a
          href={
            playingVideo
              ? `https://www.youtube.com/watch?v=${playingVideo.id}`
              : 'https://www.youtube.com'
          }
          target="_blank"
          rel="noopener noreferrer"
          aria-label="فتح في يوتيوب خارجياً"
          title="فتح خارج التطبيق"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/30 text-white/85 hover:bg-black/50"
        >
          <ExternalLink className="h-4 w-4" />
        </a>
      </header>

      {/* Primary YouTube Tabs */}
      <nav aria-label="أقسام يوتيوب" className="flex shrink-0 items-center gap-1 overflow-x-auto spatial-scroll">
        {(
          [
            { id: 'home', label: 'الرئيسية', Icon: Home },
            { id: 'trending', label: 'الرائج', Icon: Flame },
            { id: 'likes', label: `المفضلة (${library.liked.length})`, Icon: Heart },
            { id: 'watchLater', label: `لاحقاً (${library.watchLater.length})`, Icon: Bookmark },
            { id: 'history', label: 'السجل', Icon: Clock },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = activeTab === id && !playingVideo;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleSelectTab(id)}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-medium transition-colors ${
                active ? 'bg-white text-slate-950' : 'bg-white/10 text-white/85 hover:bg-white/20'
              }`}
            >
              <Icon className="h-3 w-3" />
              {label}
            </button>
          );
        })}

        {activeTab === 'history' && library.history.length > 0 && (
          <button
            type="button"
            onClick={() => setLibrary((prev) => ({ ...prev, history: [] }))}
            className="mr-auto flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-rose-500/20 px-2.5 py-1 text-[11px] text-rose-100 hover:bg-rose-500/35"
          >
            <Trash2 className="h-3 w-3" />
            مسح
          </button>
        )}
      </nav>

      {/* Theater Player View OR Browse Video Feed */}
      {playingVideo ? (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 md:grid-cols-[1fr_220px]">
          <div className="flex min-h-0 flex-col gap-2">
            <div className="relative min-h-[210px] flex-1 overflow-hidden rounded-2xl border border-white/15 bg-black">
              <iframe
                key={`${embedSrc}-${stereo ? 's' : 'm'}-${isSecondaryEye ? 'r' : 'l'}`}
                title={playingVideo.title}
                src={embedSrc}
                className={`h-full w-full border-0 ${isSecondaryEye ? 'pointer-events-none' : ''}`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            </div>

            <div className="flex flex-col gap-1.5 rounded-2xl bg-black/35 p-2.5">
              <h3 dir="auto" className="line-clamp-1 text-sm font-semibold text-white">{playingVideo.title}</h3>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px] text-white/75">
                  <span className="font-medium text-white/95">{playingVideo.channel}</span>
                  {playingVideo.views && <span>· {playingVideo.views}</span>}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPlayingVideo(null)}
                    className="flex items-center gap-1 rounded-full bg-white/12 px-2.5 py-1 text-[11px] font-medium hover:bg-white/25"
                  >
                    <ArrowRight className="h-3 w-3" />
                    النتائج
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleLike(playingVideo)}
                    aria-pressed={isLiked}
                    className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      isLiked ? 'bg-rose-500 text-white' : 'bg-white/12 hover:bg-white/25'
                    }`}
                  >
                    <Heart className={`h-3 w-3 ${isLiked ? 'fill-white' : ''}`} />
                    إعجاب
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleWatchLater(playingVideo)}
                    aria-pressed={isSavedLater}
                    className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      isSavedLater ? 'bg-sky-500 text-white' : 'bg-white/12 hover:bg-white/25'
                    }`}
                  >
                    {isSavedLater ? (
                      <BookmarkCheck className="h-3 w-3" />
                    ) : (
                      <Bookmark className="h-3 w-3" />
                    )}
                    لاحقاً
                  </button>
                  {queueIndex > 0 && (
                    <button
                      type="button"
                      onClick={() => handlePlay(displayedVideos[queueIndex - 1])}
                      aria-label="الفيديو السابق"
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-white/12 hover:bg-white/25"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {upNext[0] && (
                    <button
                      type="button"
                      onClick={() => handlePlay(upNext[0])}
                      aria-label="الفيديو التالي"
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-white/12 hover:bg-white/25"
                    >
                      <SkipBack className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Up Next Queue */}
          <aside className="hidden min-h-0 flex-col gap-1.5 overflow-y-auto pl-2 pb-4 spatial-scroll md:flex">
            <p className="shrink-0 px-1 text-[11px] font-semibold text-white/80">التالي في القائمة</p>
            {upNext.map((vid) => (
              <button
                key={vid.id}
                type="button"
                onClick={() => handlePlay(vid)}
                className="flex shrink-0 gap-2 rounded-xl bg-black/30 p-1.5 text-right transition-colors hover:bg-white/15"
              >
                <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-black">
                  <img
                    src={vid.thumbnail}
                    alt={vid.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  {vid.duration && (
                    <span className="absolute bottom-0.5 left-0.5 rounded bg-black/80 px-1 py-0.5 font-mono text-[9px] text-white">
                      {vid.duration}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p dir="auto" className="line-clamp-2 text-[11px] font-semibold leading-snug text-white">
                    {vid.title}
                  </p>
                  <p className="truncate text-[10px] text-white/65">{vid.channel}</p>
                </div>
              </button>
            ))}
          </aside>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          {/* Category Filter Chips on Home */}
          {activeTab === 'home' && (
            <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto spatial-scroll">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleSelectCategory(cat.id)}
                  className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    !activeQuery && category === cat.id
                      ? 'bg-red-500 text-white'
                      : 'bg-black/30 text-white/80 hover:bg-black/45'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
              {activeQuery && (
                <span className="mr-auto shrink-0 whitespace-nowrap rounded-lg bg-sky-500/25 px-2.5 py-1 text-[11px] text-sky-100">
                  نتائج: {activeQuery}
                </span>
              )}
            </div>
          )}

          {feedError && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-500/20 px-3 py-1.5 text-[11px] text-amber-100">
              <span>{feedError}</span>
              <button
                type="button"
                onClick={() => (activeQuery ? runSearch(activeQuery) : loadFeed(category))}
                className="flex shrink-0 items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 font-semibold text-slate-950"
              >
                <RotateCw className="h-3 w-3" />
                تحديث
              </button>
            </div>
          )}

          {loading ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 text-white/75">
              <Loader2 className="h-7 w-7 animate-spin text-red-400" />
              <p className="text-xs">جارٍ جلب فيديوهات يوتيوب الحية...</p>
            </div>
          ) : displayedVideos.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-white/65">
              <p className="text-sm font-medium">
                {activeTab === 'likes'
                  ? 'لا توجد فيديوهات في المفضلة بعد'
                  : activeTab === 'watchLater'
                    ? 'قائمة المشاهدة لاحقاً فارغة'
                    : activeTab === 'history'
                      ? 'لم تشاهد أي فيديو بعد'
                      : 'لا توجد فيديوهات لعرضها حالياً'}
              </p>
              <button
                type="button"
                onClick={() => handleSelectTab('home')}
                className="rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-white/25"
              >
                تصفح الرئيسية
              </button>
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto pl-2 pb-5 spatial-scroll">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {displayedVideos.map((vid) => {
                const liked = library.liked.some((v) => v.id === vid.id);
                const saved = library.watchLater.some((v) => v.id === vid.id);
                return (
                  <article
                    key={vid.id}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-black/40 transition-all hover:border-white/35 hover:bg-black/55"
                  >
                    <button
                      type="button"
                      onClick={() => handlePlay(vid)}
                      className="relative block aspect-video w-full shrink-0 overflow-hidden bg-slate-900 text-right"
                    >
                      <img
                        src={vid.thumbnail}
                        alt={vid.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      {vid.duration && (
                        <span className="absolute bottom-1.5 left-1.5 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white">
                          {vid.duration}
                        </span>
                      )}
                      <span className="absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 transition-opacity group-hover:opacity-100">
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-red-600/90 text-white shadow-lg">
                          <Play className="h-5 w-5 fill-white" />
                        </span>
                      </span>
                    </button>

                    <div className="flex flex-1 flex-col justify-between gap-1.5 p-2.5">
                      <button
                        type="button"
                        onClick={() => handlePlay(vid)}
                        className="text-right"
                      >
                        <h3 dir="auto" className="line-clamp-2 text-xs font-semibold leading-snug text-white">
                          {vid.title}
                        </h3>
                        <p className="mt-0.5 truncate text-[10px] text-white/70">{vid.channel}</p>
                        {(vid.views || vid.published) && (
                          <p className="truncate text-[10px] text-white/55">
                            {[vid.views, vid.published].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </button>

                      <div className="flex items-center gap-1 pt-0.5">
                        <button
                          type="button"
                          onClick={() => toggleLike(vid)}
                          aria-label={liked ? `إزالة إعجاب ${vid.title}` : `إعجاب بـ ${vid.title}`}
                          className={`flex h-6 items-center gap-1 rounded-full px-2 text-[10px] transition-colors ${
                            liked
                              ? 'bg-rose-500 text-white'
                              : 'bg-white/10 text-white/80 hover:bg-white/20'
                          }`}
                        >
                          <Heart className={`h-3 w-3 ${liked ? 'fill-white' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleWatchLater(vid)}
                          aria-label={saved ? 'إزالة من المشاهدة لاحقاً' : 'حفظ للمشاهدة لاحقاً'}
                          className={`flex h-6 items-center gap-1 rounded-full px-2 text-[10px] transition-colors ${
                            saved
                              ? 'bg-sky-500 text-white'
                              : 'bg-white/10 text-white/80 hover:bg-white/20'
                          }`}
                        >
                          {saved ? (
                            <BookmarkCheck className="h-3 w-3" />
                          ) : (
                            <Bookmark className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
