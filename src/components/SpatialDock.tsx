import { memo } from 'react';
import {
  Camera,
  Compass,
  Glasses,
  Hand,
  Keyboard,
  LayoutGrid,
  Maximize,
  Minimize,
  ScanEye,
  Settings,
  Sparkles,
  SwitchCamera,
} from 'lucide-react';
import type { SpatialSettings, SpatialWindow } from '../types/spatial';
import { AppIcon } from './AppIcon';

interface SpatialDockProps {
  launcherOpen: boolean;
  airWriteOpen: boolean;
  shamsOpen: boolean;
  windows: SpatialWindow[];
  settings: SpatialSettings;
  isFullscreen: boolean;
  onToggleLauncher: () => void;
  onToggleAirWrite: () => void;
  onToggleShams: () => void;
  onRestoreWindow: (id: string) => void;
  onRecenter: () => void;
  onToggleStereo: () => void;
  onToggleHandTracking: () => void;
  onToggleCameraEnv: () => void;
  onSwitchCameraFacing: () => void;
  onEnterHeadsetAR: () => void;
  onOpenSettings: () => void;
  onToggleFullscreen: () => void;
}

export const SpatialDock = memo(function SpatialDock({
  launcherOpen,
  airWriteOpen,
  shamsOpen,
  windows,
  settings,
  isFullscreen,
  onToggleLauncher,
  onToggleAirWrite,
  onToggleShams,
  onRestoreWindow,
  onRecenter,
  onToggleStereo,
  onToggleHandTracking,
  onToggleCameraEnv,
  onSwitchCameraFacing,
  onEnterHeadsetAR,
  onOpenSettings,
  onToggleFullscreen,
}: SpatialDockProps) {
  if (settings.stereo) return null;

  return (
    <nav
      aria-label="شريط التحكم المكاني"
      className="pointer-events-none fixed inset-x-0 bottom-3 z-[980] flex justify-center px-2 sm:px-3"
    >
      <div className="vision-glass-dock pointer-events-auto flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full px-1.5 py-1.5 text-white sm:gap-1.5 sm:px-3 sm:py-2">
        <button
          type="button"
          onClick={onToggleLauncher}
          aria-label="قائمة التطبيقات"
          aria-pressed={launcherOpen}
          className={`flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-xs font-semibold transition-colors sm:h-10 sm:px-3.5 ${
            launcherOpen ? 'bg-white text-slate-950' : 'bg-white/15 text-white hover:bg-white/25'
          }`}
        >
          <LayoutGrid className="h-4 w-4" />
          <span className="hidden sm:inline">التطبيقات</span>
        </button>

        <button
          type="button"
          onClick={onToggleShams}
          aria-label={shamsOpen ? 'إغلاق شمس الدين' : 'المساعد الصوتي شمس الدين'}
          aria-pressed={shamsOpen}
          title="شمس الدين — مساعد صوتي وذكاء اصطناعي"
          className={`flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-xs font-semibold transition-all sm:h-10 sm:px-3 ${
            shamsOpen
              ? 'bg-gradient-to-l from-amber-300 via-sky-300 to-indigo-300 text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.55)]'
              : 'bg-amber-400/20 text-amber-200 hover:bg-amber-400/35'
          }`}
        >
          <Sparkles className="h-4 w-4" />
          <span className="hidden sm:inline">شمس الدين</span>
        </button>

        {windows.length > 0 && <span className="mx-0.5 h-5 w-px shrink-0 bg-white/20 sm:mx-1 sm:h-6" aria-hidden="true" />}

        {windows.slice(0, 4).map((win) => (
          <button
            key={win.id}
            type="button"
            onClick={() => onRestoreWindow(win.id)}
            aria-label={`الانتقال إلى نافذة ${win.title}`}
            title={win.title}
            className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all sm:h-10 sm:w-10 ${
              win.minimized
                ? 'bg-white/5 text-white/60 hover:bg-white/15 hover:text-white'
                : 'bg-white/20 text-white hover:bg-white/30'
            }`}
          >
            <AppIcon appId={win.appId} className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </button>
        ))}

        <span className="mx-0.5 h-5 w-px shrink-0 bg-white/20 sm:mx-1 sm:h-6" aria-hidden="true" />

        <button
          type="button"
          onClick={onRecenter}
          aria-label="إعادة تمركز الرأس"
          title="إعادة تمركز النظر (R)"
          className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/15 hover:text-white sm:flex sm:h-10 sm:w-10"
        >
          <Compass className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onToggleHandTracking}
          aria-label={settings.handTracking ? 'إيقاف تتبع اليد' : 'تفعيل تتبع اليد'}
          aria-pressed={settings.handTracking}
          title="تتبع اليد بالكاميرا"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors sm:h-10 sm:w-10 ${
            settings.handTracking
              ? 'bg-emerald-500 text-slate-950'
              : 'text-white/85 hover:bg-white/15 hover:text-white'
          }`}
        >
          <Hand className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </button>

        <button
          type="button"
          onClick={onToggleAirWrite}
          aria-label={airWriteOpen ? 'إغلاق الكتابة في الهواء' : 'الكتابة في الهواء'}
          aria-pressed={airWriteOpen}
          title="الكتابة في الهواء (لوحة مفاتيح عائمة ورسم هوائي)"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors sm:h-10 sm:w-10 ${
            airWriteOpen
              ? 'bg-violet-400 text-slate-950'
              : 'text-white/85 hover:bg-white/15 hover:text-white'
          }`}
        >
          <Keyboard className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </button>

        <button
          type="button"
          onClick={onToggleCameraEnv}
          aria-label={settings.environment === 'camera' ? 'العودة لبيئة الغرفة' : 'تشغيل الكاميرا الخلفية'}
          aria-pressed={settings.environment === 'camera'}
          title={settings.cameraFacing === 'environment' ? 'الكاميرا الخلفية (تمرير الواقع)' : 'الكاميرا الأمامية'}
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors sm:h-10 sm:w-10 ${
            settings.environment === 'camera'
              ? 'bg-amber-400 text-slate-950'
              : 'text-white/85 hover:bg-white/15 hover:text-white'
          }`}
        >
          <Camera className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </button>

        {(settings.environment === 'camera' || settings.handTracking) && (
          <button
            type="button"
            onClick={onSwitchCameraFacing}
            aria-label={
              settings.cameraFacing === 'environment'
                ? 'التبديل إلى الكاميرا الأمامية'
                : 'التبديل إلى الكاميرا الخلفية'
            }
            title={
              settings.cameraFacing === 'environment'
                ? 'الكاميرا الحالية: خلفية — اضغط للتبديل'
                : 'الكاميرا الحالية: أمامية — اضغط للتبديل'
            }
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25 sm:h-10 sm:w-10"
          >
            <SwitchCamera className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onEnterHeadsetAR}
          aria-label="وضع الخوذة AR (كاميرا خلفية وإيماءات ونظارة)"
          title="وضع الخوذة AR: تشغيل الكاميرا الخلفية + تتبع اليد + النظارة بنقرة واحدة"
          className="flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-sky-500/85 px-2 text-xs font-semibold text-white transition-colors hover:bg-sky-400 sm:h-10 sm:px-3"
        >
          <ScanEye className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          <span className="hidden md:inline">خوذة AR</span>
        </button>

        <button
          type="button"
          onClick={onToggleStereo}
          aria-label={settings.stereo ? 'إيقاف وضع النظارة' : 'وضع النظارة 3D SBS'}
          aria-pressed={settings.stereo}
          title="وضع النظارة 3D SBS (S)"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors sm:h-10 sm:w-10 ${
            settings.stereo
              ? 'bg-sky-400 text-slate-950'
              : 'text-white/90 hover:bg-white/15 hover:text-white'
          }`}
        >
          <Glasses className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="الإعدادات والبيئة"
          title="الإعدادات والبيئة"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/15 hover:text-white sm:h-10 sm:w-10"
        >
          <Settings className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'}
          title="ملء الشاشة"
          className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/15 hover:text-white sm:flex"
        >
          {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
        </button>
      </div>
    </nav>
  );
});
