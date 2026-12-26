import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { playTimerChime } from '../../utils/audioSynth';

type ClockTab = 'clock' | 'stopwatch' | 'timer';

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ClockApp() {
  const [tab, setTab] = useState<ClockTab>('clock');
  const [now, setNow] = useState(() => new Date());

  const [swSeconds, setSwSeconds] = useState(0);
  const [swRunning, setSwRunning] = useState(false);

  const [timerLeft, setTimerLeft] = useState(300);
  const [timerRunning, setTimerRunning] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!swRunning) return;
    const id = window.setInterval(() => setSwSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [swRunning]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerLeft((left) => {
        if (left <= 1) {
          setTimerRunning(false);
          playTimerChime();
          return 0;
        }
        return left - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const timeStr = now.toLocaleTimeString('ar-SA', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const dateStr = now.toLocaleDateString('ar-SA', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <div className="flex h-full flex-col gap-3 text-white">
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/30 p-1">
        {(
          [
            { id: 'clock', label: 'الساعة' },
            { id: 'stopwatch', label: 'الإيقاف' },
            { id: 'timer', label: 'المؤقت' },
          ] as Array<{ id: ClockTab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`whitespace-nowrap rounded-lg py-1.5 text-xs font-semibold transition-colors ${
              tab === item.id ? 'bg-white text-slate-900' : 'text-white/80 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-4 rounded-2xl bg-black/25 p-4 text-center">
        {tab === 'clock' && (
          <>
            <p className="font-mono text-3xl font-semibold tabular-nums" dir="ltr">
              {timeStr}
            </p>
            <p className="text-sm text-white/80">{dateStr}</p>
          </>
        )}

        {tab === 'stopwatch' && (
          <>
            <p className="font-mono text-4xl font-semibold tabular-nums" dir="ltr">
              {formatDuration(swSeconds)}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSwRunning((v) => !v)}
                className="flex h-10 items-center gap-1.5 rounded-xl bg-orange-500 px-4 text-xs font-semibold text-white hover:bg-orange-400"
              >
                {swRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {swRunning ? 'إيقاف' : 'ابدأ'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSwRunning(false);
                  setSwSeconds(0);
                }}
                aria-label="إعادة تعيين ساعة الإيقاف"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </>
        )}

        {tab === 'timer' && (
          <>
            <p className="font-mono text-4xl font-semibold tabular-nums" dir="ltr">
              {formatDuration(timerLeft)}
            </p>
            <div className="flex items-center gap-1.5">
              {[
                { label: '1 د', sec: 60 },
                { label: '5 د', sec: 300 },
                { label: '15 د', sec: 900 },
              ].map((preset) => (
                <button
                  key={preset.sec}
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setTimerLeft(preset.sec);
                  }}
                  className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-medium hover:bg-white/25"
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTimerRunning((v) => !v)}
                disabled={timerLeft === 0}
                className="flex h-10 items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {timerRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {timerRunning ? 'إيقاف' : 'تشغيل المؤقت'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTimerRunning(false);
                  setTimerLeft(300);
                }}
                aria-label="إعادة ضبط المؤقت"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
