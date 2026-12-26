import { useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, Laptop, Plus, Trash2 } from 'lucide-react';
import type { AppId, CustomShortcut } from '../../types/spatial';

interface DirectAppsHubProps {
  shortcuts: CustomShortcut[];
  onChangeShortcuts: (next: CustomShortcut[]) => void;
  onOpenSpatialApp: (id: AppId) => void;
  onOpenShortcut: (shortcut: CustomShortcut) => void;
}

const ACCENTS = ['#0ea5e9', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899'];

function normalizeUrl(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  if (/^https?:\/\//i.test(t)) return t;
  if (t.includes('.') && !t.includes(' ')) return `https://${t}`;
  return null;
}

export function DirectAppsHub({
  shortcuts,
  onChangeShortcuts,
  onOpenSpatialApp,
  onOpenShortcut,
}: DirectAppsHubProps) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [bridgeApps, setBridgeApps] = useState<string[]>([]);
  const [launchNotice, setLaunchNotice] = useState('');

  // Optional local desktop bridge compatibility matching the user's VRPass prototype
  useEffect(() => {
    const controller = new AbortController();
    fetch('/apps', { headers: { 'X-VRPass': '1' }, signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data)) {
          setBridgeApps(data.filter((item): item is string => typeof item === 'string'));
        }
      })
      .catch(() => {
        // Bridge is optional when running standalone on web/cloud
      });
    return () => controller.abort();
  }, []);

  const handleAdd = (e: FormEvent) => {
    e.preventDefault();
    const validUrl = normalizeUrl(url);
    if (!name.trim()) {
      setError('أدخل اسم التطبيق أو الموقع.');
      return;
    }
    if (!validUrl) {
      setError('أدخل رابطاً صالحاً مثل https://example.com');
      return;
    }
    const item: CustomShortcut = {
      id: `sc-${Date.now()}`,
      name: name.trim(),
      url: validUrl,
      accent: ACCENTS[shortcuts.length % ACCENTS.length],
      category: 'tools',
    };
    onChangeShortcuts([item, ...shortcuts]);
    setName('');
    setUrl('');
    setError('');
    setAdding(false);
  };

  const handleRemove = (id: string) => {
    onChangeShortcuts(shortcuts.filter((s) => s.id !== id));
  };

  const handleBridgeOpen = (appName: string) => {
    fetch('/open', {
      method: 'POST',
      headers: { 'X-VRPass': '1' },
      body: appName,
    })
      .then(() => setLaunchNotice(`تم إرسال أمر فتح ${appName}`))
      .catch(() => setLaunchNotice(`تعذر الوصول إلى خادم الحاسوب لفتح ${appName}`));
  };

  return (
    <div className="flex h-full flex-col gap-2.5 text-white">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-white/80">تفتح الاختصارات كنوافذ عائمة داخل التطبيق</p>
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-white/15 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
        >
          <Plus className="h-3.5 w-3.5" />
          {adding ? 'إلغاء' : 'إضافة تطبيق'}
        </button>
      </div>

      {adding && (
        <form
          onSubmit={handleAdd}
          className="flex flex-col gap-2 rounded-2xl border border-white/20 bg-black/40 p-3"
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              aria-label="اسم الاختصار الجديد"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="اسم التطبيق (مثال: Notion)"
              className="rounded-xl bg-white/10 px-3 py-1.5 text-xs text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-sky-400/70"
            />
            <input
              type="text"
              dir="ltr"
              aria-label="رابط الاختصار الجديد"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://notion.so"
              className="rounded-xl bg-white/10 px-3 py-1.5 text-xs text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-sky-400/70"
            />
          </div>
          {error && <p className="text-[11px] text-rose-200">{error}</p>}
          <button
            type="submit"
            className="self-start rounded-xl bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-400"
          >
            حفظ الاختصار
          </button>
        </form>
      )}

      <div className="flex items-center gap-1.5 overflow-x-auto spatial-scroll">
        {(
          [
            { id: 'browser', label: 'متصفح كروم' },
            { id: 'media', label: 'يوتيوب' },
            { id: 'maps', label: 'الخرائط' },
            { id: 'notes', label: 'الملاحظات' },
          ] as Array<{ id: AppId; label: string }>
        ).map((quick) => (
          <button
            key={quick.id}
            type="button"
            onClick={() => onOpenSpatialApp(quick.id)}
            className="shrink-0 whitespace-nowrap rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/25"
          >
            {quick.label}
          </button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-2 content-start gap-2 overflow-y-auto pl-1 spatial-scroll sm:grid-cols-3">
        {shortcuts.map((sc) => (
          <div
            key={sc.id}
            className="group relative flex flex-col justify-between rounded-2xl border border-white/18 bg-slate-950/48 p-2.5 transition-colors hover:bg-slate-950/65"
          >
            <button
              type="button"
              onClick={() => handleRemove(sc.id)}
              aria-label={`حذف اختصار ${sc.name}`}
              className="absolute left-2 top-2 flex h-5 w-5 items-center justify-center rounded-md text-white/40 opacity-0 transition-all hover:bg-rose-500/40 hover:text-white group-hover:opacity-100 focus:opacity-100"
            >
              <Trash2 className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => onOpenShortcut(sc)}
              aria-label={`فتح ${sc.name} كنافذة داخل التطبيق`}
              className="flex w-full flex-col gap-1.5 text-right focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded-xl"
            >
              <div className="flex items-center justify-between">
                <span
                  className="vision-orb flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-white"
                  style={{ backgroundColor: sc.accent }}
                >
                  {Array.from(sc.name)[0]}
                </span>
              </div>
              <div className="min-w-0">
                <p className="flex items-center gap-1 truncate text-xs font-semibold text-white">
                  <span className="truncate">{sc.name}</span>
                </p>
                <p className="truncate text-[10px] text-white/65" dir="ltr">
                  {sc.url.replace(/^https?:\/\//, '')}
                </p>
              </div>
            </button>
            <a
              href={sc.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`فتح ${sc.name} خارج التطبيق`}
              title="فتح خارج التطبيق"
              className="absolute left-7 top-2 flex h-5 w-5 items-center justify-center rounded-md text-white/40 opacity-0 transition-all hover:bg-white/20 hover:text-white group-hover:opacity-100 focus:opacity-100"
            >
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        ))}
      </div>

      {bridgeApps.length > 0 && (
        <div className="border-t border-white/15 pt-2">
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-white/80">
            <Laptop className="h-3.5 w-3.5" />
            <span>تطبيقات الحاسوب المتصلة</span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto spatial-scroll">
            {bridgeApps.slice(0, 8).map((appName) => (
              <button
                key={appName}
                type="button"
                onClick={() => handleBridgeOpen(appName)}
                className="shrink-0 whitespace-nowrap rounded-lg bg-emerald-500/25 px-2.5 py-1 text-[11px] text-emerald-100 hover:bg-emerald-500/40"
              >
                {appName}
              </button>
            ))}
          </div>
        </div>
      )}

      {launchNotice && <p className="text-[11px] text-sky-200">{launchNotice}</p>}
    </div>
  );
}
