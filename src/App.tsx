import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Camera, ChevronDown, Compass } from 'lucide-react';
import { ENVIRONMENTS, getAppMeta } from './data/apps';
import type {
  AppId,
  CustomShortcut,
  EnvironmentId,
  GestureEvent,
  HeadPose,
  NoteItem,
  SpatialSettings,
  SpatialWindow,
} from './types/spatial';
import {
  anchorWindowInWorld,
  clamp,
  clampHeadPose,
  computeSpatialPan,
  formatCompassDirection,
  MAX_WORLD_Y,
  MAX_WORLD_Z,
  MIN_WORLD_Z,
  normalizeYaw360,
  projectWindowToScreen,
  screenDeltaToWorldDelta,
  shortestAngleDelta,
  wrapAngle180,
} from './utils/spatialMath';
import {
  DEFAULT_WINDOWS,
  loadNotes,
  loadSettings,
  loadShortcuts,
  loadWindows,
  saveNotes,
  saveSettings,
  saveShortcuts,
  saveWindows,
} from './utils/storage';
import {
  startSoundscape,
  stopSoundscape,
  updateSoundscapePan,
  updateSoundscapeVolume,
  type SoundscapeId,
} from './utils/audioSynth';
import { classifyShortcutTarget, mapHandPointerToScreen } from './utils/appLauncher';
import { createRafBatcher, shouldCommitPose } from './utils/frameScheduler';
import type { AirWriteMode } from './utils/airWrite';
import type { ShamsAction } from './utils/shamsAssistant';
import { NotesApp } from './components/apps/NotesApp';
import { BrowserApp } from './components/apps/BrowserApp';
import { MediaApp } from './components/apps/MediaApp';
import { PhotosApp } from './components/apps/PhotosApp';
import { MusicApp } from './components/apps/MusicApp';
import { MapsApp } from './components/apps/MapsApp';
import { CalculatorApp } from './components/apps/CalculatorApp';
import { ClockApp } from './components/apps/ClockApp';
import { DirectAppsHub } from './components/apps/DirectAppsHub';
import { SettingsApp } from './components/apps/SettingsApp';
import { SpatialViewport } from './components/SpatialViewport';
import { HomeLauncher } from './components/HomeLauncher';
import { SpatialDock } from './components/SpatialDock';
import { ControlCenter } from './components/ControlCenter';
import { HandTrackerOverlay, type CameraStatus } from './components/HandTrackerOverlay';
import { AirWriteOverlay, type AirHandFrame } from './components/AirWriteOverlay';
import { ShamsAssistant } from './components/ShamsAssistant';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ShooterGameApp } from './apps/ShooterGameApp';
import type { GameHandSample } from './utils/tacticalReload';

interface DragCarryState {
  windowId: string;
  startPointerX: number;
  startPointerY: number;
  startRelX: number;
  startRelY: number;
  currentRelX: number;
  currentRelY: number;
  worldZ: number;
}

interface ResizeState {
  windowId: string;
  startX: number;
  startY: number;
  startScale: number;
}

interface HeadDragState {
  startX: number;
  startY: number;
  startYaw: number;
  startPitch: number;
}

export default function App() {
  const [windows, setWindows] = useState<SpatialWindow[]>(() => loadWindows());
  const [settings, setSettings] = useState<SpatialSettings>(() => loadSettings());
  const [notes, setNotes] = useState<NoteItem[]>(() => loadNotes());
  const [shortcuts, setShortcuts] = useState<CustomShortcut[]>(() => loadShortcuts());

  const [head, setHead] = useState<HeadPose>({ yaw: 0, pitch: 0 });
  const headRef = useRef<HeadPose>(head);
  headRef.current = head;

  const [launcherOpen, setLauncherOpen] = useState(false);
  const [airWriteOpen, setAirWriteOpen] = useState(false);
  const [airWriteMode, setAirWriteMode] = useState<AirWriteMode>('keyboard');
  const [shamsOpen, setShamsOpen] = useState(false);
  const [controlCenterOpen, setControlCenterOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [gyroMessage, setGyroMessage] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraState, setCameraState] = useState<{ status: CameraStatus; error?: string }>({
    status: 'idle',
  });
  const [cameraRetryKey, setCameraRetryKey] = useState(0);
  const [browserLaunch, setBrowserLaunch] = useState<{ url: string; key: number } | null>(null);
  const [mediaLaunch, setMediaLaunch] = useState<{
    videoId?: string;
    searchQuery?: string;
    key: number;
  } | null>(null);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));

  // Spatial Audio state
  const [activeTrack, setActiveTrack] = useState<SoundscapeId | null>(null);
  const [volume, setVolume] = useState(0.7);

  // Interaction refs
  const carryRef = useRef<DragCarryState | null>(null);
  const [carriedId, setCarriedId] = useState<string | null>(null);
  const [carryScreenOffset, setCarryScreenOffset] = useState<{ x: number; y: number } | null>(null);
  const resizeRef = useRef<ResizeState | null>(null);
  const headDragRef = useRef<HeadDragState | null>(null);
  const gyroBaseRef = useRef<{ alpha: number; beta: number } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const activeInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const handFrameListenerRef = useRef<((frame: AirHandFrame | null) => void) | null>(null);
  const gameHandListenerRef = useRef<((sample: GameHandSample | null) => void) | null>(null);

  // 60 FPS rAF batchers prevent high-frequency sensor/pointer events from stalling React
  const headBatcherRef = useRef<ReturnType<typeof createRafBatcher<HeadPose>> | null>(null);
  const carryBatcherRef = useRef<
    ReturnType<typeof createRafBatcher<{ x: number; y: number }>> | null
  >(null);
  const resizeBatcherRef = useRef<
    ReturnType<typeof createRafBatcher<{ id: string; scale: number }>> | null
  >(null);

  useEffect(() => {
    headBatcherRef.current = createRafBatcher<HeadPose>((nextPose) => {
      if (shouldCommitPose(headRef.current, nextPose, 0.05)) {
        headRef.current = nextPose;
        setHead(nextPose);
      }
    });
    carryBatcherRef.current = createRafBatcher<{ x: number; y: number }>((offset) => {
      setCarryScreenOffset(offset);
    });
    resizeBatcherRef.current = createRafBatcher<{ id: string; scale: number }>(({ id, scale }) => {
      setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, scale } : w)));
    });
    return () => {
      headBatcherRef.current?.cancel();
      carryBatcherRef.current?.cancel();
      resizeBatcherRef.current?.cancel();
    };
  }, []);

  // Remember the last focused text field so the floating Air Keyboard types straight into it
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('[data-testid^="air-write"]')) return;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        const type = target.getAttribute('type') || 'text';
        if (['text', 'search', 'url', 'email', 'password', 'tel', 'number'].includes(type) || target instanceof HTMLTextAreaElement) {
          activeInputRef.current = target;
        }
      }
    };
    window.addEventListener('focusin', onFocusIn);
    return () => window.removeEventListener('focusin', onFocusIn);
  }, []);

  const eyeWidth = settings.stereo ? viewport.w / 2 : viewport.w;
  const eyeHeight = viewport.h;

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 2800);
  }, []);

  // Persist user workspace automatically
  useEffect(() => saveWindows(windows), [windows]);
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveNotes(notes), [notes]);
  useEffect(() => saveShortcuts(shortcuts), [shortcuts]);

  // Keep viewport metrics fresh
  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Sync fullscreen status
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Stop soundscape on unmount
  useEffect(() => {
    return () => stopSoundscape();
  }, []);

  const topWindowId = useMemo(() => {
    const visible = windows.filter((w) => !w.minimized);
    if (visible.length === 0) return null;
    return visible.reduce((a, b) => (a.zIndex >= b.zIndex ? a : b)).id;
  }, [windows]);

  const musicWindow = useMemo(() => windows.find((w) => w.appId === 'music'), [windows]);
  const spatialPan = useMemo(() => {
    if (!musicWindow) return 0;
    return computeSpatialPan(musicWindow.worldX, head.yaw, musicWindow.followHead);
  }, [musicWindow, head.yaw]);

  useEffect(() => {
    if (activeTrack) {
      updateSoundscapePan(settings.spatialAudio ? spatialPan : 0);
    }
  }, [activeTrack, spatialPan, settings.spatialAudio]);

  const handleToggleTrack = useCallback(
    (trackId: SoundscapeId) => {
      if (activeTrack === trackId) {
        stopSoundscape();
        setActiveTrack(null);
      } else {
        startSoundscape(trackId, volume, settings.spatialAudio ? spatialPan : 0);
        setActiveTrack(trackId);
      }
    },
    [activeTrack, volume, settings.spatialAudio, spatialPan],
  );

  const handleVolumeChange = useCallback((nextVol: number) => {
    setVolume(nextVol);
    updateSoundscapeVolume(nextVol);
  }, []);

  const updateSettings = useCallback((patch: Partial<SpatialSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const focusWindow = useCallback((id: string) => {
    setWindows((prev) => {
      const maxZ = prev.reduce((m, w) => Math.max(m, w.zIndex), 1);
      return prev.map((w) =>
        w.id === id ? { ...w, minimized: false, zIndex: maxZ + 1 } : w,
      );
    });
  }, []);

  const openApp = useCallback(
    (appId: AppId) => {
      setWindows((prev) => {
        const existing = prev.find((w) => w.appId === appId);
        const maxZ = prev.reduce((m, w) => Math.max(m, w.zIndex), 1);
        if (existing) {
          return prev.map((w) =>
            w.id === existing.id ? { ...w, minimized: false, zIndex: maxZ + 1 } : w,
          );
        }
        const meta = getAppMeta(appId);
        // Place newly opened window nicely in front of where the user is currently looking!
        const nextWin: SpatialWindow = {
          id: `win-${appId}-${Date.now()}`,
          appId,
          title: meta.title,
          worldX: wrapAngle180(headRef.current.yaw + (prev.length % 3 - 1) * 6),
          worldY: clamp(headRef.current.pitch + (prev.length % 2 === 0 ? 2 : -1), -MAX_WORLD_Y, MAX_WORLD_Y),
          worldZ: meta.defaultWorldZ,
          width: meta.defaultWidth,
          height: meta.defaultHeight,
          scale: 1,
          zIndex: maxZ + 1,
          minimized: false,
          followHead: false,
          openedAt: Date.now(),
        };
        return [...prev, nextWin];
      });
    },
    [],
  );

  const handleOpenShortcut = useCallback(
    (shortcut: CustomShortcut) => {
      const target = classifyShortcutTarget(shortcut.url);
      if (target.appId === 'media') {
        setMediaLaunch({ videoId: target.youtubeVideoId, key: Date.now() });
        openApp('media');
        showToast('تم فتح يوتيوب كنافذة عائمة داخل التطبيق');
      } else if (target.appId === 'maps') {
        openApp('maps');
        showToast('تم فتح الخرائط كنافذة داخل التطبيق');
      } else {
        setBrowserLaunch({ url: target.url, key: Date.now() });
        openApp('browser');
        showToast(`تم فتح «${shortcut.name}» داخل التطبيق`);
      }
    },
    [openApp, showToast],
  );

  const handleSaveAirNote = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const newNote: NoteItem = {
        id: `note-air-${Date.now()}`,
        title: clean.slice(0, 28) + (clean.length > 28 ? '…' : ''),
        content: clean,
        updatedAt: Date.now(),
      };
      setNotes((prev) => [newNote, ...prev]);
      openApp('notes');
    },
    [openApp],
  );

  const toggleLauncher = useCallback(() => {
    setControlCenterOpen(false);
    setAirWriteOpen(false);
    setShamsOpen(false);
    setLauncherOpen((v) => !v);
  }, []);

  const closeLauncher = useCallback(() => setLauncherOpen(false), []);

  const toggleAirWrite = useCallback(() => {
    setControlCenterOpen(false);
    setLauncherOpen(false);
    setShamsOpen(false);
    setAirWriteOpen((v) => !v);
  }, []);

  const closeAirWrite = useCallback(() => setAirWriteOpen(false), []);

  const openShams = useCallback(() => {
    setControlCenterOpen(false);
    setLauncherOpen(false);
    setAirWriteOpen(false);
    setShamsOpen(true);
  }, []);

  const toggleShams = useCallback(() => {
    setControlCenterOpen(false);
    setLauncherOpen(false);
    setAirWriteOpen(false);
    setShamsOpen((v) => !v);
  }, []);

  const closeShams = useCallback(() => setShamsOpen(false), []);

  const handleSelectEnvironment = useCallback(
    (env: SpatialSettings['environment']) => {
      updateSettings(env === 'camera' ? { environment: env, immersion: 0 } : { environment: env });
      showToast(env === 'camera' ? 'تم تشغيل الكاميرا الخلفية بوضوح كامل' : 'تم تغيير البيئة المكانية');
    },
    [updateSettings, showToast],
  );

  const handleEnterHeadsetAR = useCallback(() => {
    gyroBaseRef.current = null;
    setHead({ yaw: 0, pitch: 0 });
    setControlCenterOpen(false);
    setLauncherOpen(false);
    updateSettings({
      environment: 'camera',
      cameraFacing: 'environment',
      handTracking: true,
      stereo: true,
      immersion: 0,
    });
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
    showToast('وضع الخوذة AR: الكاميرا الخلفية للرؤية + تتبع الإيماءات + النظارة 3D');
  }, [updateSettings, showToast]);

  const closeWindow = useCallback((id: string) => {
    setWindows((prev) => prev.filter((w) => w.id !== id));
  }, []);

  const minimizeWindow = useCallback((id: string) => {
    setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, minimized: true } : w)));
  }, []);

  const toggleFollowWindow = useCallback(
    (id: string) => {
      setWindows((prev) =>
        prev.map((w) => {
          if (w.id !== id) return w;
          const nextFollow = !w.followHead;
          if (nextFollow) {
            // Convert current world spot into head-relative spot so it doesn't jump
            showToast(`تم تثبيت «${w.title}» لترافقك عند تحريك رأسك`);
            return {
              ...w,
              followHead: true,
              worldX: clamp(w.worldX - headRef.current.yaw, -28, 28),
              worldY: clamp(w.worldY - headRef.current.pitch, -18, 18),
            };
          }
          // Anchor right back into room at current visible position!
          const anchored = anchorWindowInWorld(w.worldX, w.worldY, headRef.current);
          showToast(`تم تثبيت «${w.title}» في مكانها داخل الغرفة`);
          return { ...w, followHead: false, worldX: anchored.worldX, worldY: anchored.worldY };
        }),
      );
    },
    [showToast],
  );

  const bringToCenter = useCallback(
    (id: string) => {
      setWindows((prev) => {
        const maxZ = prev.reduce((m, w) => Math.max(m, w.zIndex), 1);
        return prev.map((w) => {
          if (w.id !== id) return w;
          return {
            ...w,
            minimized: false,
            zIndex: maxZ + 1,
            worldX: w.followHead ? 0 : headRef.current.yaw,
            worldY: w.followHead ? 0 : headRef.current.pitch,
          };
        });
      });
      showToast('تم جلب النافذة أمام نظرك');
    },
    [showToast],
  );

  const recenterHead = useCallback(() => {
    gyroBaseRef.current = null;
    setHead({ yaw: 0, pitch: 0 });
    showToast('تمت إعادة تمركز النظر');
  }, [showToast]);

  const resetLayout = useCallback(() => {
    setWindows(DEFAULT_WINDOWS.map((w) => ({ ...w, openedAt: Date.now() })));
    setHead({ yaw: 0, pitch: 0 });
    showToast('تمت استعادة ترتيب النوافذ الافتراضي');
  }, [showToast]);

  const handleAdjustDepth = useCallback((id: string, deltaZ: number) => {
    setWindows((prev) =>
      prev.map((w) =>
        w.id === id ? { ...w, worldZ: clamp(w.worldZ + deltaZ, MIN_WORLD_Z, MAX_WORLD_Z) } : w,
      ),
    );
  }, []);

  const handleShamsAction = useCallback(
    (action: ShamsAction) => {
      switch (action.type) {
        case 'open_app':
          if (action.target) openApp(action.target as AppId);
          break;
        case 'search_youtube':
          if (action.value) {
            setMediaLaunch({ searchQuery: action.value, key: Date.now() });
            openApp('media');
          }
          break;
        case 'search_web':
          if (action.value) {
            setBrowserLaunch({ url: action.value, key: Date.now() });
            openApp('browser');
          }
          break;
        case 'create_note':
          if (action.value) handleSaveAirNote(action.value);
          break;
        case 'open_launcher':
          setControlCenterOpen(false);
          setAirWriteOpen(false);
          setLauncherOpen(true);
          break;
        case 'close_launcher':
          setLauncherOpen(false);
          break;
        case 'close_top':
          if (airWriteOpen) {
            setAirWriteOpen(false);
          } else if (launcherOpen) {
            setLauncherOpen(false);
          } else if (topWindowId) {
            closeWindow(topWindowId);
          }
          break;
        case 'minimize_all':
          setLauncherOpen(false);
          setAirWriteOpen(false);
          setWindows((prev) => prev.map((w) => ({ ...w, minimized: true })));
          break;
        case 'enter_headset_ar':
          handleEnterHeadsetAR();
          break;
        case 'toggle_stereo':
          updateSettings({ stereo: action.enabled ?? !settings.stereo });
          break;
        case 'toggle_camera': {
          const enable = action.enabled ?? settings.environment !== 'camera';
          updateSettings(
            enable
              ? { environment: 'camera', cameraFacing: 'environment', immersion: 0 }
              : { environment: 'room' },
          );
          break;
        }
        case 'switch_camera':
          updateSettings({
            cameraFacing: settings.cameraFacing === 'environment' ? 'user' : 'environment',
          });
          break;
        case 'toggle_hands':
          updateSettings({ handTracking: action.enabled ?? !settings.handTracking });
          break;
        case 'toggle_air_write': {
          const enable = action.enabled ?? !airWriteOpen;
          if (action.target === 'draw' || action.target === 'keyboard') {
            setAirWriteMode(action.target);
          }
          if (enable) {
            setControlCenterOpen(false);
            setLauncherOpen(false);
            setShamsOpen(false);
          }
          setAirWriteOpen(enable);
          break;
        }
        case 'recenter':
          recenterHead();
          break;
        case 'reset_layout':
          resetLayout();
          break;
        case 'set_env':
          if (action.target) handleSelectEnvironment(action.target as EnvironmentId);
          break;
        case 'set_high_fps':
          updateSettings({ highFpsMode: action.enabled ?? true });
          break;
        case 'rotate_head': {
          const yawDelta = action.target === 'right' ? 25 : action.target === 'left' ? -25 : 0;
          const pitchDelta = action.target === 'up' ? 12 : action.target === 'down' ? -12 : 0;
          setHead((h) => clampHeadPose({ yaw: h.yaw + yawDelta, pitch: h.pitch + pitchDelta }));
          break;
        }
        default:
          break;
      }
    },
    [
      openApp,
      handleSaveAirNote,
      airWriteOpen,
      launcherOpen,
      topWindowId,
      closeWindow,
      handleEnterHeadsetAR,
      updateSettings,
      settings.stereo,
      settings.environment,
      settings.cameraFacing,
      settings.handTracking,
      recenterHead,
      resetLayout,
      handleSelectEnvironment,
    ],
  );

  // Global Pointer Move / Up handlers for Carrying windows, Resizing, and Head-Look
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (carryRef.current) {
        const c = carryRef.current;
        const dx = e.clientX - c.startPointerX;
        const dy = e.clientY - c.startPointerY;
        const nextX = c.startRelX + dx;
        const nextY = c.startRelY + dy;
        c.currentRelX = nextX;
        c.currentRelY = nextY;
        carryBatcherRef.current?.push({ x: nextX, y: nextY });
        return;
      }
      if (resizeRef.current) {
        const r = resizeRef.current;
        const dx = e.clientX - r.startX;
        const dy = e.clientY - r.startY;
        // Bottom-left handle in RTL: dragging left/down enlarges
        const nextScale = clamp(r.startScale + (dy - dx) / 380, 0.65, 1.65);
        resizeBatcherRef.current?.push({ id: r.windowId, scale: nextScale });
        return;
      }
      if (headDragRef.current) {
        const hd = headDragRef.current;
        const dx = e.clientX - hd.startX;
        const dy = e.clientY - hd.startY;
        // Batched via rAF for locked 60 FPS panorama drag
        headBatcherRef.current?.push(
          clampHeadPose({
            yaw: hd.startYaw - dx * 0.22,
            pitch: hd.startPitch + dy * 0.14,
          }),
        );
      }
    };

    const onUp = () => {
      carryBatcherRef.current?.flushNow();
      resizeBatcherRef.current?.flushNow();
      headBatcherRef.current?.flushNow();
      if (carryRef.current) {
        const c = carryRef.current;
        const { dWorldX, dWorldY } = screenDeltaToWorldDelta(
          c.currentRelX,
          c.currentRelY,
          eyeWidth,
          eyeHeight,
          c.worldZ,
          settings.stereo,
        );
        setWindows((prev) =>
          prev.map((w) => {
            if (w.id !== c.windowId) return w;
            if (w.followHead) {
              return {
                ...w,
                worldX: clamp(dWorldX, -28, 28),
                worldY: clamp(dWorldY, -18, 18),
              };
            }
            // Drop and re-anchor right where user's head is currently looking!
            const anchored = anchorWindowInWorld(dWorldX, dWorldY, headRef.current);
            return { ...w, worldX: anchored.worldX, worldY: anchored.worldY };
          }),
        );
        carryRef.current = null;
        setCarriedId(null);
        setCarryScreenOffset(null);
      }
      resizeRef.current = null;
      headDragRef.current = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [eyeWidth, eyeHeight, settings.stereo]);

  const handleCarryStart = useCallback(
    (id: string, e: ReactPointerEvent) => {
      const win = windows.find((w) => w.id === id);
      if (!win) return;
      focusWindow(id);
      const proj = projectWindowToScreen(win, headRef.current, eyeWidth, eyeHeight);
      carryRef.current = {
        windowId: id,
        startPointerX: e.clientX,
        startPointerY: e.clientY,
        startRelX: proj.tx,
        startRelY: proj.ty,
        currentRelX: proj.tx,
        currentRelY: proj.ty,
        worldZ: win.worldZ,
      };
      setCarriedId(id);
      setCarryScreenOffset({ x: proj.tx, y: proj.ty });
    },
    [windows, focusWindow, eyeWidth, eyeHeight],
  );

  const handleResizeStart = useCallback(
    (id: string, e: ReactPointerEvent) => {
      const win = windows.find((w) => w.id === id);
      if (!win) return;
      focusWindow(id);
      resizeRef.current = {
        windowId: id,
        startX: e.clientX,
        startY: e.clientY,
        startScale: win.scale,
      };
    },
    [windows, focusWindow],
  );

  const handleStagePointerDown = useCallback(
    (e: ReactPointerEvent) => {
      if (!settings.headTracking) return;
      // Only rotate head when dragging the empty spatial background
      const target = e.target as HTMLElement;
      if (target.closest('section[data-window-id]') || target.closest('nav') || target.closest('[role="dialog"]')) {
        return;
      }
      headDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        startYaw: headRef.current.yaw,
        startPitch: headRef.current.pitch,
      };
    },
    [settings.headTracking],
  );

  // Keyboard shortcuts (PC parity: S=Stereo, Space=Launcher, R=Recenter, M=Minimize all, Arrows/WASD=Head Look)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      // Do not hijack WASD/Arrows/S (stereo toggle)/R/Space while playing the 3D shooter!
      const shooterActive = windows.some((w) => w.appId === 'shooter' && !w.minimized);
      if (shooterActive && e.code !== 'Escape') return;

      const step = 6;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        setHead((h) => clampHeadPose({ ...h, yaw: h.yaw + step }));
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        setHead((h) => clampHeadPose({ ...h, yaw: h.yaw - step }));
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        setHead((h) => clampHeadPose({ ...h, pitch: h.pitch + step }));
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS' && e.shiftKey) {
        e.preventDefault();
        setHead((h) => clampHeadPose({ ...h, pitch: h.pitch - step }));
      } else if (e.code === 'KeyS') {
        updateSettings({ stereo: !settings.stereo });
        showToast(!settings.stereo ? 'تم تفعيل وضع النظارة 3D SBS' : 'تمت العودة للعرض الأحادي');
      } else if (e.code === 'KeyR') {
        recenterHead();
      } else if (e.code === 'KeyH' || e.code === 'Space') {
        e.preventDefault();
        toggleLauncher();
      } else if (e.code === 'KeyK') {
        e.preventDefault();
        toggleAirWrite();
      } else if (e.code === 'KeyM') {
        setLauncherOpen(false);
        setAirWriteOpen(false);
        setWindows((prev) => prev.map((w) => ({ ...w, minimized: true })));
        showToast('تم تصغير جميع النوافذ');
      } else if (e.code === 'Escape') {
        if (airWriteOpen) {
          setAirWriteOpen(false);
        } else if (launcherOpen) {
          setLauncherOpen(false);
        } else if (topWindowId) {
          closeWindow(topWindowId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    windows,
    settings.stereo,
    launcherOpen,
    airWriteOpen,
    topWindowId,
    updateSettings,
    recenterHead,
    showToast,
    closeWindow,
    toggleLauncher,
    toggleAirWrite,
  ]);

  // Mobile DeviceOrientation gyroscope head tracking — batched to 60 FPS via rAF
  useEffect(() => {
    if (!settings.gyroEnabled) return;
    const onOrient = (e: DeviceOrientationEvent) => {
      if (e.alpha == null || e.beta == null) return;
      if (!gyroBaseRef.current) {
        gyroBaseRef.current = { alpha: e.alpha, beta: e.beta };
      }
      const dAlpha = wrapAngle180(e.alpha - gyroBaseRef.current.alpha);
      const dBeta = e.beta - gyroBaseRef.current.beta;
      headBatcherRef.current?.push(clampHeadPose({ yaw: -dAlpha, pitch: dBeta * 0.85 }));
    };
    window.addEventListener('deviceorientation', onOrient);
    return () => window.removeEventListener('deviceorientation', onOrient);
  }, [settings.gyroEnabled]);

  const handleToggleGyro = useCallback(async () => {
    if (settings.gyroEnabled) {
      updateSettings({ gyroEnabled: false });
      setGyroMessage('');
      return;
    }
    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DevOrient?.requestPermission === 'function') {
      try {
        const res = await DevOrient.requestPermission();
        if (res !== 'granted') {
          setGyroMessage('تم رفض إذن مستشعر الحركة على الهاتف.');
          return;
        }
      } catch {
        setGyroMessage('تعذّر طلب إذن مستشعر الحركة.');
        return;
      }
    }
    gyroBaseRef.current = null;
    updateSettings({ gyroEnabled: true });
    setGyroMessage('تم تفعيل تتبع الرأس عبر مستشعر الهاتف.');
    showToast('حرّك هاتفك لاستكشاف النوافذ المثبتة حولك');
  }, [settings.gyroEnabled, updateSettings, showToast]);

  // MediaPipe Hand Gesture dispatch (mirrors user's VRPass act() logic!)
  const handleHandGesture = useCallback(
    (ev: GestureEvent) => {
      if (ev.name === 'open_palm') {
        if (!airWriteOpen) {
          setLauncherOpen(true);
          showToast('يد مفتوحة: قائمة التطبيقات');
        }
      } else if (ev.name === 'double_pinch') {
        // Don't dismiss the launcher/keyboard if the user double-pinched directly on a key or app orb
        if (ev.x != null && ev.y != null) {
          const pt = mapHandPointerToScreen(
            ev.x,
            ev.y,
            window.innerWidth,
            window.innerHeight,
            settings.stereo,
          );
          const hit = document.elementFromPoint(pt.x, pt.y) as HTMLElement | null;
          const orbOrKey = hit?.closest(
            '[data-testid^="home-launcher"] button, [data-testid^="air-write"] button',
          ) as HTMLElement | null;
          if (orbOrKey) {
            orbOrKey.click();
            return;
          }
        }
        setLauncherOpen(false);
        showToast('قرصة مزدوجة: إغلاق القائمة');
      } else if (ev.name === 'home_fist') {
        setLauncherOpen(false);
        setAirWriteOpen(false);
        setWindows((prev) => prev.map((w) => ({ ...w, minimized: true })));
        showToast('قبضة اليد: تصغير الكل');
      } else if (ev.name === 'back_thumb') {
        if (airWriteOpen) {
          setAirWriteOpen(false);
        } else if (launcherOpen) {
          setLauncherOpen(false);
        } else if (topWindowId) {
          closeWindow(topWindowId);
        }
        showToast('إشارة رجوع');
      } else if (ev.name === 'pinch_click' && ev.x != null && ev.y != null) {
        const pt = mapHandPointerToScreen(
          ev.x,
          ev.y,
          window.innerWidth,
          window.innerHeight,
          settings.stereo,
        );
        const el = document.elementFromPoint(pt.x, pt.y) as HTMLElement | null;
        const winEl = el?.closest('[data-window-id]') as HTMLElement | null;
        const winId = winEl?.getAttribute('data-window-id');
        if (winId) {
          focusWindow(winId);
        }
        const selectable = el?.closest(
          'button, a, input, textarea, select, [role="button"], [role="tab"], [role="menuitem"], [role="option"], summary, label',
        ) as HTMLElement | null;
        if (
          selectable &&
          !selectable.hasAttribute('disabled') &&
          selectable.getAttribute('aria-disabled') !== 'true'
        ) {
          const tag = selectable.tagName.toLowerCase();
          if (tag === 'input' || tag === 'textarea' || tag === 'select') {
            selectable.focus();
            if (
              (selectable instanceof HTMLInputElement || selectable instanceof HTMLTextAreaElement) &&
              !selectable.closest('[data-testid^="air-write"]')
            ) {
              activeInputRef.current = selectable;
            }
          }
          selectable.click();
          selectable.animate?.(
            [
              { transform: 'scale(1)' },
              { transform: 'scale(0.93)' },
              { transform: 'scale(1)' },
            ],
            { duration: 180, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
          );
          const label =
            selectable.getAttribute('aria-label') ||
            selectable.textContent?.trim().slice(0, 24) ||
            'العنصر';
          showToast(`نقر واختيار: ${label}`);
        } else if (winId) {
          showToast('تم تحديد النافذة');
        }
      } else if (ev.name === 'drag_start' && ev.x != null && ev.y != null) {
        const pt = mapHandPointerToScreen(
          ev.x,
          ev.y,
          window.innerWidth,
          window.innerHeight,
          settings.stereo,
        );
        const el = document.elementFromPoint(pt.x, pt.y) as HTMLElement | null;
        const winEl = el?.closest('[data-window-id]') as HTMLElement | null;
        const id = winEl?.getAttribute('data-window-id');
        if (id) {
          setCarriedId(id);
          focusWindow(id);
          showToast('جارٍ حمل النافذة بالقرص');
        }
      } else if (ev.name === 'drag_move' && carriedId && ev.dx != null && ev.dy != null) {
        const dYaw = ev.dx * 75;
        const dPitch = -ev.dy * 52;
        setWindows((prev) =>
          prev.map((w) =>
            w.id === carriedId
              ? {
                  ...w,
                  worldX: wrapAngle180(w.worldX + dYaw),
                  worldY: clamp(w.worldY + dPitch, -MAX_WORLD_Y, MAX_WORLD_Y),
                }
              : w,
          ),
        );
      } else if (ev.name === 'drag_end') {
        setCarriedId(null);
      } else if (ev.name === 'peace_sign') {
        toggleAirWrite();
        showToast('إشارة السلام: الكتابة في الهواء');
      } else if (ev.name === 'three_fingers') {
        openShams();
        showToast('ثلاثة أصابع: المساعد شمس الدين');
      } else if (ev.name === 'swipe_right') {
        setHead((h) => clampHeadPose({ ...h, yaw: h.yaw + 26 }));
        showToast('تحريك: تدوير يميناً');
      } else if (ev.name === 'swipe_left') {
        setHead((h) => clampHeadPose({ ...h, yaw: h.yaw - 26 }));
        showToast('تحريك: تدوير يساراً');
      } else if (ev.name === 'two_hand_zoom' && ev.scaleDelta != null && topWindowId) {
        setWindows((prev) =>
          prev.map((w) =>
            w.id === topWindowId
              ? { ...w, scale: clamp(w.scale + ev.scaleDelta!, 0.65, 1.65) }
              : w,
          ),
        );
      }
    },
    [
      launcherOpen,
      airWriteOpen,
      topWindowId,
      closeWindow,
      showToast,
      carriedId,
      focusWindow,
      settings.stereo,
      toggleAirWrite,
      openShams,
    ],
  );

  const handleToggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const currentEnv = useMemo(
    () => ENVIRONMENTS.find((e) => e.id === settings.environment) ?? ENVIRONMENTS[0],
    [settings.environment],
  );

  const shamsContext = useMemo(() => {
    const openTitles = windows.filter((w) => !w.minimized).map((w) => w.title).join('، ') || 'لا توجد نوافذ ظاهرة';
    return `البيئة: ${currentEnv.name} | وضع النظارة 3D: ${settings.stereo ? 'مفعّل' : 'إيقاف'} | تتبع اليد: ${settings.handTracking ? 'مفعّل' : 'إيقاف'} | الكاميرا: ${settings.cameraFacing} | النوافذ المفتوحة: ${openTitles}`;
  }, [currentEnv.name, settings.stereo, settings.handTracking, settings.cameraFacing, windows]);

  const handleSwitchCameraFacing = useCallback(() => {
    const next = settings.cameraFacing === 'environment' ? 'user' : 'environment';
    updateSettings({ cameraFacing: next });
    showToast(
      next === 'environment'
        ? 'تم التبديل إلى الكاميرا الخلفية للرؤية'
        : 'تم التبديل إلى الكاميرا الأمامية',
    );
  }, [settings.cameraFacing, updateSettings, showToast]);

  const handleRetryCamera = useCallback(() => setCameraRetryKey((k) => k + 1), []);

  const renderWindowContent = useCallback(
    (win: SpatialWindow, isSecondaryEye: boolean) => {
      switch (win.appId) {
        case 'notes':
          return <NotesApp notes={notes} onChangeNotes={setNotes} />;
        case 'browser':
          return (
            <BrowserApp
              stereo={settings.stereo}
              isSecondaryEye={isSecondaryEye}
              externalUrl={browserLaunch?.url}
              externalRequestKey={browserLaunch?.key}
            />
          );
        case 'media':
          return (
            <MediaApp
              stereo={settings.stereo}
              isSecondaryEye={isSecondaryEye}
              externalVideoId={mediaLaunch?.videoId}
              externalSearchQuery={mediaLaunch?.searchQuery}
              externalRequestKey={mediaLaunch?.key}
            />
          );
        case 'photos':
          return (
            <PhotosApp
              onApplyEnvironment={(env) => {
                updateSettings({ environment: env });
                showToast('تم تغيير البيئة المكانية');
              }}
            />
          );
        case 'music':
          return (
            <MusicApp
              activeTrack={activeTrack}
              volume={volume}
              spatialPan={spatialPan}
              spatialAudioEnabled={settings.spatialAudio}
              onToggleTrack={handleToggleTrack}
              onVolumeChange={handleVolumeChange}
            />
          );
        case 'maps':
          return <MapsApp stereo={settings.stereo} isSecondaryEye={isSecondaryEye} />;
        case 'shooter':
          return isSecondaryEye ? (
            <div className="flex h-full w-full items-center justify-center bg-[#141210] text-sm font-bold text-white/75">
              المهمة الصفر · متزامنة مع العين الأساسية
            </div>
          ) : (
            <ShooterGameApp
              handTracking={settings.handTracking}
              cameraStream={cameraStream}
              cameraFacing={settings.cameraFacing}
              cameraStatus={cameraState.status}
              cameraError={cameraState.error}
              onEnableHandTracking={() => {
                const enabling = !settings.handTracking;
                updateSettings(
                  enabling && settings.cameraFacing === 'environment'
                    ? { handTracking: true, cameraFacing: 'user' }
                    : { handTracking: enabling },
                );
                showToast(
                  enabling
                    ? 'تم تفعيل تتبع اليد بالكاميرا الأمامية — ارفع يديك أمام العدسة.'
                    : 'تم إيقاف تتبع اليد.',
                );
              }}
              onSwitchCameraFacing={handleSwitchCameraFacing}
              onRetryCamera={handleRetryCamera}
              gameHandListenerRef={gameHandListenerRef}
            />
          );
        case 'calculator':
          return <CalculatorApp />;
        case 'clock':
          return <ClockApp />;
        case 'direct':
          return (
            <DirectAppsHub
              shortcuts={shortcuts}
              onChangeShortcuts={setShortcuts}
              onOpenSpatialApp={openApp}
              onOpenShortcut={handleOpenShortcut}
            />
          );
        case 'settings':
          return (
            <SettingsApp
              settings={settings}
              onUpdateSettings={updateSettings}
              onToggleGyro={handleToggleGyro}
              onRecenterHead={recenterHead}
              onResetLayout={resetLayout}
              gyroMessage={gyroMessage}
            />
          );
      }
    },
    [
      notes,
      shortcuts,
      settings,
      cameraStream,
      cameraState.status,
      cameraState.error,
      browserLaunch,
      mediaLaunch,
      activeTrack,
      volume,
      spatialPan,
      gyroMessage,
      updateSettings,
      showToast,
      handleToggleTrack,
      handleVolumeChange,
      openApp,
      handleOpenShortcut,
      handleToggleGyro,
      recenterHead,
      resetLayout,
      handleSwitchCameraFacing,
      handleRetryCamera,
    ],
  );

  const leftEyeOverlays = useMemo(() => {
    if (!settings.stereo) return null;
    return (
      <>
        <HomeLauncher
          open={launcherOpen}
          shortcuts={shortcuts}
          activeEnvironment={settings.environment}
          stereoEye="left"
          onOpenApp={openApp}
          onOpenShortcut={handleOpenShortcut}
          onSelectEnvironment={handleSelectEnvironment}
          onClose={closeLauncher}
        />
        <AirWriteOverlay
          open={airWriteOpen}
          mode={airWriteMode}
          stereoEye="left"
          stereo={settings.stereo}
          activeInputRef={activeInputRef}
          handFrameListenerRef={handFrameListenerRef}
          onChangeMode={setAirWriteMode}
          onSaveTextToNotes={handleSaveAirNote}
          onClose={closeAirWrite}
          onNotify={showToast}
        />
        <ShamsAssistant
          open={shamsOpen}
          stereoEye="left"
          systemContext={shamsContext}
          onOpen={openShams}
          onClose={closeShams}
          onExecuteAction={handleShamsAction}
          onNotify={showToast}
        />
      </>
    );
  }, [
    settings.stereo,
    settings.environment,
    launcherOpen,
    shortcuts,
    openApp,
    handleOpenShortcut,
    handleSelectEnvironment,
    closeLauncher,
    airWriteOpen,
    airWriteMode,
    handleSaveAirNote,
    closeAirWrite,
    shamsOpen,
    shamsContext,
    openShams,
    closeShams,
    handleShamsAction,
    showToast,
  ]);

  const rightEyeOverlays = useMemo(() => {
    if (!settings.stereo) return null;
    return (
      <>
        <HomeLauncher
          open={launcherOpen}
          shortcuts={shortcuts}
          activeEnvironment={settings.environment}
          stereoEye="right"
          onOpenApp={openApp}
          onOpenShortcut={handleOpenShortcut}
          onSelectEnvironment={handleSelectEnvironment}
          onClose={closeLauncher}
        />
        <AirWriteOverlay
          open={airWriteOpen}
          mode={airWriteMode}
          stereoEye="right"
          stereo={settings.stereo}
          activeInputRef={activeInputRef}
          onChangeMode={setAirWriteMode}
          onSaveTextToNotes={handleSaveAirNote}
          onClose={closeAirWrite}
          onNotify={showToast}
        />
        <ShamsAssistant
          open={shamsOpen}
          stereoEye="right"
          systemContext={shamsContext}
          onOpen={openShams}
          onClose={closeShams}
          onExecuteAction={handleShamsAction}
          onNotify={showToast}
        />
      </>
    );
  }, [
    settings.stereo,
    settings.environment,
    launcherOpen,
    shortcuts,
    openApp,
    handleOpenShortcut,
    handleSelectEnvironment,
    closeLauncher,
    airWriteOpen,
    airWriteMode,
    handleSaveAirNote,
    closeAirWrite,
    shamsOpen,
    shamsContext,
    openShams,
    closeShams,
    handleShamsAction,
    showToast,
  ]);

  const handleToggleHandStereo = useCallback(() => {
    const next = !settings.handTracking;
    updateSettings({ handTracking: next });
    showToast(next ? 'جارٍ تفعيل تتبع اليد بالكاميرا' : 'تم إيقاف تتبع اليد');
  }, [settings.handTracking, updateSettings, showToast]);

  const handleToggleCameraEnv = useCallback(() => {
    const next = settings.environment === 'camera' ? 'room' : 'camera';
    updateSettings(next === 'camera' ? { environment: next, immersion: 0 } : { environment: next });
  }, [settings.environment, updateSettings]);

  const handleReturnToRoom = useCallback(() => updateSettings({ environment: 'room' }), [updateSettings]);
  const handleOpenYoutube = useCallback(() => {
    openApp('media');
    showToast('تم فتح يوتيوب داخل التطبيق');
  }, [openApp, showToast]);
  const handleToggleStereo = useCallback(() => {
    const next = !settings.stereo;
    updateSettings({ stereo: next });
    showToast(next ? 'تم تفعيل وضع النظارة 3D SBS' : 'تمت العودة للعرض الأحادي');
  }, [settings.stereo, updateSettings, showToast]);
  const handleExitStereo = useCallback(() => {
    updateSettings({ stereo: false });
    showToast('تمت العودة للعرض الأحادي');
  }, [updateSettings, showToast]);
  const handleOpenSettings = useCallback(() => openApp('settings'), [openApp]);

  return (
    <main
      data-testid="spatial-stage"
      data-stereo={String(settings.stereo)}
      data-high-fps={String(settings.highFpsMode)}
      data-head-yaw={head.yaw.toFixed(1)}
      data-head-pitch={head.pitch.toFixed(1)}
      onPointerDown={handleStagePointerDown}
      className="relative h-screen w-screen overflow-hidden bg-neutral-950 text-white"
    >
      {/* Optional Live Camera Passthrough & MediaPipe Hand Tracker */}
      <HandTrackerOverlay
        cameraPassthrough={settings.environment === 'camera'}
        handTracking={settings.handTracking}
        cameraFacing={settings.cameraFacing}
        stereo={settings.stereo}
        retryKey={cameraRetryKey}
        handFrameListenerRef={handFrameListenerRef}
        gameHandListenerRef={gameHandListenerRef}
        onGesture={handleHandGesture}
        onStatusMessage={showToast}
        onStreamChange={setCameraStream}
        onCameraStateChange={setCameraState}
      />

      {/* Spatial View: Mono OR True Dual-Eye Stereo SBS (always LTR physically: left eye = 0..50%, right eye = 50%..100%) */}
      {settings.stereo ? (
        <div dir="ltr" className="grid h-full w-full grid-cols-2 gap-1 bg-black p-1">
          <SpatialViewport
            eye={-1}
            eyeWidth={eyeWidth}
            eyeHeight={eyeHeight}
            head={head}
            windows={windows}
            topWindowId={topWindowId}
            carriedWindowId={carriedId}
            carryScreenOffset={carryScreenOffset}
            settings={settings}
            envImage={settings.environment === 'camera' ? undefined : currentEnv.image}
            envName={currentEnv.name}
            cameraStream={cameraStream}
            cameraStatus={cameraState.status}
            cameraError={cameraState.error}
            onFocusWindow={focusWindow}
            onCloseWindow={closeWindow}
            onMinimizeWindow={minimizeWindow}
            onToggleFollowWindow={toggleFollowWindow}
            onBringToCenter={bringToCenter}
            onCarryStart={handleCarryStart}
            onResizeStart={handleResizeStart}
            onAdjustDepth={handleAdjustDepth}
            onToggleLauncher={toggleLauncher}
            onToggleHandTracking={handleToggleHandStereo}
            onToggleCameraEnv={handleToggleCameraEnv}
            onSwitchCameraFacing={handleSwitchCameraFacing}
            onRetryCamera={handleRetryCamera}
            onReturnToRoom={handleReturnToRoom}
            onOpenYoutube={handleOpenYoutube}
            onToggleAirWrite={toggleAirWrite}
            onToggleShams={toggleShams}
            onRecenter={recenterHead}
            onExitStereo={handleExitStereo}
            launcherOverlay={leftEyeOverlays}
            renderWindowContent={renderWindowContent}
          />
          <SpatialViewport
            eye={1}
            eyeWidth={eyeWidth}
            eyeHeight={eyeHeight}
            head={head}
            windows={windows}
            topWindowId={topWindowId}
            carriedWindowId={carriedId}
            carryScreenOffset={carryScreenOffset}
            settings={settings}
            envImage={settings.environment === 'camera' ? undefined : currentEnv.image}
            envName={currentEnv.name}
            cameraStream={cameraStream}
            cameraStatus={cameraState.status}
            cameraError={cameraState.error}
            onFocusWindow={focusWindow}
            onCloseWindow={closeWindow}
            onMinimizeWindow={minimizeWindow}
            onToggleFollowWindow={toggleFollowWindow}
            onBringToCenter={bringToCenter}
            onCarryStart={handleCarryStart}
            onResizeStart={handleResizeStart}
            onAdjustDepth={handleAdjustDepth}
            onToggleLauncher={toggleLauncher}
            onToggleHandTracking={handleToggleHandStereo}
            onToggleCameraEnv={handleToggleCameraEnv}
            onSwitchCameraFacing={handleSwitchCameraFacing}
            onRetryCamera={handleRetryCamera}
            onReturnToRoom={handleReturnToRoom}
            onOpenYoutube={handleOpenYoutube}
            onToggleAirWrite={toggleAirWrite}
            onToggleShams={toggleShams}
            onRecenter={recenterHead}
            onExitStereo={handleExitStereo}
            launcherOverlay={rightEyeOverlays}
            renderWindowContent={renderWindowContent}
          />
        </div>
      ) : (
        <SpatialViewport
          eye={0}
          eyeWidth={eyeWidth}
          eyeHeight={eyeHeight}
          head={head}
          windows={windows}
          topWindowId={topWindowId}
          carriedWindowId={carriedId}
          carryScreenOffset={carryScreenOffset}
          settings={settings}
          envImage={settings.environment === 'camera' ? undefined : currentEnv.image}
          envName={currentEnv.name}
          cameraStatus={cameraState.status}
          cameraError={cameraState.error}
          onFocusWindow={focusWindow}
          onCloseWindow={closeWindow}
          onMinimizeWindow={minimizeWindow}
          onToggleFollowWindow={toggleFollowWindow}
          onBringToCenter={bringToCenter}
          onCarryStart={handleCarryStart}
          onResizeStart={handleResizeStart}
          onAdjustDepth={handleAdjustDepth}
          onSwitchCameraFacing={handleSwitchCameraFacing}
          onRetryCamera={handleRetryCamera}
          onReturnToRoom={handleReturnToRoom}
          renderWindowContent={renderWindowContent}
        />
      )}

      {/* Iconic visionOS Minimal Top Edge Control Center Trigger */}
      {!settings.stereo && (
        <header className="pointer-events-none fixed inset-x-0 top-3 z-[960] flex items-center justify-between px-3 sm:px-4">
          <div className="pointer-events-auto flex items-center gap-1.5">
            <div className="vision-glass-dock flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 text-xs sm:px-3.5">
              <span className="font-semibold tracking-tight text-white">VRPass</span>
              <span className="hidden font-semibold tracking-tight text-white sm:inline">Spatial</span>
              <span className="hidden text-white/40 sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="hidden text-white/85 sm:inline">{currentEnv.name}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = settings.environment === 'camera' ? 'room' : 'camera';
                updateSettings(
                  next === 'camera'
                    ? { environment: 'camera', cameraFacing: 'environment', immersion: 0 }
                    : { environment: 'room' },
                );
                showToast(
                  next === 'camera'
                    ? 'جارٍ تشغيل الكاميرا الخلفية لرؤية أمامك'
                    : 'تمت العودة لبيئة الغرفة',
                );
              }}
              aria-pressed={settings.environment === 'camera'}
              title="تشغيل الكاميرا الخلفية لرؤية الواقع أمامك مباشرة"
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                settings.environment === 'camera'
                  ? 'bg-amber-400 text-slate-950 shadow-lg hover:bg-amber-300'
                  : 'vision-glass-dock text-white hover:bg-white/25'
              }`}
            >
              <Camera className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {settings.environment === 'camera' ? 'إيقاف الكاميرا' : 'رؤية أمامي'}
              </span>
            </button>
            <PWAInstallButton variant="header" />
          </div>

          <button
            type="button"
            onClick={() => {
              setLauncherOpen(false);
              setControlCenterOpen((v) => !v);
            }}
            aria-label="مركز التحكم"
            aria-expanded={controlCenterOpen}
            title="مركز التحكم (البيئة · الانغماس · الكاميرا · الصوت)"
            className="vision-glass-dock pointer-events-auto flex h-7 w-14 items-center justify-center rounded-full text-white/90 transition-all hover:w-16 hover:bg-white/25"
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-200 ${
                controlCenterOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          <button
            type="button"
            onClick={recenterHead}
            title="انقر لإعادة تمركز النظر (R) — دوران كامل 360°"
            className="vision-glass-dock pointer-events-auto flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/20"
          >
            <Compass className="h-3.5 w-3.5 shrink-0" />
            <span className="font-mono tabular-nums" dir="ltr">
              {Math.round(normalizeYaw360(head.yaw))}°
            </span>
            <span className="hidden text-white/80 sm:inline">
              {formatCompassDirection(head.yaw)}
            </span>
            <span
              aria-hidden="true"
              className="relative hidden h-2 w-12 overflow-hidden rounded-full bg-white/15 md:inline-block"
            >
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
          </button>
        </header>
      )}

      {/* Quiet Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="vision-glass-dock pointer-events-none fixed left-1/2 top-12 z-[990] -translate-x-1/2 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-medium text-white"
        >
          {toast}
        </div>
      )}

      {/* visionOS Floating Control Center Orb Panel */}
      <ControlCenter
        open={controlCenterOpen}
        settings={settings}
        volume={volume}
        headYaw={head.yaw}
        onClose={() => setControlCenterOpen(false)}
        onUpdateSettings={updateSettings}
        onVolumeChange={handleVolumeChange}
        onToggleGyro={handleToggleGyro}
        onRecenter={recenterHead}
        onEnterHeadsetAR={handleEnterHeadsetAR}
      />

      {/* Vision Pro Floating Home App Orb Constellation (mono mode; stereo renders inside each eye) */}
      {!settings.stereo && (
        <HomeLauncher
          open={launcherOpen}
          shortcuts={shortcuts}
          activeEnvironment={settings.environment}
          onOpenApp={openApp}
          onOpenShortcut={handleOpenShortcut}
          onSelectEnvironment={handleSelectEnvironment}
          onClose={closeLauncher}
        />
      )}

      {/* Floating Air Keyboard & 60 FPS Air Draw Canvas (mono mode; stereo renders inside each eye) */}
      {!settings.stereo && (
        <AirWriteOverlay
          open={airWriteOpen}
          mode={airWriteMode}
          stereo={settings.stereo}
          activeInputRef={activeInputRef}
          handFrameListenerRef={handFrameListenerRef}
          onChangeMode={setAirWriteMode}
          onSaveTextToNotes={handleSaveAirNote}
          onClose={closeAirWrite}
          onNotify={showToast}
        />
      )}

      {/* Shams Al-Din Voice & AI Assistant (mono mode stays mounted for background wake word) */}
      {!settings.stereo && (
        <ShamsAssistant
          open={shamsOpen}
          systemContext={shamsContext}
          onOpen={openShams}
          onClose={closeShams}
          onExecuteAction={handleShamsAction}
          onNotify={showToast}
        />
      )}

      {/* Bottom Spatial Dock */}
      <SpatialDock
        launcherOpen={launcherOpen}
        airWriteOpen={airWriteOpen}
        shamsOpen={shamsOpen}
        windows={windows}
        settings={settings}
        isFullscreen={isFullscreen}
        onToggleLauncher={toggleLauncher}
        onToggleAirWrite={toggleAirWrite}
        onToggleShams={toggleShams}
        onRestoreWindow={focusWindow}
        onRecenter={recenterHead}
        onToggleStereo={handleToggleStereo}
        onToggleHandTracking={handleToggleHandStereo}
        onToggleCameraEnv={handleToggleCameraEnv}
        onSwitchCameraFacing={handleSwitchCameraFacing}
        onEnterHeadsetAR={handleEnterHeadsetAR}
        onOpenSettings={handleOpenSettings}
        onToggleFullscreen={handleToggleFullscreen}
      />
    </main>
  );
}
