import type { AppId, Point2D } from '../types/spatial';

export interface ShortcutTarget {
  appId: AppId;
  url: string;
  youtubeVideoId?: string;
}

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Extracts a YouTube 11-char video ID from bare IDs, watch URLs, youtu.be links,
 * /shorts/, /embed/, or /live/ links.
 */
export function extractYoutubeId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (YOUTUBE_ID_RE.test(trimmed)) return trimmed;

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate) && /(?:youtube\.com|youtu\.be)/i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const u = new URL(candidate);
    const host = u.hostname.replace(/^www\.|^m\./i, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return YOUTUBE_ID_RE.test(id) ? id : null;
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const v = u.searchParams.get('v');
      if (v && YOUTUBE_ID_RE.test(v)) return v;
      const pathMatch = u.pathname.match(/\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/);
      if (pathMatch) return pathMatch[1];
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Routes external app/web shortcuts into an in-app floating spatial window
 * instead of ejecting the headset user to another browser tab.
 */
export function classifyShortcutTarget(rawUrl: string): ShortcutTarget {
  const normalized = /^https?:\/\//i.test(rawUrl.trim())
    ? rawUrl.trim()
    : `https://${rawUrl.trim()}`;

  try {
    const u = new URL(normalized);
    const host = u.hostname.replace(/^www\.|^m\./i, '').toLowerCase();

    if (host === 'youtu.be' || host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const videoId = extractYoutubeId(normalized) ?? undefined;
      return { appId: 'media', url: normalized, youtubeVideoId: videoId };
    }

    if (host.includes('maps.google.') || host === 'openstreetmap.org' || host.endsWith('.openstreetmap.org')) {
      return { appId: 'maps', url: normalized };
    }
  } catch {
    return { appId: 'browser', url: normalized };
  }

  return { appId: 'browser', url: normalized };
}

const FRAME_BLOCKED_HOSTS = [
  'mail.google.com',
  'web.whatsapp.com',
  'web.telegram.org',
  'github.com',
  'google.com',
  'www.google.com',
  'accounts.google.com',
  'twitter.com',
  'x.com',
  'instagram.com',
  'facebook.com',
];

/**
 * Returns true for popular domains that send X-Frame-Options/CSP frame-ancestors
 * blocking embedding inside iframes, so the UI can explain why and offer a fallback button.
 */
export function isLikelyFrameBlocked(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    return FRAME_BLOCKED_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
  } catch {
    return false;
  }
}

/**
 * Maps a normalized hand pointer (0..1 within camera view) into DOM coordinates
 * that always hit the interactive left eye when Stereo SBS mode is active.
 */
export function mapHandPointerToScreen(
  normX: number,
  normY: number,
  viewportWidth: number,
  viewportHeight: number,
  stereo: boolean,
): Point2D {
  const clampedX = Math.max(0, Math.min(1, normX));
  const clampedY = Math.max(0, Math.min(1, normY));
  return {
    x: stereo ? clampedX * (viewportWidth / 2) : clampedX * viewportWidth,
    y: clampedY * viewportHeight,
  };
}
