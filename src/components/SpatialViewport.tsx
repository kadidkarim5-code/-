import { memo, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Camera, Compass, Hand, Keyboard, LayoutGrid, RotateCw, Sparkles, SwitchCamera, Tv, X } from 'lucide-react';
import type { HeadPose, SpatialSettings, SpatialWindow } from '../types/spatial';
import type { CameraStatus } from './HandTrackerOverlay';
import { computeWrappedPanoramaOffset } from '../utils/frameScheduler';
import {
  clamp,
  computeEnvironmentParallax,
  formatCompassDirection,
  normalizeYaw360,
  projectWindowToScreen,
  shortestAngleDelta,
} from '../utils/spatialMath';
import { SpatialWindowFrame } from './SpatialWindowFrame';

interface SpatialViewportProps {
  eye: -1 | 0 | 1;
  eyeWidth: number;
  eyeHeight: number;
  head: HeadPose;
  windows: SpatialWindow[];
  topWindowId: string | null;
  carriedWindowId: string | null;
  carryScreenOffset: { x: number; y: number } | null;
  settings: SpatialSettings;
  envImage?: string;
  envName: string;
  cameraStream?: MediaStream | null;
  cameraStatus?: CameraStatus;
  cameraError?: string;
  onFocusWindow: (id: string) => void;
  onCloseWindow: (id: string) => void;
  onMinimizeWindow: (id: string) => void;
  onToggleFollowWindow: (id: string) => void;
  onBringToCenter: (id: string) => void;
  onCarryStart: (id: string, e: ReactPointerEvent) => void;
  onResizeStart: (id: string, e: ReactPointerEvent) => void;
  onAdjustDepth?: (id: string, deltaZ: number) => void;
  onToggleLauncher?: () => void;
  onToggleHandTracking?: () => void;
  onToggleCameraEnv?: () => void;
  onSwitchCameraFacing?: () => void;
  onRetryCamera?: () => void;
  onReturnToRoom?: () => void;
  onOpenYoutube?: () => void;
  onToggleAirWrite?: () => void;
  onToggleShams?: () => void;
  onRecenter?: () => void;
  onExitStereo?: () => void;
  launcherOverlay?: ReactNode;
  renderWindowContent: (win: SpatialWindow, isSecondaryEye: boolean) => ReactNode;
}

export const SpatialViewport = memo(function SpatialViewport({
  eye,
  eyeWidth,
  eyeHeight,
  head,
  windows,
  topWindowId,
  carriedWindowId,
  carryScreenOffset,
  settings,
  envImage,
  envName,
  cameraStream,
  cameraStatus = 'idle',
  cameraError,
  onFocusWindow,
  onCloseWindow,
  onMinimizeWindow,
  onToggleFollowWindow,
  onBringToCenter,
  onCarryStart,
  onResizeStart,
  onAdjustDepth,
  onToggleLauncher,
  onToggleHandTracking,
  onToggleCameraEnv,
  onSwitchCameraFacing,
  onRetryCamera,
  onReturnToRoom,
  onOpenYoutube,
  onToggleAirWrite,
  onToggleShams,
  onRecenter,
  onExitStereo,
  launcherOverlay,
  renderWindowContent,
}: SpatialViewportProps) {
  const parallax = computeEnvironmentParallax(head);
  const stereoEnvShift = eye === 0 ? 0 : -eye * settings.ipd * 0.25;
  const interactive = eye !== 1;
  const isSecondaryEye = eye === 1;
  const eyeVideoRef = useRef<HTMLVideoElement | null>(null);
  const showStereoCamera = eye !== 0 && settings.environment === 'camera' && Boolean(cameraStream);
  const [envAspect, setEnvAspect] = useState(16 / 9);

  useEffect(() => {
    const v = eyeVideoRef.current;
    if (!v || !showStereoCamera || !cameraStream) return;
    v.srcObject = cameraStream;
    v.muted = true;
    v.play().catch(() => {});
  }, [showStereoCamera, cameraStream]);

  useEffect(() => {
    if (!envImage) return;
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (active && img.naturalWidth > 0 && img.naturalHeight > 0) {
        setEnvAspect(img.naturalWidth / img.naturalHeight);
      }
    };
    img.src = envImage;
    return () => {
      active = false;
    };
  }, [envImage]);

  // GPU-composited seamless 360° tile wrap (zero background-position-x repaint)
  const layerHeight = Math.max(1, Math.round(eyeHeight * 1.38));
  const tileWidth = Math.max(320, Math.round(layerHeight * envAspect));
  const repeatCount = Math.ceil(eyeWidth / tileWidth) + 2;
  const wrappedX = computeWrappedPanoramaOffset(parallax.x * 2 + stereoEnvShift, tileWidth);

  return (
    <div
      dir="rtl"
      data-eye={eye === 0 ? 'mono' : eye === -1 ? 'left' : 'right'}
      className={`relative h-full w-full overflow-hidden ${
        eye !== 0 ? 'rounded-[36px] border border-white/15' : ''
      }`}
    >
      {/* Live Camera Passthrough inside Stereo Eye */}
      {showStereoCamera && (
        <video
          ref={eyeVideoRef}
          playsInline
          autoPlay
          muted
          data-camera-facing={settings.cameraFacing}
          className={`pointer-events-none absolute inset-0 h-full w-full object-cover ${
            settings.cameraFacing === 'user' ? '-scale-x-100' : ''
          }`}
        />
      )}

      {/* Background Spatial Environment with GPU-only 360° Horizontal Panorama Wrap */}
      {envImage && (
        <div
          role="img"
          aria-label={envName}
          className="pointer-events-none absolute left-0 -top-[19%] bg-neutral-950 will-change-transform"
          style={{
            width: `${tileWidth * repeatCount}px`,
            height: `${layerHeight}px`,
            backgroundImage: `url(${envImage})`,
            backgroundRepeat: 'repeat-x',
            backgroundSize: `${tileWidth}px 100%`,
            transform: `translate3d(${wrappedX.toFixed(1)}px, ${parallax.y.toFixed(1)}px, 0) scale(1.04)`,
          }}
        />
      )}

      {/* Live Camera Status / Permission Recovery Overlay (never leaves a blind black void) */}
      {settings.environment === 'camera' && (cameraStatus === 'loading' || cameraStatus === 'error') && (
        <div
          className={`pointer-events-auto absolute inset-0 z-[5] flex items-center justify-center bg-slate-950/92 p-4 text-center text-white ${
            !interactive ? 'pointer-events-none' : ''
          }`}
        >
          <div className="vision-glass flex max-w-sm flex-col items-center gap-3 rounded-3xl p-5">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-400/20 text-amber-300">
              <Camera className="h-6 w-6" />
            </span>
            {cameraStatus === 'loading' ? (
              <>
                <p className="text-sm font-semibold">
                  جارٍ تشغيل الكاميرا {settings.cameraFacing === 'environment' ? 'الخلفية' : 'الأمامية'} للرؤية أمامك...
                </p>
                <p className="text-xs text-white/70">اسمح بالوصول إلى الكاميرا عند ظهور الطلب في المتصفح</p>
              </>
            ) : (
              <>
                <p className="text-sm font-semibold">تعذّر تشغيل الرؤية المباشرة بالكاميرا</p>
                <p className="text-xs leading-relaxed text-white/75">{cameraError}</p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {onRetryCamera && (
                    <button
                      type="button"
                      onClick={onRetryCamera}
                      className="flex items-center gap-1.5 rounded-full bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      إعادة المحاولة
                    </button>
                  )}
                  {onSwitchCameraFacing && (
                    <button
                      type="button"
                      onClick={onSwitchCameraFacing}
                      className="flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
                    >
                      <SwitchCamera className="h-3.5 w-3.5" />
                      تبديل العدسة
                    </button>
                  )}
                  {onReturnToRoom && (
                    <button
                      type="button"
                      onClick={onReturnToRoom}
                      className="rounded-full bg-white/10 px-3.5 py-1.5 text-xs text-white/85 hover:bg-white/20"
                    >
                      العودة للغرفة
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Immersion Dimmer Overlay (Vision Pro Digital Crown effect) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-slate-950 transition-opacity duration-200"
        style={{ opacity: settings.immersion / 100 }}
      />

      {/* World-Anchored Floating Glass Windows */}
      <div className="pointer-events-none absolute inset-0">
        {windows
          .filter((w) => !w.minimized)
          .map((win) => {
            const isCarried = carriedWindowId === win.id;
            const projection = projectWindowToScreen(win, head, eyeWidth, eyeHeight, {
              eye,
              ipd: settings.ipd,
              isCarried,
            });

            const adjustedProjection =
              isCarried && carryScreenOffset
                ? {
                    ...projection,
                    tx: carryScreenOffset.x + projection.stereoOffsetX,
                    ty: carryScreenOffset.y,
                    rotateY: 0,
                    rotateX: 0,
                  }
                : projection;

            if (!projection.inView && !isCarried) return null;

            return (
              <SpatialWindowFrame
                key={win.id}
                win={win}
                projection={adjustedProjection}
                isTop={topWindowId === win.id}
                isCarried={isCarried}
                glassTheme={settings.glassTheme}
                interactive={interactive}
                onFocus={onFocusWindow}
                onClose={onCloseWindow}
                onMinimize={onMinimizeWindow}
                onToggleFollow={onToggleFollowWindow}
                onBringToCenter={onBringToCenter}
                onCarryStart={onCarryStart}
                onResizeStart={onResizeStart}
                onAdjustDepth={onAdjustDepth}
              >
                {renderWindowContent(win, isSecondaryEye)}
              </SpatialWindowFrame>
            );
          })}
      </div>

      {/* Stereo Optical Gaze Reticle, Subtle Lens Vignette & Mirrored Mini Headset Dock */}
      {eye !== 0 && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 shadow-[inset_0_0_90px_rgba(0,0,0,0.68)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/85 bg-sky-300/50 shadow"
          />
          <div
            aria-hidden="true"
            className="vision-glass-dock pointer-events-none absolute left-1/2 top-3 z-[970] flex -translate-x-1/2 items-center gap-2 rounded-full px-3 py-1 text-[10px] font-medium text-white"
          >
            <span className="font-mono tabular-nums" dir="ltr">
              {Math.round(normalizeYaw360(head.yaw))}°
            </span>
            <span className="text-white/80">{formatCompassDirection(head.yaw)}</span>
            <span className="relative h-1.5 w-14 overflow-hidden rounded-full bg-white/15">
              <span className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-white/60" />
              {windows
                .filter((w) => !w.minimized && !w.followHead)
                .map((w) => {
                  const rel = shortestAngleDelta(w.worldX, head.yaw);
                  const pct = clamp(50 + (rel / 180) * 46, 4, 96);
                  return (
                    <span
                      key={w.id}
                      className="absolute top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-sky-300"
                      style={{ left: `${pct}%` }}
                    />
                  );
                })}
            </span>
          </div>
          <div
            className={`absolute inset-x-0 bottom-3 z-[970] flex justify-center px-2 ${
              interactive ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            <div className="vision-glass-dock flex items-center gap-1 rounded-full px-2 py-1 text-white">
              <button
                type="button"
                onClick={onToggleLauncher}
                aria-label="قائمة التطبيقات"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onOpenYoutube}
                aria-label="فتح يوتيوب داخل التطبيق"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-500/80 text-white hover:bg-rose-400"
              >
                <Tv className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleAirWrite}
                aria-label="الكتابة في الهواء"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-violet-500/80 text-white hover:bg-violet-400"
              >
                <Keyboard className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleShams}
                aria-label="المساعد الصوتي شمس الدين"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-400/90 text-slate-950 hover:bg-amber-300"
              >
                <Sparkles className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleHandTracking}
                aria-label="تبديل تتبع اليد"
                className={`flex h-8 w-8 items-center justify-center rounded-full ${
                  settings.handTracking ? 'bg-emerald-400 text-slate-950' : 'bg-white/12 hover:bg-white/25'
                }`}
              >
                <Hand className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleCameraEnv}
                aria-label="تبديل الكاميرا الخلفية"
                className={`flex h-8 w-8 items-center justify-center rounded-full ${
                  settings.environment === 'camera' ? 'bg-amber-400 text-slate-950' : 'bg-white/12 hover:bg-white/25'
                }`}
              >
                <Camera className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onRecenter}
                aria-label="إعادة تمركز النظر"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/12 hover:bg-white/25"
              >
                <Compass className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onExitStereo}
                aria-label="الخروج من وضع النظارة"
                className="flex h-8 items-center gap-1 rounded-full bg-white/20 px-2.5 text-[11px] font-semibold hover:bg-white/30"
              >
                <X className="h-3.5 w-3.5" />
                <span>خروج</span>
              </button>
            </div>
          </div>
        </>
      )}
      {launcherOverlay}
    </div>
  );
});
