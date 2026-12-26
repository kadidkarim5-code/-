export interface YoutubeVideo {
  id: string;
  title: string;
  channel: string;
  views: string;
  duration: string;
  published: string;
  thumbnail: string;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

function readText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const n = node as { simpleText?: unknown; runs?: Array<{ text?: unknown }> };
  if (typeof n.simpleText === 'string') return n.simpleText.trim();
  if (Array.isArray(n.runs)) {
    return n.runs
      .map((r) => (typeof r?.text === 'string' ? r.text : ''))
      .join('')
      .trim();
  }
  return '';
}

function collectVideoRenderers(node: unknown, out: Record<string, unknown>[], depth = 0): void {
  if (!node || typeof node !== 'object' || depth > 22) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectVideoRenderers(item, out, depth + 1);
      if (out.length >= 40) return;
    }
    return;
  }
  const obj = node as Record<string, unknown>;
  if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
    out.push(obj.videoRenderer as Record<string, unknown>);
    if (out.length >= 40) return;
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      collectVideoRenderers(val, out, depth + 1);
      if (out.length >= 40) return;
    }
  }
}

/**
 * Parses a YouTube `ytInitialData` JSON object into clean, strictly validated video items.
 */
export function parseYoutubeInitialData(data: unknown, limit = 20): YoutubeVideo[] {
  const renderers: Record<string, unknown>[] = [];
  collectVideoRenderers(data, renderers);

  const seen = new Set<string>();
  const videos: YoutubeVideo[] = [];

  for (const vr of renderers) {
    const id = typeof vr.videoId === 'string' ? vr.videoId : '';
    if (!VALID_ID_RE.test(id) || seen.has(id)) continue;

    const title = readText(vr.title);
    if (!title) continue;

    const channel = readText(vr.ownerText) || readText(vr.longBylineText) || 'قناة يوتيوب';
    const views = readText(vr.shortViewCountText) || readText(vr.viewCountText) || '';
    const duration = readText(vr.lengthText) || 'مباشر';
    const published = readText(vr.publishedTimeText) || '';

    // Always derive HTTPS thumbnail from the validated 11-char ID
    const thumbnail = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

    seen.add(id);
    videos.push({
      id,
      title,
      channel,
      views,
      duration,
      published,
      thumbnail,
    });

    if (videos.length >= limit) break;
  }

  return videos;
}

/**
 * Extracts and parses `var ytInitialData = {...};` from YouTube search results HTML.
 */
export function extractYoutubeVideosFromHtml(html: string, limit = 20): YoutubeVideo[] {
  const marker = 'var ytInitialData = ';
  const start = html.indexOf(marker);
  if (start === -1) return [];

  const jsonStart = start + marker.length;
  const scriptEnd = html.indexOf(';</script>', jsonStart);
  if (scriptEnd === -1) return [];

  try {
    const parsed = JSON.parse(html.slice(jsonStart, scriptEnd));
    return parseYoutubeInitialData(parsed, limit);
  } catch {
    return [];
  }
}

export const YOUTUBE_FEED_QUERIES: Record<string, string> = {
  home: 'أفضل فيديوهات عربية وثائقي تقنية 4K',
  trending: 'الأكثر رواجا يوتيوب عربية',
  tech: 'تقنية ذكاء اصطناعي مراجعات عربية',
  quran: 'تلاوة قران كريم هادئة',
  documentary: 'وثائقي عربية ناشيونال جيوغرافيك',
  sports: 'أهداف كرة القدم ملخصات',
  gaming: 'العاب جيم بلاي عربي',
  music: 'موسيقى هادئة للدراسة والاسترخاء',
  nature: 'nature 4K HDR relaxing',
};
