export type AppId =
  | 'notes'
  | 'browser'
  | 'media'
  | 'photos'
  | 'music'
  | 'maps'
  | 'shooter'
  | 'calculator'
  | 'clock'
  | 'direct'
  | 'settings';

export type EnvironmentId = 'room' | 'alpine' | 'desert' | 'camera';

export interface HeadPose {
  /** Horizontal look angle in degrees (-180..180, wraps seamlessly 360°) */
  yaw: number;
  /** Vertical look angle in degrees (-78..78) */
  pitch: number;
}

export interface SpatialWindow {
  id: string;
  appId: AppId;
  title: string;
  /** World-space horizontal angle in degrees (-180..180, anchored anywhere in 360° room) */
  worldX: number;
  /** World-space vertical angle in degrees (-72..72) */
  worldY: number;
  /** Depth in normalized spatial units (-260 near .. 220 far; 0 = default arm's reach) */
  worldZ: number;
  /** Base window width in pixels at 1440px viewport */
  width: number;
  /** Base window height in pixels at 900px viewport */
  height: number;
  /** Scale multiplier (0.65..1.75) */
  scale: number;
  /** Stacking order */
  zIndex: number;
  /** Minimized to dock */
  minimized: boolean;
  /** Optional Follow-Me lock ("أخذها معي" permanently pinned to view) */
  followHead: boolean;
  /** Timestamp for open animation */
  openedAt: number;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  updatedAt: number;
}

export interface CustomShortcut {
  id: string;
  name: string;
  url: string;
  accent: string;
  category: 'work' | 'media' | 'social' | 'tools';
}

export interface SpatialSettings {
  environment: EnvironmentId;
  /** 0 = crisp passthrough room/camera, 100 = dim immersive backdrop */
  immersion: number;
  /** Stereo Side-by-Side VR headset split mode */
  stereo: boolean;
  /** Stereoscopic eye separation intensity in pixels (0..26) */
  ipd: number;
  /** Whether head-tracking controls are enabled (arrows/mouse-drag/gyro) */
  headTracking: boolean;
  /** Whether MediaPipe webcam hand tracking is active */
  handTracking: boolean;
  /** Which camera lens to use for live passthrough & hand tracking */
  cameraFacing: 'environment' | 'user';
  /** Whether device gyroscope orientation is active on phones */
  gyroEnabled: boolean;
  /** Whether Music soundscape pans in stereo with head yaw */
  spatialAudio: boolean;
  /** Glass surface style */
  glassTheme: 'frosted' | 'obsidian';
  /** 60 FPS performance mode: lighter GPU glass blur and zero-repaint compositing */
  highFpsMode: boolean;
}

export type GestureEventName =
  | 'open_palm'
  | 'pinch_click'
  | 'double_pinch'
  | 'drag_start'
  | 'drag_move'
  | 'drag_end'
  | 'back_thumb'
  | 'home_fist'
  | 'peace_sign'
  | 'three_fingers'
  | 'swipe_left'
  | 'swipe_right'
  | 'two_hand_zoom';

export interface GestureEvent {
  name: GestureEventName;
  dx?: number;
  dy?: number;
  x?: number;
  y?: number;
  /** Relative scale delta for two-hand pinch zoom (positive = enlarge, negative = shrink) */
  scaleDelta?: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface Point3D {
  x: number;
  y: number;
  z: number;
}
