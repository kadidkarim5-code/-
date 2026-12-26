import { useState } from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { ENVIRONMENTS } from '../../data/apps';
import type { EnvironmentId } from '../../types/spatial';

const PHOTO_ITEMS = ENVIRONMENTS.filter((e) => Boolean(e.image)) as Array<{
  id: EnvironmentId;
  name: string;
  description: string;
  image: string;
}>;

interface PhotosAppProps {
  onApplyEnvironment: (env: EnvironmentId) => void;
}

export function PhotosApp({ onApplyEnvironment }: PhotosAppProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [zoom, setZoom] = useState(1);

  const active = PHOTO_ITEMS[selectedIdx] ?? PHOTO_ITEMS[0];

  return (
    <div className="flex h-full flex-col gap-2.5 text-white">
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-white/15 bg-slate-950/60">
        <img
          src={active.image}
          alt={active.name}
          referrerPolicy="no-referrer"
          style={{ transform: `scale(${zoom})` }}
          className="h-full w-full object-cover transition-transform duration-200 ease-out"
        />
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/80 via-black/35 to-transparent p-3">
          <div>
            <p className="text-sm font-semibold">{active.name}</p>
            <p className="text-[11px] text-white/75">{active.description}</p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.2).toFixed(1))))}
              aria-label="تصغير الصورة"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/55 text-white hover:bg-black/75"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.2).toFixed(1))))}
              aria-label="تكبير الصورة"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/55 text-white hover:bg-black/75"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onApplyEnvironment(active.id)}
              className="flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-white/90 px-2.5 text-[11px] font-semibold text-slate-900 hover:bg-white"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              تعيين كبيئة
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {PHOTO_ITEMS.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setSelectedIdx(idx);
              setZoom(1);
            }}
            className={`group relative overflow-hidden rounded-xl border text-right transition-all ${
              idx === selectedIdx
                ? 'border-white ring-2 ring-white/50'
                : 'border-white/15 opacity-80 hover:opacity-100'
            }`}
          >
            <img
              src={item.image}
              alt={item.name}
              referrerPolicy="no-referrer"
              className="h-16 w-full object-cover"
            />
            <span className="absolute inset-x-0 bottom-0 bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white truncate">
              {item.name}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
