import { useState } from 'react';
import { ExternalLink, MapPin } from 'lucide-react';

interface MapsAppProps {
  stereo: boolean;
  isSecondaryEye?: boolean;
}

const CITIES = [
  { name: 'الرياض', lat: 24.7136, lon: 46.6753 },
  { name: 'دبي', lat: 25.2048, lon: 55.2708 },
  { name: 'مكة المكرمة', lat: 21.3891, lon: 39.8579 },
  { name: 'القاهرة', lat: 30.0444, lon: 31.2357 },
  { name: 'الجزائر', lat: 36.7538, lon: 3.0588 },
  { name: 'باريس', lat: 48.8566, lon: 2.3522 },
];

export function MapsApp({ stereo, isSecondaryEye = false }: MapsAppProps) {
  const [city, setCity] = useState(CITIES[0]);
  const delta = 0.08;
  const bbox = `${city.lon - delta},${city.lat - delta},${city.lon + delta},${city.lat + delta}`;
  const embedUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${city.lat},${city.lon}`;
  const gmapsUrl = `https://www.google.com/maps/@${city.lat},${city.lon},12z`;

  return (
    <div className="flex h-full flex-col gap-2 text-white">
      <div className="flex items-center gap-1.5 overflow-x-auto spatial-scroll">
        {CITIES.map((c) => (
          <button
            key={c.name}
            type="button"
            onClick={() => setCity(c)}
            className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
              city.name === c.name
                ? 'bg-emerald-400 text-slate-950'
                : 'bg-black/30 text-white/85 hover:bg-black/45'
            }`}
          >
            <MapPin className="h-3.5 w-3.5" />
            {c.name}
          </button>
        ))}
        <a
          href={gmapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mr-auto flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-white/15 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/25"
        >
          <ExternalLink className="h-3 w-3" />
          خرائط جوجل
        </a>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-white/15 bg-slate-900">
        <iframe
          key={`${city.name}-${stereo ? 's' : 'm'}-${isSecondaryEye ? 'r' : 'l'}`}
          title={`خريطة ${city.name}`}
          src={embedUrl}
          className={`h-full w-full border-0 ${isSecondaryEye ? 'pointer-events-none' : ''}`}
        />
      </div>
    </div>
  );
}
