import { memo, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Crosshair, Minus, MoveDiagonal2, Pin, PinOff, X } from 'lucide-react';
import type { SpatialWindow } from '../types/spatial';
import type { ProjectedWindow } from '../utils/spatialMath';
import { AppIcon } from './AppIcon';

interface SpatialWindowFrameProps {
  win: SpatialWindow;
  projection: ProjectedWindow;
  isTop: boolean;
  isCarried: boolean;
  glassTheme: 'frosted' | 'obsidian';
  interactive: boolean;
  onFocus: (id: string) => void;
  onClose: (id: string) => void;
  onMinimize: (id: string) => void;
  onToggleFollow: (id: string) => void;
  onBringToCenter: (id: string) => void;
  onCarryStart: (id: string, e: ReactPointerEvent) => void;
  onResizeStart: (id: string, e: ReactPointerEvent) => void;
  onAdjustDepth?: (id: string, deltaZ: number) => void;
  children: ReactNode;
}

export const SpatialWindowFrame = memo(function SpatialWindowFrame({
  win,
  projection,
  isTop,
  isCarried,
  glassTheme,
  interactive,
  onFocus,
  onClose,
  onMinimize,
  onToggleFollow,
  onBringToCenter,
  onCarryStart,
  onResizeStart,
  onAdjustDepth,
  children,
}: SpatialWindowFrameProps) {
  const surfaceClass =
    glassTheme === 'obsidian' ? 'vision-glass-dark' : 'vision-glass bg-slate-950/48';

  const transform = `translate(-50%, -50%) translate3d(${projection.tx.toFixed(1)}px, ${projection.ty.toFixed(1)}px, 0) perspective(1150px) rotateY(${projection.rotateY.toFixed(2)}deg) rotateX(${projection.rotateX.toFixed(2)}deg) scale(${projection.effectiveScale.toFixed(3)})`;

  return (
    <section
      aria-label={`نافذة ${win.title}`}
      data-window-id={win.id}
      data-app-id={win.appId}
      data-world-x={win.worldX.toFixed(1)}
      data-world-y={win.worldY.toFixed(1)}
      data-follow-head={String(win.followHead)}
      data-carried={String(isCarried)}
      onPointerDown={() => {
        if (interactive) onFocus(win.id);
      }}
      style={{
        left: '50%',
        top: '50%',
        width: `${win.width}px`,
        height: `${win.height}px`,
        zIndex: isCarried ? 900 : win.zIndex,
        opacity: projection.opacity,
        transform,
        pointerEvents: interactive ? 'auto' : 'none',
      }}
      className={`absolute flex flex-col will-change-transform ${
        isCarried ? 'cursor-grabbing' : ''
      }`}
    >
      {/* Main Frosted Glass Pane */}
      <div
        className={`${surfaceClass} relative flex h-full w-full flex-col overflow-hidden rounded-[26px] transition-[box-shadow,border-color] duration-150 ${
          isCarried
            ? 'border-white/60 shadow-[0_32px_90px_-10px_rgba(0,0,0,0.68)]'
            : isTop
              ? 'border-white/40'
              : 'border-white/25'
        }`}
      >
        {/* Subtle Title & Grab Bar */}
        <header
          onPointerDown={(e) => {
            if (!interactive) return;
            if ((e.target as HTMLElement).closest('button')) return;
            onCarryStart(win.id, e);
          }}
          className="flex h-11 shrink-0 cursor-grab items-center justify-between gap-2 border-b border-white/15 bg-slate-950/42 px-3.5 text-white active:cursor-grabbing"
        >
          <div className="flex min-w-0 items-center gap-2">
            <AppIcon appId={win.appId} className="h-4 w-4 shrink-0 text-white" />
            <h2 className="truncate text-sm font-semibold text-white">{win.title}</h2>
            {win.followHead && (
              <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-sky-200">
                تتبعك
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleFollow(win.id)}
              aria-label={win.followHead ? `تثبيت نافذة ${win.title} في المكان` : `أخذ نافذة ${win.title} معي`}
              title={win.followHead ? 'تثبيت في المكان' : 'أخذها معي عند تحريك الرأس'}
              className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                win.followHead
                  ? 'bg-sky-400 text-slate-950'
                  : 'bg-white/12 text-white/90 hover:bg-white/25'
              }`}
            >
              {win.followHead ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => onBringToCenter(win.id)}
              aria-label={`جلب نافذة ${win.title} أمامي`}
              title="جلب أمامي"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-white/12 text-white/90 transition-colors hover:bg-white/25"
            >
              <Crosshair className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onMinimize(win.id)}
              aria-label={`تصغير نافذة ${win.title}`}
              title="تصغير"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-white/12 text-white/90 transition-colors hover:bg-white/25"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* Window Content */}
        <div className="relative min-h-0 flex-1 overflow-hidden bg-slate-950/32 p-3">{children}</div>

        {/* Spatial Resize Handle (bottom-left in RTL) */}
        {interactive && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onResizeStart(win.id, e);
            }}
            aria-label={`تغيير حجم نافذة ${win.title}`}
            title="تغيير الحجم"
            className="absolute bottom-1.5 left-1.5 flex h-6 w-6 cursor-nesw-resize items-center justify-center rounded-full bg-black/35 text-white/75 opacity-75 transition-opacity hover:bg-black/60 hover:opacity-100"
          >
            <MoveDiagonal2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Iconic Apple Vision Pro Floating Window Bar & Close Button */}
      <div className="mt-3 flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => onClose(win.id)}
          aria-label={`إغلاق نافذة ${win.title}`}
          title="إغلاق"
          className="flex h-7 w-7 items-center justify-center rounded-full border border-white/30 bg-slate-900/50 text-white/95 backdrop-blur-xl transition-all hover:scale-110 hover:bg-white hover:text-slate-950"
        >
          <X className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          data-active={String(isCarried)}
          data-grab-handle={win.id}
          onPointerDown={(e) => {
            if (!interactive) return;
            e.stopPropagation();
            onCarryStart(win.id, e);
          }}
          onWheel={(e) => {
            if (!interactive || !onAdjustDepth) return;
            e.stopPropagation();
            onAdjustDepth(win.id, e.deltaY > 0 ? 35 : -35);
          }}
          aria-label={`سحب ونقل نافذة ${win.title} في المكان`}
          title="اقرص واسحب لنقل النافذة — مرّر العجلة لتقريبها أو إبعادها"
          className="vision-pill-bar h-2.5 w-32 cursor-grab rounded-full active:cursor-grabbing"
        />
      </div>
    </section>
  );
});
