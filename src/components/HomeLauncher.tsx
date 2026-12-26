import { memo, useMemo, useState } from 'react';
import { Camera, Compass, LayoutGrid, Search, Sparkles, X } from 'lucide-react';
import { ENVIRONMENTS, SPATIAL_APPS } from '../data/apps';
import type { AppId, CustomShortcut, EnvironmentId } from '../types/spatial';
import { AppIcon } from './AppIcon';

type HomeTab = 'apps' | 'direct' | 'environments';

interface HomeLauncherProps {
  open: boolean;
  shortcuts: CustomShortcut[];
  activeEnvironment: EnvironmentId;
  stereoEye?: 'left' | 'right';
  onOpenApp: (id: AppId) => void;
  onOpenShortcut: (shortcut: CustomShortcut) => void;
  onSelectEnvironment: (env: EnvironmentId) => void;
  onClose: () => void;
}

export const HomeLauncher = memo(function HomeLauncher({
  open,
  shortcuts,
  activeEnvironment,
  stereoEye,
  onOpenApp,
  onOpenShortcut,
  onSelectEnvironment,
  onClose,
}: HomeLauncherProps) {
  const [tab, setTab] = useState<HomeTab>('apps');
  const [query, setQuery] = useState('');

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SPATIAL_APPS;
    return SPATIAL_APPS.filter(
      (a) => a.title.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q),
    );
  }, [query]);

  const filteredShortcuts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return shortcuts;
    return shortcuts.filter((s) => s.name.toLowerCase().includes(q));
  }, [query, shortcuts]);

  if (!open) return null;

  const isStereo = Boolean(stereoEye);
  const isSecondaryMirror = stereoEye === 'right';

  return (
    <div
      role={isSecondaryMirror ? undefined : 'dialog'}
      aria-modal={isSecondaryMirror ? undefined : 'false'}
      aria-hidden={isSecondaryMirror ? true : undefined}
      aria-label={isSecondaryMirror ? undefined : 'قائمة التطبيقات المكانية'}
      data-testid={stereoEye ? `home-launcher-${stereoEye}` : 'home-launcher'}
      className={`${
        isStereo ? 'absolute inset-0 px-3 py-12' : 'fixed inset-0 px-4 py-16'
      } ${
        isSecondaryMirror ? 'pointer-events-none' : 'pointer-events-auto'
      } z-[980] flex items-center justify-center bg-slate-950/46 backdrop-blur-[4px]`}
      onPointerDown={(e) => {
        if (!isSecondaryMirror && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`animate-window-in flex w-full items-center ${
          isStereo ? 'max-w-full flex-col gap-3' : 'max-w-3xl gap-4'
        }`}
      >
        {/* Iconic visionOS Floating Side Ornament Tab Rail (mono mode) */}
        {!isStereo && (
          <aside
            aria-label="أقسام الرئيسية"
            className="vision-glass hidden flex-col gap-1.5 rounded-full p-2 sm:flex"
          >
            {(
              [
                { id: 'apps', label: 'التطبيقات', Icon: LayoutGrid },
                { id: 'direct', label: 'المباشر', Icon: Sparkles },
                { id: 'environments', label: 'البيئات', Icon: Compass },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  title={label}
                  aria-label={label}
                  aria-pressed={active}
                  className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
                    active ? 'bg-white text-slate-950 shadow-lg' : 'text-white/80 vision-hover'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </button>
              );
            })}
          </aside>
        )}

        {/* Airy Borderless Constellation Floating in Space */}
        <div
          className={`flex min-w-0 flex-1 flex-col items-center text-white ${
            isStereo ? 'w-full gap-3' : 'gap-6'
          }`}
        >
          <div className={`flex w-full items-center gap-2 ${isStereo ? 'max-w-xs' : 'max-w-md'}`}>
            <label className="relative block flex-1">
              <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/65" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث في التطبيقات والاختصارات..."
                className={`vision-glass w-full rounded-full pr-10 pl-3 text-white placeholder:text-white/65 focus:outline-none focus:ring-2 focus:ring-white/60 ${
                  isStereo ? 'py-1.5 text-xs' : 'py-2.5 text-sm'
                }`}
              />
            </label>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق قائمة التطبيقات"
              className={`vision-glass flex shrink-0 items-center justify-center rounded-full text-white vision-hover ${
                isStereo ? 'h-8 w-8' : 'h-10 w-10'
              }`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Compact Tabs (mobile & stereo eyes) */}
          <div
            className={`vision-glass items-center gap-1 rounded-full p-1 ${
              isStereo ? 'flex' : 'flex sm:hidden'
            }`}
          >
            {(
              [
                { id: 'apps', label: 'التطبيقات' },
                { id: 'direct', label: 'المباشر' },
                { id: 'environments', label: 'البيئات' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  tab === item.id ? 'bg-white text-slate-950' : 'text-white/85'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === 'apps' && (
            <div
              className={`grid w-full ${
                isStereo
                  ? 'grid-cols-5 gap-x-2 gap-y-3'
                  : 'grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-5'
              }`}
            >
              {filteredApps.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  data-app-id={app.id}
                  aria-label={app.title}
                  onClick={() => {
                    onOpenApp(app.id);
                    onClose();
                  }}
                  className="group flex flex-col items-center gap-1.5 rounded-3xl p-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                >
                  <span
                    className={`vision-orb flex items-center justify-center rounded-full bg-gradient-to-br ${app.gradient} text-white ${
                      isStereo ? 'h-12 w-12' : 'h-20 w-20'
                    }`}
                  >
                    <AppIcon
                      appId={app.id}
                      className={`${isStereo ? 'h-6 w-6' : 'h-9 w-9'} drop-shadow`}
                    />
                  </span>
                  <span
                    className={`max-w-full truncate font-medium text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] ${
                      isStereo ? 'text-[10px]' : 'text-xs'
                    }`}
                  >
                    {app.title}
                  </span>
                </button>
              ))}
            </div>
          )}

          {tab === 'direct' && (
            <div
              className={`grid w-full ${
                isStereo
                  ? 'grid-cols-4 gap-x-2 gap-y-3'
                  : 'grid-cols-3 gap-x-4 gap-y-5 sm:grid-cols-4'
              }`}
            >
              {filteredShortcuts.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  data-shortcut-id={sc.id}
                  onClick={() => {
                    onOpenShortcut(sc);
                    onClose();
                  }}
                  aria-label={`فتح ${sc.name} كنافذة داخل التطبيق`}
                  className="group flex flex-col items-center gap-1.5 rounded-3xl p-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                >
                  <span
                    className={`vision-orb relative flex items-center justify-center rounded-full font-bold text-white ${
                      isStereo ? 'h-12 w-12 text-lg' : 'h-18 w-18 text-2xl'
                    }`}
                    style={{ backgroundColor: sc.accent }}
                  >
                    {Array.from(sc.name)[0]}
                  </span>
                  <span
                    className={`max-w-full truncate font-medium text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] ${
                      isStereo ? 'text-[10px]' : 'text-xs'
                    }`}
                  >
                    {sc.name}
                  </span>
                </button>
              ))}
            </div>
          )}

          {tab === 'environments' && (
            <div
              className={`grid w-full ${
                isStereo ? 'grid-cols-4 gap-2' : 'grid-cols-2 gap-4 sm:grid-cols-4'
              }`}
            >
              {ENVIRONMENTS.map((env) => {
                const active = activeEnvironment === env.id;
                return (
                  <button
                    key={env.id}
                    type="button"
                    data-env-id={env.id}
                    aria-label={env.name}
                    onClick={() => {
                      onSelectEnvironment(env.id);
                      onClose();
                    }}
                    className="group flex flex-col items-center gap-2 rounded-3xl p-1"
                  >
                    <span
                      className={`vision-orb relative overflow-hidden rounded-full border-2 ${
                        isStereo ? 'h-14 w-14' : 'h-24 w-24'
                      } ${active ? 'border-white ring-4 ring-white/35' : 'border-white/30'}`}
                    >
                      {env.image ? (
                        <img
                          src={env.image}
                          alt={env.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-slate-800/90">
                          <Camera className={isStereo ? 'h-5 w-5 text-white' : 'h-7 w-7 text-white'} />
                        </div>
                      )}
                    </span>
                    <span
                      className={`font-medium text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] ${
                        isStereo ? 'text-[10px]' : 'text-xs'
                      }`}
                    >
                      {env.name}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
