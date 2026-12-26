import { GoogleGenAI } from '@google/genai';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  extractYoutubeVideosFromHtml,
  YOUTUBE_FEED_QUERIES,
  type YoutubeVideo,
} from './src/utils/youtubeParser.ts';
import {
  isArabicQuery,
  parseBingRss,
  parseSuggestions,
  parseWikipediaSearch,
  type WebSearchResult,
} from './src/utils/webSearchParser.ts';
import { sanitizeShamsResponse, type ShamsTurn } from './src/utils/shamsAssistant.ts';
import {
  buildAndroidWorkflowYaml,
  buildAssetLinksJson,
  buildCompressedZip,
  buildPlayStoreGuideArabic,
  buildReadmeArabic,
  buildShellScript,
  buildTwaManifestJson,
  buildWindowsBatchScript,
  resolveSafeAppOrigin,
  type ZipEntry,
} from './src/utils/apkKit.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const VALID_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const CACHE_TTL_MS = 5 * 60 * 1000;

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const searchCache = new Map<string, CacheEntry<YoutubeVideo[]>>();
const webSearchCache = new Map<string, CacheEntry<WebSearchResult[]>>();
const suggestCache = new Map<string, CacheEntry<string[]>>();

function pruneMapCache<T>(map: Map<string, CacheEntry<T>>) {
  if (map.size <= 100) return;
  const now = Date.now();
  for (const [k, v] of map.entries()) {
    if (v.expiresAt <= now) map.delete(k);
  }
  if (map.size > 100) {
    const oldest = map.keys().next().value;
    if (oldest) map.delete(oldest);
  }
}

async function fetchYoutubeSearch(query: string): Promise<YoutubeVideo[]> {
  const cleanQuery = query.trim().slice(0, 120);
  if (!cleanQuery) return [];

  const cacheKey = cleanQuery.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQuery)}&hl=ar&gl=SA`;
  const resp = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
    },
    signal: AbortSignal.timeout(8000),
  });

  if (!resp.ok) {
    throw new Error(`YouTube search responded with ${resp.status}`);
  }

  const html = await resp.text();
  const videos = extractYoutubeVideosFromHtml(html, 20);

  pruneMapCache(searchCache);
  searchCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    value: videos,
  });

  return videos;
}

async function fetchWebSuggestions(query: string): Promise<string[]> {
  const cleanQuery = query.trim().slice(0, 100);
  if (!cleanQuery) return [];

  const cacheKey = cleanQuery.toLowerCase();
  const cached = suggestCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const url = `https://duckduckgo.com/ac/?q=${encodeURIComponent(cleanQuery)}&type=list&kl=xa-ar`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!resp.ok) {
    throw new Error(`Suggest responded with ${resp.status}`);
  }
  const payload = await resp.json();
  const suggestions = parseSuggestions(payload, 7);

  pruneMapCache(suggestCache);
  suggestCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    value: suggestions,
  });
  return suggestions;
}

async function fetchWebSearch(query: string): Promise<WebSearchResult[]> {
  const cleanQuery = query.trim().slice(0, 120);
  if (!cleanQuery) return [];

  const cacheKey = cleanQuery.toLowerCase();
  const cached = webSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const arabic = isArabicQuery(cleanQuery);
  const wikiLang: 'ar' | 'en' = arabic ? 'ar' : 'en';

  const wikiPromise = fetch(
    `https://${wikiLang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      cleanQuery,
    )}&srlimit=8&format=json&utf8=1`,
    {
      headers: {
        'User-Agent': 'VRPassSpatialBrowser/1.0 (https://vrpass.local; spatial web app)',
      },
      signal: AbortSignal.timeout(7000),
    },
  )
    .then((r) => (r.ok ? r.json() : null))
    .then((json) => parseWikipediaSearch(json, wikiLang, 8))
    .catch(() => [] as WebSearchResult[]);

  // Bing RSS with US market returns clean live web results for Latin/global queries;
  // skip it for Arabic queries where the container region returns wrong-language feeds.
  const webPromise = arabic
    ? Promise.resolve([] as WebSearchResult[])
    : fetch(
        `https://www.bing.com/search?q=${encodeURIComponent(cleanQuery)}&format=rss&cc=US&mkt=en-US`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          },
          signal: AbortSignal.timeout(7000),
        },
      )
        .then((r) => (r.ok ? r.text() : ''))
        .then((xml) => parseBingRss(xml, 10))
        .catch(() => [] as WebSearchResult[]);

  const [wikiResults, webResults] = await Promise.all([wikiPromise, webPromise]);

  // Combine unique URLs: web results first for English, Wikipedia seamlessly included for both
  const seen = new Set<string>();
  const combined: WebSearchResult[] = [];
  for (const item of [...webResults, ...wikiResults]) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    combined.push(item);
  }

  pruneMapCache(webSearchCache);
  webSearchCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    value: combined,
  });

  return combined;
}

let geminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return geminiClient;
}

const SHAMS_SYSTEM_INSTRUCTION = `أنت "شمس الدين"، مساعد صوتي ذكي متكامل يعمل داخل نظام التشغيل المكاني VRPass Spatial OS (مثل ChatGPT Voice).
تحدث بعربية واضحة ودافئة وطبيعية ومختصرة (1 إلى 3 جمل قصيرة إلا إذا طلب المستخدم شرحاً مطولاً) لأن ردك سيُقرأ صوتياً للمستخدم داخل خوذة الواقع المختلط.
إذا طلب المستخدم تنفيذ أمر داخل النظام، فضع الأمر المناسب في الحقل action وأكده بلطف في reply:
- open_app: target يكون أحد (media=يوتيوب, browser=كروم, notes=الملاحظات, maps=الخرائط, music=الصوت المكاني, photos=الصور, calculator=الحاسبة, clock=الساعة, direct=الوصول المباشر, settings=الإعدادات)
- search_youtube: value = عبارة البحث في يوتيوب
- search_web: value = عبارة البحث في متصفح كروم
- create_note: value = نص الملاحظة المطلوب حفظها
- open_launcher / close_launcher / close_top / minimize_all / enter_headset_ar / switch_camera / recenter / reset_layout
- toggle_stereo / toggle_camera / toggle_hands / set_high_fps: enabled = true أو false
- toggle_air_write: target = "keyboard" أو "draw"، enabled = true أو false
- set_env: target = "room" أو "alpine" أو "desert" أو "camera"
- rotate_head: target = "left" أو "right" أو "up" أو "down"
إذا كان سؤال المستخدم معرفياً أو محادثة عامة (علوم، تاريخ، برمجة، ترجمة، أفكار، نكتة، تلخيص)، فاجعل action.type يساوي "none" وأجب بذكاء ودقة تماماً مثل مساعد ذكاء اصطناعي احترافي.`;

const SHAMS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: 'رد شمس الدين باللغة العربية الطبيعية والمناسبة للنطق الصوتي.',
    },
    action: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: [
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
          ],
        },
        target: { type: 'string' },
        value: { type: 'string' },
        enabled: { type: 'boolean' },
      },
      required: ['type'],
    },
  },
  required: ['reply', 'action'],
};

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.post('/api/assistant/shams', async (req, res) => {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 1200) : '';
    if (!message) {
      res.status(400).json({ error: 'يرجى قول أو كتابة سؤالك أولاً.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'خدمة الذكاء الاصطناعي غير مهيأة حالياً. تحقق من مفتاح API في Settings > Secrets.',
      });
      return;
    }

    const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
    const history: ShamsTurn[] = rawHistory
      .slice(-10)
      .filter(
        (t: unknown): t is ShamsTurn =>
          Boolean(t) &&
          typeof t === 'object' &&
          ((t as ShamsTurn).role === 'user' || (t as ShamsTurn).role === 'assistant') &&
          typeof (t as ShamsTurn).text === 'string' &&
          (t as ShamsTurn).text.trim().length > 0,
      )
      .map((t: ShamsTurn) => ({ role: t.role, text: t.text.trim().slice(0, 600) }));

    const contextSummary =
      typeof req.body?.context === 'string' ? req.body.context.trim().slice(0, 300) : '';

    const transcriptPrompt = [
      contextSummary ? `حالة النظام الحالية: ${contextSummary}` : '',
      ...history.map((h) => `${h.role === 'user' ? 'المستخدم' : 'شمس الدين'}: ${h.text}`),
      `المستخدم: ${message}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: transcriptPrompt,
        system_instruction: SHAMS_SYSTEM_INSTRUCTION,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: SHAMS_RESPONSE_SCHEMA,
        },
      });

      const rawText = interaction.output_text?.trim() || '';
      if (!rawText) {
        res.status(502).json({ error: 'لم يُرجع المساعد رداً، حاول مرة أخرى.' });
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        // If the model answered in plain text despite JSON format, surface it cleanly
        res.json({ reply: rawText.slice(0, 1800), action: { type: 'none' } });
        return;
      }

      const safe = sanitizeShamsResponse(parsed);
      res.json({
        reply: safe.reply || 'حسناً، تم تنفيذ طلبك.',
        action: safe.action,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Shams AI error:', msg);
      if (/403|PERMISSION_DENIED|API_KEY_INVALID/i.test(msg)) {
        res.status(403).json({
          error: 'تعذّر الاتصال بخدمة الذكاء الاصطناعي. يرجى التحقق من مفتاح API في Settings > Secrets.',
        });
        return;
      }
      if (/429|RESOURCE_EXHAUSTED/i.test(msg)) {
        res.status(429).json({
          error: 'تم بلوغ حد الاستخدام مؤقتاً. انتظر قليلاً ثم أعد المحاولة.',
        });
        return;
      }
      res.status(502).json({ error: 'تعذّر الحصول على رد من شمس الدين حالياً.' });
    }
  });

  app.get('/.well-known/assetlinks.json', (_req, res) => {
    const rawPrints = (process.env.ANDROID_SHA256_FINGERPRINT || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(buildAssetLinksJson('com.vrpass.spatialos', rawPrints));
  });

  app.get('/api/export/apk-bundle', (req, res) => {
    try {
      const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
      const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').split(',')[0].trim();
      const fallbackOrigin = `${forwardedProto}://${forwardedHost}`;
      const requestedOrigin = typeof req.query.origin === 'string' ? req.query.origin : undefined;
      const appOrigin = resolveSafeAppOrigin(requestedOrigin || process.env.APP_URL, fallbackOrigin);

      const rawPrints = (process.env.ANDROID_SHA256_FINGERPRINT || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const entries: ZipEntry[] = [
        { name: 'twa-manifest.json', data: Buffer.from(buildTwaManifestJson(appOrigin), 'utf8') },
        { name: '.github/workflows/build-android-apk.yml', data: Buffer.from(buildAndroidWorkflowYaml(), 'utf8') },
        { name: 'build-apk.sh', data: Buffer.from(buildShellScript(), 'utf8') },
        { name: 'build-apk.bat', data: Buffer.from(buildWindowsBatchScript(), 'utf8') },
        { name: 'README-AR.md', data: Buffer.from(buildReadmeArabic(appOrigin), 'utf8') },
        { name: 'PLAY-STORE-AR.md', data: Buffer.from(buildPlayStoreGuideArabic(appOrigin), 'utf8') },
        {
          name: 'assetlinks.json.template',
          data: Buffer.from(buildAssetLinksJson('com.vrpass.spatialos', rawPrints), 'utf8'),
        },
      ];

      const publicDir = path.join(__dirname, 'public');
      for (const file of ['manifest.webmanifest', 'icon.svg', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png', 'apple-touch-icon.png']) {
        const fullPath = path.join(publicDir, file);
        if (fs.existsSync(fullPath)) {
          entries.push({ name: `public/${file}`, data: fs.readFileSync(fullPath) });
        }
      }

      const zip = buildCompressedZip(entries);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="vrpass-android-apk-kit.zip"');
      res.setHeader('Content-Length', String(zip.length));
      res.setHeader('Cache-Control', 'no-store');
      res.send(zip);
    } catch (err) {
      console.error('APK bundle export error:', err instanceof Error ? err.message : err);
      res.status(500).json({ error: 'تعذّر تجهيز حزمة بناء الأندرويد حالياً.' });
    }
  });

  app.get('/api/youtube/search', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQ) {
      res.status(400).json({ error: 'يرجى إدخال كلمة بحث.', videos: [] });
      return;
    }
    try {
      const videos = await fetchYoutubeSearch(rawQ);
      res.json({ query: rawQ.slice(0, 120), videos });
    } catch (err) {
      console.error('YouTube search error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'تعذّر جلب نتائج يوتيوب حالياً.', videos: [] });
    }
  });

  app.get('/api/youtube/feed', async (req, res) => {
    const rawCategory = typeof req.query.category === 'string' ? req.query.category : 'home';
    const category = Object.prototype.hasOwnProperty.call(YOUTUBE_FEED_QUERIES, rawCategory)
      ? rawCategory
      : 'home';
    try {
      const videos = await fetchYoutubeSearch(YOUTUBE_FEED_QUERIES[category]);
      res.json({ category, videos });
    } catch (err) {
      console.error('YouTube feed error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'تعذّر تحميل قائمة يوتيوب حالياً.', videos: [] });
    }
  });

  app.get('/api/youtube/info', async (req, res) => {
    const rawId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!VALID_ID_RE.test(rawId)) {
      res.status(400).json({ error: 'معرّف الفيديو غير صالح.' });
      return;
    }
    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${rawId}`,
      )}&format=json`;
      const resp = await fetch(oembedUrl, { signal: AbortSignal.timeout(6000) });
      if (!resp.ok) {
        res.status(404).json({ error: 'لم يتم العثور على بيانات الفيديو.' });
        return;
      }
      const data = (await resp.json()) as { title?: string; author_name?: string };
      res.json({
        video: {
          id: rawId,
          title: typeof data.title === 'string' ? data.title : 'فيديو يوتيوب',
          channel: typeof data.author_name === 'string' ? data.author_name : 'قناة يوتيوب',
          views: '',
          duration: '',
          published: '',
          thumbnail: `https://i.ytimg.com/vi/${rawId}/hqdefault.jpg`,
        } satisfies YoutubeVideo,
      });
    } catch {
      res.status(502).json({ error: 'تعذّر تحميل بيانات الفيديو.' });
    }
  });

  app.get('/api/web/suggest', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQ) {
      res.json({ query: '', suggestions: [] });
      return;
    }
    try {
      const suggestions = await fetchWebSuggestions(rawQ);
      res.json({ query: rawQ.slice(0, 100), suggestions });
    } catch {
      res.json({ query: rawQ.slice(0, 100), suggestions: [] });
    }
  });

  app.get('/api/web/search', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQ) {
      res.status(400).json({ error: 'يرجى إدخال كلمة بحث.', results: [] });
      return;
    }
    try {
      const results = await fetchWebSearch(rawQ);
      res.json({ query: rawQ.slice(0, 120), results });
    } catch (err) {
      console.error('Web search error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'تعذّر تنفيذ البحث حالياً.', results: [] });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VRPass Spatial server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
