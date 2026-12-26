import {
  Camera,
  Compass,
  Gauge,
  Glasses,
  Hand,
  Moon,
  ScanEye,
  Sun,
  SwitchCamera,
  Volume2,
  X,
} from 'lucide-react';
import { ENVIRONMENTS } from '../data/apps';
import type { SpatialSettings } from '../types/spatial';
import { formatCompassDirection, normalizeYaw360 } from '../utils/spatialMath';
import { PWAInstallButton } from './PWAInstallButton';

interface ControlCenterProps {
  open: boolean;
  settings: SpatialSettings;
  volume: number;
  headYaw: number;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<SpatialSettings>) => void;
  onVolumeChange: (v: number) => void;
  onToggleGyro: () => void;
  onRecenter: () => void;
  onEnterHeadsetAR: () => void;
}

export function ControlCenter({
  open,
  settings,
  volume,
  headYaw,
  onClose,
  onUpdateSettings,
  onVolumeChange,
  onToggleGyro,
  onRecenter,
  onEnterHeadsetAR,
}: ControlCenterProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="مركز التحكم"
      className="pointer-events-auto fixed inset-0 z-[975] flex items-start justify-center px-3 pt-14"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="vision-glass animate-window-in flex w-full max-w-md flex-col gap-3.5 rounded-[34px] p-5 text-white">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">مركز التحكم</h2>
            <p className="text-[11px] text-white/70">
              زاوية النظر{' '}
              <span className="font-mono tabular-nums" dir="ltr">
                {Math.round(normalizeYaw360(headYaw))}°
              </span>{' '}
              · {formatCompassDirection(headYaw)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق مركز التحكم"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/12 text-white vision-hover"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onEnterHeadsetAR();
            onClose();
          }}
          className="flex items-center justify-between gap-2 rounded-2xl border border-sky-300/40 bg-sky-500/35 px-3.5 py-2.5 text-right text-xs font-semibold text-white transition-colors hover:bg-sky-500/50"
        >
          <span className="flex items-center gap-2">
            <ScanEye className="h-4 w-4 shrink-0" />
            <span>وضع الخوذة AR (دمج الواقع + اليد)</span>
          </span>
          <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px]">تشغيل فوري</span>
        </button>

        {/* Iconic visionOS Quick Toggle Orbs */}
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => onUpdateSettings({ stereo: !settings.stereo })}
            aria-pressed={settings.stereo}
            className="flex flex-col items-center gap-1.5 rounded-2xl p-2 vision-hover"
          >
            <span
              className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
                settings.stereo ? 'bg-white text-slate-950' : 'bg-white/16 text-white'
              }`}
            >
              <Glasses className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-medium">النظارة 3D</span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ handTracking: !settings.handTracking })}
            aria-pressed={settings.handTracking}
            className="flex flex-col items-center gap-1.5 rounded-2xl p-2 vision-hover"
          >
            <span
              className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
                settings.handTracking ? 'bg-white text-slate-950' : 'bg-white/16 text-white'
              }`}
            >
              <Hand className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-medium">إيماءات اليد</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateSettings({
                cameraFacing: settings.cameraFacing === 'environment' ? 'user' : 'environment',
              })
            }
            className="flex flex-col items-center gap-1.5 rounded-2xl p-2 vision-hover"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/16 text-white">
              <SwitchCamera className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-medium">
              {settings.cameraFacing === 'environment' ? 'خلفية' : 'أمامية'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleGyro}
            aria-pressed={settings.gyroEnabled}
            className="flex flex-col items-center gap-1.5 rounded-2xl p-2 vision-hover"
          >
            <span
              className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
                settings.gyroEnabled ? 'bg-white text-slate-950' : 'bg-white/16 text-white'
              }`}
            >
              <Compass className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-medium">الجيروسكوب</span>
          </button>
        </div>

        {/* Digital Crown Immersion & Spatial Volume Bars */}
        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-3 rounded-2xl bg-black/30 px-3.5 py-2.5">
            {settings.immersion > 45 ? (
              <Moon className="h-4 w-4 shrink-0 text-white/85" />
            ) : (
              <Sun className="h-4 w-4 shrink-0 text-white/85" />
            )}
            <span className="w-16 shrink-0 text-xs text-white/85">الانغماس</span>
            <input
              type="range"
              min={0}
              max={85}
              aria-label="مستوى الانغماس في البيئة"
              value={settings.immersion}
              onChange={(e) => onUpdateSettings({ immersion: Number(e.target.value) })}
              className="h-2 flex-1 cursor-pointer accent-white"
            />
            <span className="w-9 text-left font-mono text-[11px] tabular-nums text-white/80">
              {settings.immersion}%
            </span>
          </label>

          <label className="flex items-center gap-3 rounded-2xl bg-black/30 px-3.5 py-2.5">
            <Volume2 className="h-4 w-4 shrink-0 text-white/85" />
            <span className="w-16 shrink-0 text-xs text-white/85">الصوت</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              aria-label="مستوى الصوت الرئيسي"
              value={volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              className="h-2 flex-1 cursor-pointer accent-white"
            />
            <span className="w-9 text-left font-mono text-[11px] tabular-nums text-white/80">
              {Math.round(volume * 100)}%
            </span>
          </label>
        </div>

        {/* Environments Strip */}
        <div className="grid grid-cols-4 gap-1.5">
          {ENVIRONMENTS.map((env) => {
            const active = settings.environment === env.id;
            return (
              <button
                key={env.id}
                type="button"
                onClick={() => onUpdateSettings({ environment: env.id })}
                className={`relative h-14 overflow-hidden rounded-2xl border transition-all ${
                  active ? 'border-white ring-2 ring-white/50' : 'border-white/15 opacity-80 hover:opacity-100'
                }`}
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
                    <Camera className="h-4 w-4 text-white/80" />
                  </div>
                )}
                <span className="absolute inset-x-0 bottom-0 bg-black/55 px-1 py-0.5 text-[10px] font-medium truncate">
                  {env.name}
                </span>
              </button>
            );
          })}
        </div>

        {/* Recenter, 60 FPS & Glass Style Footer */}
        <div className="grid grid-cols-3 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={onRecenter}
            className="flex items-center justify-center gap-1 rounded-full bg-white/16 py-2 text-[11px] font-semibold text-white vision-hover"
          >
            <Compass className="h-3.5 w-3.5 shrink-0" />
            تمركز
          </button>
          <button
            type="button"
            onClick={() => onUpdateSettings({ highFpsMode: !settings.highFpsMode })}
            aria-pressed={settings.highFpsMode}
            className={`flex items-center justify-center gap-1 rounded-full py-2 text-[11px] font-semibold transition-colors ${
              settings.highFpsMode
                ? 'bg-emerald-400 text-slate-950'
                : 'bg-white/16 text-white vision-hover'
            }`}
          >
            <Gauge className="h-3.5 w-3.5 shrink-0" />
            60 FPS
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({
                glassTheme: settings.glassTheme === 'frosted' ? 'obsidian' : 'frosted',
              })
            }
            className="flex items-center justify-center rounded-full bg-white/16 py-2 text-[11px] font-semibold text-white vision-hover"
          >
            {settings.glassTheme === 'frosted' ? 'زجاج داكن' : 'زجاج شفاف'}
          </button>
        </div>
        <PWAInstallButton compact />
      </div>
    </div>
  );
}
