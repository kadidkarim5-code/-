import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, ExternalLink, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  variant?: 'default' | 'header';
}

export function PWAInstallButton({ compact = false, variant = 'default' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showHub, setShowHub] = useState(false);
  const [copied, setCopied] = useState(false);
  const [installing, setInstalling] = useState(false);

  const appOrigin = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return window.location.origin;
  }, []);

  const bundleUrl = `/api/export/apk-bundle?origin=${encodeURIComponent(appOrigin)}`;

  // Hide the floating header button once the user already installed the app
  if (variant === 'header' && isInstalled) return null;

  const handleCopyOrigin = async () => {
    if (!appOrigin) return;
    try {
      await navigator.clipboard.writeText(appOrigin);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard may be blocked in restricted preview frames
    }
  };

  const handleTriggerInstall = async () => {
    if (!isInstallable) return;
    setInstalling(true);
    try {
      await install();
    } finally {
      setInstalling(false);
    }
  };

  const handlePrimaryClick = async () => {
    if (isInstallable) {
      await handleTriggerInstall();
      return;
    }
    setShowHub(true);
  };

  const buttonClass =
    variant === 'header'
      ? 'flex items-center gap-1.5 rounded-full bg-emerald-500/90 px-3 py-1.5 text-xs font-semibold text-slate-950 shadow-lg transition-colors hover:bg-emerald-400'
      : `flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 font-bold text-slate-950 transition-colors hover:bg-emerald-400 ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'w-full px-3 py-2 text-xs'
        }`;

  return (
    <>
      <button
        type="button"
        onClick={handlePrimaryClick}
        aria-label={isInstalled ? 'تحميل حزمة APK' : 'تثبيت التطبيق على الهاتف'}
        title="تثبيت VRPass كتطبيق على هاتفك أو جهازك"
        className={buttonClass}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span className={variant === 'header' ? 'hidden sm:inline' : ''}>
          {installing
            ? 'جارٍ التثبيت...'
            : isInstalled
              ? 'تحميل APK'
              : variant === 'header'
                ? 'تثبيت على الهاتف'
                : 'تثبيت التطبيق على الهاتف / APK'}
        </span>
      </button>

      {showHub &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="تثبيت التطبيق على الهاتف"
            className="fixed inset-0 z-[998] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) setShowHub(false);
            }}
          >
            <div className="vision-glass flex w-full max-w-md flex-col gap-3 rounded-3xl p-5 text-white">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/25 text-emerald-300">
                    <Smartphone className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold leading-tight">تثبيت VRPass على هاتفك</h3>
                    <p className="text-[11px] text-white/70">يُفتح بأيقونته المستقلة وملء الشاشة</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowHub(false)}
                  aria-label="إغلاق"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* #1 Primary: Native 1-tap install when available */}
              {isInstallable && !isInstalled && (
                <button
                  type="button"
                  onClick={handleTriggerInstall}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-3 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span>تثبيت التطبيق الآن بنقرة واحدة</span>
                </button>
              )}

              {/* Step 1: Escape preview iframe into full browser if needed */}
              {isInIframe && (
                <a
                  href={appOrigin}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400"
                >
                  <ExternalLink className="h-4 w-4 shrink-0" />
                  <span>فتح التطبيق خارج المعاينة لتثبيته على الهاتف</span>
                </a>
              )}

              {/* Direct Phone Installation Instructions (Android & iPhone) */}
              <div className="flex flex-col gap-2 rounded-2xl border border-white/15 bg-black/35 p-3.5 text-xs">
                {isIOS ? (
                  <>
                    <p className="flex items-center gap-1.5 font-bold text-sky-300">
                      <Share className="h-4 w-4 shrink-0" />
                      على آيفون وآيباد (Safari):
                    </p>
                    <ol className="flex flex-col gap-1 pr-4 text-[11px] leading-relaxed text-white/90 list-decimal">
                      <li>افتح رابط التطبيق في متصفح Safari.</li>
                      <li>اضغط زر «مشاركة» أسفل الشاشة.</li>
                      <li>اختر «إضافة إلى الشاشة الرئيسية» ثم «إضافة».</li>
                    </ol>
                  </>
                ) : (
                  <>
                    <p className="flex items-center gap-1.5 font-bold text-emerald-300">
                      <Smartphone className="h-4 w-4 shrink-0" />
                      على أندرويد (Chrome):
                    </p>
                    <ol className="flex flex-col gap-1 pr-4 text-[11px] leading-relaxed text-white/90 list-decimal">
                      <li>افتح رابط التطبيق في متصفح Chrome على هاتفك.</li>
                      <li>اضغط القائمة (⋮) أعلى المتصفح.</li>
                      <li>اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية» وسيُثبّت فوراً كتطبيق مستقل.</li>
                    </ol>
                  </>
                )}

                <div className="mt-1 flex items-center gap-1.5">
                  <code
                    dir="ltr"
                    className="min-w-0 flex-1 truncate rounded-xl bg-black/50 px-2.5 py-1.5 text-[11px] text-sky-200"
                  >
                    {appOrigin}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyOrigin}
                    aria-label="نسخ رابط التطبيق"
                    className="flex shrink-0 items-center gap-1 rounded-xl bg-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/25"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
                  </button>
                </div>
              </div>

              {/* Secondary: Google Play Store (AAB / APK) Packaging Options */}
              <div className="flex flex-col gap-2 border-t border-white/15 pt-2.5">
                <p className="text-[11px] font-semibold text-white/80">
                  للنشر في متجر Google Play (<span dir="ltr">.AAB / .APK</span>):
                </p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  <a
                    href={bundleUrl}
                    download="vrpass-android-apk-kit.zip"
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-white/12 px-3 py-2 text-[11px] font-semibold text-white transition-colors hover:bg-white/20"
                  >
                    <Download className="h-3.5 w-3.5 shrink-0" />
                    <span>حزمة Play Store (.ZIP)</span>
                  </a>
                  <a
                    href="https://www.pwabuilder.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-sky-500/80 px-3 py-2 text-[11px] font-semibold text-white transition-colors hover:bg-sky-400"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span>تصدير AAB/APK (PWABuilder)</span>
                  </a>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowHub(false)}
                className="rounded-full bg-white/15 py-2 text-xs font-semibold text-white hover:bg-white/25"
              >
                إغلاق
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
