import { memo, useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { GestureEvent, Point2D, Point3D } from '../types/spatial';
import type { AirHandFrame } from './AirWriteOverlay';
import { mapHandPointerToScreen } from '../utils/appLauncher';
import { shouldRunHitTest } from '../utils/frameScheduler';
import {
  HAND_BONES,
  createGestureEngineState,
  createLandmarkSmootherState,
  detectTwoHandZoom,
  matchTrackedHands,
  processHandLandmarks,
  smoothLandmarks2D,
  smoothLandmarks3D,
  type HandIdentityTrack,
  type StaticPose,
} from '../utils/gestureEngine';
import {
  computeIndexTriggerPull,
  computeThumbHammerDrop,
  type GameHandSample,
} from '../utils/tacticalReload';

export type CameraStatus = 'idle' | 'loading' | 'loading_model' | 'active' | 'error';

interface HandTrackerOverlayProps {
  cameraPassthrough: boolean;
  handTracking: boolean;
  cameraFacing: 'environment' | 'user';
  stereo: boolean;
  retryKey?: number;
  handFrameListenerRef?: MutableRefObject<((frame: AirHandFrame | null) => void) | null>;
  gameHandListenerRef?: MutableRefObject<((sample: GameHandSample | null) => void) | null>;
  onGesture: (event: GestureEvent) => void;
  onStatusMessage: (msg: string) => void;
  onStreamChange: (stream: MediaStream | null) => void;
  onCameraStateChange?: (state: { status: CameraStatus; error?: string }) => void;
}

interface LandmarkerResult {
  landmarks?: Point2D[][];
  worldLandmarks?: Point3D[][];
}

interface HandLandmarkerInstance {
  detectForVideo: (video: HTMLVideoElement, timestampMs: number) => LandmarkerResult;
  close?: () => void;
}

const JOINT_COUNT = 21;
const FINGERTIPS = new Set([4, 8, 12, 16, 20]);
const POSE_ARC_RADIUS = 19;
const POSE_ARC_CIRCUMFERENCE = 2 * Math.PI * POSE_ARC_RADIUS;

interface SkeletonHandNodes {
  group: SVGGElement | null;
  bones: Array<SVGLineElement | null>;
  joints: Array<SVGCircleElement | null>;
}

interface HandCursorNodes {
  cursor: HTMLDivElement | null;
  ring: HTMLDivElement | null;
  poseArc: SVGCircleElement | null;
  line: SVGLineElement | null;
  zoomLine: SVGLineElement | null;
  thumb: SVGCircleElement | null;
  index: SVGCircleElement | null;
  hands: [SkeletonHandNodes, SkeletonHandNodes];
}

const POSE_AR_LABELS: Partial<Record<StaticPose, string>> = {
  open_palm: 'التطبيقات',
  home_fist: 'تصغير',
  back_thumb: 'رجوع',
  peace_sign: 'الكتابة في الهواء',
  three_fingers: 'شمس الدين',
};

const SELECTABLE_SELECTOR =
  'button, a, input, textarea, select, [role="button"], [role="tab"], [role="menuitem"], [role="option"], summary, label';

function createEmptySkeletonNodes(): SkeletonHandNodes {
  return {
    group: null,
    bones: new Array(HAND_BONES.length).fill(null),
    joints: new Array(JOINT_COUNT).fill(null),
  };
}

function applySkeletonNodes(
  handNodes: SkeletonHandNodes,
  landmarks: Point2D[] | null,
  mirrorX: boolean,
  eyeOffsetPercent: number,
  eyeWidthPercent: number,
  isPrimary: boolean,
  activePinch: boolean,
) {
  if (!handNodes.group) return;
  if (!landmarks || landmarks.length < JOINT_COUNT) {
    handNodes.group.style.opacity = '0';
    return;
  }
  handNodes.group.style.opacity = '1';

  const mapX = (x: number) => (mirrorX ? 1 - x : x);
  const toScreenX = (normX: number) => `${(eyeOffsetPercent + normX * eyeWidthPercent).toFixed(2)}%`;
  const toScreenY = (normY: number) => `${(normY * 100).toFixed(2)}%`;

  const boneStroke = activePinch
    ? 'rgba(56,189,248,0.88)'
    : isPrimary
      ? 'rgba(125,211,252,0.44)'
      : 'rgba(196,181,253,0.42)';
  const jointFill = activePinch
    ? '#38bdf8'
    : isPrimary
      ? 'rgba(224,242,254,0.78)'
      : 'rgba(237,233,254,0.72)';

  for (let i = 0; i < HAND_BONES.length; i++) {
    const line = handNodes.bones[i];
    if (!line) continue;
    const [a, b] = HAND_BONES[i];
    line.setAttribute('x1', toScreenX(mapX(landmarks[a].x)));
    line.setAttribute('y1', toScreenY(landmarks[a].y));
    line.setAttribute('x2', toScreenX(mapX(landmarks[b].x)));
    line.setAttribute('y2', toScreenY(landmarks[b].y));
    line.setAttribute('stroke', boneStroke);
  }

  for (let i = 0; i < JOINT_COUNT; i++) {
    const dot = handNodes.joints[i];
    if (!dot) continue;
    dot.setAttribute('cx', toScreenX(mapX(landmarks[i].x)));
    dot.setAttribute('cy', toScreenY(landmarks[i].y));
    dot.setAttribute('fill', jointFill);
  }
}

function applyCursorNodes(
  nodes: HandCursorNodes | undefined,
  pointer: Point2D,
  primaryLm: Point2D[],
  secondaryLm: Point2D[] | null,
  mirrorX: boolean,
  pinching: boolean,
  twoHandZooming: boolean,
  pinchGap: number,
  poseProgress: number,
  clickFlash: boolean,
  eyeOffsetPercent: number,
  eyeWidthPercent: number,
) {
  if (!nodes) return;
  const mapX = (x: number) => (mirrorX ? 1 - x : x);
  const toScreenX = (normX: number) => `${(eyeOffsetPercent + normX * eyeWidthPercent).toFixed(2)}%`;
  const toScreenY = (normY: number) => `${(normY * 100).toFixed(2)}%`;

  const thumbTip = { x: mapX(primaryLm[4].x), y: primaryLm[4].y };
  const indexTip = { x: mapX(primaryLm[8].x), y: primaryLm[8].y };

  // 21-point skeleton wireframe for primary and optional secondary hand
  applySkeletonNodes(
    nodes.hands[0],
    primaryLm,
    mirrorX,
    eyeOffsetPercent,
    eyeWidthPercent,
    true,
    pinching || twoHandZooming,
  );
  applySkeletonNodes(
    nodes.hands[1],
    secondaryLm,
    mirrorX,
    eyeOffsetPercent,
    eyeWidthPercent,
    false,
    twoHandZooming,
  );

  // Connecting beam during two-hand pinch-to-zoom
  if (nodes.zoomLine) {
    if (twoHandZooming && secondaryLm && secondaryLm.length >= JOINT_COUNT) {
      const p1x = (thumbTip.x + indexTip.x) / 2;
      const p1y = (thumbTip.y + indexTip.y) / 2;
      const p2x = (mapX(secondaryLm[4].x) + mapX(secondaryLm[8].x)) / 2;
      const p2y = (secondaryLm[4].y + secondaryLm[8].y) / 2;
      nodes.zoomLine.setAttribute('x1', toScreenX(p1x));
      nodes.zoomLine.setAttribute('y1', toScreenY(p1y));
      nodes.zoomLine.setAttribute('x2', toScreenX(p2x));
      nodes.zoomLine.setAttribute('y2', toScreenY(p2y));
      nodes.zoomLine.style.opacity = '1';
    } else {
      nodes.zoomLine.style.opacity = '0';
    }
  }

  if (nodes.cursor) {
    nodes.cursor.style.left = toScreenX(pointer.x);
    nodes.cursor.style.top = toScreenY(pointer.y);
    nodes.cursor.style.opacity = twoHandZooming ? '0.35' : '1';
  }
  if (nodes.ring && !clickFlash && !pinching) {
    const proximity = Math.max(0, Math.min(1, 1 - (pinchGap - 0.18) / 0.52));
    const ringSize = Math.round(28 - proximity * 12);
    nodes.ring.style.width = `${ringSize}px`;
    nodes.ring.style.height = `${ringSize}px`;
  }
  if (nodes.poseArc) {
    const clamped = Math.max(0, Math.min(1, poseProgress));
    nodes.poseArc.style.opacity = clamped > 0.08 && !pinching && !twoHandZooming ? '1' : '0';
    nodes.poseArc.setAttribute(
      'stroke-dashoffset',
      `${(POSE_ARC_CIRCUMFERENCE * (1 - clamped)).toFixed(2)}`,
    );
  }
  if (nodes.line) {
    nodes.line.setAttribute('x1', toScreenX(thumbTip.x));
    nodes.line.setAttribute('y1', toScreenY(thumbTip.y));
    nodes.line.setAttribute('x2', toScreenX(indexTip.x));
    nodes.line.setAttribute('y2', toScreenY(indexTip.y));
  }
  if (nodes.thumb) {
    nodes.thumb.setAttribute('cx', toScreenX(thumbTip.x));
    nodes.thumb.setAttribute('cy', toScreenY(thumbTip.y));
  }
  if (nodes.index) {
    nodes.index.setAttribute('cx', toScreenX(indexTip.x));
    nodes.index.setAttribute('cy', toScreenY(indexTip.y));
  }
}

const HandCursorPair = memo(function HandCursorPair({
  pinching,
  twoHandZooming,
  pose,
  rippleKey,
  clickFlash,
  hoveringTarget,
  onRegisterNodes,
}: {
  pinching: boolean;
  twoHandZooming: boolean;
  pose: StaticPose;
  rippleKey: number;
  clickFlash: boolean;
  hoveringTarget: boolean;
  onRegisterNodes: (nodes: HandCursorNodes) => void;
}) {
  const nodesRef = useRef<HandCursorNodes>({
    cursor: null,
    ring: null,
    poseArc: null,
    line: null,
    zoomLine: null,
    thumb: null,
    index: null,
    hands: [createEmptySkeletonNodes(), createEmptySkeletonNodes()],
  });

  useEffect(() => {
    onRegisterNodes(nodesRef.current);
  }, [onRegisterNodes]);

  const poseLabel = POSE_AR_LABELS[pose];

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[995]">
      <svg className="h-full w-full overflow-visible">
        {/* Live 21-point hand skeletons for up to two hands (updated directly at 60 FPS) */}
        {[0, 1].map((handIdx) => (
          <g
            key={handIdx}
            ref={(el) => {
              nodesRef.current.hands[handIdx].group = el;
            }}
            style={{ opacity: 0 }}
          >
            {HAND_BONES.map((_, boneIdx) => (
              <line
                key={boneIdx}
                ref={(el) => {
                  nodesRef.current.hands[handIdx].bones[boneIdx] = el;
                }}
                x1="0%"
                y1="0%"
                x2="0%"
                y2="0%"
                stroke={handIdx === 0 ? 'rgba(125,211,252,0.44)' : 'rgba(196,181,253,0.42)'}
                strokeWidth={1.6}
                strokeLinecap="round"
              />
            ))}
            {Array.from({ length: JOINT_COUNT }, (_, jointIdx) => (
              <circle
                key={jointIdx}
                ref={(el) => {
                  nodesRef.current.hands[handIdx].joints[jointIdx] = el;
                }}
                cx="0%"
                cy="0%"
                r={FINGERTIPS.has(jointIdx) ? 3.2 : jointIdx === 0 ? 3.5 : 2.1}
                fill={handIdx === 0 ? 'rgba(224,242,254,0.78)' : 'rgba(237,233,254,0.72)'}
              />
            ))}
          </g>
        ))}

        {/* Two-hand pinch-to-zoom beam */}
        <line
          ref={(el) => {
            nodesRef.current.zoomLine = el;
          }}
          x1="0%"
          y1="0%"
          x2="0%"
          y2="0%"
          stroke="rgba(192,132,252,0.9)"
          strokeWidth={2.5}
          strokeDasharray="6 5"
          strokeLinecap="round"
          style={{ opacity: 0 }}
        />

        {/* Thumb-index pinch proximity beam */}
        <line
          ref={(el) => {
            nodesRef.current.line = el;
          }}
          x1="50%"
          y1="50%"
          x2="50%"
          y2="50%"
          stroke={pinching ? 'rgba(56,189,248,0.95)' : 'rgba(255,255,255,0.5)'}
          strokeWidth={pinching ? 2.5 : 1.5}
          strokeDasharray={pinching ? undefined : '4 4'}
        />
        <circle
          ref={(el) => {
            nodesRef.current.thumb = el;
          }}
          cx="50%"
          cy="50%"
          r={pinching ? 5 : 3.5}
          fill={pinching ? '#38bdf8' : 'rgba(255,255,255,0.85)'}
        />
        <circle
          ref={(el) => {
            nodesRef.current.index = el;
          }}
          cx="50%"
          cy="50%"
          r={pinching ? 5 : 3.5}
          fill={pinching ? '#38bdf8' : 'rgba(255,255,255,0.85)'}
        />
      </svg>

      {/* Main fused optical hand pointer — moved directly via GPU refs at 60 FPS */}
      <div
        ref={(el) => {
          nodesRef.current.cursor = el;
        }}
        className="absolute -translate-x-1/2 -translate-y-1/2 will-change-[left,top]"
        style={{ left: '50%', top: '50%' }}
      >
        {/* Circular static-pose hold progress ring */}
        <svg
          width="46"
          height="46"
          viewBox="0 0 46 46"
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-90 overflow-visible"
        >
          <circle
            ref={(el) => {
              nodesRef.current.poseArc = el;
            }}
            cx="23"
            cy="23"
            r={POSE_ARC_RADIUS}
            fill="none"
            stroke="rgba(56,189,248,0.95)"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeDasharray={POSE_ARC_CIRCUMFERENCE.toFixed(2)}
            strokeDashoffset={POSE_ARC_CIRCUMFERENCE.toFixed(2)}
            style={{ opacity: 0 }}
          />
        </svg>

        <div
          ref={(el) => {
            nodesRef.current.ring = el;
          }}
          className={`flex items-center justify-center rounded-full border-2 ${
            clickFlash
              ? 'h-[22px] w-[22px] border-emerald-200 bg-emerald-400/95 shadow-[0_0_24px_rgba(52,211,153,0.9)]'
              : pinching
                ? 'h-[18px] w-[18px] border-white bg-sky-400/90 shadow-[0_0_20px_rgba(56,189,248,0.9)]'
                : hoveringTarget
                  ? 'border-sky-300 bg-sky-400/35 shadow-[0_0_14px_rgba(56,189,248,0.6)]'
                  : 'border-white/90 bg-white/25'
          }`}
          style={{
            width: clickFlash ? '22px' : pinching ? '18px' : '24px',
            height: clickFlash ? '22px' : pinching ? '18px' : '24px',
          }}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              clickFlash || pinching ? 'bg-white' : hoveringTarget ? 'bg-sky-100' : 'bg-white/90'
            }`}
          />
        </div>

        {rippleKey > 0 && (
          <span
            key={rippleKey}
            className={`animate-pinch-ripple absolute left-1/2 top-1/2 h-9 w-9 rounded-full border-2 ${
              clickFlash ? 'border-emerald-300' : 'border-sky-300'
            }`}
          />
        )}

        {(clickFlash || twoHandZooming || pinching || poseLabel || hoveringTarget) && (
          <span
            className={`absolute left-1/2 top-full mt-2 -translate-x-1/2 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold text-white ${
              clickFlash
                ? 'bg-emerald-600/90'
                : twoHandZooming
                  ? 'bg-purple-600/90'
                  : 'bg-black/70'
            }`}
          >
            {clickFlash
              ? 'نقر ✓'
              : twoHandZooming
                ? 'تحجيم باليدين'
                : pinching
                  ? 'قرص'
                  : poseLabel || 'اقرص للاختيار'}
          </span>
        )}
      </div>
    </div>
  );
});

export function HandTrackerOverlay({
  cameraPassthrough,
  handTracking,
  cameraFacing,
  stereo,
  retryKey = 0,
  handFrameListenerRef,
  gameHandListenerRef,
  onGesture,
  onStatusMessage,
  onStreamChange,
  onCameraStateChange,
}: HandTrackerOverlayProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const gestureRef = useRef(createGestureEngineState());
  const onGestureRef = useRef(onGesture);
  onGestureRef.current = onGesture;
  const onStatusRef = useRef(onStatusMessage);
  onStatusRef.current = onStatusMessage;
  const onStreamRef = useRef(onStreamChange);
  onStreamRef.current = onStreamChange;
  const onCameraStateRef = useRef(onCameraStateChange);
  onCameraStateRef.current = onCameraStateChange;
  const stereoRef = useRef(stereo);
  stereoRef.current = stereo;

  // Discrete hand state only (triggers React render only when state changes, never per frame)
  const [handVisible, setHandVisible] = useState(false);
  const [pinchingState, setPinchingState] = useState(false);
  const [twoHandZoomState, setTwoHandZoomState] = useState(false);
  const [poseState, setPoseState] = useState<StaticPose>('');
  const [rippleKey, setRippleKey] = useState(0);
  const [clickFlash, setClickFlash] = useState(false);
  const [hoveringTarget, setHoveringTarget] = useState(false);

  const handVisibleRef = useRef(false);
  const pinchingRef = useRef(false);
  const twoHandZoomRef = useRef(false);
  const poseRef = useRef<StaticPose>('');
  const clickFlashRef = useRef(false);
  const hoveredElRef = useRef<HTMLElement | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const lastHitRef = useRef({ x: -1, y: -1, at: 0 });
  const eyeNodesRef = useRef<[HandCursorNodes | undefined, HandCursorNodes | undefined]>([
    undefined,
    undefined,
  ]);
  const registerLeft = useCallback((nodes: HandCursorNodes) => {
    eyeNodesRef.current[0] = nodes;
  }, []);
  const registerRight = useCallback((nodes: HandCursorNodes) => {
    eyeNodesRef.current[1] = nodes;
  }, []);

  const needsCamera = cameraPassthrough || handTracking;
  const isMirrored = cameraFacing === 'user';

  const clearHoveredElement = () => {
    if (hoveredElRef.current) {
      hoveredElRef.current.removeAttribute('data-hand-hover');
      hoveredElRef.current = null;
    }
    setHoveringTarget(false);
  };

  useEffect(() => {
    return () => {
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
      if (hoveredElRef.current) {
        hoveredElRef.current.removeAttribute('data-hand-hover');
      }
    };
  }, []);

  useEffect(() => {
    if (!needsCamera) {
      handVisibleRef.current = false;
      setHandVisible(false);
      twoHandZoomRef.current = false;
      setTwoHandZoomState(false);
      onCameraStateRef.current?.({ status: 'idle' });
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let landmarker: HandLandmarkerInstance | null = null;
    let rafId = 0;

    async function acquireStream(): Promise<MediaStream> {
      const videoConstraints = {
        width: { ideal: 480, max: 640 },
        height: { ideal: 360, max: 480 },
        frameRate: { ideal: 60, max: 60 },
      };
      try {
        // 1. Strict rear/front camera request
        return await navigator.mediaDevices.getUserMedia({
          video: { ...videoConstraints, facingMode: { exact: cameraFacing } },
          audio: false,
        });
      } catch {
        try {
          // 2. Soft facingMode preference for single-camera phones / laptops
          return await navigator.mediaDevices.getUserMedia({
            video: { ...videoConstraints, facingMode: { ideal: cameraFacing } },
            audio: false,
          });
        } catch {
          // 3. Universal fallback for any attached webcam or virtual camera
          return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
      }
    }

    async function waitForVideoFrame(video: HTMLVideoElement): Promise<void> {
      if (video.readyState >= 2 && video.videoWidth > 0) return;
      await new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          video.removeEventListener('loadeddata', finish);
          video.removeEventListener('playing', finish);
          window.clearTimeout(timer);
          resolve();
        };
        const timer = window.setTimeout(finish, 2500);
        video.addEventListener('loadeddata', finish, { once: true });
        video.addEventListener('playing', finish, { once: true });
      });
    }

    async function boot() {
      onCameraStateRef.current?.({ status: 'loading' });
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          const msg = 'المتصفح لا يدعم الوصول إلى الكاميرا (تأكد من فتح التطبيق عبر HTTPS).';
          onCameraStateRef.current?.({ status: 'error', error: msg });
          onStatusRef.current(msg);
          return;
        }
        stream = await acquireStream();
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        // Detect real active track facingMode (laptops often return 'user' or undefined even when 'environment' was requested!)
        const trackSettings = stream.getVideoTracks()[0]?.getSettings?.();
        const actualFacing = trackSettings?.facingMode;
        const effectiveMirrored =
          actualFacing === 'environment' ? false : actualFacing === 'user' ? true : isMirrored;

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          video.muted = true;
          video.playsInline = true;
          await video.play().catch(() => {});
          await waitForVideoFrame(video);
        }
        onStreamRef.current(stream);

        const label = effectiveMirrored ? 'الأمامية' : 'الخلفية';
        if (!handTracking) {
          onCameraStateRef.current?.({ status: 'active' });
          onStatusRef.current(`تم تشغيل الكاميرا ${label} للرؤية وتمرير الواقع.`);
          return;
        }

        // Clearly report model download/init separately so HUD never says "show hands" before tracker is ready!
        onCameraStateRef.current?.({ status: 'loading_model' });
        onStatusRef.current(`جارٍ تحميل نموذج تتبع اليدين عبر الكاميرا ${label}...`);
        const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
        const mod = (await import(/* @vite-ignore */ `${base}/vision_bundle.mjs`)) as {
          FilesetResolver: { forVisionTasks: (url: string) => Promise<unknown> };
          HandLandmarker: {
            createFromOptions: (
              resolver: unknown,
              opts: Record<string, unknown>,
            ) => Promise<HandLandmarkerInstance>;
          };
        };

        const vision = await mod.FilesetResolver.forVisionTasks(`${base}/wasm`);
        const modelAssetPath =
          'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
        const sharedOpts = {
          runningMode: 'VIDEO',
          numHands: 2,
          // Forgiving thresholds keep clasped two-hand finger-guns pointing straight at the camera locked!
          minHandDetectionConfidence: 0.35,
          minHandPresenceConfidence: 0.35,
          minTrackingConfidence: 0.35,
        };

        // Prefer CPU delegate first so MediaPipe NEVER collides with Three.js WebGL2 context
        // (prevents silent empty landmarks, GPU context loss, and crashes inside iframe/WebViews).
        try {
          landmarker = await mod.HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath, delegate: 'CPU' },
            ...sharedOpts,
          });
        } catch {
          landmarker = await mod.HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath, delegate: 'GPU' },
            ...sharedOpts,
          });
        }

        if (cancelled) {
          landmarker.close?.();
          return;
        }

        onCameraStateRef.current?.({ status: 'active' });
        onStatusRef.current(`تتبع اليدين جاهز بالكاميرا ${label} — ارفع يدك أو يديك أمام العدسة.`);
        let lastTime = -1;
        let lastDetectAt = 0;
        let lastDetectTs = 0;
        let consecutiveErrors = 0;
        let missFrames = 0;
        let avgDetectMs = 20;
        let handTrack: HandIdentityTrack = { primaryPalm: null, secondaryPalm: null };
        const smooth1 = createLandmarkSmootherState();
        const smooth2 = createLandmarkSmootherState();
        const smooth1Buf2d = Array.from({ length: JOINT_COUNT }, () => ({ x: 0, y: 0 }));
        const smooth1Buf3d = Array.from({ length: JOINT_COUNT }, () => ({ x: 0, y: 0, z: 0 }));
        const smooth2Buf2d = Array.from({ length: JOINT_COUNT }, () => ({ x: 0, y: 0 }));
        const smooth2Buf3d = Array.from({ length: JOINT_COUNT }, () => ({ x: 0, y: 0, z: 0 }));
        const primaryBuf = Array.from({ length: JOINT_COUNT }, () => ({ x: 0, y: 0 }));
        const secondaryBuf = Array.from({ length: JOINT_COUNT }, () => ({ x: 0, y: 0 }));

        const loop = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const now = performance.now();
          // Adaptive inference pacing: targets ~60 Hz on fast devices, auto-paces on older phones!
          const minInterval = Math.max(16, Math.min(46, Math.round(avgDetectMs * 1.15)));
          const frameReady = Boolean(v && landmarker && v.readyState >= 2 && v.videoWidth > 0);
          const frameChanged = Boolean(v && v.currentTime !== lastTime);
          if (frameReady && v && landmarker && now - lastDetectAt >= minInterval && (frameChanged || now - lastDetectAt >= 110)) {
            const dtMs = lastDetectAt > 0 ? now - lastDetectAt : 16;
            lastTime = v.currentTime;
            lastDetectAt = now;
            const ts = Math.max(lastDetectTs + 1, Math.round(now));
            lastDetectTs = ts;
            let res: LandmarkerResult;
            const detectStart = performance.now();
            try {
              res = landmarker.detectForVideo(v, ts);
              const detectDur = performance.now() - detectStart;
              avgDetectMs = avgDetectMs * 0.78 + detectDur * 0.22;
              consecutiveErrors = 0;
            } catch (detErr) {
              consecutiveErrors += 1;
              if (consecutiveErrors === 8) {
                const detail = detErr instanceof Error ? detErr.message : '';
                onCameraStateRef.current?.({
                  status: 'error',
                  error: detail
                    ? `تعذّر تحليل صورة اليدين: ${detail}`
                    : 'تعذّر تحليل صورة اليدين على هذا الجهاز. أعد المحاولة.',
                });
              }
              rafId = window.requestAnimationFrame(loop);
              return;
            }

            // Keep primary and secondary hand identities locked across overlapping two-hand movements
            const matched = matchTrackedHands(
              handTrack,
              res.landmarks ?? [],
              res.worldLandmarks ?? [],
            );
            handTrack = matched.nextTrack;

            // 3-frame occlusion grace buffer: ride smoothly through brief motion-blur dropouts
            let lm: Point2D[] | null = matched.primary2d;
            let wlm: Point3D[] | null = matched.primary3d;
            let lm2: Point2D[] | null = matched.secondary2d;
            let wlm2: Point3D[] | null = matched.secondary3d;

            if (lm && lm.length >= JOINT_COUNT) {
              missFrames = 0;
              lm = smoothLandmarks2D(smooth1.points2d, lm, dtMs, { out: smooth1Buf2d });
              smooth1.points2d = lm;
              if (wlm && wlm.length >= JOINT_COUNT) {
                wlm = smoothLandmarks3D(smooth1.points3d, wlm, dtMs, { out: smooth1Buf3d });
                smooth1.points3d = wlm;
              } else {
                smooth1.points3d = null;
              }
              smooth1.lastAt = now;
            } else if (missFrames < 3 && smooth1.points2d && now - smooth1.lastAt <= 140) {
              missFrames += 1;
              lm = smooth1.points2d;
              wlm = smooth1.points3d;
            } else {
              missFrames = 0;
              smooth1.points2d = null;
              smooth1.points3d = null;
            }

            if (lm2 && lm2.length >= JOINT_COUNT) {
              lm2 = smoothLandmarks2D(smooth2.points2d, lm2, dtMs, { out: smooth2Buf2d });
              smooth2.points2d = lm2;
              if (wlm2 && wlm2.length >= JOINT_COUNT) {
                wlm2 = smoothLandmarks3D(smooth2.points3d, wlm2, dtMs, { out: smooth2Buf3d });
                smooth2.points3d = wlm2;
              } else {
                smooth2.points3d = null;
              }
              smooth2.lastAt = now;
            } else if (now - smooth2.lastAt > 120) {
              smooth2.points2d = null;
              smooth2.points3d = null;
            }

            // Check simultaneous two-hand pinch-to-zoom ONLY outside the shooter game
            // (so two-handed weapon grip/reload never triggers OS zoom or cancels tracking!)
            const inGame = Boolean(gameHandListenerRef?.current);
            const zoomResult = inGame
              ? { nextSpan: null, scaleDelta: 0 }
              : detectTwoHandZoom(
                  gestureRef.current.twoHandSpan,
                  lm && wlm ? { screen: lm, world: wlm } : null,
                  lm2 && wlm2 ? { screen: lm2, world: wlm2 } : null,
                  effectiveMirrored,
                );
            const isZooming = zoomResult.nextSpan !== null;
            if (isZooming !== twoHandZoomRef.current) {
              twoHandZoomRef.current = isZooming;
              setTwoHandZoomState(isZooming);
            }

            let events: GestureEvent[] = [];
            if (isZooming) {
              // Suppress single-hand click/drag chatter while resizing with both hands
              gestureRef.current = {
                ...gestureRef.current,
                twoHandSpan: zoomResult.nextSpan,
                pinching: false,
                dragging: false,
                clickAnchor: null,
                poseFrames: 0,
                poseProgress: 0,
                palmHistory: [],
                lastUpdateAt: now,
              };
              if (Math.abs(zoomResult.scaleDelta) > 0) {
                events.push({ name: 'two_hand_zoom', scaleDelta: zoomResult.scaleDelta });
              }
            } else {
              // Mirror front camera only (detected from real active track!)
              const step = processHandLandmarks(gestureRef.current, lm, wlm, now, {
                mirrorX: effectiveMirrored,
              });
              gestureRef.current = {
                ...step.nextState,
                twoHandSpan: null,
              };
              events = step.events;
            }

            const nextState = gestureRef.current;

            if (lm && lm.length >= JOINT_COUNT) {
              if (!handVisibleRef.current) {
                handVisibleRef.current = true;
                setHandVisible(true);
              }
              if (nextState.pinching !== pinchingRef.current) {
                pinchingRef.current = nextState.pinching;
                setPinchingState(nextState.pinching);
              }
              if (nextState.pose !== poseRef.current) {
                poseRef.current = nextState.pose;
                setPoseState(nextState.pose);
              }

              // Direct 60 FPS DOM/SVG cursor + skeleton + pose progress ring updates
              const isStereo = stereoRef.current;
              if (isStereo) {
                applyCursorNodes(
                  eyeNodesRef.current[0],
                  nextState.pointer,
                  lm,
                  lm2,
                  effectiveMirrored,
                  nextState.pinching,
                  isZooming,
                  nextState.pinchGap,
                  nextState.poseProgress,
                  clickFlashRef.current,
                  0,
                  50,
                );
                applyCursorNodes(
                  eyeNodesRef.current[1],
                  nextState.pointer,
                  lm,
                  lm2,
                  effectiveMirrored,
                  nextState.pinching,
                  isZooming,
                  nextState.pinchGap,
                  nextState.poseProgress,
                  clickFlashRef.current,
                  50,
                  50,
                );
              } else {
                applyCursorNodes(
                  eyeNodesRef.current[0],
                  nextState.pointer,
                  lm,
                  lm2,
                  effectiveMirrored,
                  nextState.pinching,
                  isZooming,
                  nextState.pinchGap,
                  nextState.poseProgress,
                  clickFlashRef.current,
                  0,
                  100,
                );
              }

              // Direct 60 FPS stream to Air Draw canvas (zero React re-renders)
              handFrameListenerRef?.current?.(
                isZooming
                  ? null
                  : {
                      normX: nextState.pointer.x,
                      normY: nextState.pointer.y,
                      pinching: nextState.pinching,
                    },
              );

              // Direct stream to Tactical Shooter (aim steering + recoil sync + trigger pull + thumb drop + reload + live skeleton!)
              if (gameHandListenerRef?.current) {
                const mapX = (x: number) => (effectiveMirrored ? 1 - x : x);
                const hasSecond = Boolean(lm2 && lm2.length >= JOINT_COUNT);
                const reloadLm = hasSecond ? lm2! : lm;
                const p1x = (mapX(lm[0].x) + mapX(lm[9].x)) / 2;
                const p1y = (lm[0].y + lm[9].y) / 2;
                const p2x = hasSecond ? (mapX(lm2![0].x) + mapX(lm2![9].x)) / 2 : p1x;
                const p2y = hasSecond ? (lm2![0].y + lm2![9].y) / 2 : p1y;
                const handSpan = hasSecond ? Math.hypot(p2x - p1x, p2y - p1y) : undefined;

                const anchorX = (mapX(reloadLm[0].x) + mapX(reloadLm[9].x)) / 2;
                const anchorY = (reloadLm[0].y + reloadLm[9].y) / 2;

                // When two hands are clasped in a pistol grip (Videos 1-7), averaging both palms
                // eliminates jumps whenever MediaPipe swaps hand 0 and hand 1 indices between frames!
                const claspedGrip = Boolean(hasSecond && handSpan !== undefined && handSpan < 0.25);
                const rawAimX = claspedGrip ? (p1x + p2x) / 2 : p1x;
                const rawAimY = claspedGrip ? (p1y + p2y) / 2 : p1y;
                const aimX = claspedGrip ? rawAimX : rawAimX * 0.65 + nextState.pointer.x * 0.35;
                const aimY = claspedGrip ? rawAimY : rawAimY * 0.65 + nextState.pointer.y * 0.35;

                // Wrist roll from index MCP (5) -> pinky MCP (17)
                const kx = mapX(lm[17].x) - mapX(lm[5].x);
                const ky = lm[17].y - lm[5].y;
                const aimRoll = Math.atan2(ky, kx || 0.0001) * 0.55;

                // Fill pre-allocated buffers (zero per-frame array/object allocation!)
                for (let i = 0; i < JOINT_COUNT; i++) {
                  primaryBuf[i].x = mapX(lm[i].x);
                  primaryBuf[i].y = lm[i].y;
                }
                if (hasSecond) {
                  for (let i = 0; i < JOINT_COUNT; i++) {
                    secondaryBuf[i].x = mapX(lm2![i].x);
                    secondaryBuf[i].y = lm2![i].y;
                  }
                }
                const triggerPull = Math.max(
                  computeIndexTriggerPull(wlm, lm),
                  hasSecond ? computeIndexTriggerPull(wlm2, lm2) : 0,
                );
                const thumbHammerDrop = Math.max(
                  computeThumbHammerDrop(lm, wlm),
                  hasSecond ? computeThumbHammerDrop(lm2, wlm2) : 0,
                );

                gameHandListenerRef.current({
                  x: anchorX,
                  y: anchorY,
                  aimX,
                  aimY,
                  aimRoll,
                  offHandX: hasSecond ? p2x : undefined,
                  offHandY: hasSecond ? p2y : undefined,
                  handSpan,
                  primaryLandmarks: primaryBuf,
                  secondaryLandmarks: hasSecond ? secondaryBuf : undefined,
                  handCount: hasSecond ? 2 : 1,
                  triggerPull,
                  thumbHammerDrop,
                  pinching: nextState.pinching,
                  isSecondaryHand: hasSecond,
                  t: now,
                });
              }

              if (!isZooming && !inGame) {
                // Throttled gaze hit-test reduces synchronous layout stalls
                const pt = mapHandPointerToScreen(
                  nextState.pointer.x,
                  nextState.pointer.y,
                  window.innerWidth,
                  window.innerHeight,
                  isStereo,
                );
                const lh = lastHitRef.current;
                if (shouldRunHitTest(lh.x, lh.y, pt.x, pt.y, lh.at, now, 32, 2)) {
                  lh.x = pt.x;
                  lh.y = pt.y;
                  lh.at = now;
                  const under = document.elementFromPoint(pt.x, pt.y) as HTMLElement | null;
                  const target = under?.closest(SELECTABLE_SELECTOR) as HTMLElement | null;
                  const validTarget =
                    target && !target.hasAttribute('disabled') && target.getAttribute('aria-disabled') !== 'true'
                      ? target
                      : null;
                  if (validTarget !== hoveredElRef.current) {
                    if (hoveredElRef.current) {
                      hoveredElRef.current.removeAttribute('data-hand-hover');
                    }
                    hoveredElRef.current = validTarget;
                    if (validTarget) {
                      validTarget.setAttribute('data-hand-hover', 'true');
                    }
                    setHoveringTarget(Boolean(validTarget));
                  }
                }
              } else {
                clearHoveredElement();
              }
            } else {
              if (handVisibleRef.current) {
                handVisibleRef.current = false;
                setHandVisible(false);
              }
              if (pinchingRef.current) {
                pinchingRef.current = false;
                setPinchingState(false);
              }
              if (twoHandZoomRef.current) {
                twoHandZoomRef.current = false;
                setTwoHandZoomState(false);
              }
              if (poseRef.current !== '') {
                poseRef.current = '';
                setPoseState('');
              }
              handFrameListenerRef?.current?.(null);
              gameHandListenerRef?.current?.(null);
              clearHoveredElement();
            }

            // Suppress OS-level gestures (fist minimize, open palm launcher, swipe rotate, back close)
            // while the shooter game is actively reading the player's hands!
            if (!inGame) {
              for (const ev of events) {
                if (ev.name === 'pinch_click') {
                  setRippleKey((k) => k + 1);
                  clickFlashRef.current = true;
                  setClickFlash(true);
                  if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
                  clickTimerRef.current = window.setTimeout(() => {
                    clickFlashRef.current = false;
                    setClickFlash(false);
                  }, 480);
                } else if (ev.name === 'drag_start') {
                  setRippleKey((k) => k + 1);
                }
                onGestureRef.current(ev);
              }
            }
          }
          rafId = window.requestAnimationFrame(loop);
        };
        rafId = window.requestAnimationFrame(loop);
      } catch (err) {
        if (!cancelled) {
          const raw = err instanceof Error ? err.message : '';
          const friendly = /denied|permission/i.test(raw)
            ? 'تم رفض إذن الكاميرا. اسمح بالوصول للكاميرا من إعدادات المتصفح ثم أعد المحاولة.'
            : /not found|device/i.test(raw)
              ? 'لم يتم العثور على كاميرا متصلة بهذا الجهاز.'
              : raw
                ? `تعذّر تشغيل الكاميرا: ${raw}`
                : 'تعذّر الوصول إلى الكاميرا على هذا الجهاز.';
          onCameraStateRef.current?.({ status: 'error', error: friendly });
          onStatusRef.current(friendly);
        }
      }
    }

    boot();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (landmarker) landmarker.close?.();
      if (stream) stream.getTracks().forEach((t) => t.stop());
      clearHoveredElement();
      onStreamRef.current(null);
    };
  }, [needsCamera, handTracking, cameraFacing, isMirrored, retryKey]);

  if (!needsCamera) return null;

  return (
    <>
      <video
        ref={videoRef}
        playsInline
        autoPlay
        muted
        data-camera-facing={cameraFacing}
        data-camera-mirrored={String(isMirrored)}
        className={`pointer-events-none fixed object-cover transition-opacity duration-300 ${
          isMirrored ? '-scale-x-100' : ''
        } ${
          cameraPassthrough && !stereo
            ? 'inset-0 z-0 h-full w-full opacity-100'
            : 'left-0 top-0 z-[-1] h-20 w-20 opacity-[0.004]'
        }`}
      />

      {handTracking && handVisible && (
        stereo ? (
          <>
            <HandCursorPair
              pinching={pinchingState}
              twoHandZooming={twoHandZoomState}
              pose={poseState}
              rippleKey={rippleKey}
              clickFlash={clickFlash}
              hoveringTarget={hoveringTarget}
              onRegisterNodes={registerLeft}
            />
            <HandCursorPair
              pinching={pinchingState}
              twoHandZooming={twoHandZoomState}
              pose={poseState}
              rippleKey={rippleKey}
              clickFlash={clickFlash}
              hoveringTarget={hoveringTarget}
              onRegisterNodes={registerRight}
            />
          </>
        ) : (
          <HandCursorPair
            pinching={pinchingState}
            twoHandZooming={twoHandZoomState}
            pose={poseState}
            rippleKey={rippleKey}
            clickFlash={clickFlash}
            hoveringTarget={hoveringTarget}
            onRegisterNodes={registerLeft}
          />
        )
      )}
    </>
  );
}
