import {
  Calculator,
  Clock,
  Compass,
  Crosshair,
  FileText,
  Globe,
  Headphones,
  Image as ImageIcon,
  LayoutGrid,
  Settings,
  Tv,
} from 'lucide-react';
import type { AppId } from '../types/spatial';

interface AppIconProps {
  appId: AppId;
  className?: string;
}

export function AppIcon({ appId, className = 'h-6 w-6' }: AppIconProps) {
  switch (appId) {
    case 'direct':
      return <LayoutGrid className={className} />;
    case 'browser':
      return <Globe className={className} />;
    case 'notes':
      return <FileText className={className} />;
    case 'media':
      return <Tv className={className} />;
    case 'music':
      return <Headphones className={className} />;
    case 'photos':
      return <ImageIcon className={className} />;
    case 'maps':
      return <Compass className={className} />;
    case 'shooter':
      return <Crosshair className={className} />;
    case 'calculator':
      return <Calculator className={className} />;
    case 'clock':
      return <Clock className={className} />;
    case 'settings':
      return <Settings className={className} />;
  }
}
