import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Camera,
  Check,
  Crosshair,
  Hand,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Shield,
  Skull,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { TacticalAudioEngine } from '../utils/tacticalAudio';
import {
  ARENA_HALF_SIZE,
  buildTacticalCompound,
  createEnemyOperative,
  createFirstPersonKnife,
  createFirstPersonPistol,
  disposeSharedEnemyAssets,
  type CoverBox,
  type EnemyRig,
} from '../utils/tacticalModels';
import { HAND_BONES } from '../utils/gestureEngine';
import {
  DEFAULT_GESTURE_PROFILE,
  applyReloadAction,
  beginReloadSequence,
  computeDamage,
  computeHandCameraSteering,
  computeHandWeaponOffset,
  createGunFireState,
  createHandReloadMotionState,
  createInitialAmmoState,
  detectHandReloadAction,
  firePistolRound,
  getDisplayAmmo,
  getReloadStagePromptAr,
  getWaveEnemyCount,
  getWaveEnemyHp,
  learnMotionFromHistory,
  processGunFireGesture,
  sanitizeGestureProfile,
  type GameHandSample,
  type GunFireState,
  type HandGestureProfile,
  type PistolAmmoState,
  type ReloadAction,
  type WeaponType,
} from '../utils/tacticalReload';
import { createTacticalTextures } from '../utils/tacticalTextures';

const GESTURE_PROFILE_STORAGE_KEY = 'vrpass_shooter_gesture_profile_v1';
const MAX_SHELLS = 18;
const MAX_SPARKS = 28;
const MAX_TRACERS = 12;
const MAX_DROPPED_MAGS = 4;

const INDEX_BONE_INDICES = new Set<number>([
  HAND_BONES.findIndex(([a, b]) => a === 5 && b === 6),
  HAND_BONES.findIndex(([a, b]) => a === 6 && b === 7),
  HAND_BONES.findIndex(([a, b]) => a === 7 && b === 8),
]);
const INDEX_JOINTS = new Set<number>([5, 6, 7, 8]);

type CalibrationStep = 'trigger' | 'eject' | 'insert' | 'rack';
const CALIBRATION_ORDER: ReadonlyArray<CalibrationStep> = ['trigger', 'eject', 'insert', 'rack'];

const CALIBRATION_COPY: Record<
  CalibrationStep,
  { title: string; instruction: string; hint: string }
> = {
  trigger: {
    title: '١. حركة الإطلاق (الزناد / الإبهام / الارتداد)',
    instruction: 'أمسك المسدس بيديك أمام الكاميرا ثم اثنِ السبابة أو أنزل الإبهام أو ارفع الفوهة بخفة، ثم اضغط حفظ عند أعلى قراءة.',
    hint: 'يدعم النظام الإطلاق بالسبابة، خفض الإبهام، أو حركة الارتداد السريعة للأعلى',
  },
  eject: {
    title: '٢. حركة إخراج المخزن',
    instruction: 'أبعد يدك المساعدة للخارج أو أنزلها للأسفل لإخراج المخزن الفارغ.',
    hint: 'يلتقط النظام حركة اليد للأسفل أو فتح اليدين بعيداً عن بعضهما',
  },
  insert: {
    title: '٣. حركة إدخال مخزن جديد',
    instruction: 'ارفع يدك المساعدة للأعلى أو قرّبها إلى قبضة المسدس لإدخال المخزن.',
    hint: 'يلتقط النظام الحركة الصاعدة أو ضم اليدين معاً',
  },
  rack: {
    title: '٤. حركة سحب الأجزاء',
    instruction: 'اسحب يدك المساعدة جانباً أو للخلف لتلقيم المسدس.',
    hint: 'بإمكانك السحب يميناً أو يساراً وسيتعرّف عليهما تلقائياً',
  },
};

function loadGestureProfile(): HandGestureProfile {
  try {
    const raw = window.localStorage.getItem(GESTURE_PROFILE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GESTURE_PROFILE };
    return sanitizeGestureProfile(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_GESTURE_PROFILE };
  }
}

function saveGestureProfile(profile: HandGestureProfile): void {
  try {
    window.localStorage.setItem(GESTURE_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota / private mode failures
  }
}

interface ShooterGameAppProps {
  handTracking: boolean;
  cameraStream?: MediaStream | null;
  cameraFacing?: 'environment' | 'user';
  cameraStatus?: 'idle' | 'loading' | 'loading_model' | 'active' | 'error';
  cameraError?: string;
  onEnableHandTracking?: () => void;
  onSwitchCameraFacing?: () => void;
  onRetryCamera?: () => void;
  gameHandListenerRef?: MutableRefObject<((sample: GameHandSample | null) => void) | null>;
}

const IN_GAME_JOINT_COUNT = 21;
const IN_GAME_FINGERTIPS = new Set([4, 8, 12, 16, 20]);

interface InGameHandNodes {
  group: SVGGElement | null;
  bones: Array<SVGLineElement | null>;
  joints: Array<SVGCircleElement | null>;
}

function emptyHandNodes(): InGameHandNodes {
  return {
    group: null,
    bones: new Array(HAND_BONES.length).fill(null),
    joints: new Array(IN_GAME_JOINT_COUNT).fill(null),
  };
}

type GamePhase = 'title' | 'playing' | 'gameover';

interface EnemyEntity {
  id: number;
  rig: EnemyRig;
  hp: number;
  maxHp: number;
  isRusher: boolean;
  speed: number;
  strafeDir: number;
  strafeTimer: number;
  attackCooldown: number;
  telegraphTimer: number;
  staggerTimer: number;
  dead: boolean;
  deathTimer: number;
  walkPhase: number;
}

interface ShellCasing {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  bounced: boolean;
}

interface TracerLine {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface SparkBurst {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

interface DroppedMag {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
}

interface HudSnapshot {
  phase: GamePhase;
  hp: number;
  maxHp: number;
  wave: number;
  remaining: number;
  kills: number;
  score: number;
  weapon: WeaponType;
  ammo: PistolAmmoState;
  hitMarker: 'none' | 'body' | 'head';
  damageFlash: number;
  muted: boolean;
  handDetected: boolean;
  handCount: number;
  turnStrength: number;
  triggerPull: number;
  reloadFeedback: string;
  waveBanner: string;
}

const SPAWN_RING: ReadonlyArray<[number, number]> = [
  [-17, -17],
  [0, -18.5],
  [17, -16],
  [-18.5, 0],
  [18.5, 0],
  [-16, 17],
  [0, 18.5],
  [16, 17],
];

// Reusable math scratch objects (zero GC allocations inside render loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _centerNdc = new THREE.Vector2(0, 0);

function collideWithCovers(x: number, z: number, radius: number, covers: CoverBox[]): [number, number] {
  let nx = Math.max(-ARENA_HALF_SIZE + radius, Math.min(ARENA_HALF_SIZE - radius, x));
  let nz = Math.max(-ARENA_HALF_SIZE + radius, Math.min(ARENA_HALF_SIZE - radius, z));
  for (const c of covers) {
    const closestX = Math.max(c.minX, Math.min(nx, c.maxX));
    const closestZ = Math.max(c.minZ, Math.min(nz, c.maxZ));
    const dx = nx - closestX;
    const dz = nz - closestZ;
    const dSq = dx * dx + dz * dz;
    if (dSq < radius * radius) {
      const dist = Math.sqrt(dSq) || 0.001;
      if (dSq > 0.00001) {
        nx = closestX + (dx / dist) * radius;
        nz = closestZ + (dz / dist) * radius;
      } else {
        // Push out along shallowest axis
        const penL = Math.abs(nx - c.minX);
        const penR = Math.abs(c.maxX - nx);
        const penT = Math.abs(nz - c.minZ);
        const penB = Math.abs(c.maxZ - nz);
        const minPen = Math.min(penL, penR, penT, penB);
        if (minPen === penL) nx = c.minX - radius;
        else if (minPen === penR) nx = c.maxX + radius;
        else if (minPen === penT) nz = c.minZ - radius;
        else nz = c.maxZ + radius;
      }
    }
  }
  return [nx, nz];
}

class ShooterErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'حدث خطأ غير متوقع في العرض ثلاثي الأبعاد.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ShooterGameApp boundary caught:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="flex h-full w-full flex-col items-center justify-center bg-[#161311] p-6 text-center text-white"
        >
          <div className="max-w-sm rounded-3xl border border-amber-400/35 bg-[rgba(18,16,14,0.92)] p-6 shadow-2xl">
            <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-amber-400" />
            <h2 className="text-lg font-black">توقّف محرك الرسوميات مؤقتاً</h2>
            <p className="mt-2 text-xs leading-relaxed text-white/75">
              تعذّر تشغيل المشهد ثلاثي الأبعاد على هذا الجهاز حالياً. اضغط إعادة المحاولة لتشغيل اللعبة بأمان.
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2 text-xs font-extrabold text-black hover:bg-amber-400"
            >
              <RotateCcw className="h-4 w-4" />
              إعادة تشغيل اللعبة
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function ShooterGameAppInner({
  handTracking,
  cameraStream = null,
  cameraFacing = 'user',
  cameraStatus = 'idle',
  cameraError,
  onEnableHandTracking,
  onSwitchCameraFacing,
  onRetryCamera,
  gameHandListenerRef,
}: ShooterGameAppProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<TacticalAudioEngine | null>(null);
  const handSvgRefs = useRef<[InGameHandNodes, InGameHandNodes]>([
    emptyHandNodes(),
    emptyHandNodes(),
  ]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  // Show compact mirrored camera preview by default so players instantly confirm hands are in frame!
  const [showHandCam, setShowHandCam] = useState(true);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [engineKey, setEngineKey] = useState(0);

  // Learned personal gesture profile (trigger pull + 3 reload gestures)
  const [gestureProfile, setGestureProfile] = useState<HandGestureProfile>(() => loadGestureProfile());
  const gestureProfileRef = useRef<HandGestureProfile>(gestureProfile);
  useEffect(() => {
    gestureProfileRef.current = gestureProfile;
  }, [gestureProfile]);

  const [calibrating, setCalibrating] = useState(false);
  const [calStep, setCalStep] = useState<CalibrationStep>('trigger');
  const [calStatus, setCalStatus] = useState('');
  const [calTriggerLive, setCalTriggerLive] = useState(0);
  const [calTriggerPeak, setCalTriggerPeak] = useState(0);
  const calActiveRef = useRef(false);
  const calStepRef = useRef<CalibrationStep>('trigger');
  const calHistoryRef = useRef<Array<{ x: number; y: number; t: number }>>([]);
  const calLastIsSecondaryRef = useRef<boolean | undefined>(undefined);
  const calPeakRef = useRef(0);
  const calLastUiRef = useRef(0);

  useEffect(() => {
    calActiveRef.current = calibrating;
    calStepRef.current = calStep;
    calHistoryRef.current = [];
    if (calStep === 'trigger') {
      calPeakRef.current = 0;
      setCalTriggerPeak(0);
    }
    setCalStatus('');
  }, [calibrating, calStep]);

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    phase: 'title',
    hp: 100,
    maxHp: 100,
    wave: 1,
    remaining: 0,
    kills: 0,
    score: 0,
    weapon: 'pistol',
    ammo: createInitialAmmoState(),
    hitMarker: 'none',
    damageFlash: 0,
    muted: false,
    handDetected: false,
    handCount: 0,
    turnStrength: 0,
    triggerPull: 0,
    reloadFeedback: '',
    waveBanner: '',
  }));

  // Attach live MediaStream to optional corner hand-cam PiP (zero extra camera access!)
  useEffect(() => {
    const v = pipVideoRef.current;
    if (!v) return;
    if (cameraStream && handTracking && showHandCam) {
      v.srcObject = cameraStream;
      v.muted = true;
      v.play().catch(() => {});
    } else {
      v.srcObject = null;
    }
  }, [cameraStream, handTracking, showHandCam, hud.phase]);

  // Mutable simulation bridge (zero React re-renders per frame!)
  const simRef = useRef<{
    phase: GamePhase;
    hp: number;
    wave: number;
    kills: number;
    score: number;
    weapon: WeaponType;
    ammo: PistolAmmoState;
    startGame: () => void;
    switchWeapon: (w: WeaponType) => void;
    triggerAttack: (heavy?: boolean) => void;
    startReload: () => void;
    performReloadStep: (action: ReloadAction) => void;
    toggleMute: () => void;
    yaw: number;
    pitch: number;
    moveKeys: Set<string>;
    touchMove: { x: number; y: number };
    handMotion: ReturnType<typeof createHandReloadMotionState>;
    fireState: GunFireState;
    liveTriggerPull: number;
    handDetected: boolean;
    handCount: number;
    turnStrength: number;
    latestHand: GameHandSample | null;
    smoothAimX: number;
    smoothAimY: number;
    smoothAimRoll: number;
    smoothTriggerPull: number;
    reloadFeedbackText: string;
    reloadFeedbackUntil: number;
  }>({
    phase: 'title',
    hp: 100,
    wave: 1,
    kills: 0,
    score: 0,
    weapon: 'pistol',
    ammo: createInitialAmmoState(),
    startGame: () => {},
    switchWeapon: () => {},
    triggerAttack: () => {},
    startReload: () => {},
    performReloadStep: () => {},
    toggleMute: () => {},
    yaw: 0,
    pitch: 0,
    moveKeys: new Set<string>(),
    touchMove: { x: 0, y: 0 },
    handMotion: createHandReloadMotionState(),
    fireState: createGunFireState(),
    liveTriggerPull: 0,
    handDetected: false,
    handCount: 0,
    turnStrength: 0,
    latestHand: null,
    smoothAimX: 0.5,
    smoothAimY: 0.5,
    smoothAimRoll: 0,
    smoothTriggerPull: 0,
    reloadFeedbackText: '',
    reloadFeedbackUntil: 0,
  });

  const advanceCalibration = useCallback((step: CalibrationStep, nextProfile: HandGestureProfile, msg: string) => {
    setGestureProfile(nextProfile);
    saveGestureProfile(nextProfile);
    setCalStatus(msg);
    const idx = CALIBRATION_ORDER.indexOf(step);
    if (idx >= 0 && idx < CALIBRATION_ORDER.length - 1) {
      window.setTimeout(() => {
        setCalStep(CALIBRATION_ORDER[idx + 1]);
      }, 650);
    } else {
      window.setTimeout(() => {
        setCalibrating(false);
        setCalStep('trigger');
      }, 900);
    }
  }, []);

  const saveTriggerCalibration = useCallback(() => {
    const peak = Math.max(0.42, calPeakRef.current || simRef.current.liveTriggerPull);
    const learnedThreshold = Math.max(0.36, Math.min(0.82, peak * 0.78));
    const next: HandGestureProfile = {
      ...gestureProfileRef.current,
      triggerFireThreshold: learnedThreshold,
      calibrated: true,
    };
    advanceCalibration(
      'trigger',
      next,
      `تم حفظ حساسية سحب الزناد (${Math.round(learnedThreshold * 100)}%) ✓`,
    );
  }, [advanceCalibration]);

  const resetGestureProfile = useCallback(() => {
    const def = { ...DEFAULT_GESTURE_PROFILE };
    setGestureProfile(def);
    saveGestureProfile(def);
    setCalStep('trigger');
    setCalStatus('تمت إعادة الضبط للوضع الافتراضي.');
  }, []);

  // Subscribe to hand-tracking samples from HandTrackerOverlay
  useEffect(() => {
    if (!gameHandListenerRef) return;
    const listener = (sample: GameHandSample | null) => {
      const sim = simRef.current;
      sim.handDetected = Boolean(sample);
      sim.latestHand = sample;
      sim.handCount = sample?.handCount ?? (sample ? 1 : 0);
      const pull = sample?.triggerPull ?? 0;
      sim.liveTriggerPull = pull;

      // Calibration mode intercepts hand motion to learn the user's personal gestures!
      if (calActiveRef.current) {
        if (!sample) return;
        const step = calStepRef.current;
        if (step === 'trigger') {
          const combined = Math.max(pull, sample.thumbHammerDrop ?? 0);
          if (combined > calPeakRef.current) calPeakRef.current = combined;
          if (sample.t - calLastUiRef.current > 60) {
            calLastUiRef.current = sample.t;
            setCalTriggerLive(combined);
            setCalTriggerPeak(calPeakRef.current);
          }
        } else {
          const isSec = Boolean(sample.isSecondaryHand);
          if (
            calLastIsSecondaryRef.current !== undefined &&
            calLastIsSecondaryRef.current !== isSec
          ) {
            calHistoryRef.current = [];
          }
          calLastIsSecondaryRef.current = isSec;
          const hist = calHistoryRef.current
            .filter((p) => sample.t - p.t <= 640)
            .concat({ x: sample.x, y: sample.y, t: sample.t })
            .slice(-20);
          calHistoryRef.current = hist;
          const learned = learnMotionFromHistory(hist, 0.1);
          if (learned) {
            calHistoryRef.current = [];
            const next: HandGestureProfile = {
              ...gestureProfileRef.current,
              [step]: learned,
              calibrated: true,
            };
            const label =
              step === 'eject'
                ? 'تم تعلّم حركة إخراج المخزن ✓'
                : step === 'insert'
                  ? 'تم تعلّم حركة إدخال المخزن ✓'
                  : 'تم تعلّم حركة سحب الأجزاء ✓';
            advanceCalibration(step, next, label);
          }
        }
        return;
      }

      if (!sample || sim.phase !== 'playing') {
        sim.handMotion = createHandReloadMotionState();
        sim.fireState = createGunFireState();
        sim.turnStrength = 0;
        sim.liveTriggerPull = 0;
        return;
      }

      const profile = gestureProfileRef.current;

      // If pistol is reloading, read real-world hand motion gestures (down/up/rack + two-hand separation)!
      if (sim.weapon === 'pistol' && sim.ammo.stage !== 'ready') {
        const res = detectHandReloadAction(sim.handMotion, sample, sim.ammo.stage, profile);
        sim.handMotion = res.nextMotion;
        if (res.action) {
          sim.performReloadStep(res.action);
        }
        sim.fireState = createGunFireState();
        return;
      }

      sim.handMotion = createHandReloadMotionState();

      // Multi-modal front-facing gun fire detector (index curl + thumb drop + quick recoil flick + pinch!)
      const fireRes = processGunFireGesture(
        sim.fireState,
        sample,
        profile.triggerFireThreshold,
      );
      sim.fireState = fireRes.next;
      if (fireRes.fired && sim.ammo.stage === 'ready') {
        sim.triggerAttack(false);
        if (fireRes.reason === 'flick') {
          sim.reloadFeedbackText = 'إطلاق · حركة ارتداد ✓';
          sim.reloadFeedbackUntil = performance.now() + 450;
        } else if (fireRes.reason === 'thumb') {
          sim.reloadFeedbackText = 'إطلاق · إبهام ✓';
          sim.reloadFeedbackUntil = performance.now() + 450;
        } else if (fireRes.reason === 'trigger') {
          sim.reloadFeedbackText = 'إطلاق · زناد ✓';
          sim.reloadFeedbackUntil = performance.now() + 450;
        }
      }
    };
    gameHandListenerRef.current = listener;
    return () => {
      if (gameHandListenerRef.current === listener) {
        gameHandListenerRef.current = null;
      }
    };
  }, [gameHandListenerRef, advanceCalibration]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  }, []);

  // Main isolated Three.js engine lifecycle (re-mountable on WebGL context recovery!)
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    setWebglError(null);

    const audio = new TacticalAudioEngine();
    audioRef.current = audio;

    // Software WebGL detection per Three.js directives (only adjusts cost, never scene content!)
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(320, mount.clientWidth || 800);
    const height = Math.max(240, mount.clientHeight || 520);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        failIfMajorPerformanceCaveat: false,
      });
    } catch {
      setWebglError('تعذّر إنشاء محرك الرسوميات WebGL على هذا المتصفح.');
      audio.dispose();
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    const basePixelRatio = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.35);
    renderer.setPixelRatio(basePixelRatio);
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    let contextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      setWebglError('توقّف العرض ثلاثي الأبعاد مؤقتاً بسبب ضغط الذاكرة. اضغط إعادة التشغيل للمتابعة.');
    };
    const onContextRestored = () => {
      contextLost = false;
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9a7558);
    scene.fog = new THREE.FogExp2(0x8e6f56, 0.0175);

    // Mandatory Studio PMREM Environment Map so brushed gunmetal & knife gleam realistically!
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(68, width / height, 0.05, 220);
    camera.rotation.order = 'YXZ';
    camera.position.set(0, 1.68, 12);
    scene.add(camera);

    // Balanced Golden-Dusk Warm/Cool 3-Point Lighting Rig
    const hemi = new THREE.HemisphereLight(0x8cb0d9, 0x6b533b, 0.95);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffd09c, 2.35);
    sun.position.set(22, 28, -14);
    if (!isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.left = -28;
      sun.shadow.camera.right = 28;
      sun.shadow.camera.top = 28;
      sun.shadow.camera.bottom = -28;
      sun.shadow.camera.near = 2;
      sun.shadow.camera.far = 75;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.025;
    }
    scene.add(sun);

    const rim = new THREE.DirectionalLight(0x7ca2d4, 0.72);
    rim.position.set(-18, 14, 22);
    scene.add(rim);

    // Procedural PBR Textures & Compound Arena
    const textures = createTacticalTextures(renderer.capabilities.getMaxAnisotropy());
    const compound = buildTacticalCompound(scene, textures);

    // First-Person Weapons attached to camera rig + subtle metallic rim light for razor-sharp bevel sheen
    const weaponRig = new THREE.Group();
    camera.add(weaponRig);

    const weaponRimLight = new THREE.PointLight(0xffd7a8, 1.35, 3.5, 2);
    weaponRimLight.position.set(-0.35, 0.35, -0.15);
    weaponRig.add(weaponRimLight);

    const pistol = createFirstPersonPistol(textures);
    pistol.root.position.set(0.21, -0.155, -0.4);
    weaponRig.add(pistol.root);

    const knife = createFirstPersonKnife(textures);
    knife.root.position.set(0.24, -0.12, -0.36);
    knife.root.visible = false;
    weaponRig.add(knife.root);

    // Pre-allocated shared geometries & materials (ZERO per-shot geometry allocations!)
    const shellGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.026, 6);
    const shellMat = new THREE.MeshStandardMaterial({ color: 0xdfb254, roughness: 0.22, metalness: 0.95 });
    const magDropGeo = new THREE.BoxGeometry(0.044, 0.19, 0.07);
    const magDropMat = new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.4, metalness: 0.85 });
    const sparkGeo = new THREE.SphereGeometry(0.032, 5, 5);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, blending: THREE.AdditiveBlending });
    const bloodSparkMat = new THREE.MeshBasicMaterial({ color: 0xd9382e });
    const unitTracerGeo = new THREE.CylinderGeometry(0.008, 0.008, 1, 4);
    unitTracerGeo.rotateX(Math.PI / 2);

    const enemies: EnemyEntity[] = [];
    const shells: ShellCasing[] = [];
    const droppedMags: DroppedMag[] = [];
    const tracers: TracerLine[] = [];
    const sparks: SparkBurst[] = [];
    let nextWaveTimer: number | null = null;

    // Dynamic animation state
    let nextEnemyId = 1;
    let recoilKick = 0;
    let recoilPitch = 0;
    let slideKick = 0;
    let muzzleFlashTimer = 0;
    let knifeAnimTimer = 0;
    let knifeHeavy = false;
    let knifeDir = 1;
    let reloadAnimTimer = 0;
    let activeReloadAnim: ReloadAction | '' = '';
    let weaponSwapBlend = 0; // 0 = ready, 1 = dipping
    let walkBob = 0;
    let hitMarkerTimer = 0;
    let hitMarkerKind: 'none' | 'body' | 'head' = 'none';
    let damageFlash = 0;
    let waveBannerTimer = 0;
    let waveBannerText = '';
    let fireCooldown = 0;
    let lastHudSync = 0;
    let lastHudKey = '';

    const pushHud = (force = false) => {
      const now = performance.now();
      if (!force && now - lastHudSync < 85) return;
      const aliveCount = enemies.filter((e) => !e.dead).length;
      const sim = simRef.current;
      const hitKind = hitMarkerTimer > 0 ? hitMarkerKind : 'none';
      const banner = waveBannerTimer > 0 ? waveBannerText : '';
      const relFeedback = now < sim.reloadFeedbackUntil ? sim.reloadFeedbackText : '';
      const quantizedTurn = Math.round(sim.turnStrength * 5);
      const quantizedTrigger = Math.round(sim.smoothTriggerPull * 20);
      const quantizedDamage = Math.round(damageFlash * 10);
      const key = `${sim.phase}|${Math.round(sim.hp)}|${sim.wave}|${aliveCount}|${sim.kills}|${sim.score}|${sim.weapon}|${sim.ammo.magAmmo}|${sim.ammo.reserveMags}|${sim.ammo.stage}|${hitKind}|${quantizedDamage}|${audio.muted}|${sim.handDetected}|${sim.handCount}|${quantizedTurn}|${quantizedTrigger}|${relFeedback}|${banner}`;
      if (!force && key === lastHudKey) return;
      lastHudKey = key;
      lastHudSync = now;
      setHud({
        phase: sim.phase,
        hp: Math.max(0, Math.round(sim.hp)),
        maxHp: 100,
        wave: sim.wave,
        remaining: aliveCount,
        kills: sim.kills,
        score: sim.score,
        weapon: sim.weapon,
        ammo: { ...sim.ammo },
        hitMarker: hitKind,
        damageFlash,
        muted: audio.muted,
        handDetected: sim.handDetected,
        handCount: sim.handCount,
        turnStrength: sim.turnStrength,
        triggerPull: sim.smoothTriggerPull,
        reloadFeedback: relFeedback,
        waveBanner: banner,
      });
    };

    const spawnTracer = (from: THREE.Vector3, to: THREE.Vector3, colorHex: number, duration = 0.085) => {
      const dist = from.distanceTo(to);
      if (dist < 0.1) return;
      if (tracers.length >= MAX_TRACERS) {
        const oldest = tracers.shift();
        if (oldest) {
          scene.remove(oldest.mesh);
          oldest.mat.dispose();
        }
      }
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(unitTracerGeo, mat);
      mesh.scale.set(1, 1, dist);
      mesh.position.copy(from).lerp(to, 0.5);
      mesh.lookAt(to);
      scene.add(mesh);
      tracers.push({ mesh, mat, life: duration, maxLife: duration });
    };

    const spawnSparks = (pos: THREE.Vector3, isEnemy: boolean, count = 5) => {
      const allowed = Math.min(count, 8);
      for (let i = 0; i < allowed; i++) {
        if (sparks.length >= MAX_SPARKS) {
          const oldest = sparks.shift();
          if (oldest) scene.remove(oldest.mesh);
        }
        const mesh = new THREE.Mesh(sparkGeo, isEnemy ? bloodSparkMat : sparkMat);
        mesh.position.copy(pos);
        scene.add(mesh);
        sparks.push({
          mesh,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 4.5,
            1.4 + Math.random() * 3.2,
            (Math.random() - 0.5) * 4.5,
          ),
          life: 0.22 + Math.random() * 0.18,
        });
      }
    };

    const spawnShellCasing = () => {
      if (shells.length >= MAX_SHELLS) {
        const oldest = shells.shift();
        if (oldest) scene.remove(oldest.mesh);
      }
      pistol.ejectAnchor.getWorldPosition(_vecA);
      const mesh = new THREE.Mesh(shellGeo, shellMat);
      mesh.position.copy(_vecA);
      scene.add(mesh);
      _right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      _up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      const vel = new THREE.Vector3()
        .addScaledVector(_right, 2.4 + Math.random() * 0.9)
        .addScaledVector(_up, 1.9 + Math.random() * 0.6);
      shells.push({
        mesh,
        vel,
        rotVel: new THREE.Vector3(16 + Math.random() * 14, 8 + Math.random() * 10, 14),
        life: 3.0,
        bounced: false,
      });
      audio.playShellBounce(0.28 + Math.random() * 0.08);
    };

    const spawnDroppedMagazine = () => {
      if (droppedMags.length >= MAX_DROPPED_MAGS) {
        const oldest = droppedMags.shift();
        if (oldest) scene.remove(oldest.mesh);
      }
      pistol.magGroup.getWorldPosition(_vecA);
      const mesh = new THREE.Mesh(magDropGeo, magDropMat);
      mesh.position.copy(_vecA);
      mesh.quaternion.copy(camera.quaternion);
      scene.add(mesh);
      droppedMags.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.7, -1.3, (Math.random() - 0.5) * 0.5),
        rotVel: new THREE.Vector3(4.2, 2.1, -3.5),
        life: 4.0,
      });
    };

    const clearEnemies = () => {
      for (const e of enemies) {
        scene.remove(e.rig.root);
        e.rig.disposeUnique();
      }
      enemies.length = 0;
    };

    const clearEffects = () => {
      for (const s of shells) scene.remove(s.mesh);
      shells.length = 0;
      for (const m of droppedMags) scene.remove(m.mesh);
      droppedMags.length = 0;
      for (const tr of tracers) {
        scene.remove(tr.mesh);
        tr.mat.dispose();
      }
      tracers.length = 0;
      for (const sp of sparks) scene.remove(sp.mesh);
      sparks.length = 0;
    };

    const spawnWave = (wave: number) => {
      clearEnemies();
      const count = getWaveEnemyCount(wave);
      for (let i = 0; i < count; i++) {
        const [sx, sz] = SPAWN_RING[i % SPAWN_RING.length];
        const isRusher = i % 3 === 2;
        const maxHp = getWaveEnemyHp(wave, isRusher);
        const rig = createEnemyOperative(nextEnemyId, isRusher);
        rig.root.position.set(
          sx + (Math.random() - 0.5) * 2.5,
          0,
          sz + (Math.random() - 0.5) * 2.5,
        );
        scene.add(rig.root);
        enemies.push({
          id: nextEnemyId++,
          rig,
          hp: maxHp,
          maxHp,
          isRusher,
          speed: isRusher ? 3.5 : 2.15 + Math.min(0.8, wave * 0.12),
          strafeDir: Math.random() > 0.5 ? 1 : -1,
          strafeTimer: 1.5 + Math.random() * 2,
          attackCooldown: 1.1 + Math.random() * 1.4,
          telegraphTimer: 0,
          staggerTimer: 0,
          dead: false,
          deathTimer: 0,
          walkPhase: Math.random() * Math.PI * 2,
        });
      }
      waveBannerText = `الموجة ${wave}`;
      waveBannerTimer = 2.0;
      pushHud(true);
    };

    const startGame = () => {
      audio.unlock();
      if (nextWaveTimer != null) {
        window.clearTimeout(nextWaveTimer);
        nextWaveTimer = null;
      }
      const sim = simRef.current;
      sim.phase = 'playing';
      sim.hp = 100;
      sim.wave = 1;
      sim.kills = 0;
      sim.score = 0;
      sim.weapon = 'pistol';
      sim.ammo = createInitialAmmoState();
      sim.yaw = 0;
      sim.pitch = 0;
      sim.fireState = createGunFireState();
      camera.position.set(0, 1.68, 13.5);
      pistol.root.visible = true;
      knife.root.visible = false;
      pistol.magGroup.visible = true;
      damageFlash = 0;
      hitMarkerTimer = 0;
      clearEffects();
      spawnWave(1);
    };

    const switchWeapon = (nextW: WeaponType) => {
      const sim = simRef.current;
      if (sim.phase !== 'playing' || sim.weapon === nextW) return;
      audio.unlock();
      audio.playWeaponSwap();
      sim.weapon = nextW;
      weaponSwapBlend = 1.0;
      pistol.root.visible = nextW === 'pistol';
      knife.root.visible = nextW === 'knife';
      pushHud(true);
    };

    const damageEnemy = (enemy: EnemyEntity, dmg: number, hitZone: 'head' | 'body', hitPos: THREE.Vector3) => {
      if (enemy.dead) return;
      enemy.hp -= dmg;
      enemy.staggerTimer = 0.16;
      enemy.rig.hpBarGroup.visible = true;
      const ratio = Math.max(0, enemy.hp / enemy.maxHp);
      enemy.rig.hpBarFill.scale.x = Math.max(0.01, ratio);
      enemy.rig.hpBarFill.position.x = -(1 - ratio) * 0.29;

      spawnSparks(hitPos, true, hitZone === 'head' ? 8 : 5);
      hitMarkerKind = hitZone === 'head' ? 'head' : 'body';
      hitMarkerTimer = 0.22;
      audio.playHitMarker(hitZone === 'head');

      if (enemy.hp <= 0) {
        enemy.dead = true;
        enemy.deathTimer = 0;
        enemy.rig.hpBarGroup.visible = false;
        (enemy.rig.muzzleGlow.material as THREE.MeshBasicMaterial).opacity = 0;
        simRef.current.kills += 1;
        simRef.current.score += hitZone === 'head' ? 200 : simRef.current.weapon === 'knife' ? 180 : 100;

        // Check if wave cleared!
        const stillAlive = enemies.some((e) => !e.dead);
        if (!stillAlive) {
          simRef.current.wave += 1;
          simRef.current.hp = Math.min(100, simRef.current.hp + 25);
          simRef.current.ammo = {
            ...simRef.current.ammo,
            reserveMags: Math.min(8, simRef.current.ammo.reserveMags + 2),
          };
          if (nextWaveTimer != null) window.clearTimeout(nextWaveTimer);
          nextWaveTimer = window.setTimeout(() => {
            nextWaveTimer = null;
            if (!disposed && simRef.current.phase === 'playing') {
              spawnWave(simRef.current.wave);
            }
          }, 950);
        }
      }
      pushHud(true);
    };

    const triggerAttack = (heavy = false) => {
      const sim = simRef.current;
      if (sim.phase !== 'playing') return;
      audio.unlock();

      if (sim.weapon === 'knife') {
        if (knifeAnimTimer > 0.12) return;
        knifeAnimTimer = heavy ? 0.5 : 0.34;
        knifeHeavy = heavy;
        knifeDir = -knifeDir;
        audio.playKnifeSlash(heavy);

        // Close-quarters melee hit check
        const hitTargets = enemies.filter((e) => !e.dead).flatMap((e) => e.rig.hitMeshes);
        _raycaster.setFromCamera(_centerNdc, camera);
        _raycaster.far = heavy ? 3.5 : 3.0;
        const hits = _raycaster.intersectObjects(hitTargets, false);
        if (hits.length > 0) {
          const hit = hits[0];
          const eId = hit.object.userData.enemyId as number;
          const zone = (hit.object.userData.hitZone as 'head' | 'body') || 'body';
          const enemy = enemies.find((e) => e.id === eId);
          if (enemy) {
            audio.playKnifeHit();
            damageEnemy(enemy, computeDamage('knife', zone, heavy), zone, hit.point);
          }
        }
        return;
      }

      // Pistol fire
      if (fireCooldown > 0) return;
      const fire = firePistolRound(sim.ammo);
      sim.ammo = fire.next;
      if (fire.emptyClick) {
        audio.playEmptyClick();
        fireCooldown = 0.2;
        if (sim.ammo.stage === 'ready' && sim.ammo.reserveMags > 0) {
          const started = beginReloadSequence(sim.ammo);
          if (started.started) {
            sim.ammo = started.next;
          }
        }
        pushHud(true);
        return;
      }

      // Authentic firing sequence with two-handed grip recoil stabilization!
      const twoHanded = sim.handCount >= 2;
      const recoilScale = twoHanded ? 0.68 : 1.0;
      fireCooldown = 0.145;
      recoilKick = 1.0 * recoilScale;
      recoilPitch += 0.044 * recoilScale;
      slideKick = 1.0;
      muzzleFlashTimer = 0.055;
      audio.playGunshot();
      spawnShellCasing();

      // Raycast center crosshair against enemy hitboxes AND compound cover!
      _raycaster.setFromCamera(_centerNdc, camera);
      _raycaster.far = 120;
      const enemyMeshes = enemies.filter((e) => !e.dead).flatMap((e) => e.rig.hitMeshes);
      const allHits = _raycaster.intersectObjects([...enemyMeshes, ...compound.shootables], false);

      pistol.muzzleAnchor.getWorldPosition(_vecA);
      if (allHits.length > 0) {
        const hit = allHits[0];
        spawnTracer(_vecA, hit.point, 0xffd58a, 0.075);
        const eId = hit.object.userData.enemyId as number | undefined;
        if (eId != null) {
          const zone = (hit.object.userData.hitZone as 'head' | 'body') || 'body';
          const enemy = enemies.find((e) => e.id === eId);
          if (enemy) {
            damageEnemy(enemy, computeDamage('pistol', zone), zone, hit.point);
          }
        } else {
          spawnSparks(hit.point, false, 7);
        }
      } else {
        camera.getWorldDirection(_dir);
        _vecB.copy(camera.position).addScaledVector(_dir, 60);
        spawnTracer(_vecA, _vecB, 0xffd58a, 0.07);
      }

      // If last round emptied mag, auto-enter realistic reload prompt so hand gestures are ready!
      if (fire.lockedBack && sim.ammo.reserveMags > 0) {
        const startRel = beginReloadSequence(sim.ammo);
        if (startRel.started) {
          sim.ammo = startRel.next;
        }
      }
      pushHud(true);
    };

    const startReload = () => {
      const sim = simRef.current;
      if (sim.phase !== 'playing' || sim.weapon !== 'pistol') return;
      audio.unlock();
      if (sim.ammo.stage === 'ready') {
        const res = beginReloadSequence(sim.ammo);
        if (res.started) {
          sim.ammo = res.next;
          sim.handMotion = createHandReloadMotionState();
          pushHud(true);
        }
      } else if (sim.ammo.stage === 'need_eject') {
        performReloadStep('eject');
      } else if (sim.ammo.stage === 'need_insert') {
        performReloadStep('insert');
      } else if (sim.ammo.stage === 'need_rack') {
        performReloadStep('rack');
      }
    };

    const performReloadStep = (action: ReloadAction) => {
      const sim = simRef.current;
      if (sim.phase !== 'playing' || sim.weapon !== 'pistol') return;
      const res = applyReloadAction(sim.ammo, action);
      if (!res.accepted) return;
      sim.ammo = res.next;
      activeReloadAnim = action;
      reloadAnimTimer = action === 'rack' ? 0.38 : 0.34;
      if (action === 'eject') {
        audio.playMagEject();
        pistol.magGroup.visible = false;
        spawnDroppedMagazine();
        sim.reloadFeedbackText = 'تم إخراج المخزن ✓';
      } else if (action === 'insert') {
        audio.playMagInsert();
        pistol.magGroup.visible = true;
        sim.reloadFeedbackText = 'تم إدخال المخزن ✓';
      } else if (action === 'rack') {
        audio.playSlideRack();
        sim.reloadFeedbackText = 'تم سحب الأجزاء ✓';
      }
      sim.reloadFeedbackUntil = performance.now() + 950;
      pushHud(true);
    };

    const toggleMute = () => {
      audio.muted = !audio.muted;
      pushHud(true);
    };

    simRef.current.startGame = startGame;
    simRef.current.switchWeapon = switchWeapon;
    simRef.current.triggerAttack = triggerAttack;
    simRef.current.startReload = startReload;
    simRef.current.performReloadStep = performReloadStep;
    simRef.current.toggleMute = toggleMute;

    // Input handling: pointer lock OR smooth drag-to-look (works inside sandboxed iframes & mobile!)
    const dom = renderer.domElement;
    let draggingLook = false;
    let lastPtrX = 0;
    let lastPtrY = 0;

    const onMouseMove = (e: MouseEvent) => {
      if (simRef.current.phase !== 'playing') return;
      if (document.pointerLockElement === dom) {
        simRef.current.yaw -= e.movementX * 0.0024;
        simRef.current.pitch = Math.max(-0.85, Math.min(0.85, simRef.current.pitch - e.movementY * 0.0024));
      } else if (draggingLook) {
        const dx = e.clientX - lastPtrX;
        const dy = e.clientY - lastPtrY;
        lastPtrX = e.clientX;
        lastPtrY = e.clientY;
        simRef.current.yaw -= dx * 0.0045;
        simRef.current.pitch = Math.max(-0.85, Math.min(0.85, simRef.current.pitch - dy * 0.0045));
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (simRef.current.phase !== 'playing') return;
      audio.unlock();
      if (e.button === 2) {
        // Right click performs heavy knife stab or reload action
        if (simRef.current.weapon === 'knife') triggerAttack(true);
        else startReload();
        return;
      }
      if (document.pointerLockElement !== dom) {
        // Request pointer lock cleanly if supported; ignore rejections inside iframe
        try {
          dom.requestPointerLock?.();
        } catch {
          // fallback drag look active
        }
        draggingLook = true;
        lastPtrX = e.clientX;
        lastPtrY = e.clientY;
      }
      triggerAttack(false);
    };

    const onMouseUp = () => {
      draggingLook = false;
    };

    const onWheel = (e: WheelEvent) => {
      if (simRef.current.phase !== 'playing') return;
      if (Math.abs(e.deltaY) > 4) {
        switchWeapon(simRef.current.weapon === 'pistol' ? 'knife' : 'pistol');
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const sim = simRef.current;
      const code = e.code;
      sim.moveKeys.add(code);
      if (sim.phase !== 'playing') return;
      if (code === 'KeyR') {
        e.preventDefault();
        startReload();
      } else if (code === 'ArrowDown' && sim.ammo.stage === 'need_eject') {
        e.preventDefault();
        performReloadStep('eject');
      } else if (code === 'ArrowUp' && sim.ammo.stage === 'need_insert') {
        e.preventDefault();
        performReloadStep('insert');
      } else if ((code === 'ArrowRight' || code === 'ArrowLeft') && sim.ammo.stage === 'need_rack') {
        e.preventDefault();
        performReloadStep('rack');
      } else if (code === 'KeyQ') {
        switchWeapon(sim.weapon === 'pistol' ? 'knife' : 'pistol');
      } else if (code === 'Digit1') {
        switchWeapon('pistol');
      } else if (code === 'Digit2') {
        switchWeapon('knife');
      } else if (code === 'Space') {
        e.preventDefault();
        triggerAttack(false);
      } else if (code === 'KeyE') {
        if (sim.weapon === 'knife') triggerAttack(true);
        else switchWeapon('knife');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      simRef.current.moveKeys.delete(e.code);
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    dom.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    dom.addEventListener('wheel', onWheel, { passive: true });
    dom.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // Pre-warm shaders once on GPU
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // ResizeObserver keeps viewport razor-sharp inside resizable spatial glass windows!
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(320, Math.floor(entry.contentRect.width));
        const h = Math.max(240, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    ro.observe(mount);

    // Seed a calm preview squad on the title screen so the live 3D background looks cinematic!
    spawnWave(1);
    waveBannerTimer = 0;

    let pageHidden = document.hidden;
    const onVisChange = () => {
      pageHidden = document.hidden;
    };
    document.addEventListener('visibilitychange', onVisChange);

    // Continuous game loop with proper software-WebGL afterDraw pacing + context-loss protection
    let disposed = false;
    let frameId = 0;
    let lastTs = performance.now();

    function afterDraw(cb: () => void) {
      if (disposed || contextLost) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || gl.isContextLost?.()) return;
      let sync: WebGLSync | null = null;
      try {
        sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) ?? null;
        gl.flush();
      } catch {
        return;
      }
      const poll = () => {
        if (disposed || contextLost || gl.isContextLost?.()) {
          if (sync) {
            try { gl.deleteSync(sync); } catch { /* noop */ }
          }
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    }

    const tick = () => {
      if (disposed || contextLost) return;
      if (pageHidden) {
        frameId = window.setTimeout(tick, 200);
        return;
      }
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const t = now * 0.001;

      const sim = simRef.current;

      if (fireCooldown > 0) fireCooldown -= dt;
      if (hitMarkerTimer > 0) hitMarkerTimer -= dt;
      if (damageFlash > 0) damageFlash = Math.max(0, damageFlash - dt * 2.4);
      if (waveBannerTimer > 0) waveBannerTimer -= dt;
      if (weaponSwapBlend > 0) weaponSwapBlend = Math.max(0, weaponSwapBlend - dt * 4.5);

      // Gentle cinematic camera sway on title screen
      let moving = false;
      if (sim.phase === 'title') {
        camera.position.set(Math.sin(t * 0.25) * 2.5, 1.78, 12.5 + Math.cos(t * 0.2) * 1.1);
        camera.rotation.set(-0.04, Math.sin(t * 0.18) * 0.24, 0);
      } else if (sim.phase === 'playing') {
        // Player movement (WASD + Arrows when not reloading + touch pad)
        let fwd = 0;
        let str = 0;
        if (sim.moveKeys.has('KeyW') || (sim.ammo.stage === 'ready' && sim.moveKeys.has('ArrowUp'))) fwd += 1;
        if (sim.moveKeys.has('KeyS') || (sim.ammo.stage === 'ready' && sim.moveKeys.has('ArrowDown'))) fwd -= 1;
        if (sim.moveKeys.has('KeyD') || (sim.ammo.stage === 'ready' && sim.moveKeys.has('ArrowRight'))) str += 1;
        if (sim.moveKeys.has('KeyA') || (sim.ammo.stage === 'ready' && sim.moveKeys.has('ArrowLeft'))) str -= 1;
        fwd += sim.touchMove.y;
        str += sim.touchMove.x;

        if (Math.abs(fwd) > 0.01 || Math.abs(str) > 0.01) {
          moving = true;
          const mag = Math.hypot(fwd, str) || 1;
          fwd /= Math.max(1, mag);
          str /= Math.max(1, mag);
          const speed = sim.weapon === 'knife' ? 6.4 : 5.2;
          const sinY = Math.sin(sim.yaw);
          const cosY = Math.cos(sim.yaw);
          const vx = (-sinY * fwd + cosY * str) * speed * dt;
          const vz = (-cosY * fwd - sinY * str) * speed * dt;
          const [cx, cz] = collideWithCovers(camera.position.x + vx, camera.position.z + vz, 0.55, compound.covers);
          camera.position.x = cx;
          camera.position.z = cz;
          walkBob += dt * (sim.weapon === 'knife' ? 11 : 9);
        }

        // Natural hand-steered camera turning: hand RIGHT -> turn RIGHT, hand LEFT -> turn LEFT!
        const liveHand = sim.latestHand;
        const twoHandedGrip = sim.handCount >= 2;
        if (liveHand && sim.handDetected) {
          const targetAimX = liveHand.aimX ?? liveHand.x;
          const targetAimY = liveHand.aimY ?? liveHand.y;
          const targetRoll = liveHand.aimRoll ?? 0;
          sim.smoothAimX = THREE.MathUtils.damp(sim.smoothAimX, targetAimX, 24, dt);
          sim.smoothAimY = THREE.MathUtils.damp(sim.smoothAimY, targetAimY, 24, dt);
          sim.smoothAimRoll = THREE.MathUtils.damp(sim.smoothAimRoll, targetRoll, 22, dt);
          sim.smoothTriggerPull = THREE.MathUtils.damp(sim.smoothTriggerPull, sim.liveTriggerPull, 26, dt);

          const steer = computeHandCameraSteering(sim.smoothAimX, sim.smoothAimY, dt);
          sim.yaw += steer.yawDelta;
          sim.turnStrength = steer.turnStrength;
          sim.pitch = THREE.MathUtils.damp(sim.pitch, steer.pitchTarget, 6.2, dt);
        } else {
          sim.turnStrength = 0;
          sim.smoothAimX = THREE.MathUtils.damp(sim.smoothAimX, 0.5, 6, dt);
          sim.smoothAimY = THREE.MathUtils.damp(sim.smoothAimY, 0.5, 6, dt);
          sim.smoothAimRoll = THREE.MathUtils.damp(sim.smoothAimRoll, 0, 6, dt);
          sim.smoothTriggerPull = THREE.MathUtils.damp(sim.smoothTriggerPull, 0, 12, dt);
        }

        recoilPitch = THREE.MathUtils.damp(recoilPitch, 0, 12, dt);
        camera.rotation.set(sim.pitch + recoilPitch * 0.45, sim.yaw, recoilKick * 0.012);
        camera.position.y = 1.68 + (moving ? Math.sin(walkBob) * 0.04 : 0);

        // Update live in-game 21-point optical hands overlay (synced with recoil kick + index trigger highlight!)
        const recoilShiftY = recoilKick * 0.042;
        const trigPull = sim.smoothTriggerPull;
        const drawHand = (
          nodes: InGameHandNodes,
          lms: Array<{ x: number; y: number }> | undefined,
          isPrimary: boolean,
        ) => {
          if (!nodes.group) return;
          if (!lms || lms.length < IN_GAME_JOINT_COUNT) {
            nodes.group.style.opacity = '0';
            return;
          }
          nodes.group.style.opacity = '1';
          const baseStroke =
            recoilKick > 0.25
              ? 'rgba(251,191,36,0.92)'
              : isPrimary
                ? 'rgba(56,189,248,0.68)'
                : 'rgba(52,211,153,0.75)';
          const baseFill =
            recoilKick > 0.25
              ? '#fde68a'
              : isPrimary
                ? 'rgba(224,242,254,0.88)'
                : 'rgba(167,243,208,0.9)';
          const triggerHotColor = trigPull >= gestureProfileRef.current.triggerFireThreshold
            ? '#ef4444'
            : trigPull > 0.28
              ? '#fbbf24'
              : baseStroke;
          for (let i = 0; i < HAND_BONES.length; i++) {
            const line = nodes.bones[i];
            if (!line) continue;
            const [a, b] = HAND_BONES[i];
            line.setAttribute('x1', (lms[a].x * 100).toFixed(1));
            line.setAttribute('y1', ((lms[a].y - recoilShiftY) * 100).toFixed(1));
            line.setAttribute('x2', (lms[b].x * 100).toFixed(1));
            line.setAttribute('y2', ((lms[b].y - recoilShiftY) * 100).toFixed(1));
            const nextStroke = isPrimary && INDEX_BONE_INDICES.has(i) ? triggerHotColor : baseStroke;
            if (line.getAttribute('stroke') !== nextStroke) {
              line.setAttribute('stroke', nextStroke);
            }
          }
          for (let i = 0; i < IN_GAME_JOINT_COUNT; i++) {
            const dot = nodes.joints[i];
            if (!dot) continue;
            dot.setAttribute('cx', (lms[i].x * 100).toFixed(1));
            dot.setAttribute('cy', ((lms[i].y - recoilShiftY) * 100).toFixed(1));
            const nextFill = isPrimary && INDEX_JOINTS.has(i) && trigPull > 0.28 ? triggerHotColor : baseFill;
            if (dot.getAttribute('fill') !== nextFill) {
              dot.setAttribute('fill', nextFill);
            }
          }
        };
        drawHand(handSvgRefs.current[0], liveHand?.primaryLandmarks, true);
        drawHand(handSvgRefs.current[1], liveHand?.secondaryLandmarks, false);

        // Compute synchronized weapon & 3D gloved hand motion + recoil kickback
        const handSync = computeHandWeaponOffset(
          sim.smoothAimX,
          sim.smoothAimY,
          sim.smoothAimRoll,
          recoilKick,
          twoHandedGrip,
        );
        (simRef.current as unknown as { _handSync: typeof handSync })._handSync = handSync;
      }

      // First-Person Weapon Kinematics (hand-synced aim/tilt, trigger squeeze, recoil, slide lock-back, reload!)
      recoilKick = THREE.MathUtils.damp(recoilKick, 0, 16, dt);
      slideKick = THREE.MathUtils.damp(slideKick, 0, 22, dt);
      if (reloadAnimTimer > 0) reloadAnimTimer = Math.max(0, reloadAnimTimer - dt);

      const bobX = moving ? Math.cos(walkBob * 0.5) * 0.011 : Math.sin(t * 1.4) * 0.003;
      const bobY = moving ? Math.abs(Math.sin(walkBob * 0.5)) * 0.014 : Math.cos(t * 1.4) * 0.004;
      const hSync = (simRef.current as unknown as {
        _handSync?: ReturnType<typeof computeHandWeaponOffset>;
      })._handSync ?? { x: 0, y: 0, z: 0, rotX: 0, rotY: 0, rotZ: 0, recoilScale: 1 };

      if (sim.weapon === 'pistol') {
        const reloading = sim.ammo.stage !== 'ready';
        const tiltZ = sim.ammo.stage === 'need_eject' ? 0.34 : sim.ammo.stage === 'need_insert' ? 0.42 : sim.ammo.stage === 'need_rack' ? 0.52 : 0;
        const dropY = weaponSwapBlend * -0.25 + (reloading ? 0.025 : 0);

        pistol.root.position.set(
          0.21 + bobX + hSync.x,
          -0.155 + bobY + dropY + hSync.y,
          -0.4 + hSync.z,
        );
        pistol.root.rotation.set(
          hSync.rotX + (reloading ? 0.14 : 0),
          (sim.ammo.stage === 'need_rack' ? -0.32 : -0.05) + hSync.rotY,
          tiltZ + hSync.rotZ,
        );

        // Slide reciprocating & locking back on empty!
        const slideBaseZ = sim.ammo.slideLockedBack ? 0.068 : 0;
        let slideExtra = slideKick * 0.068;
        if (activeReloadAnim === 'rack' && reloadAnimTimer > 0) {
          const p = 1 - reloadAnimTimer / 0.38;
          slideExtra = Math.sin(p * Math.PI) * 0.072;
        }
        pistol.slideGroup.position.z = Math.max(slideBaseZ, slideExtra);
        pistol.hammer.rotation.x = -0.5 - recoilKick * 0.5;
        // Real finger trigger pull visibly squeezes the 3D pistol trigger!
        pistol.trigger.rotation.x = 0.22 + Math.max(recoilKick, sim.smoothTriggerPull) * 0.42;

        // Animated Left Support Hand: follows real off-hand when visible OR plays crisp reload choreography!
        let lx = 0;
        let ly = 0;
        let lz = 0;
        if (activeReloadAnim === 'eject' && reloadAnimTimer > 0) {
          const p = 1 - reloadAnimTimer / 0.34;
          ly = -p * 0.24;
          lz = 0.03;
        } else if (activeReloadAnim === 'insert' && reloadAnimTimer > 0) {
          const p = 1 - reloadAnimTimer / 0.34;
          ly = -0.22 * (1 - p);
          lx = 0.02;
          pistol.magGroup.position.y = -0.032 - 0.18 * (1 - p);
        } else if (activeReloadAnim === 'rack' && reloadAnimTimer > 0) {
          const p = 1 - reloadAnimTimer / 0.38;
          lx = 0.035;
          ly = 0.145;
          lz = Math.sin(p * Math.PI) * 0.078;
        } else if (sim.latestHand?.offHandX != null && sim.latestHand?.offHandY != null) {
          pistol.magGroup.position.y = -0.032;
          lx = (sim.latestHand.offHandX - sim.smoothAimX) * 0.28;
          ly = (sim.smoothAimY - sim.latestHand.offHandY) * 0.24;
        } else {
          pistol.magGroup.position.y = -0.032;
        }
        pistol.leftHand.position.set(
          THREE.MathUtils.damp(pistol.leftHand.position.x, lx, 16, dt),
          THREE.MathUtils.damp(pistol.leftHand.position.y, ly, 16, dt),
          THREE.MathUtils.damp(pistol.leftHand.position.z, lz, 16, dt),
        );

        // Muzzle flash & bounce light
        if (muzzleFlashTimer > 0) {
          muzzleFlashTimer -= dt;
          pistol.muzzleFlash.visible = true;
          pistol.muzzleFlash.rotation.z = Math.random() * Math.PI;
          pistol.muzzleLight.intensity = 10;
        } else {
          pistol.muzzleFlash.visible = false;
          pistol.muzzleLight.intensity = 0;
        }
      } else {
        // Tactical Knife hero idle pose + slash/stab animation
        let kx = 0;
        let ky = 0;
        let kz = 0;
        let rotX = 0.28;
        let rotY = 0.42;
        let rotZ = -0.36;
        const trailMat = knife.trailMesh.material as THREE.MeshBasicMaterial;
        if (knifeAnimTimer > 0) {
          knifeAnimTimer = Math.max(0, knifeAnimTimer - dt);
          const dur = knifeHeavy ? 0.5 : 0.34;
          const p = 1 - knifeAnimTimer / dur;
          if (knifeHeavy) {
            const thrust = Math.sin(p * Math.PI);
            kz = -thrust * 0.34;
            ky = thrust * 0.12;
            rotX = -0.18 - thrust * 0.35;
            trailMat.opacity = thrust * 0.6;
          } else {
            const sweep = Math.sin(p * Math.PI);
            kx = (p - 0.5) * -0.58 * knifeDir;
            ky = Math.sin(p * Math.PI) * 0.09;
            kz = -sweep * 0.18;
            rotY = (p - 0.5) * -1.4 * knifeDir;
            rotZ = knifeDir * 0.85;
            trailMat.opacity = sweep * 0.72;
          }
        } else {
          trailMat.opacity = 0;
        }
        knife.root.position.set(
          0.24 + bobX + hSync.x * 0.8,
          -0.115 + bobY + weaponSwapBlend * -0.28 + hSync.y * 0.8,
          -0.36,
        );
        knife.bladePivot.position.set(kx, ky, kz);
        knife.bladePivot.rotation.set(rotX + hSync.rotX * 0.35, rotY + hSync.rotY * 0.5, rotZ + hSync.rotZ * 0.65);
      }

      // Enemy AI & Animation Loop
      if (sim.phase === 'playing') {
        for (const e of enemies) {
          if (e.dead) {
            e.deathTimer += dt;
            // Realistic collapse backward onto the concrete floor
            e.rig.root.rotation.x = THREE.MathUtils.damp(e.rig.root.rotation.x, -Math.PI * 0.48, 8, dt);
            e.rig.root.position.y = THREE.MathUtils.damp(e.rig.root.position.y, 0.16, 8, dt);
            continue;
          }

          const toPx = camera.position.x - e.rig.root.position.x;
          const toPz = camera.position.z - e.rig.root.position.z;
          const dist = Math.hypot(toPx, toPz) || 0.001;
          e.rig.root.rotation.y = Math.atan2(toPx, toPz);
          e.rig.hpBarGroup.lookAt(camera.position);

          if (e.staggerTimer > 0) {
            e.staggerTimer -= dt;
            e.rig.torso.rotation.x = -0.22;
            continue;
          }
          e.rig.torso.rotation.x = THREE.MathUtils.damp(e.rig.torso.rotation.x, 0, 10, dt);

          // Advance toward player / strafe tactically
          const desiredRange = e.isRusher ? 2.1 : 8.5;
          let mx = 0;
          let mz = 0;
          if (dist > desiredRange) {
            mx += (toPx / dist) * e.speed;
            mz += (toPz / dist) * e.speed;
          }
          e.strafeTimer -= dt;
          if (e.strafeTimer <= 0) {
            e.strafeDir = -e.strafeDir;
            e.strafeTimer = 1.4 + Math.random() * 1.8;
          }
          mx += (-toPz / dist) * e.strafeDir * e.speed * 0.55;
          mz += (toPx / dist) * e.strafeDir * e.speed * 0.55;

          const [ex, ez] = collideWithCovers(
            e.rig.root.position.x + mx * dt,
            e.rig.root.position.z + mz * dt,
            0.5,
            compound.covers,
          );
          e.rig.root.position.x = ex;
          e.rig.root.position.z = ez;

          // Natural leg stride animation
          e.walkPhase += dt * e.speed * 3.4;
          e.rig.leftLeg.rotation.x = Math.sin(e.walkPhase) * 0.45;
          e.rig.rightLeg.rotation.x = -Math.sin(e.walkPhase) * 0.45;

          // Telegraph & fire back at player!
          const mGlowMat = e.rig.muzzleGlow.material as THREE.MeshBasicMaterial;
          if (e.telegraphTimer > 0) {
            e.telegraphTimer -= dt;
            mGlowMat.opacity = 0.78;
            if (e.telegraphTimer <= 0) {
              mGlowMat.opacity = 0;
              e.attackCooldown = e.isRusher ? 1.05 : 2.1 + Math.random() * 0.9;
              if (e.isRusher && dist < 3.0) {
                sim.hp -= 12;
                damageFlash = 0.85;
                audio.playPlayerHurt();
              } else {
                // Enemy tracer shot
                e.rig.muzzleGlow.getWorldPosition(_vecA);
                _vecB.copy(camera.position).add(
                  new THREE.Vector3((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.45, (Math.random() - 0.5) * 0.9),
                );
                spawnTracer(_vecA, _vecB, 0xff6b35, 0.11);
                audio.playEnemyShot(dist);
                const hitChance = Math.max(0.28, 0.72 - dist * 0.02);
                if (Math.random() < hitChance) {
                  sim.hp -= 7 + Math.min(6, sim.wave);
                  damageFlash = 0.72;
                  audio.playPlayerHurt();
                }
              }
              if (sim.hp <= 0) {
                sim.hp = 0;
                sim.phase = 'gameover';
                document.exitPointerLock?.();
              }
              pushHud(true);
            }
          } else {
            mGlowMat.opacity = 0;
            e.attackCooldown -= dt;
            if (e.attackCooldown <= 0 && dist < 24) {
              e.telegraphTimer = e.isRusher ? 0.25 : 0.46;
            }
          }
        }
      }

      // Physics update for spinning brass shells, dropped mags, tracers, and sparks
      for (let i = shells.length - 1; i >= 0; i--) {
        const s = shells[i];
        s.life -= dt;
        s.vel.y -= 13.5 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        s.mesh.rotation.x += s.rotVel.x * dt;
        s.mesh.rotation.y += s.rotVel.y * dt;
        if (s.mesh.position.y < 0.02) {
          s.mesh.position.y = 0.02;
          s.vel.y *= -0.35;
          s.vel.x *= 0.6;
          s.vel.z *= 0.6;
          s.bounced = true;
        }
        if (s.life <= 0) {
          scene.remove(s.mesh);
          shells.splice(i, 1);
        }
      }

      for (let i = droppedMags.length - 1; i >= 0; i--) {
        const m = droppedMags[i];
        m.life -= dt;
        m.vel.y -= 12 * dt;
        m.mesh.position.addScaledVector(m.vel, dt);
        m.mesh.rotation.x += m.rotVel.x * dt;
        m.mesh.rotation.z += m.rotVel.z * dt;
        if (m.mesh.position.y < 0.04) {
          m.mesh.position.y = 0.04;
          m.vel.y *= -0.22;
          m.vel.x *= 0.5;
          m.vel.z *= 0.5;
          m.rotVel.multiplyScalar(0.5);
        }
        if (m.life <= 0) {
          scene.remove(m.mesh);
          droppedMags.splice(i, 1);
        }
      }

      for (let i = tracers.length - 1; i >= 0; i--) {
        const tr = tracers[i];
        tr.life -= dt;
        tr.mat.opacity = Math.max(0, tr.life / tr.maxLife);
        if (tr.life <= 0) {
          scene.remove(tr.mesh);
          tr.mat.dispose();
          tracers.splice(i, 1);
        }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life -= dt;
        sp.vel.y -= 9.8 * dt;
        sp.mesh.position.addScaledVector(sp.vel, dt);
        const sScale = Math.max(0.1, sp.life * 3.5);
        sp.mesh.scale.setScalar(sScale);
        if (sp.life <= 0) {
          scene.remove(sp.mesh);
          sparks.splice(i, 1);
        }
      }

      // Automatic invisible shadow pacing keeps FPS high on mid/low devices without cutting scene fidelity
      if (!isSoftwareGl) {
        const frameMs = dt * 1000;
        const slowNow = frameMs > 26;
        if (slowNow && renderer.shadowMap.autoUpdate) {
          renderer.shadowMap.autoUpdate = false;
        } else if (!slowNow && frameMs < 19 && !renderer.shadowMap.autoUpdate) {
          renderer.shadowMap.autoUpdate = true;
        }
        if (!renderer.shadowMap.autoUpdate && Math.floor(t * 20) % 3 === 0) {
          renderer.shadowMap.needsUpdate = true;
        }
      }

      try {
        renderer.render(scene, camera);
      } catch {
        contextLost = true;
        setWebglError('توقّف العرض ثلاثي الأبعاد مؤقتاً. اضغط إعادة التشغيل للمتابعة.');
        return;
      }
      pushHud(false);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = window.requestAnimationFrame(tick);
    };

    if (isSoftwareGl) afterDraw(tick);
    else frameId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      if (nextWaveTimer != null) window.clearTimeout(nextWaveTimer);
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisChange);
      dom.removeEventListener('webglcontextlost', onContextLost, false);
      dom.removeEventListener('webglcontextrestored', onContextRestored, false);
      dom.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      dom.removeEventListener('wheel', onWheel);
      dom.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      clearEffects();
      clearEnemies();
      disposeSharedEnemyAssets();
      pistol.dispose();
      knife.dispose();
      compound.dispose();
      textures.dispose();
      shellGeo.dispose();
      shellMat.dispose();
      magDropGeo.dispose();
      magDropMat.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
      bloodSparkMat.dispose();
      unitTracerGeo.dispose();
      audio.dispose();
      renderer.dispose();
    };
  }, [engineKey]);

  const ammoDisplay = getDisplayAmmo(hud.ammo);
  const reloadPrompt = getReloadStagePromptAr(hud.ammo.stage);

  return (
    <div
      ref={containerRef}
      dir="rtl"
      className="relative h-full w-full overflow-hidden bg-[#161311] select-none"
      data-testid="shooter-game-app"
    >
      {/* Dedicated isolated WebGL canvas mount */}
      <div ref={canvasMountRef} className="absolute inset-0 h-full w-full cursor-crosshair" />

      {/* Live in-game 21-point optical hand skeleton overlay (fast numeric viewBox coordinates) */}
      {hud.phase === 'playing' && handTracking && (
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible will-change-transform"
        >
          {[0, 1].map((handIdx) => (
            <g
              key={handIdx}
              ref={(el) => {
                handSvgRefs.current[handIdx].group = el;
              }}
              style={{ opacity: 0 }}
            >
              {HAND_BONES.map((_, boneIdx) => (
                <line
                  key={boneIdx}
                  ref={(el) => {
                    handSvgRefs.current[handIdx].bones[boneIdx] = el;
                  }}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="0"
                  stroke={handIdx === 0 ? 'rgba(56,189,248,0.68)' : 'rgba(52,211,153,0.75)'}
                  strokeWidth={0.28}
                  strokeLinecap="round"
                />
              ))}
              {Array.from({ length: IN_GAME_JOINT_COUNT }, (_, jIdx) => (
                <circle
                  key={jIdx}
                  ref={(el) => {
                    handSvgRefs.current[handIdx].joints[jIdx] = el;
                  }}
                  cx="0"
                  cy="0"
                  r={IN_GAME_FINGERTIPS.has(jIdx) ? 0.5 : jIdx === 0 ? 0.52 : 0.34}
                  fill={handIdx === 0 ? 'rgba(224,242,254,0.88)' : 'rgba(167,243,208,0.9)'}
                />
              ))}
            </g>
          ))}
        </svg>
      )}

      {/* Optional compact live mirrored camera PiP to see your actual hands inside the game */}
      {hud.phase === 'playing' && handTracking && showHandCam && cameraStream && (
        <div className="pointer-events-none absolute bottom-16 right-3 overflow-hidden rounded-xl border border-sky-400/45 bg-[rgba(10,12,16,0.72)] shadow-xl">
          <video
            ref={pipVideoRef}
            playsInline
            autoPlay
            muted
            className={`h-24 w-32 object-cover opacity-85 ${cameraFacing === 'user' ? '-scale-x-100' : ''}`}
          />
          <div className="flex items-center justify-between bg-[rgba(10,12,16,0.82)] px-2 py-0.5 text-[10px] font-bold text-sky-200">
            <span>{hud.handCount >= 2 ? 'يدان (ثبات +32%)' : hud.handDetected ? 'يد متصلة' : 'أظهر يديك'}</span>
          </div>
        </div>
      )}

      {/* Damage screen vignette */}
      {hud.damageFlash > 0.02 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(circle, transparent 42%, rgba(220,38,38,${(hud.damageFlash * 0.55).toFixed(2)}) 100%)`,
          }}
        />
      )}

      {/* Top minimal HUD strip (solid translucent rgba — NO backdrop-blur over WebGL!) */}
      {hud.phase === 'playing' && (
        <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-center justify-between gap-2 p-3">
          <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-white/15 bg-[rgba(15,17,22,0.78)] px-3 py-1.5 text-xs text-white">
            <span className="font-bold text-amber-300">الموجة {hud.wave}</span>
            <span className="text-white/40">|</span>
            <span className="flex items-center gap-1">
              <Skull className="h-3.5 w-3.5 text-red-400" />
              {hud.remaining} متبقٍ
            </span>
            <span className="text-white/40">|</span>
            <span className="font-semibold text-emerald-300">{hud.score} نقطة</span>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            {onEnableHandTracking && (
              <button
                type="button"
                onClick={onEnableHandTracking}
                className={`flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  handTracking
                    ? cameraStatus === 'error'
                      ? 'border-red-400/65 bg-[rgba(120,24,24,0.86)] text-red-100'
                      : cameraStatus === 'loading' || cameraStatus === 'loading_model'
                        ? 'border-amber-400/65 bg-[rgba(110,74,16,0.86)] text-amber-100'
                        : 'border-emerald-400/60 bg-[rgba(16,120,80,0.8)] text-white'
                    : 'border-white/20 bg-[rgba(15,17,22,0.78)] text-white/85 hover:bg-[rgba(35,40,50,0.9)]'
                }`}
                title="تفعيل تتبع اليد للتوجيه والزناد والريلود الحقيقي"
              >
                <Hand className="h-3.5 w-3.5" />
                <span>
                  {!handTracking
                    ? 'تحكم باليدين'
                    : cameraStatus === 'loading'
                      ? 'جارٍ فتح الكاميرا…'
                      : cameraStatus === 'loading_model'
                        ? 'جارٍ تحميل التتبع…'
                        : cameraStatus === 'error'
                          ? 'خطأ في الكاميرا'
                          : hud.handCount >= 2
                            ? 'يدان · ثبات'
                            : hud.handDetected
                              ? 'يد متزامنة'
                              : 'أظهر يديك'}
                </span>
              </button>
            )}
            {handTracking && onSwitchCameraFacing && (
              <button
                type="button"
                onClick={onSwitchCameraFacing}
                className="flex items-center gap-1 rounded-xl border border-white/20 bg-[rgba(15,17,22,0.78)] px-2.5 py-1.5 text-[11px] font-semibold text-sky-200 hover:bg-[rgba(35,40,50,0.9)]"
                title="تبديل الكاميرا الأمامية أو الخلفية"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>{cameraFacing === 'user' ? 'أمامية' : 'خلفية'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (!handTracking && onEnableHandTracking) {
                  onEnableHandTracking();
                }
                setCalStep('trigger');
                setCalibrating(true);
              }}
              className={`flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                gestureProfile.calibrated
                  ? 'border-amber-400/55 bg-[rgba(110,72,14,0.8)] text-amber-100'
                  : 'border-white/20 bg-[rgba(15,17,22,0.78)] text-white/85 hover:bg-[rgba(35,40,50,0.9)]'
              }`}
              title="علّم اللعبة حركتك لسحب الزناد والريلود"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              <span>تعليم الحركات</span>
            </button>
            {handTracking && (
              <button
                type="button"
                onClick={() => setShowHandCam((v) => !v)}
                className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  showHandCam
                    ? 'border-sky-400/55 bg-[rgba(14,72,112,0.8)] text-white'
                    : 'border-white/20 bg-[rgba(15,17,22,0.78)] text-white/75 hover:bg-[rgba(35,40,50,0.9)]'
                }`}
              >
                {showHandCam ? 'إخفاء يدي' : 'عرض يدي'}
              </button>
            )}
            <button
              type="button"
              onClick={() => simRef.current.toggleMute()}
              aria-label={hud.muted ? 'تشغيل الصوت' : 'كتم الصوت'}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/20 bg-[rgba(15,17,22,0.78)] text-white hover:bg-[rgba(35,40,50,0.9)]"
            >
              {hud.muted ? <VolumeX className="h-4 w-4 text-rose-300" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'تصغير' : 'ملء الشاشة'}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/20 bg-[rgba(15,17,22,0.78)] text-white hover:bg-[rgba(35,40,50,0.9)]"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>
        </div>
      )}

      {/* Live Index-Finger Trigger Tension Gauge when hand tracking is active */}
      {hud.phase === 'playing' && handTracking && hud.handDetected && hud.weapon === 'pistol' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-3 bottom-20 flex flex-col items-center gap-1 rounded-xl border border-white/15 bg-[rgba(15,17,22,0.76)] px-2 py-2"
        >
          <span className="text-[10px] font-bold text-amber-200">الزناد</span>
          <div className="relative h-20 w-2.5 overflow-hidden rounded-full bg-white/15">
            <div
              className="absolute inset-x-0 bottom-0 transition-all duration-75"
              style={{
                height: `${Math.round(hud.triggerPull * 100)}%`,
                background:
                  hud.triggerPull >= gestureProfile.triggerFireThreshold
                    ? '#ef4444'
                    : hud.triggerPull > 0.3
                      ? '#fbbf24'
                      : '#38bdf8',
              }}
            />
            <span
              className="absolute inset-x-0 h-0.5 bg-white/90"
              style={{ bottom: `${Math.round(gestureProfile.triggerFireThreshold * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Live camera model-loading / permission error banner inside game */}
      {hud.phase === 'playing' && handTracking && (cameraStatus === 'loading' || cameraStatus === 'loading_model') && (
        <div className="pointer-events-none absolute inset-x-0 top-14 flex justify-center px-3">
          <div className="flex items-center gap-2 rounded-xl border border-amber-400/50 bg-[rgba(68,46,12,0.9)] px-3.5 py-1.5 text-xs font-bold text-amber-100 shadow-lg">
            <span>
              {cameraStatus === 'loading'
                ? 'جارٍ فتح الكاميرا…'
                : 'جارٍ تحميل نموذج قراءة اليدين (قد يستغرق بضع ثوانٍ لأول مرة)…'}
            </span>
          </div>
        </div>
      )}

      {hud.phase === 'playing' && handTracking && cameraStatus === 'error' && (
        <div className="pointer-events-auto absolute inset-x-0 top-14 flex justify-center px-3">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-red-400/55 bg-[rgba(70,18,18,0.92)] px-3.5 py-2 text-xs font-bold text-red-100 shadow-lg">
            <AlertTriangle className="h-4 w-4 text-red-300" />
            <span>{cameraError || 'تعذّر تشغيل الكاميرا — تأكد من منح الإذن.'}</span>
            {onRetryCamera && (
              <button
                type="button"
                onClick={onRetryCamera}
                className="inline-flex items-center gap-1 rounded-lg bg-red-500 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-red-400"
              >
                <RefreshCw className="h-3 w-3" />
                إعادة المحاولة
              </button>
            )}
          </div>
        </div>
      )}

      {/* Brief reload / gesture fire confirmation feedback pill */}
      {hud.phase === 'playing' &&
        hud.reloadFeedback &&
        cameraStatus !== 'error' &&
        cameraStatus !== 'loading' &&
        cameraStatus !== 'loading_model' && (
        <div className="pointer-events-none absolute inset-x-0 top-14 flex justify-center">
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-[rgba(12,68,46,0.9)] px-3.5 py-1 text-xs font-extrabold text-emerald-100 shadow-lg">
            <Check className="h-3.5 w-3.5" />
            <span>{hud.reloadFeedback}</span>
          </div>
        </div>
      )}

      {/* Hand-steer left/right visual indicators */}
      {hud.phase === 'playing' && hud.turnStrength < -0.18 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 rounded-xl border border-sky-400/50 bg-[rgba(14,72,112,0.55)] px-2 py-3 text-lg font-black text-sky-200"
        >
          ‹
        </div>
      )}
      {hud.phase === 'playing' && hud.turnStrength > 0.18 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-xl border border-sky-400/50 bg-[rgba(14,72,112,0.55)] px-2 py-3 text-lg font-black text-sky-200"
        >
          ›
        </div>
      )}

      {/* Center dynamic crosshair + hitmarker */}
      {hud.phase === 'playing' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        >
          {hud.weapon === 'pistol' ? (
            <div className="relative h-7 w-7">
              <span className="absolute left-1/2 top-0 h-2 w-0.5 -translate-x-1/2 bg-emerald-300/90 shadow-[0_0_4px_#000]" />
              <span className="absolute bottom-0 left-1/2 h-2 w-0.5 -translate-x-1/2 bg-emerald-300/90 shadow-[0_0_4px_#000]" />
              <span className="absolute left-0 top-1/2 h-0.5 w-2 -translate-y-1/2 bg-emerald-300/90 shadow-[0_0_4px_#000]" />
              <span className="absolute right-0 top-1/2 h-0.5 w-2 -translate-y-1/2 bg-emerald-300/90 shadow-[0_0_4px_#000]" />
              <span className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />
            </div>
          ) : (
            <div className="h-2.5 w-2.5 rounded-full border border-white/90 bg-red-400/50" />
          )}

          {hud.hitMarker !== 'none' && (
            <div
              className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${
                hud.hitMarker === 'head' ? 'text-amber-300' : 'text-red-400'
              }`}
            >
              <Crosshair className="h-9 w-9 rotate-45 stroke-[2.5]" />
            </div>
          )}
        </div>
      )}

      {/* Wave announcement */}
      {hud.phase === 'playing' && hud.waveBanner && (
        <div
          className={`pointer-events-none absolute inset-x-0 flex justify-center transition-all ${
            cameraStatus === 'error' ||
            cameraStatus === 'loading' ||
            cameraStatus === 'loading_model' ||
            hud.reloadFeedback
              ? 'top-28'
              : 'top-16'
          }`}
        >
          <div className="rounded-xl border border-amber-400/40 bg-[rgba(20,16,12,0.82)] px-6 py-2 text-lg font-extrabold tracking-wide text-amber-200">
            {hud.waveBanner}
          </div>
        </div>
      )}

      {/* Realistic 3-Stage Hand-Gesture Reload Overlay */}
      {hud.phase === 'playing' && hud.weapon === 'pistol' && reloadPrompt && (
        <div className="pointer-events-auto absolute inset-x-0 bottom-20 flex justify-center px-3">
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-amber-400/50 bg-[rgba(15,17,22,0.9)] px-4 py-2.5 text-white shadow-2xl">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <span>ريلود واقعي — الخطوة {reloadPrompt.step}: {reloadPrompt.title}</span>
              <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] text-white/90">
                {reloadPrompt.gesture}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => simRef.current.performReloadStep('eject')}
                className={`flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all ${
                  hud.ammo.stage === 'need_eject'
                    ? 'border-amber-300 bg-amber-500 text-black'
                    : 'border-white/10 bg-white/5 text-white/40'
                }`}
              >
                <ArrowDown className="h-3.5 w-3.5" />
                إخراج
              </button>
              <button
                type="button"
                onClick={() => simRef.current.performReloadStep('insert')}
                className={`flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all ${
                  hud.ammo.stage === 'need_insert'
                    ? 'border-emerald-300 bg-emerald-500 text-black'
                    : 'border-white/10 bg-white/5 text-white/40'
                }`}
              >
                <ArrowUp className="h-3.5 w-3.5" />
                إدخال
              </button>
              <button
                type="button"
                onClick={() => simRef.current.performReloadStep('rack')}
                className={`flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all ${
                  hud.ammo.stage === 'need_rack'
                    ? 'border-sky-300 bg-sky-400 text-black'
                    : 'border-white/10 bg-white/5 text-white/40'
                }`}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                سحب الأجزاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom tactical HUD bar (Health | Weapons | Brass Ammo Pips) */}
      {hud.phase === 'playing' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3">
          {/* Health */}
          <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-white/15 bg-[rgba(15,17,22,0.82)] px-3 py-2 text-white">
            <Shield className={`h-4 w-4 ${hud.hp < 35 ? 'text-red-400' : 'text-emerald-400'}`} />
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-3 text-[11px] font-bold">
                <span>الصحة</span>
                <span>{hud.hp}%</span>
              </div>
              <div className="h-2 w-24 overflow-hidden rounded-full bg-white/15">
                <div
                  className={`h-full transition-all duration-150 ${hud.hp < 35 ? 'bg-red-500' : 'bg-emerald-400'}`}
                  style={{ width: `${Math.max(0, hud.hp)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Weapon Switcher */}
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-white/15 bg-[rgba(15,17,22,0.82)] p-1">
            <button
              type="button"
              onClick={() => simRef.current.switchWeapon('pistol')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                hud.weapon === 'pistol' ? 'bg-amber-500 text-black' : 'text-white/75 hover:bg-white/10'
              }`}
            >
              مسدس 9mm
            </button>
            <button
              type="button"
              onClick={() => simRef.current.switchWeapon('knife')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                hud.weapon === 'knife' ? 'bg-red-500 text-white' : 'text-white/75 hover:bg-white/10'
              }`}
            >
              سكين
            </button>
            {hud.weapon === 'pistol' && hud.ammo.stage === 'ready' && (
              <button
                type="button"
                onClick={() => simRef.current.startReload()}
                className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-white/20"
              >
                ريلود (R)
              </button>
            )}
          </div>

          {/* Brass Ammo Readout */}
          <div className="pointer-events-auto flex flex-col items-end rounded-xl border border-white/15 bg-[rgba(15,17,22,0.82)] px-3 py-1.5 text-white">
            {hud.weapon === 'pistol' ? (
              <>
                <div className="flex items-baseline gap-1">
                  <span className={`text-lg font-extrabold tabular-nums ${ammoDisplay.loaded === 0 ? 'text-red-400' : 'text-amber-300'}`}>
                    {ammoDisplay.loaded}
                  </span>
                  <span className="text-xs text-white/60">/{hud.ammo.magSize}</span>
                  <span className="mr-1.5 text-[11px] font-semibold text-white/75">
                    ({hud.ammo.reserveMags} مخزن)
                  </span>
                </div>
                <div className="mt-0.5 flex gap-0.5">
                  {Array.from({ length: hud.ammo.magSize }, (_, i) => (
                    <span
                      key={i}
                      className={`h-2 w-1 rounded-[1px] ${
                        i < ammoDisplay.loaded ? 'bg-amber-300' : 'bg-white/15'
                      }`}
                    />
                  ))}
                </div>
              </>
            ) : (
              <div className="px-1 py-1 text-xs font-bold text-red-300">
                هجوم قريب · يمين للطعنة
              </div>
            )}
          </div>
        </div>
      )}

      {/* Title Screen Overlay */}
      {hud.phase === 'title' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[rgba(10,10,12,0.45)] p-6 text-center text-white">
          <div className="max-w-md rounded-3xl border border-white/15 bg-[rgba(16,18,24,0.86)] p-6 shadow-2xl">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-red-600 to-amber-500 text-white shadow-lg">
              <Crosshair className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-black tracking-tight">المهمة الصفر</h1>
            <p className="mt-2 text-xs leading-relaxed text-white/80">
              قتال منظور الشخص الأول بمسدس 9mm وسكين تكتيكية داخل مجمع صناعي ثلاثي الأبعاد.
              قم بحركات الريلود الحقيقية بيدك أمام الكاميرا: أنزل اليد لإخراج المخزن، ارفعها لإدخال الجديد، واسحب جانباً لتلقيم السلاح.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[10px] text-white/70">
              <span className="rounded-md bg-white/10 px-2 py-1">WASD للحركة</span>
              <span className="rounded-md bg-white/10 px-2 py-1">نقر للإطلاق / القتال</span>
              <span className="rounded-md bg-white/10 px-2 py-1">Q للتبديل بين المسدس والسكين</span>
              <span className="rounded-md bg-white/10 px-2 py-1">R للريلود الواقعي</span>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => simRef.current.startGame()}
                className="rounded-xl bg-gradient-to-r from-red-600 to-amber-500 px-7 py-2.5 text-sm font-extrabold text-white shadow-lg transition-transform hover:scale-[1.03] active:scale-[0.98]"
              >
                ابدأ المهمة
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!handTracking && onEnableHandTracking) {
                    onEnableHandTracking();
                  }
                  setCalStep('trigger');
                  setCalibrating(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-[rgba(92,62,16,0.72)] px-3.5 py-2.5 text-xs font-bold text-amber-100 hover:bg-[rgba(116,78,20,0.86)]"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                تعليم الحركات
              </button>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-white/20"
              >
                ملء الشاشة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive 4-Step Gesture Learning Overlay (تعليم الحركات) */}
      {calibrating && (
        <div
          className="absolute inset-0 z-30 flex items-center justify-center bg-[rgba(10,12,16,0.82)] p-4 text-center text-white"
          data-testid="shooter-calibration-modal"
        >
          <div className="relative w-full max-w-md rounded-3xl border border-amber-400/45 bg-[rgba(18,20,26,0.96)] p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setCalibrating(false)}
              aria-label="إغلاق"
              className="absolute left-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="mx-auto mb-2 inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-200">
              <Sparkles className="h-3.5 w-3.5" />
              تعلّم حركات يدك
            </div>

            <div className="mt-2 flex items-center justify-center gap-1.5">
              {CALIBRATION_ORDER.map((stepKey) => (
                <button
                  key={stepKey}
                  type="button"
                  onClick={() => setCalStep(stepKey)}
                  className={`h-2 w-10 rounded-full transition-all ${
                    calStep === stepKey
                      ? 'bg-amber-400'
                      : CALIBRATION_ORDER.indexOf(stepKey) < CALIBRATION_ORDER.indexOf(calStep)
                        ? 'bg-emerald-400'
                        : 'bg-white/15'
                  }`}
                />
              ))}
            </div>

            <h3 className="mt-4 text-lg font-black text-white">{CALIBRATION_COPY[calStep].title}</h3>
            <p className="mt-2 text-xs leading-relaxed text-white/80">
              {CALIBRATION_COPY[calStep].instruction}
            </p>
            <p className="mt-1 text-[11px] text-amber-200/80">{CALIBRATION_COPY[calStep].hint}</p>

            {calStep === 'trigger' && (
              <div className="mt-4 space-y-2 rounded-2xl border border-white/10 bg-black/35 p-3">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-white/75">قراءة السبابة الآن</span>
                  <span className="text-amber-300 tabular-nums">{Math.round(calTriggerLive * 100)}%</span>
                </div>
                <div className="relative h-3 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full bg-gradient-to-l from-amber-400 to-red-500 transition-all duration-75"
                    style={{ width: `${Math.round(calTriggerLive * 100)}%` }}
                  />
                </div>
                <div className="text-[11px] text-white/65">
                  أعلى شد تم تسجيله: <strong className="text-emerald-300">{Math.round(calTriggerPeak * 100)}%</strong>
                </div>
                <button
                  type="button"
                  onClick={saveTriggerCalibration}
                  className="mt-1 w-full rounded-xl bg-amber-500 py-2 text-xs font-extrabold text-black hover:bg-amber-400"
                >
                  حفظ حركة الزناد والمتابعة
                </button>
              </div>
            )}

            {calStep !== 'trigger' && (
              <div className="mt-4 rounded-2xl border border-sky-400/30 bg-[rgba(14,48,74,0.35)] p-4 text-xs text-sky-100">
                <div className="font-bold">
                  {handTracking ? 'بانتظار حركتك أمام الكاميرا…' : 'فعّل تتبع اليدين أولاً لالتقاط حركتك'}
                </div>
                {!handTracking && onEnableHandTracking && (
                  <button
                    type="button"
                    onClick={onEnableHandTracking}
                    className="mt-2 rounded-lg bg-emerald-500 px-4 py-1.5 text-[11px] font-bold text-black"
                  >
                    تشغيل الكاميرا وتتبع اليدين
                  </button>
                )}
              </div>
            )}

            {calStatus && (
              <div className="mt-3 rounded-xl bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-200">
                {calStatus}
              </div>
            )}

            <div className="mt-4 flex items-center justify-between gap-2 text-[11px]">
              <button
                type="button"
                onClick={resetGestureProfile}
                className="rounded-lg border border-white/15 px-3 py-1.5 text-white/70 hover:bg-white/10"
              >
                إعادة الافتراضي
              </button>
              <button
                type="button"
                onClick={() => setCalibrating(false)}
                className="rounded-lg bg-white/10 px-4 py-1.5 font-bold text-white hover:bg-white/20"
              >
                إنهاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WebGL Context Lost / Recovery Card */}
      {webglError && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[rgba(14,12,10,0.9)] p-6 text-center text-white">
          <div className="max-w-sm rounded-3xl border border-amber-400/40 bg-[rgba(22,18,16,0.96)] p-6 shadow-2xl">
            <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-amber-400" />
            <h2 className="text-lg font-black">توقّف العرض مؤقتاً</h2>
            <p className="mt-2 text-xs leading-relaxed text-white/75">{webglError}</p>
            <button
              type="button"
              onClick={() => {
                setWebglError(null);
                setEngineKey((k) => k + 1);
              }}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2 text-xs font-extrabold text-black hover:bg-amber-400"
            >
              <RotateCcw className="h-4 w-4" />
              إعادة تشغيل اللعبة
            </button>
          </div>
        </div>
      )}

      {/* Game Over Overlay */}
      {hud.phase === 'gameover' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[rgba(18,8,8,0.68)] p-6 text-center text-white">
          <div className="max-w-sm rounded-3xl border border-red-400/35 bg-[rgba(18,14,16,0.92)] p-6 shadow-2xl">
            <h2 className="text-2xl font-black text-red-400">سقطت في الميدان</h2>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-white/10 p-2.5">
                <div className="text-lg font-extrabold text-amber-300">{hud.wave}</div>
                <div className="text-[10px] text-white/70">الموجة</div>
              </div>
              <div className="rounded-xl bg-white/10 p-2.5">
                <div className="text-lg font-extrabold text-red-300">{hud.kills}</div>
                <div className="text-[10px] text-white/70">الإصابات</div>
              </div>
              <div className="rounded-xl bg-white/10 p-2.5">
                <div className="text-lg font-extrabold text-emerald-300">{hud.score}</div>
                <div className="text-[10px] text-white/70">النقاط</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => simRef.current.startGame()}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-red-600 to-amber-500 px-6 py-2.5 text-sm font-extrabold text-white shadow-lg hover:scale-[1.03]"
            >
              <RotateCcw className="h-4 w-4" />
              إعادة المهمة
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ShooterGameApp(props: ShooterGameAppProps) {
  return (
    <ShooterErrorBoundary>
      <ShooterGameAppInner {...props} />
    </ShooterErrorBoundary>
  );
}
