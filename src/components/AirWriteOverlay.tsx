import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowBigUp,
  Check,
  Copy,
  CornerDownLeft,
  Delete,
  Eraser,
  Keyboard,
  PenTool,
  Save,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  AIR_INK_COLORS,
  applyAirKey,
  getKeyboardRows,
  setControlledInputValue,
  shouldAppendInkPoint,
  type AirKeyAction,
  type AirKeyboardLang,
  type AirWriteMode,
  type InkStroke,
} from '../utils/airWrite';
import { mapHandPointerToScreen } from '../utils/appLauncher';

export interface AirHandFrame {
  normX: number;
  normY: number;
  pinching: boolean;
}

interface AirWriteOverlayProps {
  open: boolean;
  mode: AirWriteMode;
  stereoEye?: 'left' | 'right';
  stereo: boolean;
  activeInputRef: MutableRefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  handFrameListenerRef?: MutableRefObject<((frame: AirHandFrame | null) => void) | null>;
  onChangeMode: (mode: AirWriteMode) => void;
  onSaveTextToNotes: (text: string) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

function drawSmoothStroke(ctx: CanvasRenderingContext2D, stroke: InkStroke) {
  const pts = stroke.points;
  if (pts.length === 0) return;

  ctx.save();
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = stroke.color;
  ctx.shadowBlur = 10;

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, stroke.width * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i].x + pts[i + 1].x) * 0.5;
    const midY = (pts[i].y + pts[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

export const AirWriteOverlay = memo(function AirWriteOverlay({
  open,
  mode,
  stereoEye,
  stereo,
  activeInputRef,
  handFrameListenerRef,
  onChangeMode,
  onSaveTextToNotes,
  onClose,
  onNotify,
}: AirWriteOverlayProps) {
  const [lang, setLang] = useState<AirKeyboardLang>('ar');
  const [shift, setShift] = useState(false);
  const [buffer, setBuffer] = useState('');
  const bufferRef = useRef('');
  const [copied, setCopied] = useState(false);

  // Air Draw state (strokes stored in ref for 60 FPS zero-re-render canvas drawing)
  const [inkColor, setInkColor] = useState<string>(AIR_INK_COLORS[0].value);
  const [inkWidth, setInkWidth] = useState(5);
  const [strokeCount, setStrokeCount] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<InkStroke[]>([]);
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const strokeIdRef = useRef(1);
  const inkColorRef = useRef(inkColor);
  inkColorRef.current = inkColor;
  const inkWidthRef = useRef(inkWidth);
  inkWidthRef.current = inkWidth;
  const isDrawingPointerRef = useRef(false);
  const handDrawingRef = useRef(false);
  const dirtyRef = useRef(false);

  const isStereo = Boolean(stereoEye);
  const isSecondaryMirror = stereoEye === 'right';

  // Sync draft buffer with currently focused input when opening
  useEffect(() => {
    if (!open || isSecondaryMirror) return;
    const target = activeInputRef.current;
    if (target && document.body.contains(target)) {
      bufferRef.current = target.value;
      setBuffer(target.value);
    }
  }, [open, activeInputRef, isSecondaryMirror]);

  const applyAction = useCallback(
    (action: AirKeyAction) => {
      const target = activeInputRef.current;
      const hasLiveTarget = Boolean(target && document.body.contains(target));
      const baseText = hasLiveTarget && target ? target.value : bufferRef.current;
      const nextText = applyAirKey(baseText, action);

      bufferRef.current = nextText;
      setBuffer(nextText);
      if (hasLiveTarget && target) {
        setControlledInputValue(target, nextText);
      }
      if (action.type === 'char' && shift) {
        setShift(false);
      }
    },
    [activeInputRef, shift],
  );

  const handleSubmit = useCallback(() => {
    const target = activeInputRef.current;
    if (target && document.body.contains(target)) {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      target.form?.requestSubmit?.();
      onNotify('تم إرسال النص إلى الحقل النشط');
      onClose();
      return;
    }
    if (bufferRef.current.trim()) {
      onSaveTextToNotes(bufferRef.current.trim());
      bufferRef.current = '';
      setBuffer('');
      onNotify('تم حفظ الكتابة الهوائية في الملاحظات');
      onClose();
    } else {
      onClose();
    }
  }, [activeInputRef, onSaveTextToNotes, onNotify, onClose]);

  const handleCopy = useCallback(async () => {
    if (!bufferRef.current.trim()) return;
    try {
      await navigator.clipboard.writeText(bufferRef.current);
      setCopied(true);
      onNotify('تم نسخ النص');
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      onNotify('تعذّر النسخ التلقائي');
    }
  }, [onNotify]);

  // 60 FPS GPU-smooth canvas redraw loop (only repaints when dirty)
  useEffect(() => {
    if (!open || mode !== 'draw') return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      dirtyRef.current = true;
    };

    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    const render = () => {
      if (dirtyRef.current) {
        dirtyRef.current = false;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const rect = canvas.getBoundingClientRect();
          ctx.clearRect(0, 0, rect.width, rect.height);
          for (const s of strokesRef.current) {
            drawSmoothStroke(ctx, s);
          }
          if (activeStrokeRef.current) {
            drawSmoothStroke(ctx, activeStrokeRef.current);
          }
        }
      }
      rafId = window.requestAnimationFrame(render);
    };
    rafId = window.requestAnimationFrame(render);

    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [open, mode]);

  const startStroke = useCallback((x: number, y: number) => {
    activeStrokeRef.current = {
      id: strokeIdRef.current++,
      color: inkColorRef.current,
      width: inkWidthRef.current,
      points: [{ x, y }],
    };
    dirtyRef.current = true;
  }, []);

  const extendStroke = useCallback((x: number, y: number) => {
    const s = activeStrokeRef.current;
    if (!s) return;
    if (shouldAppendInkPoint(s.points, { x, y }, 2.5)) {
      s.points.push({ x, y });
      dirtyRef.current = true;
    }
  }, []);

  const endStroke = useCallback(() => {
    const s = activeStrokeRef.current;
    if (!s) return;
    if (s.points.length > 0) {
      strokesRef.current.push(s);
      setStrokeCount(strokesRef.current.length);
    }
    activeStrokeRef.current = null;
    dirtyRef.current = true;
  }, []);

  // Connect live 60 FPS hand-tracking pinch stream to Air Draw canvas with zero React re-renders
  useEffect(() => {
    if (!open || mode !== 'draw' || isSecondaryMirror || !handFrameListenerRef) return;
    const listener = (frame: AirHandFrame | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (!frame || !frame.pinching) {
        if (handDrawingRef.current) {
          handDrawingRef.current = false;
          endStroke();
        }
        return;
      }
      const screen = mapHandPointerToScreen(
        frame.normX,
        frame.normY,
        window.innerWidth,
        window.innerHeight,
        stereo,
      );
      const rect = canvas.getBoundingClientRect();
      const x = screen.x - rect.left;
      const y = screen.y - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;

      if (!handDrawingRef.current) {
        handDrawingRef.current = true;
        startStroke(x, y);
      } else {
        extendStroke(x, y);
      }
    };
    handFrameListenerRef.current = listener;
    return () => {
      if (handFrameListenerRef.current === listener) {
        handFrameListenerRef.current = null;
      }
    };
  }, [open, mode, isSecondaryMirror, handFrameListenerRef, stereo, startStroke, extendStroke, endStroke]);

  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (isSecondaryMirror) return;
    const rect = e.currentTarget.getBoundingClientRect();
    isDrawingPointerRef.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    startStroke(e.clientX - rect.left, e.clientY - rect.top);
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingPointerRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    extendStroke(e.clientX - rect.left, e.clientY - rect.top);
  };

  const handleCanvasPointerUp = () => {
    if (!isDrawingPointerRef.current) return;
    isDrawingPointerRef.current = false;
    endStroke();
  };

  const handleUndo = () => {
    strokesRef.current.pop();
    setStrokeCount(strokesRef.current.length);
    dirtyRef.current = true;
  };

  const handleClearCanvas = () => {
    strokesRef.current = [];
    activeStrokeRef.current = null;
    setStrokeCount(0);
    dirtyRef.current = true;
  };

  const handleSaveDrawingToNotes = () => {
    const count = strokesRef.current.length;
    if (count === 0) {
      onNotify('ارسم في الهواء أولاً ثم احفظ');
      return;
    }
    const stamp = new Date().toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' });
    onSaveTextToNotes(`رسم وكتابة في الهواء (${count} ضربة ضوئية) — ${stamp}`);
    try {
      const url = canvasRef.current?.toDataURL('image/png');
      if (url) {
        const a = document.createElement('a');
        a.href = url;
        a.download = `vrpass-air-write-${Date.now()}.png`;
        a.click();
      }
    } catch {
      // Ignore download restriction inside sandboxed iframe
    }
    onNotify('تم حفظ رسمتك الهوائية');
  };

  if (!open) return null;

  const rows = getKeyboardRows(lang, shift);
  const hasLiveTarget = Boolean(
    activeInputRef.current && document.body.contains(activeInputRef.current),
  );

  return (
    <div
      role={isSecondaryMirror ? undefined : 'dialog'}
      aria-modal={isSecondaryMirror ? undefined : 'false'}
      aria-hidden={isSecondaryMirror ? true : undefined}
      aria-label={isSecondaryMirror ? undefined : 'الكتابة في الهواء'}
      data-testid={stereoEye ? `air-write-${stereoEye}` : 'air-write'}
      className={`${isStereo ? 'absolute inset-0' : 'fixed inset-0'} ${
        isSecondaryMirror ? 'pointer-events-none' : 'pointer-events-none'
      } z-[985] flex flex-col items-center justify-end p-2 pb-16 sm:p-4 sm:pb-20`}
    >
      {/* Full-field 60 FPS Air Draw Canvas */}
      {mode === 'draw' && (
        <canvas
          ref={canvasRef}
          data-testid="air-draw-canvas"
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          className={`absolute inset-0 h-full w-full touch-none ${
            isSecondaryMirror ? 'pointer-events-none' : 'pointer-events-auto cursor-crosshair'
          }`}
        />
      )}

      {/* Floating Glass Control Bar & Keyboard Panel */}
      <div
        className={`vision-glass animate-window-in relative flex w-full flex-col gap-2 rounded-[28px] text-white ${
          isSecondaryMirror ? 'pointer-events-none' : 'pointer-events-auto'
        } ${
          isStereo
            ? mode === 'draw'
              ? 'max-w-sm px-2.5 py-2'
              : 'max-w-full px-2 py-2'
            : mode === 'draw'
              ? 'max-w-xl px-4 py-2.5'
              : 'max-w-3xl px-3.5 py-3'
        }`}
      >
        {/* Mode Switch Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-full bg-black/35 p-0.5">
            <button
              type="button"
              onClick={() => onChangeMode('keyboard')}
              aria-pressed={mode === 'keyboard'}
              className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                mode === 'keyboard' ? 'bg-white text-slate-950' : 'text-white/80 hover:text-white'
              }`}
            >
              <Keyboard className="h-3.5 w-3.5" />
              <span>لوحة المفاتيح</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('draw')}
              aria-pressed={mode === 'draw'}
              className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                mode === 'draw' ? 'bg-white text-slate-950' : 'text-white/80 hover:text-white'
              }`}
            >
              <PenTool className="h-3.5 w-3.5" />
              <span>رسم في الهواء</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            {mode === 'keyboard' && (
              <>
                <button
                  type="button"
                  onClick={handleCopy}
                  aria-label="نسخ النص"
                  title="نسخ النص"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/25"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!bufferRef.current.trim()) return;
                    onSaveTextToNotes(bufferRef.current.trim());
                    bufferRef.current = '';
                    setBuffer('');
                    onNotify('تم حفظ النص في الملاحظات');
                  }}
                  aria-label="حفظ في الملاحظات"
                  title="حفظ في الملاحظات"
                  className="flex h-7 items-center gap-1 rounded-full bg-sky-500/75 px-2.5 text-[11px] font-semibold text-white hover:bg-sky-400"
                >
                  <Save className="h-3 w-3" />
                  <span className={isStereo ? 'hidden' : 'hidden sm:inline'}>للملاحظات</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق الكتابة في الهواء"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/30"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* AIR KEYBOARD */}
        {mode === 'keyboard' && (
          <>
            {/* Live Floating Preview Input */}
            <div className="flex items-center gap-2 rounded-2xl border border-white/15 bg-black/40 px-3 py-1.5">
              <span
                dir="auto"
                data-testid="air-keyboard-preview"
                className={`min-h-[22px] flex-1 truncate font-medium ${
                  isStereo ? 'text-xs' : 'text-sm'
                } ${buffer ? 'text-white' : 'text-white/50'}`}
              >
                {buffer ||
                  (hasLiveTarget
                    ? 'اكتب بالقرص السريع لإدخال النص في الحقل النشط...'
                    : 'اقرص الحروف للكتابة في الهواء أو افتح أي حقل بحث...')}
              </span>
              {buffer && (
                <button
                  type="button"
                  onClick={() => applyAction({ type: 'clear' })}
                  aria-label="مسح النص"
                  className="rounded-full bg-white/12 p-1 text-white/80 hover:bg-white/25"
                >
                  <Eraser className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Key Rows (generous quick-pinch hit targets) */}
            <div className="flex flex-col gap-1" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
              {rows.map((row, rowIdx) => (
                <div key={rowIdx} className="flex items-center justify-center gap-1">
                  {lang === 'en' && rowIdx === 2 && (
                    <button
                      type="button"
                      onClick={() => setShift((v) => !v)}
                      aria-label="أحرف كبيرة"
                      aria-pressed={shift}
                      className={`flex shrink-0 items-center justify-center rounded-xl border border-white/15 font-semibold transition-transform active:scale-95 ${
                        shift ? 'bg-white text-slate-950' : 'bg-white/15 text-white hover:bg-white/25'
                      } ${isStereo ? 'h-8 px-2 text-xs' : 'h-10 px-3 text-sm sm:h-11'}`}
                    >
                      <ArrowBigUp className="h-4 w-4" />
                    </button>
                  )}
                  {row.map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => applyAction({ type: 'char', value: key })}
                      aria-label={key}
                      className={`flex min-w-0 flex-1 items-center justify-center rounded-xl border border-white/18 bg-white/14 font-semibold text-white transition-all hover:bg-white/28 active:scale-92 active:bg-white active:text-slate-950 ${
                        isStereo ? 'h-8 text-xs' : 'h-10 text-sm sm:h-11 sm:text-base'
                      }`}
                    >
                      {key}
                    </button>
                  ))}
                  {rowIdx === 2 && (
                    <button
                      type="button"
                      onClick={() => applyAction({ type: 'backspace' })}
                      aria-label="حذف حرف"
                      className={`flex shrink-0 items-center justify-center rounded-xl border border-white/18 bg-rose-500/30 text-white hover:bg-rose-500/50 active:scale-95 ${
                        isStereo ? 'h-8 px-2' : 'h-10 px-3 sm:h-11'
                      }`}
                    >
                      <Delete className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}

              {/* Bottom Control Row: Lang Switch, Space, Enter */}
              <div className="flex items-center justify-center gap-1 pt-0.5" dir="rtl">
                <button
                  type="button"
                  onClick={() => setLang((prev) => (prev === 'ar' ? 'en' : prev === 'en' ? 'num' : 'ar'))}
                  aria-label="تغيير لغة لوحة المفاتيح"
                  className={`flex shrink-0 items-center justify-center rounded-xl border border-white/18 bg-white/18 font-semibold text-white hover:bg-white/30 ${
                    isStereo ? 'h-8 px-2 text-[10px]' : 'h-10 px-3 text-xs sm:h-11'
                  }`}
                >
                  {lang === 'ar' ? 'EN' : lang === 'en' ? '123' : 'ع'}
                </button>
                <button
                  type="button"
                  onClick={() => applyAction({ type: 'space' })}
                  aria-label="مسافة"
                  className={`flex flex-1 items-center justify-center rounded-xl border border-white/18 bg-white/18 font-semibold text-white hover:bg-white/30 active:scale-95 ${
                    isStereo ? 'h-8 text-[11px]' : 'h-10 text-xs sm:h-11 sm:text-sm'
                  }`}
                >
                  مسافة
                </button>
                <button
                  type="button"
                  onClick={handleSubmit}
                  aria-label="إدخال أو إرسال"
                  className={`flex shrink-0 items-center justify-center gap-1 rounded-xl bg-sky-500 font-semibold text-white hover:bg-sky-400 active:scale-95 ${
                    isStereo ? 'h-8 px-2.5 text-[11px]' : 'h-10 px-4 text-xs sm:h-11 sm:text-sm'
                  }`}
                >
                  <CornerDownLeft className="h-3.5 w-3.5" />
                  <span>{hasLiveTarget ? 'إدخال' : 'حفظ'}</span>
                </button>
              </div>
            </div>
          </>
        )}

        {/* AIR DRAW TOOLBAR */}
        {mode === 'draw' && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {AIR_INK_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setInkColor(c.value)}
                  aria-label={`لون ${c.label}`}
                  aria-pressed={inkColor === c.value}
                  className={`h-6 w-6 rounded-full border-2 transition-transform ${
                    inkColor === c.value ? 'scale-115 border-white ring-2 ring-white/40' : 'border-white/30'
                  }`}
                  style={{ backgroundColor: c.value }}
                />
              ))}
              <div className="mx-1 h-4 w-px bg-white/20" aria-hidden="true" />
              {[3, 6, 10].map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setInkWidth(size)}
                  aria-label={`سماكة القلم ${size}`}
                  aria-pressed={inkWidth === size}
                  className={`flex h-6 w-6 items-center justify-center rounded-full ${
                    inkWidth === size ? 'bg-white/30' : 'bg-white/10 hover:bg-white/20'
                  }`}
                >
                  <span
                    className="rounded-full bg-white"
                    style={{ width: size + 2, height: size + 2 }}
                  />
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleUndo}
                disabled={strokeCount === 0}
                aria-label="تراجع عن آخر خط"
                className="flex h-7 items-center gap-1 rounded-full bg-white/12 px-2.5 text-[11px] font-medium hover:bg-white/25 disabled:opacity-40"
              >
                <Undo2 className="h-3.5 w-3.5" />
                {!isStereo && <span>تراجع</span>}
              </button>
              <button
                type="button"
                onClick={handleClearCanvas}
                disabled={strokeCount === 0}
                aria-label="مسح الرسم"
                className="flex h-7 items-center gap-1 rounded-full bg-rose-500/30 px-2.5 text-[11px] font-medium hover:bg-rose-500/50 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {!isStereo && <span>مسح</span>}
              </button>
              <button
                type="button"
                onClick={handleSaveDrawingToNotes}
                aria-label="حفظ الرسم الهوائي"
                className="flex h-7 items-center gap-1 rounded-full bg-emerald-500/80 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-400"
              >
                <Save className="h-3.5 w-3.5" />
                <span>حفظ</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
