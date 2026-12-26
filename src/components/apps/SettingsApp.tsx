import { Camera, Compass, Gauge, Glasses, Hand, RotateCcw, Volume2 } from 'lucide-react';
import { ENVIRONMENTS } from '../../data/apps';
import type { SpatialSettings } from '../../types/spatial';
import { PWAInstallButton } from '../PWAInstallButton';

interface SettingsAppProps {
  settings: SpatialSettings;
  onUpdateSettings: (patch: Partial<SpatialSettings>) => void;
  onToggleGyro: () => void;
  onRecenterHead: () => void;
  onResetLayout: () => void;
  gyroMessage: string;
}

export function SettingsApp({
  settings,
  onUpdateSettings,
  onToggleGyro,
  onRecenterHead,
  onResetLayout,
  gyroMessage,
}: SettingsAppProps) {
  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto pl-1 text-white spatial-scroll">
      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold text-white/90">البيئة المكانية</h3>
        <div className="grid grid-cols-2 gap-2">
          {ENVIRONMENTS.map((env) => {
            const active = settings.environment === env.id;
            return (
              <button
                key={env.id}
                type="button"
                onClick={() => onUpdateSettings({ environment: env.id })}
                className={`relative flex h-16 flex-col justify-end overflow-hidden rounded-xl border p-2 text-right transition-all ${
                  active
                    ? 'border-white ring-2 ring-white/50'
                    : 'border-white/15 opacity-85 hover:opacity-100'
                }`}
              >
                {env.image ? (
                  <img
                    src={env.image}
                    alt={env.name}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-800/85">
                    <Camera className="h-5 w-5 text-white/70" />
                  </div>
                )}
                <div className="relative z-10 rounded bg-black/55 px-1.5 py-0.5 text-[11px] font-semibold">
                  {env.name}
                </div>
              </button>
            );
          })}
        </div>

        <label className="flex flex-col gap-1 rounded-xl bg-black/30 px-3 py-2 text-xs">
          <div className="flex items-center justify-between">
            <span>درجة الانغماس (التاج الرقمي)</span>
            <span className="font-mono tabular-nums text-white/80">{settings.immersion}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={85}
            value={settings.immersion}
            onChange={(e) => onUpdateSettings({ immersion: Number(e.target.value) })}
            className="h-1.5 cursor-pointer accent-white"
          />
        </label>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold text-white/90">التحكم بالرأس واليد والنظارة</h3>

        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onUpdateSettings({ stereo: !settings.stereo })}
            aria-pressed={settings.stereo}
            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
              settings.stereo
                ? 'border-sky-300 bg-sky-500/35 text-white'
                : 'border-white/15 bg-black/30 text-white/85 hover:bg-black/45'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Glasses className="h-4 w-4" />
              وضع النظارة 3D SBS
            </span>
            <span>{settings.stereo ? 'مفعّل' : 'إيقاف'}</span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ handTracking: !settings.handTracking })}
            aria-pressed={settings.handTracking}
            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
              settings.handTracking
                ? 'border-emerald-300 bg-emerald-500/35 text-white'
                : 'border-white/15 bg-black/30 text-white/85 hover:bg-black/45'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Hand className="h-4 w-4" />
              تتبع اليد بالكاميرا
            </span>
            <span>{settings.handTracking ? 'مفعّل' : 'إيقاف'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleGyro}
            aria-pressed={settings.gyroEnabled}
            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
              settings.gyroEnabled
                ? 'border-indigo-300 bg-indigo-500/35 text-white'
                : 'border-white/15 bg-black/30 text-white/85 hover:bg-black/45'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Compass className="h-4 w-4" />
              مستشعر حركة الهاتف
            </span>
            <span>{settings.gyroEnabled ? 'مفعّل' : 'إيقاف'}</span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ spatialAudio: !settings.spatialAudio })}
            aria-pressed={settings.spatialAudio}
            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
              settings.spatialAudio
                ? 'border-pink-300 bg-pink-500/35 text-white'
                : 'border-white/15 bg-black/30 text-white/85 hover:bg-black/45'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Volume2 className="h-4 w-4" />
              صوت مكاني 3D
            </span>
            <span>{settings.spatialAudio ? 'مفعّل' : 'إيقاف'}</span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ highFpsMode: !settings.highFpsMode })}
            aria-pressed={settings.highFpsMode}
            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-medium transition-colors sm:col-span-2 ${
              settings.highFpsMode
                ? 'border-emerald-300 bg-emerald-500/30 text-white'
                : 'border-white/15 bg-black/30 text-white/85 hover:bg-black/45'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Gauge className="h-4 w-4" />
              وضع السلاسة 60 FPS (زجاج خفيف وأسرع للخوذة)
            </span>
            <span>{settings.highFpsMode ? 'مفعّل' : 'إيقاف'}</span>
          </button>
        </div>

        {gyroMessage && <p className="text-[11px] text-amber-200">{gyroMessage}</p>}

        {settings.stereo && (
          <label className="flex flex-col gap-1 rounded-xl bg-black/30 px-3 py-2 text-xs">
            <div className="flex items-center justify-between">
              <span>المسافة بين العينين (عمق 3D)</span>
              <span className="font-mono tabular-nums text-white/80">{settings.ipd}px</span>
            </div>
            <input
              type="range"
              min={4}
              max={24}
              value={settings.ipd}
              onChange={(e) => onUpdateSettings({ ipd: Number(e.target.value) })}
              className="h-1.5 cursor-pointer accent-sky-400"
            />
          </label>
        )}

        <div className="flex items-center gap-2 rounded-xl bg-black/30 p-2">
          <span className="px-1 text-xs text-white/80">عدسة الكاميرا:</span>
          <button
            type="button"
            onClick={() => onUpdateSettings({ cameraFacing: 'environment' })}
            aria-pressed={settings.cameraFacing === 'environment'}
            className={`flex-1 rounded-lg py-1 text-xs font-medium ${
              settings.cameraFacing === 'environment' ? 'bg-amber-400 text-slate-950' : 'text-white/80'
            }`}
          >
            خلفية (للرؤية)
          </button>
          <button
            type="button"
            onClick={() => onUpdateSettings({ cameraFacing: 'user' })}
            aria-pressed={settings.cameraFacing === 'user'}
            className={`flex-1 rounded-lg py-1 text-xs font-medium ${
              settings.cameraFacing === 'user' ? 'bg-amber-400 text-slate-950' : 'text-white/80'
            }`}
          >
            أمامية
          </button>
        </div>

        <div className="flex items-center gap-2 rounded-xl bg-black/30 p-2">
          <span className="px-1 text-xs text-white/80">مظهر الزجاج:</span>
          <button
            type="button"
            onClick={() => onUpdateSettings({ glassTheme: 'frosted' })}
            className={`flex-1 rounded-lg py-1 text-xs font-medium ${
              settings.glassTheme === 'frosted' ? 'bg-white text-slate-900' : 'text-white/80'
            }`}
          >
            زجاج شفاف
          </button>
          <button
            type="button"
            onClick={() => onUpdateSettings({ glassTheme: 'obsidian' })}
            className={`flex-1 rounded-lg py-1 text-xs font-medium ${
              settings.glassTheme === 'obsidian' ? 'bg-white text-slate-900' : 'text-white/80'
            }`}
          >
            زجاج داكن
          </button>
        </div>
      </section>

      <section className="flex flex-col gap-2 border-t border-white/15 pt-2">
        <h3 className="text-xs font-semibold text-white/90">تثبيت التطبيق على الهاتف (PWA / APK)</h3>
        <PWAInstallButton />
      </section>

      <section className="flex items-center gap-2 border-t border-white/15 pt-2">
        <button
          type="button"
          onClick={onRecenterHead}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold hover:bg-white/25"
        >
          <Compass className="h-4 w-4" />
          إعادة تمركز النظر (R)
        </button>
        <button
          type="button"
          onClick={onResetLayout}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white/90 hover:bg-white/20"
        >
          <RotateCcw className="h-4 w-4" />
          ترتيب النوافذ الافتراضي
        </button>
      </section>
    </div>
  );
}
