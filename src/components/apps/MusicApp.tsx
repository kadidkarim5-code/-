import { Pause, Play, Volume2 } from 'lucide-react';
import type { SoundscapeId } from '../../utils/audioSynth';

const TRACKS: Array<{ id: SoundscapeId; title: string; subtitle: string; gradient: string }> = [
  { id: 'rain', title: 'مطر هادئ', subtitle: 'صوت طبيعي ناعم للتركيز', gradient: 'from-sky-400/70 to-indigo-600/70' },
  { id: 'ocean', title: 'أمواج البحر', subtitle: 'ترددات موجية عميقة ومتناغمة', gradient: 'from-cyan-400/70 to-teal-600/70' },
  { id: 'breeze', title: 'رياح الجبال', subtitle: 'نسيم بارد وممتد في المكان', gradient: 'from-violet-400/70 to-purple-600/70' },
  { id: 'focus', title: 'نغمة تركيز 3D', subtitle: 'توافق هارموني مريح للعمل', gradient: 'from-amber-400/70 to-orange-600/70' },
];

interface MusicAppProps {
  activeTrack: SoundscapeId | null;
  volume: number;
  spatialPan: number;
  spatialAudioEnabled: boolean;
  onToggleTrack: (id: SoundscapeId) => void;
  onVolumeChange: (v: number) => void;
}

export function MusicApp({
  activeTrack,
  volume,
  spatialPan,
  spatialAudioEnabled,
  onToggleTrack,
  onVolumeChange,
}: MusicAppProps) {
  const panPercent = ((spatialPan + 1) / 2) * 100;

  return (
    <div className="flex h-full flex-col gap-3 text-white">
      <div className="grid flex-1 grid-cols-2 gap-2">
        {TRACKS.map((track) => {
          const isPlaying = activeTrack === track.id;
          return (
            <button
              key={track.id}
              type="button"
              onClick={() => onToggleTrack(track.id)}
              className={`flex flex-col justify-between rounded-2xl border p-3 text-right transition-all ${
                isPlaying
                  ? `bg-gradient-to-br ${track.gradient} border-white/60 shadow-lg`
                  : 'border-white/15 bg-black/30 hover:bg-black/45'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20">
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </span>
                <span className="text-[11px] font-medium text-white/85">
                  {isPlaying ? 'يعمل الآن' : 'تشغيل'}
                </span>
              </div>
              <div className="mt-3">
                <p className="text-sm font-semibold">{track.title}</p>
                <p className="text-[11px] text-white/75">{track.subtitle}</p>
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-2.5 rounded-2xl border border-white/15 bg-black/30 p-3">
        <div className="flex items-center gap-2.5">
          <Volume2 className="h-4 w-4 shrink-0 text-white/80" />
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            aria-label="مستوى الصوت"
            value={volume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            className="h-1.5 flex-1 cursor-pointer accent-pink-400"
          />
          <span className="w-9 text-left font-mono text-xs tabular-nums text-white/85">
            {Math.round(volume * 100)}%
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px] text-white/70">
            <span>يمين</span>
            <span>
              {spatialAudioEnabled ? 'توزيع الصوت المكاني يتبع موقع النافذة' : 'صوت متوازن ثابت'}
            </span>
            <span>يسار</span>
          </div>
          <div className="relative h-2 rounded-full bg-white/15">
            <div className="absolute inset-y-0 left-1/2 w-px bg-white/40" />
            <div
              className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow"
              style={{ left: `${spatialAudioEnabled ? panPercent : 50}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
