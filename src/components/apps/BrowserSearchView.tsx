import { useEffect, useMemo, useState } from 'react';
import { BookOpen, ExternalLink, Globe, Loader2, Play } from 'lucide-react';
import { isLikelyFrameBlocked } from '../../utils/appLauncher';
import type { WebSearchResult } from '../../utils/webSearchParser';
import type { YoutubeVideo } from '../../utils/youtubeParser';

interface BrowserSearchViewProps {
  query: string;
  onOpenUrl: (url: string) => void;
}

type SearchTab = 'all' | 'videos' | 'wiki';

export function BrowserSearchView({ query, onOpenUrl }: BrowserSearchViewProps) {
  const [tab, setTab] = useState<SearchTab>('all');
  const [results, setResults] = useState<WebSearchResult[]>([]);
  const [videos, setVideos] = useState<YoutubeVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const clean = query.trim();
    if (!clean) {
      setResults([]);
      setVideos([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError('');

    const webPromise = fetch(`/api/web/search?q=${encodeURIComponent(clean)}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : { results: [] }))
      .then((d) => (Array.isArray(d?.results) ? (d.results as WebSearchResult[]) : []))
      .catch(() => [] as WebSearchResult[]);

    const ytPromise = fetch(`/api/youtube/search?q=${encodeURIComponent(clean)}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : { videos: [] }))
      .then((d) => (Array.isArray(d?.videos) ? (d.videos as YoutubeVideo[]) : []))
      .catch(() => [] as YoutubeVideo[]);

    Promise.all([webPromise, ytPromise])
      .then(([webList, ytList]) => {
        if (controller.signal.aborted) return;
        setResults(webList);
        setVideos(ytList);
        if (webList.length === 0 && ytList.length === 0) {
          setError(`لم يتم العثور على نتائج مطابقة لـ «${clean}».`);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [query]);

  const wikiResults = useMemo(() => results.filter((r) => r.source === 'wikipedia'), [results]);
  const shownResults = tab === 'wiki' ? wikiResults : results;

  const openYoutubeVideo = (id: string) => {
    onOpenUrl(`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1`);
  };

  return (
    <div className="flex h-full flex-col bg-slate-950/95 text-white">
      {/* Google/Chrome-Style Search Tabs */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-4 py-2">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'all', label: `الكل (${results.length})` },
              { id: 'videos', label: `فيديو (${videos.length})` },
              { id: 'wiki', label: `موسوعة (${wikiResults.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-full px-3 py-1 text-[11px] font-medium transition-colors ${
                tab === item.id
                  ? 'bg-sky-500 text-white'
                  : 'bg-white/8 text-white/75 hover:bg-white/15 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <a
          href={`https://www.google.com/search?q=${encodeURIComponent(query)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-white/80 hover:bg-white/20"
        >
          <ExternalLink className="h-3 w-3" />
          <span className="hidden sm:inline">بحث Google الكامل</span>
        </a>
      </div>

      {loading ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-white/75">
          <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
          <p className="text-xs" dir="auto">
            جارٍ البحث الحي عن «{query}»...
          </p>
        </div>
      ) : error ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="text-xs text-white/70">{error}</p>
          <a
            href={`https://www.google.com/search?q=${encodeURIComponent(query)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 rounded-full bg-sky-500 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-400"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            فتح في بحث Google
          </a>
        </div>
      ) : tab === 'videos' ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-3 pb-6 pl-4 spatial-scroll">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {videos.map((vid) => (
              <button
                key={vid.id}
                type="button"
                onClick={() => openYoutubeVideo(vid.id)}
                className="group flex flex-col overflow-hidden rounded-2xl border border-white/12 bg-black/40 text-right transition-colors hover:border-white/30 hover:bg-black/60"
              >
                <div className="relative aspect-video w-full shrink-0 overflow-hidden bg-slate-900">
                  <img
                    src={vid.thumbnail}
                    alt={vid.title}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  {vid.duration && (
                    <span className="absolute bottom-1.5 left-1.5 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] text-white">
                      {vid.duration}
                    </span>
                  )}
                  <span className="absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 transition-opacity group-hover:opacity-100">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-red-600/90 text-white">
                      <Play className="h-4 w-4 fill-white" />
                    </span>
                  </span>
                </div>
                <div className="p-2.5">
                  <p dir="auto" className="line-clamp-2 text-xs font-semibold leading-snug text-white">
                    {vid.title}
                  </p>
                  <p className="mt-0.5 truncate text-[10px] text-white/65">{vid.channel}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-6 pl-4 spatial-scroll">
          {/* Quick inline video strip on "All" tab */}
          {tab === 'all' && videos.length > 0 && (
            <div className="mb-4">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[11px] font-semibold text-white/80">فيديوهات مرتبطة (تعمل داخل التبويب)</p>
                <button
                  type="button"
                  onClick={() => setTab('videos')}
                  className="text-[11px] text-sky-300 hover:underline"
                >
                  عرض الكل
                </button>
              </div>
              <div className="flex gap-2.5 overflow-x-auto pb-1 spatial-scroll">
                {videos.slice(0, 4).map((vid) => (
                  <button
                    key={vid.id}
                    type="button"
                    onClick={() => openYoutubeVideo(vid.id)}
                    className="group flex w-44 shrink-0 flex-col overflow-hidden rounded-xl border border-white/12 bg-black/40 text-right hover:border-white/30"
                  >
                    <div className="relative aspect-video w-full shrink-0 overflow-hidden bg-slate-900">
                      <img
                        src={vid.thumbnail}
                        alt={vid.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition-opacity group-hover:opacity-100">
                        <Play className="h-5 w-5 fill-white text-white" />
                      </span>
                    </div>
                    <p dir="auto" className="line-clamp-2 p-2 text-[10px] font-medium leading-snug text-white">
                      {vid.title}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Web & Wikipedia Search Results */}
          <div className="flex flex-col gap-3">
            {shownResults.map((res) => {
              const blocked = isLikelyFrameBlocked(res.url);
              return (
                <article
                  key={res.id}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 transition-colors hover:border-white/25 hover:bg-white/[0.08]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenUrl(res.url)}
                    className="min-w-0 flex-1 text-right"
                  >
                    <div className="mb-1 flex items-center gap-1.5 text-[10px] text-white/60">
                      {res.source === 'wikipedia' ? (
                        <BookOpen className="h-3 w-3 shrink-0 text-emerald-300" />
                      ) : (
                        <Globe className="h-3 w-3 shrink-0 text-sky-300" />
                      )}
                      <span dir="ltr" className="truncate">
                        {res.domain}
                      </span>
                      {res.source === 'wikipedia' && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] text-emerald-200">
                          تُفتح هنا
                        </span>
                      )}
                      {blocked && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] text-amber-200">
                          يُفتح خارجياً
                        </span>
                      )}
                    </div>
                    <h3 dir="auto" className="text-sm font-semibold text-sky-300 hover:underline">
                      {res.title}
                    </h3>
                    {res.snippet && (
                      <p dir="auto" className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/75">
                        {res.snippet}
                      </p>
                    )}
                  </button>

                  <a
                    href={res.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`فتح ${res.title} خارج التطبيق`}
                    title="فتح خارج التطبيق"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/8 text-white/75 hover:bg-white/20 hover:text-white"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
