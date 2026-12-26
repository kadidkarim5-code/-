export interface WebSearchResult {
  id: string;
  title: string;
  url: string;
  domain: string;
  snippet: string;
  source: 'web' | 'wikipedia';
}

const ARABIC_RE = /[\u0600-\u06FF]/;

export function isArabicQuery(query: string): boolean {
  return ARABIC_RE.test(query);
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    });
}

function stripHtmlTags(input: string): string {
  return decodeXmlEntities(input).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

function safeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function getDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function parseBingRss(xml: string, maxItems = 10): WebSearchResult[] {
  const results: WebSearchResult[] = [];
  const seen = new Set<string>();
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRe.exec(xml)) !== null && results.length < maxItems) {
    const block = match[1];
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
    const descMatch = block.match(/<description>([\s\S]*?)<\/description>/i);

    const url = linkMatch ? safeHttpUrl(decodeXmlEntities(linkMatch[1])) : null;
    if (!url || seen.has(url)) continue;

    const title = titleMatch ? stripHtmlTags(titleMatch[1]) : '';
    if (!title) continue;

    seen.add(url);
    const domain = getDomain(url);
    results.push({
      id: `web-${results.length}-${domain}`,
      title,
      url,
      domain,
      snippet: descMatch ? stripHtmlTags(descMatch[1]) : '',
      source: domain.endsWith('wikipedia.org') ? 'wikipedia' : 'web',
    });
  }

  return results;
}

export function parseWikipediaSearch(
  payload: unknown,
  lang: 'ar' | 'en',
  maxItems = 8,
): WebSearchResult[] {
  const results: WebSearchResult[] = [];
  const items = (payload as { query?: { search?: unknown[] } } | null)?.query?.search;
  if (!Array.isArray(items)) return results;

  for (const raw of items) {
    if (results.length >= maxItems) break;
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as { title?: unknown; snippet?: unknown; pageid?: unknown };
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    if (!title) continue;

    const slug = encodeURIComponent(title.replace(/\s+/g, '_'));
    const url = `https://${lang}.wikipedia.org/wiki/${slug}`;
    const snippet = typeof item.snippet === 'string' ? stripHtmlTags(item.snippet) : '';

    results.push({
      id: `wiki-${lang}-${typeof item.pageid === 'number' ? item.pageid : results.length}`,
      title,
      url,
      domain: `${lang}.wikipedia.org`,
      snippet,
      source: 'wikipedia',
    });
  }

  return results;
}

export function parseSuggestions(payload: unknown, maxItems = 7): string[] {
  if (!Array.isArray(payload) || !Array.isArray(payload[1])) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const entry of payload[1]) {
    if (out.length >= maxItems) break;
    if (typeof entry !== 'string') continue;
    const clean = entry.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}
