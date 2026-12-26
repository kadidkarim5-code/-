import type { AppId, EnvironmentId } from '../types/spatial';

export interface SpatialAppMeta {
  id: AppId;
  title: string;
  subtitle: string;
  gradient: string;
  defaultWidth: number;
  defaultHeight: number;
  defaultWorldX: number;
  defaultWorldY: number;
  defaultWorldZ: number;
  category: 'productivity' | 'media' | 'utility' | 'system';
}

export const SPATIAL_APPS: SpatialAppMeta[] = [
  {
    id: 'direct',
    title: 'الوصول المباشر',
    subtitle: 'اختصارات وتطبيقاتك',
    gradient: 'from-sky-400 via-blue-500 to-indigo-600',
    defaultWidth: 480,
    defaultHeight: 400,
    defaultWorldX: 16,
    defaultWorldY: 3,
    defaultWorldZ: 10,
    category: 'system',
  },
  {
    id: 'shooter',
    title: 'المهمة الصفر',
    subtitle: 'قتال 3D · ريلود باليد',
    gradient: 'from-zinc-700 via-red-600 to-amber-600',
    defaultWidth: 920,
    defaultHeight: 580,
    defaultWorldX: 0,
    defaultWorldY: 3,
    defaultWorldZ: 30,
    category: 'media',
  },
  {
    id: 'browser',
    title: 'متصفح كروم المكاني',
    subtitle: 'بحث حي · تبويبات · متخفي · سجل',
    gradient: 'from-cyan-400 via-sky-500 to-blue-600',
    defaultWidth: 840,
    defaultHeight: 560,
    defaultWorldX: 0,
    defaultWorldY: 3,
    defaultWorldZ: -35,
    category: 'productivity',
  },
  {
    id: 'notes',
    title: 'الملاحظات',
    subtitle: 'ملاحظات + لوحة مفاتيح',
    gradient: 'from-amber-300 via-amber-400 to-orange-500',
    defaultWidth: 490,
    defaultHeight: 420,
    defaultWorldX: -16,
    defaultWorldY: 2,
    defaultWorldZ: -20,
    category: 'productivity',
  },
  {
    id: 'media',
    title: 'يوتيوب الكامل',
    subtitle: 'بحث · قوائم · مفضلة · سينما',
    gradient: 'from-rose-400 via-red-500 to-red-700',
    defaultWidth: 820,
    defaultHeight: 560,
    defaultWorldX: 0,
    defaultWorldY: 4,
    defaultWorldZ: 20,
    category: 'media',
  },
  {
    id: 'music',
    title: 'الصوت المكاني',
    subtitle: 'مشاهد صوتية 3D',
    gradient: 'from-pink-400 via-rose-500 to-fuchsia-600',
    defaultWidth: 400,
    defaultHeight: 370,
    defaultWorldX: 28,
    defaultWorldY: -3,
    defaultWorldZ: -25,
    category: 'media',
  },
  {
    id: 'photos',
    title: 'الصور البانورامية',
    subtitle: 'معرض المشاهد المكانية',
    gradient: 'from-violet-400 via-indigo-500 to-blue-600',
    defaultWidth: 560,
    defaultHeight: 410,
    defaultWorldX: -26,
    defaultWorldY: 4,
    defaultWorldZ: 20,
    category: 'media',
  },
  {
    id: 'maps',
    title: 'الخرائط',
    subtitle: 'استكشاف المدن الحية',
    gradient: 'from-emerald-400 via-teal-500 to-cyan-600',
    defaultWidth: 580,
    defaultHeight: 420,
    defaultWorldX: 22,
    defaultWorldY: -2,
    defaultWorldZ: 0,
    category: 'utility',
  },
  {
    id: 'calculator',
    title: 'الحاسبة',
    subtitle: 'عمليات سريعة بالزجاج',
    gradient: 'from-slate-500 via-slate-600 to-slate-800',
    defaultWidth: 320,
    defaultHeight: 430,
    defaultWorldX: -30,
    defaultWorldY: -4,
    defaultWorldZ: -40,
    category: 'utility',
  },
  {
    id: 'clock',
    title: 'الساعة والمؤقت',
    subtitle: 'ساعة · مؤقت · إيقاف',
    gradient: 'from-orange-400 via-amber-500 to-yellow-600',
    defaultWidth: 360,
    defaultHeight: 350,
    defaultWorldX: 30,
    defaultWorldY: 12,
    defaultWorldZ: -15,
    category: 'utility',
  },
  {
    id: 'settings',
    title: 'الإعدادات والبيئة',
    subtitle: 'النظارة · الرأس · اليد',
    gradient: 'from-zinc-400 via-slate-500 to-zinc-700',
    defaultWidth: 480,
    defaultHeight: 520,
    defaultWorldX: 0,
    defaultWorldY: -2,
    defaultWorldZ: -30,
    category: 'system',
  },
];

export interface EnvironmentOption {
  id: EnvironmentId;
  name: string;
  description: string;
  image?: string;
}

export const ENVIRONMENTS: EnvironmentOption[] = [
  {
    id: 'room',
    name: 'الغرفة الهادئة',
    description: 'ضوء نهار طبيعي يحاكي تمرير الواقع',
    image: '/src/assets/images/env_modern_room_1798113274622.jpg',
  },
  {
    id: 'alpine',
    name: 'جبال الغسق',
    description: 'قمم ثلجية منعكسة على بحيرة ساكنة',
    image: '/src/assets/images/env_alpine_dusk_1798113277425.jpg',
  },
  {
    id: 'desert',
    name: 'ليل الصحراء',
    description: 'سماء مرصعة بالنجوم لتركيز ليلي مريح',
    image: '/src/assets/images/env_desert_night_1798113275513.jpg',
  },
  {
    id: 'camera',
    name: 'الكاميرا الحية',
    description: 'تمرير حقيقي للمكان عبر كاميرا الجهاز',
  },
];

export function getAppMeta(id: AppId): SpatialAppMeta {
  return SPATIAL_APPS.find((a) => a.id === id) ?? SPATIAL_APPS[0];
}
