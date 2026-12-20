import { createSeededRng } from '../diorama/simulation';
import type {
  DioramaConfig,
  ExportDuration,
  OilRigCameraMode,
  ThemeId,
} from '../diorama/types';
import type {
  ThemeAudioEvent,
  ThemeCameraModeOption,
  ThemePlugin,
  ThemeRenderHelpers,
  ThemeRuntimeInstance,
} from './types';

// =============================================================================
// TYPES & CAMERA MODES
// =============================================================================

export type PalmSceneIndex = 1 | 2 | 3 | 4;

export type PalmCameraMode =
  | OilRigCameraMode
  | 'directors-cut'
  | 'scene-1-aerial'
  | 'scene-2-harvest'
  | 'scene-3-tph'
  | 'scene-4-pks';

export interface VirtualCameraKeyframe {
  t: number; // 0..1 normalized
  panX: number; // normalized shift (-0.2..0.2)
  panY: number; // normalized shift (-0.2..0.2)
  zoom: number; // scale (>= 1.0)
  tilt: number; // subtle roll/tilt in radians
  focusX: number; // normalized spotlight / vignette center X
  focusY: number; // normalized spotlight / vignette center Y (safe zone 0.2..0.7)
  vignette: number; // 0.15..0.28 peripheral dim strength
}

export interface VirtualCameraPose {
  panX: number;
  panY: number;
  zoom: number;
  tilt: number;
  focusX: number;
  focusY: number;
  vignette: number;
  shakeX: number;
  shakeY: number;
}

export interface PalmDirectorCutState {
  mode: OilRigCameraMode;
  primaryScene: PalmSceneIndex;
  primaryLocalT: number;
  secondaryScene: PalmSceneIndex | null;
  secondaryLocalT: number;
  transitionAlpha: number; // 0..1 smooth wipe/dissolve during last 10% of each quarter
}

export interface PalmSceneState {
  scene: PalmSceneIndex;
  localT: number;
  camera: VirtualCameraPose;
  // Scene 1: Aerial Drone
  cloudOffset: number;
  sunbeamSweep: number;
  // Scene 2: Low-Angle Harvest
  egrekSwing: number; // 0..1 cutting arc
  cutFlash: number; // 0..1 right on stalk slice
  leafChipBurst: number; // 0..1 flying frond chips
  ffbDetached: boolean;
  ffbFallT: number; // 0..1 drop trajectory
  ffbLanded: boolean;
  dustPuff: number; // 0..1 cushioned impact dust
  // Scene 3: Tracking Angkut ke TPH
  dollyDistance: number; // continuous parallax scroll coordinate
  workerXNorm: number; // worker + wheelbarrow horizontal screen anchor
  wheelAngle: number; // spoked wheel rotation in radians
  stridePhase: number;
  truckIdleBounce: number;
  tphXNorm: number; // TPH bay + yellow-green truck anchor
  // Scene 4: Cutaway PKS
  activeMillStation: 1 | 2 | 3;
  steamLevel: number; // 0..1 sterilizer steam
  screwAngle: number; // radians for helical auger
  pressPulse: number; // 0..1 rhythmic press cycle
  cpoFillLevel: number; // 0.16..0.94 golden CPO tank fill
  cpoPourActive: number; // 0..1 golden oil pouring stream
  // Synchronized audio levels (0..1)
  breezeLevel: number;
  birdLevel: number;
  truckEngineLevel: number;
  wheelbarrowLevel: number;
  millSteamAudio: number;
  millPressAudio: number;
  millPourAudio: number;
}

export const PALM_OIL_CAMERA_OPTIONS: ThemeCameraModeOption[] = [
  {
    value: 'full-cycle',
    label: "Director's Cut (4 Angle Otomatis)",
    shortLabel: "Director's Cut",
  },
  {
    value: 'scene-1-overview',
    label: 'Adegan 1: Aerial Drone Kebun Sawit',
    shortLabel: 'Adegan 1: Aerial Drone',
  },
  {
    value: 'scene-2-drilling',
    label: 'Adegan 2: Low-Angle Panen TBS',
    shortLabel: 'Adegan 2: Low-Angle Panen',
  },
  {
    value: 'scene-3-reservoir',
    label: 'Adegan 3: Tracking Angkut ke TPH',
    shortLabel: 'Adegan 3: Tracking ke TPH',
  },
  {
    value: 'scene-4-flare',
    label: 'Adegan 4: Cutaway Pabrik Kelapa Sawit (PKS)',
    shortLabel: 'Adegan 4: Cutaway PKS',
  },
];

// Normalized local trigger points inside Scene 2 (harvest)
export const PALM_EGREK_CUT_LOCAL_T = 0.36;
export const PALM_TBS_IMPACT_LOCAL_T = 0.62;
// Normalized global trigger points inside Director's Cut (Q2 = 0.25..0.50)
export const PALM_DIRECTOR_CUT_EGREK_T = 0.25 + PALM_EGREK_CUT_LOCAL_T * 0.25;
export const PALM_DIRECTOR_CUT_THUD_T = 0.25 + PALM_TBS_IMPACT_LOCAL_T * 0.25;

// Lightweight per-frame telemetry shared strictly inside this plugin for scene-adaptive SFX
const palmAudioTelemetry = {
  activeScene: 1 as PalmSceneIndex,
  breezeLevel: 0.7,
  birdLevel: 0.6,
  truckEngineLevel: 0,
  wheelbarrowLevel: 0,
  millSteamAudio: 0,
  millPressAudio: 0,
  millPourAudio: 0,
};

// =============================================================================
// MATH & VIRTUAL CAMERA RIG HELPERS (PURE & DETERMINISTIC)
// =============================================================================

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function easeInQuad(t: number): number {
  const c = clamp01(t);
  return c * c;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function normalizePalmCameraMode(mode: PalmCameraMode | string | undefined): OilRigCameraMode {
  switch (mode) {
    case 'scene-1-overview':
    case 'scene-1-aerial':
      return 'scene-1-overview';
    case 'scene-2-drilling':
    case 'scene-2-harvest':
      return 'scene-2-drilling';
    case 'scene-3-reservoir':
    case 'scene-3-tph':
      return 'scene-3-reservoir';
    case 'scene-4-flare':
    case 'scene-4-pks':
      return 'scene-4-flare';
    default:
      return 'full-cycle';
  }
}

/**
 * Evaluates smooth keyframed Virtual Camera Rig pose using easeInOutCubic easing
 * plus optional weighted micro screen-shake offsets.
 */
export function evaluateVirtualCameraRig(
  keyframes: readonly VirtualCameraKeyframe[],
  tRaw: number,
  shakeX = 0,
  shakeY = 0
): VirtualCameraPose {
  const t = clamp01(tRaw);
  if (keyframes.length === 0) {
    return {
      panX: 0,
      panY: 0,
      zoom: 1,
      tilt: 0,
      focusX: 0.5,
      focusY: 0.45,
      vignette: 0.2,
      shakeX,
      shakeY,
    };
  }
  if (keyframes.length === 1 || t <= keyframes[0].t) {
    return { ...keyframes[0], shakeX, shakeY };
  }
  const last = keyframes[keyframes.length - 1];
  if (t >= last.t) {
    return { ...last, shakeX, shakeY };
  }

  let k0 = keyframes[0];
  let k1 = keyframes[1];
  for (let i = 0; i < keyframes.length - 1; i++) {
    if (t >= keyframes[i].t && t <= keyframes[i + 1].t) {
      k0 = keyframes[i];
      k1 = keyframes[i + 1];
      break;
    }
  }

  const span = Math.max(1e-6, k1.t - k0.t);
  const eased = easeInOutCubic((t - k0.t) / span);

  return {
    panX: lerp(k0.panX, k1.panX, eased),
    panY: lerp(k0.panY, k1.panY, eased),
    zoom: lerp(k0.zoom, k1.zoom, eased),
    tilt: lerp(k0.tilt, k1.tilt, eased),
    focusX: lerp(k0.focusX, k1.focusX, eased),
    focusY: lerp(k0.focusY, k1.focusY, eased),
    vignette: lerp(k0.vignette, k1.vignette, eased),
    shakeX,
    shakeY,
  };
}

/**
 * Computes parallax-scaled translation, zoom, and tilt for a specific depth layer
 * (far=0.25, mid=0.60, main=1.0, foreground=1.45).
 */
export function computeParallaxLayerTransform(
  cam: VirtualCameraPose,
  width: number,
  height: number,
  depthFactor: number
): { tx: number; ty: number; zoom: number; tilt: number } {
  const layerZoom = 1 + (cam.zoom - 1) * (0.35 + 0.65 * Math.min(1.25, depthFactor));
  const shakeScale = depthFactor >= 0.9 ? 1 : depthFactor * 0.35;
  const tx = -cam.panX * width * depthFactor + cam.shakeX * shakeScale;
  const ty = -cam.panY * height * depthFactor + cam.shakeY * shakeScale;
  const tilt = cam.tilt * Math.min(1.1, 0.3 + 0.7 * depthFactor);
  return { tx, ty, zoom: layerZoom, tilt };
}

function applyParallaxCamera(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cam: VirtualCameraPose,
  depthFactor: number
): void {
  const { tx, ty, zoom, tilt } = computeParallaxLayerTransform(cam, width, height, depthFactor);
  const cx = width * 0.5;
  const cy = height * 0.45;
  ctx.translate(cx + tx, cy + ty);
  if (Math.abs(tilt) > 1e-5) {
    ctx.rotate(tilt);
  }
  ctx.scale(zoom, zoom);
  ctx.translate(-cx, -cy);
}

// =============================================================================
// CAMERA KEYFRAMES FOR ALL 4 DISTINCT EDUCATIONAL ANGLES
// =============================================================================

const SCENE_1_AERIAL_KEYFRAMES: readonly VirtualCameraKeyframe[] = [
  // Slow diagonal pan + gentle pull-back (1.18x -> 1.02x) + subtle aerial bank
  { t: 0.0, panX: -0.048, panY: -0.036, zoom: 1.18, tilt: 0.014, focusX: 0.48, focusY: 0.46, vignette: 0.2 },
  { t: 0.42, panX: 0.012, panY: 0.008, zoom: 1.09, tilt: 0.002, focusX: 0.52, focusY: 0.45, vignette: 0.18 },
  { t: 0.80, panX: 0.042, panY: 0.028, zoom: 1.02, tilt: -0.011, focusX: 0.50, focusY: 0.47, vignette: 0.19 },
  { t: 1.0, panX: -0.048, panY: -0.036, zoom: 1.18, tilt: 0.014, focusX: 0.48, focusY: 0.46, vignette: 0.2 },
];

const SCENE_2_HARVEST_KEYFRAMES: readonly VirtualCameraKeyframe[] = [
  // Low-angle upward push-in on crown -> fast tilt-down tracking falling FFB -> ground impact -> smooth loop reset
  { t: 0.0, panX: -0.01, panY: 0.02, zoom: 1.04, tilt: -0.008, focusX: 0.50, focusY: 0.44, vignette: 0.22 },
  { t: 0.36, panX: 0.018, panY: -0.062, zoom: 1.16, tilt: 0.014, focusX: 0.55, focusY: 0.32, vignette: 0.25 },
  { t: 0.46, panX: 0.016, panY: -0.056, zoom: 1.15, tilt: 0.012, focusX: 0.55, focusY: 0.34, vignette: 0.24 },
  { t: 0.63, panX: -0.005, panY: 0.068, zoom: 1.09, tilt: -0.012, focusX: 0.52, focusY: 0.62, vignette: 0.23 },
  { t: 0.80, panX: -0.006, panY: 0.055, zoom: 1.07, tilt: -0.009, focusX: 0.52, focusY: 0.60, vignette: 0.21 },
  { t: 1.0, panX: -0.01, panY: 0.02, zoom: 1.04, tilt: -0.008, focusX: 0.50, focusY: 0.44, vignette: 0.22 },
];

const SCENE_3_TRACKING_KEYFRAMES: readonly VirtualCameraKeyframe[] = [
  // Eye-level horizontal dolly tracking worker & wheelbarrow smoothly toward TPH & plantation truck
  { t: 0.0, panX: -0.045, panY: 0.006, zoom: 1.06, tilt: 0.005, focusX: 0.42, focusY: 0.50, vignette: 0.2 },
  { t: 0.45, panX: 0.0, panY: -0.004, zoom: 1.10, tilt: 0.0, focusX: 0.50, focusY: 0.49, vignette: 0.21 },
  { t: 0.78, panX: 0.048, panY: 0.002, zoom: 1.08, tilt: -0.005, focusX: 0.58, focusY: 0.49, vignette: 0.22 },
  { t: 1.0, panX: -0.045, panY: 0.006, zoom: 1.06, tilt: 0.005, focusX: 0.42, focusY: 0.50, vignette: 0.2 },
];

const SCENE_4_PKS_KEYFRAMES: readonly VirtualCameraKeyframe[] = [
  // Left-to-right industrial showcase pan & rack focus: Sterilizer -> Screw Press -> Golden CPO Tank -> reset
  { t: 0.0, panX: -0.038, panY: -0.004, zoom: 1.08, tilt: 0.004, focusX: 0.25, focusY: 0.47, vignette: 0.23 },
  { t: 0.24, panX: -0.032, panY: -0.006, zoom: 1.11, tilt: 0.003, focusX: 0.26, focusY: 0.46, vignette: 0.24 },
  { t: 0.46, panX: 0.0, panY: 0.004, zoom: 1.14, tilt: 0.0, focusX: 0.50, focusY: 0.48, vignette: 0.24 },
  { t: 0.58, panX: 0.004, panY: 0.004, zoom: 1.14, tilt: 0.0, focusX: 0.51, focusY: 0.48, vignette: 0.24 },
  { t: 0.78, panX: 0.038, panY: -0.004, zoom: 1.11, tilt: -0.004, focusX: 0.75, focusY: 0.46, vignette: 0.22 },
  { t: 0.89, panX: 0.035, panY: -0.004, zoom: 1.09, tilt: -0.003, focusX: 0.74, focusY: 0.46, vignette: 0.21 },
  { t: 1.0, panX: -0.038, panY: -0.004, zoom: 1.08, tilt: 0.004, focusX: 0.25, focusY: 0.47, vignette: 0.23 },
];

// =============================================================================
// DIRECTOR'S CUT & SCENE STATE MACHINES (PURE & DETERMINISTIC)
// =============================================================================

export function resolvePalmDirectorCut(
  progressRaw: number,
  cameraModeInput: PalmCameraMode | string = 'full-cycle'
): PalmDirectorCutState {
  const mode = normalizePalmCameraMode(cameraModeInput);
  const p = ((progressRaw % 1) + 1) % 1;

  if (mode === 'scene-1-overview') {
    return { mode, primaryScene: 1, primaryLocalT: p, secondaryScene: null, secondaryLocalT: 0, transitionAlpha: 0 };
  }
  if (mode === 'scene-2-drilling') {
    return { mode, primaryScene: 2, primaryLocalT: p, secondaryScene: null, secondaryLocalT: 0, transitionAlpha: 0 };
  }
  if (mode === 'scene-3-reservoir') {
    return { mode, primaryScene: 3, primaryLocalT: p, secondaryScene: null, secondaryLocalT: 0, transitionAlpha: 0 };
  }
  if (mode === 'scene-4-flare') {
    return { mode, primaryScene: 4, primaryLocalT: p, secondaryScene: null, secondaryLocalT: 0, transitionAlpha: 0 };
  }

  // Director's Cut: 4 quarters of 25% each, with fast smooth cinematic wipe/dissolve in final 10% of each quarter
  const scaled = p * 4;
  const quarterIdx = Math.min(3, Math.floor(scaled));
  const localT = scaled - quarterIdx;
  const primaryScene = (quarterIdx + 1) as PalmSceneIndex;

  const transitionStart = 0.89;
  if (localT >= transitionStart) {
    const nextScene = (((quarterIdx + 1) % 4) + 1) as PalmSceneIndex;
    const blend = easeInOutCubic((localT - transitionStart) / (1 - transitionStart));
    return {
      mode,
      primaryScene,
      primaryLocalT: localT,
      secondaryScene: nextScene,
      secondaryLocalT: blend * 0.08,
      transitionAlpha: blend,
    };
  }

  return {
    mode,
    primaryScene,
    primaryLocalT: localT,
    secondaryScene: null,
    secondaryLocalT: 0,
    transitionAlpha: 0,
  };
}

export function evaluatePalmSceneState(
  scene: PalmSceneIndex,
  localTRaw: number,
  duration: ExportDuration = 15
): PalmSceneState {
  const localT = ((localTRaw % 1) + 1) % 1;
  const cycleMult = duration === 10 ? 1 : duration === 15 ? 1 : 2;

  // Defaults
  let shakeX = 0;
  let shakeY = 0;
  let egrekSwing = 0;
  let cutFlash = 0;
  let leafChipBurst = 0;
  let ffbDetached = false;
  let ffbFallT = 0;
  let ffbLanded = false;
  let dustPuff = 0;

  let dollyDistance = localT * 1.0 * cycleMult;
  let workerXNorm = 0.46;
  let wheelAngle = localT * Math.PI * 2 * 6 * cycleMult;
  let stridePhase = localT * Math.PI * 2 * 5 * cycleMult;
  let truckIdleBounce = Math.sin(localT * Math.PI * 2 * 14 * cycleMult);
  let tphXNorm = 0.74;

  let activeMillStation: 1 | 2 | 3 = 1;
  let steamLevel = 0.72 + 0.22 * Math.sin(localT * Math.PI * 2 * 2);
  let screwAngle = localT * Math.PI * 2 * 8 * cycleMult;
  let pressPulse = 0.5 + 0.5 * Math.sin(localT * Math.PI * 2 * 6 * cycleMult);
  let cpoFillLevel = 0.24;
  let cpoPourActive = 0.85;

  let breezeLevel = 0.2;
  let birdLevel = 0;
  let truckEngineLevel = 0;
  let wheelbarrowLevel = 0;
  let millSteamAudio = 0;
  let millPressAudio = 0;
  let millPourAudio = 0;

  if (scene === 1) {
    breezeLevel = 0.75 + 0.2 * Math.sin(localT * Math.PI * 2);
    birdLevel = 0.72;
  } else if (scene === 2) {
    // Low-Angle Harvest choreography
    // 0.00..0.28: raise egrek pole & position blade
    // 0.28..0.42: swift downward pull/slice at t = 0.36
    // 0.38..0.62: FFB falls freely with gravity acceleration
    // 0.62..0.78: heavy cushioned impact + micro screen-shake + dust puff
    // 0.82..1.00: smooth blend back to start
    if (localT < 0.26) {
      egrekSwing = lerp(0.1, 0.35, easeInOutCubic(localT / 0.26));
    } else if (localT < 0.42) {
      const s = (localT - 0.26) / 0.16;
      egrekSwing = lerp(0.35, 1.0, easeOutCubic(s));
    } else if (localT < 0.78) {
      egrekSwing = lerp(1.0, 0.22, easeInOutCubic((localT - 0.42) / 0.36));
    } else {
      egrekSwing = lerp(0.22, 0.1, easeInOutCubic((localT - 0.78) / 0.22));
    }

    if (localT >= 0.34 && localT <= 0.45) {
      cutFlash = Math.sin(((localT - 0.34) / 0.11) * Math.PI);
    }
    if (localT >= 0.36 && localT <= 0.60) {
      leafChipBurst = clamp01((localT - 0.36) / 0.24);
    }

    if (localT >= 0.38 && localT < 0.90) {
      ffbDetached = true;
      if (localT < PALM_TBS_IMPACT_LOCAL_T) {
        ffbFallT = easeInQuad((localT - 0.38) / (PALM_TBS_IMPACT_LOCAL_T - 0.38));
      } else {
        ffbFallT = 1;
        ffbLanded = true;
      }
    }

    if (localT >= PALM_TBS_IMPACT_LOCAL_T && localT <= 0.76) {
      const dtImpact = (localT - PALM_TBS_IMPACT_LOCAL_T) / 0.14;
      const decay = Math.exp(-dtImpact * 4.5);
      shakeX = Math.sin(dtImpact * Math.PI * 5) * 7.5 * decay;
      shakeY = Math.cos(dtImpact * Math.PI * 4) * 9.5 * decay;
      dustPuff = clamp01(dtImpact);
    } else if (localT > 0.76 && localT <= 0.86) {
      dustPuff = 1 - (localT - 0.76) / 0.10;
    }

    breezeLevel = 0.45;
    birdLevel = 0.25;
  } else if (scene === 3) {
    // Eye-Level Side-Angle Dolly Tracking to TPH
    // Smooth horizontal motion: worker stays centered in frame while plantation road & palm rows track behind,
    // and TPH bay + yellow-green truck glide smoothly into right focal area.
    const glide = easeInOutCubic(Math.min(1, localT / 0.82));
    dollyDistance = localT * 1.0;
    workerXNorm = lerp(0.24, 0.40, glide);
    if (localT > 0.86) {
      // Smooth dissolve-return ease for clean standalone loop
      const back = easeInOutCubic((localT - 0.86) / 0.14);
      workerXNorm = lerp(0.40, 0.24, back);
    }
    tphXNorm = lerp(0.73, 0.65, glide);
    if (localT > 0.86) {
      const back = easeInOutCubic((localT - 0.86) / 0.14);
      tphXNorm = lerp(0.65, 0.73, back);
    }
    wheelAngle = localT * Math.PI * 2 * 7;
    stridePhase = localT * Math.PI * 2 * 6;
    breezeLevel = 0.3;
    truckEngineLevel = 0.45 + 0.5 * glide;
    wheelbarrowLevel = localT < 0.84 ? 0.8 : 0.2;
  } else {
    // Scene 4: Industrial Cutaway PKS
    // 0.00..0.32 -> Station 1 (Sterilizer Steam)
    // 0.32..0.64 -> Station 2 (Screw Press with rhythmic micro-shake)
    // 0.64..1.00 -> Station 3 (Golden CPO Tank filling & glowing)
    if (localT < 0.32) {
      activeMillStation = 1;
    } else if (localT < 0.64) {
      activeMillStation = 2;
    } else {
      activeMillStation = 3;
    }

    steamLevel = activeMillStation === 1 ? 0.95 : 0.62;
    const pressEnergy = activeMillStation === 2 ? 1.0 : 0.55;
    const pressWave = Math.sin(localT * Math.PI * 2 * 10);
    pressPulse = 0.5 + 0.5 * pressWave;

    // Weighted subtle mechanical vibration micro-shake while focused on screw press
    if (activeMillStation === 2) {
      const focusEnv = Math.sin(((localT - 0.32) / 0.32) * Math.PI);
      shakeX = Math.sin(localT * Math.PI * 2 * 24) * 2.4 * focusEnv * (0.4 + 0.6 * pressPulse);
      shakeY = Math.cos(localT * Math.PI * 2 * 20) * 2.8 * focusEnv * (0.4 + 0.6 * pressPulse);
    }

    // Golden CPO tank rises smoothly from 24% -> 92% then eases back smoothly in last 10% for seamless loop
    if (localT < 0.86) {
      cpoFillLevel = lerp(0.24, 0.92, easeInOutCubic(localT / 0.86));
      cpoPourActive = 0.92;
    } else {
      const resetT = easeInOutCubic((localT - 0.86) / 0.14);
      cpoFillLevel = lerp(0.92, 0.24, resetT);
      cpoPourActive = lerp(0.92, 0.35, resetT);
    }

    breezeLevel = 0.12;
    millSteamAudio = activeMillStation === 1 ? 0.92 : 0.42;
    millPressAudio = pressEnergy;
    millPourAudio = activeMillStation === 3 ? 0.95 : 0.45;
  }

  const keyframes =
    scene === 1
      ? SCENE_1_AERIAL_KEYFRAMES
      : scene === 2
        ? SCENE_2_HARVEST_KEYFRAMES
        : scene === 3
          ? SCENE_3_TRACKING_KEYFRAMES
          : SCENE_4_PKS_KEYFRAMES;

  const camera = evaluateVirtualCameraRig(keyframes, localT, shakeX, shakeY);

  return {
    scene,
    localT,
    camera,
    cloudOffset: localT,
    sunbeamSweep: Math.sin(localT * Math.PI * 2),
    egrekSwing,
    cutFlash,
    leafChipBurst,
    ffbDetached,
    ffbFallT,
    ffbLanded,
    dustPuff,
    dollyDistance,
    workerXNorm,
    wheelAngle,
    stridePhase,
    truckIdleBounce,
    tphXNorm,
    activeMillStation,
    steamLevel,
    screwAngle,
    pressPulse,
    cpoFillLevel,
    cpoPourActive,
    breezeLevel,
    birdLevel,
    truckEngineLevel,
    wheelbarrowLevel,
    millSteamAudio,
    millPressAudio,
    millPourAudio,
  };
}

/**
 * Detects exact frame-accurate one-shot SFX events ('egrek_cut', 'tbs_thud')
 * both in standalone Scene 2 and inside Director's Cut Q2.
 */
export function detectPalmAudioEvents(
  prevProgress: number,
  nextProgress: number,
  cameraModeInput: PalmCameraMode | string = 'full-cycle'
): ThemeAudioEvent[] {
  if (prevProgress < 0) return [];
  const mode = normalizePalmCameraMode(cameraModeInput);
  const events: ThemeAudioEvent[] = [];

  const crossed = (threshold: number): boolean => {
    if (nextProgress >= prevProgress) {
      return prevProgress < threshold && nextProgress >= threshold;
    }
    return prevProgress < threshold || nextProgress >= threshold;
  };

  if (mode === 'full-cycle') {
    if (crossed(PALM_DIRECTOR_CUT_EGREK_T)) {
      events.push({ kind: 'egrek_cut', intensity: 0.92 });
    }
    if (crossed(PALM_DIRECTOR_CUT_THUD_T)) {
      events.push({ kind: 'tbs_thud', intensity: 1.0 });
    }
  } else if (mode === 'scene-2-drilling') {
    if (crossed(PALM_EGREK_CUT_LOCAL_T)) {
      events.push({ kind: 'egrek_cut', intensity: 0.95 });
    }
    if (crossed(PALM_TBS_IMPACT_LOCAL_T)) {
      events.push({ kind: 'tbs_thud', intensity: 1.0 });
    }
  }

  return events;
}

// =============================================================================
// HI-BIT PIXEL ART SPRITE PAINTERS (Sharp nearest-neighbor, 3-level shading)
// =============================================================================

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/**
 * Pre-renders a crisp top-down isometric Oil Palm Star-Rosette Crown sprite (46x46 logical px)
 * with baked offset drop shadow, 8 serrated radiating fronds, 3-level sunlit shading, and tiny FFB center accent.
 */
function paintAerialPalmRosette(ctx: CanvasRenderingContext2D, variant: number): void {
  ctx.clearRect(0, 0, 46, 46);
  const cx = 21;
  const cy = 21;
  const angles = [0, 45, 90, 135, 180, 225, 270, 315];
  const rotOffset = (variant % 3) * 14;

  // Baked warm morning drop shadow offset bottom-right (crisp Hi-Bit silhouette, zero runtime ellipse overhead!)
  ctx.fillStyle = 'rgba(12, 26, 14, 0.42)';
  for (let i = 0; i < angles.length; i++) {
    const a = ((angles[i] + rotOffset) * Math.PI) / 180;
    const len = 13 + (i % 2) * 2;
    for (let r = 2; r <= len; r += 2) {
      const sx = Math.round(cx + 5 + Math.cos(a) * r);
      const sy = Math.round(cy + 5 + Math.sin(a) * r * 0.84);
      ctx.fillRect(sx - 2, sy - 2, 4, 3);
    }
  }

  // Under-fronds (darker deep emerald)
  for (let i = 0; i < angles.length; i++) {
    const a = ((angles[i] + rotOffset + 22) * Math.PI) / 180;
    const len = 13 + ((i + variant) % 2) * 2;
    for (let r = 3; r <= len; r++) {
      const fx = Math.round(cx + Math.cos(a) * r);
      const fy = Math.round(cy + Math.sin(a) * r * 0.86);
      const w = r < len - 3 ? 3 : 2;
      px(ctx, fx - 1, fy - 1, w, 2, '#133722');
      px(ctx, fx, fy, Math.max(1, w - 1), 1, '#1E5231');
    }
  }

  // Upper sunlit fronds (vibrant emerald + warm morning sunlit lime tips on upper-left)
  for (let i = 0; i < angles.length; i++) {
    const a = ((angles[i] + rotOffset) * Math.PI) / 180;
    const isSunlit = Math.cos(a) < 0.25 && Math.sin(a) < 0.25;
    const len = 14 + (i % 2) * 2;
    for (let r = 2; r <= len; r++) {
      const fx = Math.round(cx + Math.cos(a) * r);
      const fy = Math.round(cy + Math.sin(a) * r * 0.84);
      const col = isSunlit
        ? r > 8
          ? '#65A844'
          : '#498A3A'
        : r > 9
          ? '#346F34'
          : '#255B2D';
      px(ctx, fx - 1, fy - 1, 2, 2, '#112E1C');
      px(ctx, fx - 1, fy - 1, 2, 1, col);
      // Midrib highlight
      if (r % 2 === 0 && r < len - 2) {
        px(ctx, fx, fy, 1, 1, isSunlit ? '#92C95A' : '#4E8A3E');
      }
    }
  }

  // Central crown heart + tiny amber-orange fruit cluster hints
  px(ctx, cx - 2, cy - 2, 5, 5, '#183C23');
  px(ctx, cx - 1, cy - 1, 3, 3, '#528F3B');
  px(ctx, cx - 1, cy, 1, 1, '#E66B2B');
  px(ctx, cx + 1, cy - 1, 1, 1, '#F59738');
}

/**
 * Draws a crisp glowing crimson-orange FFB (Tandan Buah Segar) spiky fruit bunch onto ctx.
 */
function drawFfbClusterPixel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  highlight = true
): void {
  // Outline
  px(ctx, x - 4 * s, y - 3 * s, 8 * s, 7 * s, '#2A120D');
  // Core deep crimson-burnt-orange body
  px(ctx, x - 3 * s, y - 2 * s, 6 * s, 5 * s, '#C83E1B');
  px(ctx, x - 3 * s, y - 2 * s, 3 * s, 3 * s, '#EB6424');
  // Individual fruitlet pixel bumps
  px(ctx, x - 2 * s, y - 2 * s, 2 * s, 1 * s, '#FF9B3D');
  px(ctx, x + 1 * s, y - 1 * s, 1 * s, 2 * s, '#F57A29');
  px(ctx, x - 1 * s, y + 1 * s, 2 * s, 1 * s, '#9A2513');
  // Stalk cap
  px(ctx, x - 1 * s, y - 4 * s, 2 * s, 2 * s, '#4B3A26');
  if (highlight) {
    px(ctx, x - 2 * s, y - 2 * s, 1 * s, 1 * s, '#FFE29A');
  }
}

/**
 * Draws a crisp Hi-Bit Oil Palm Harvester Worker (safety yellow helmet, blue work shirt,
 * dark trousers, boots) onto a pixel canvas (32x40 logical px).
 */
function drawHarvesterWorker(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  mode: 'harvest' | 'push',
  stridePhase: number,
  egrekSwing: number
): void {
  const step = mode === 'push' ? Math.sin(stridePhase) : 0;
  const legA = Math.round(step * 2.5);
  const legB = Math.round(-step * 2.5);
  const bob = mode === 'push' ? Math.abs(Math.round(Math.cos(stridePhase) * 1)) : 0;
  const baseY = oy - bob;

  // Boots & work trousers
  px(ctx, ox - 3 + legA, baseY - 3, 3, 3, '#1A1719');
  px(ctx, ox + 1 + legB, baseY - 3, 3, 3, '#262124');
  px(ctx, ox - 3 + legA, baseY - 9, 3, 6, '#2D3A4D');
  px(ctx, ox + 1 + legB, baseY - 9, 3, 6, '#3A4A62');

  // Torso: tropical teal-blue work shirt + high-vis safety stripe
  px(ctx, ox - 4, baseY - 18, 9, 10, '#161C24');
  px(ctx, ox - 3, baseY - 17, 7, 8, '#2C6EA4');
  px(ctx, ox - 3, baseY - 17, 3, 7, '#428BC7');
  // High-vis yellow-lime reflective vest band
  px(ctx, ox - 3, baseY - 13, 7, 2, '#E9D64E');
  px(ctx, ox - 3, baseY - 13, 3, 1, '#FFF394');

  // Head & warm skin tone
  px(ctx, ox - 3, baseY - 24, 7, 6, '#1B1618');
  px(ctx, ox - 2, baseY - 23, 5, 5, '#D5936A');
  px(ctx, ox + 1, baseY - 21, 1, 1, '#1E1A22'); // eye

  // Iconic Bright Yellow Safety Helmet (Helm Proyek Sawit)
  px(ctx, ox - 4, baseY - 26, 9, 3, '#1B1618');
  px(ctx, ox - 3, baseY - 27, 7, 4, '#F5C42E');
  px(ctx, ox - 2, baseY - 27, 4, 2, '#FFE678');
  px(ctx, ox - 4, baseY - 24, 9, 1, '#D1991B'); // helmet brim

  // Arms
  if (mode === 'harvest') {
    const raise = Math.round(egrekSwing * 3);
    px(ctx, ox + 2, baseY - 18 - raise, 4, 3, '#428BC7');
    px(ctx, ox + 5, baseY - 19 - raise, 2, 2, '#D5936A');
    px(ctx, ox - 4, baseY - 16, 3, 4, '#2C6EA4');
    px(ctx, ox - 2, baseY - 14, 2, 2, '#D5936A');
  } else {
    // Reaching forward gripping wheelbarrow handles
    px(ctx, ox + 2, baseY - 16, 6, 3, '#428BC7');
    px(ctx, ox + 7, baseY - 15, 2, 2, '#D5936A');
  }
}

/**
 * Draws a crisp Hi-Bit Plantation Wheelbarrow (Angkong) heaped with orange-red FFB bunches
 * and a rotating spoked wheel onto ctx (centered near wheel/tray).
 */
function drawLoadedWheelbarrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  s: number,
  wheelAngle: number
): void {
  // Steel handles stretching left to worker's hands
  px(ctx, x - 14 * s, groundY - 12 * s, 11 * s, 2 * s, '#222831');
  px(ctx, x - 14 * s, groundY - 12 * s, 9 * s, 1 * s, '#5B6777');
  // Support leg (lifted slightly while rolling)
  px(ctx, x - 6 * s, groundY - 6 * s, 2 * s, 5 * s, '#2F3944');

  // FFB fruit pile heaped inside tray (4 rich clusters)
  drawFfbClusterPixel(ctx, x + 2 * s, groundY - 14 * s, s * 0.9, true);
  drawFfbClusterPixel(ctx, x + 8 * s, groundY - 15 * s, s * 0.95, true);
  drawFfbClusterPixel(ctx, x + 5 * s, groundY - 18 * s, s * 0.85, true);
  drawFfbClusterPixel(ctx, x + 12 * s, groundY - 13 * s, s * 0.8, false);

  // Sturdy steel tray (dark plantation green/slate with rim highlight)
  px(ctx, x - 4 * s, groundY - 13 * s, 22 * s, 8 * s, '#172026');
  px(ctx, x - 3 * s, groundY - 12 * s, 20 * s, 6 * s, '#2F6445');
  px(ctx, x - 2 * s, groundY - 12 * s, 18 * s, 2 * s, '#4A8C61');
  px(ctx, x + 13 * s, groundY - 12 * s, 4 * s, 6 * s, '#1F4430');

  // Front spoked pneumatic wheel rotating cleanly
  const wx = x + 14 * s;
  const wy = groundY - 4 * s;
  const wr = 4.2 * s;
  ctx.save();
  ctx.translate(Math.round(wx), Math.round(wy));
  // Rubber tire
  ctx.fillStyle = '#1B1E24';
  ctx.beginPath();
  ctx.arc(0, 0, wr, 0, Math.PI * 2);
  ctx.fill();
  // Rim
  ctx.fillStyle = '#D9B24C';
  ctx.beginPath();
  ctx.arc(0, 0, wr * 0.62, 0, Math.PI * 2);
  ctx.fill();
  // Rotating pixel spokes
  ctx.strokeStyle = '#3B3F46';
  ctx.lineWidth = Math.max(2, Math.round(s * 0.7));
  for (let i = 0; i < 4; i++) {
    const a = wheelAngle + (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * -wr * 0.56, Math.sin(a) * -wr * 0.56);
    ctx.lineTo(Math.cos(a) * wr * 0.56, Math.sin(a) * wr * 0.56);
    ctx.stroke();
  }
  ctx.fillStyle = '#FFF0B8';
  ctx.beginPath();
  ctx.arc(0, 0, wr * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws a crisp Hi-Bit Yellow-Green Plantation Dump Truck parked at the TPH bay.
 */
function drawPlantationTruck(
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  s: number,
  idleBounce: number,
  blinkerOn: boolean
): void {
  const by = Math.round(groundY + idleBounce * 1.4);

  // Ground contact shadow
  ctx.fillStyle = 'rgba(22, 16, 12, 0.36)';
  ctx.beginPath();
  ctx.ellipse(x + 26 * s, groundY + 2 * s, 32 * s, 5 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Slatted wooden/emerald plantation cargo bed (left side) filled with FFB
  drawFfbClusterPixel(ctx, x + 4 * s, by - 25 * s, s * 1.0, true);
  drawFfbClusterPixel(ctx, x + 12 * s, by - 26 * s, s * 1.05, true);
  drawFfbClusterPixel(ctx, x + 20 * s, by - 25 * s, s * 0.95, true);

  px(ctx, x - 3 * s, by - 24 * s, 31 * s, 14 * s, '#14201A');
  px(ctx, x - 2 * s, by - 23 * s, 29 * s, 12 * s, '#256B45');
  px(ctx, x - 2 * s, by - 23 * s, 29 * s, 3 * s, '#3A8F5E');
  // Cargo bed vertical ribs
  for (let rx = 2; rx <= 22; rx += 5) {
    px(ctx, x + rx * s, by - 23 * s, 1.5 * s, 12 * s, '#18472D');
  }
  // Yellow safety stripe along truck bed
  px(ctx, x - 2 * s, by - 14 * s, 29 * s, 2 * s, '#F5C42E');

  // Heavy chassis rail
  px(ctx, x - 1 * s, by - 10 * s, 50 * s, 3.5 * s, '#20262E');

  // Bright Yellow Truck Cab (right side, facing right)
  px(ctx, x + 28 * s, by - 26 * s, 22 * s, 17 * s, '#1B1814');
  px(ctx, x + 29 * s, by - 25 * s, 20 * s, 15 * s, '#F2BE29');
  px(ctx, x + 29 * s, by - 25 * s, 14 * s, 4 * s, '#FFE278');
  px(ctx, x + 45 * s, by - 21 * s, 4 * s, 11 * s, '#D1991B');
  // Cab window
  px(ctx, x + 34 * s, by - 23 * s, 11 * s, 7 * s, '#1B2E3C');
  px(ctx, x + 35 * s, by - 22 * s, 9 * s, 5 * s, '#7DC0DE');
  px(ctx, x + 35 * s, by - 22 * s, 4 * s, 2 * s, '#C6EDFA');
  // Front bumper, grille & warm headlight
  px(ctx, x + 48 * s, by - 14 * s, 4 * s, 5 * s, '#2F3640');
  px(ctx, x + 49 * s, by - 15 * s, 2.5 * s, 2.5 * s, '#FFF5C2');
  // Amber roof hazard beacon blinking softly
  px(ctx, x + 34 * s, by - 28 * s, 4 * s, 2.5 * s, blinkerOn ? '#FFAE2B' : '#9E6216');
  if (blinkerOn) {
    px(ctx, x + 35 * s, by - 28 * s, 2 * s, 1.5 * s, '#FFF6C8');
  }

  // Heavy Mud-Terrain Wheels (rear & front)
  const wheelXs = [x + 8 * s, x + 40 * s];
  for (const wx of wheelXs) {
    ctx.fillStyle = '#181B20';
    ctx.beginPath();
    ctx.arc(wx, groundY - 5 * s, 6.2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#677482';
    ctx.beginPath();
    ctx.arc(wx, groundY - 5 * s, 3.3 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#252B33';
    ctx.beginPath();
    ctx.arc(wx, groundY - 5 * s, 1.4 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Draws a crisp tropical oil palm tree silhouette/sprite for side-view midground layers.
 */
function drawSidePalmTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  trunkH: number,
  crownScale: number,
  sway: number,
  trunkColor: string,
  frondDark: string,
  frondLight: string,
  withFruit: boolean
): void {
  const topX = x + sway * 7;
  const topY = baseY - trunkH;
  // Realistic slender oil palm trunk width proportional to height (never smokestack-thick!)
  const trunkW = Math.max(10, Math.min(28, Math.round(trunkH * 0.044)));

  // Textured scaly palm trunk (tapered pixel segments with leaf-base pelepah notches)
  const segs = 14;
  for (let i = 0; i < segs; i++) {
    const f = i / segs;
    const sx = lerp(x, topX, f);
    const sy = lerp(baseY, topY, f);
    const sh = Math.ceil(trunkH / segs) + 2;
    const sw = trunkW * (1.22 - f * 0.34);
    px(ctx, sx - sw * 0.5 - 1, sy - sh, sw + 2, sh, 'rgba(22, 16, 12, 0.55)');
    px(ctx, sx - sw * 0.5, sy - sh, sw, sh, trunkColor);
    if (i % 2 === 0) {
      px(ctx, sx - sw * 0.5, sy - sh, sw * 0.45, Math.max(2, sh * 0.45), 'rgba(255,224,180,0.18)');
    }
  }

  // Lush feathery arching oil palm crown (9 radiating fronds with hanging serrated leaflets!)
  const crownR = Math.max(76, trunkH * 0.24) * crownScale;
  const frondSpecs = [
    { angle: -2.95, len: 0.92, droop: 0.44 },
    { angle: -2.55, len: 1.05, droop: 0.36 },
    { angle: -2.12, len: 1.08, droop: 0.24 },
    { angle: -1.72, len: 0.94, droop: 0.14 },
    { angle: -1.32, len: 0.96, droop: 0.16 },
    { angle: -0.92, len: 1.08, droop: 0.26 },
    { angle: -0.52, len: 1.04, droop: 0.38 },
    { angle: -0.15, len: 0.90, droop: 0.46 },
    { angle: -3.22, len: 0.72, droop: 0.48 },
  ];

  for (let i = 0; i < frondSpecs.length; i++) {
    const f = frondSpecs[i];
    const len = crownR * f.len;
    const droop = crownR * f.droop;
    const steps = 11;
    for (let j = 1; j <= steps; j++) {
      const u = j / steps;
      const fx = topX + Math.cos(f.angle) * len * u + sway * u * 6;
      const fy = topY + Math.sin(f.angle) * len * u + u * u * droop;
      const leafW = Math.max(4, Math.round((1 - u * 0.45) * 12 * crownScale));
      const hangH = Math.max(5, Math.round(Math.sin(u * Math.PI) * 18 * crownScale + 4));
      // Hanging feathery leaflets
      px(ctx, fx - leafW * 0.5, fy, leafW, hangH, frondDark);
      px(ctx, fx - leafW * 0.4, fy - 1, Math.max(3, leafW * 0.75), Math.max(3, hangH * 0.52), frondLight);
    }
  }

  // Dense crown heart
  px(ctx, topX - trunkW * 0.6, topY - 6, trunkW * 1.2, 14, frondDark);

  if (withFruit) {
    drawFfbClusterPixel(ctx, topX - 8 * crownScale, topY + 10 * crownScale, Math.max(1.8, 2.6 * crownScale), true);
    drawFfbClusterPixel(ctx, topX + 9 * crownScale, topY + 11 * crownScale, Math.max(1.6, 2.3 * crownScale), false);
  }
}

// =============================================================================
// DYNAMIC FOCUS FRAMING / VIGNETTE + SUBTLE WARM RIM LIGHT
// =============================================================================

function drawDynamicFocusVignette(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cam: VirtualCameraPose,
  accentColor: string,
  helpers: ThemeRenderHelpers
): void {
  const fx = cam.focusX * width;
  const fy = cam.focusY * height;
  const maxR = Math.hypot(width, height) * 0.76;

  // 1. Soft warm golden rim light kissing the active focal subject
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const rimGrad = ctx.createRadialGradient(fx, fy, maxR * 0.03, fx, fy, maxR * 0.34);
  rimGrad.addColorStop(0, helpers.hexAlpha(accentColor, 0.14));
  rimGrad.addColorStop(0.55, helpers.hexAlpha(accentColor, 0.05));
  rimGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rimGrad;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  // 2. Smooth peripheral vignette dimming outer edges by ~15%..25%
  const vigGrad = ctx.createRadialGradient(fx, fy, maxR * 0.28, fx, fy, maxR * 0.88);
  vigGrad.addColorStop(0, 'rgba(10, 16, 12, 0)');
  vigGrad.addColorStop(0.68, `rgba(10, 18, 14, ${(cam.vignette * 0.42).toFixed(3)})`);
  vigGrad.addColorStop(1, `rgba(8, 14, 11, ${cam.vignette.toFixed(3)})`);
  ctx.fillStyle = vigGrad;
  ctx.fillRect(0, 0, width, height);
}

// =============================================================================
// SCENE 1 RENDERER — AERIAL DRONE KEBUN SAWIT (HIGH-ANGLE ISOMETRIC BIRD'S-EYE)
// =============================================================================

function renderScene1AerialDrone(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: DioramaConfig,
  state: PalmSceneState,
  helpers: ThemeRenderHelpers,
  runtime: PalmOilRuntime
): void {
  const isSquare = width === height;
  const cam = state.camera;
  const accent = config.palette.accentColor;

  // --- LAYER 1 (FAR): Warm tropical morning atmospheric ground & upper mist horizon ---
  ctx.save();
  applyParallaxCamera(ctx, width, height, cam, 0.25);

  const earthGrad = ctx.createLinearGradient(0, 0, 0, height);
  earthGrad.addColorStop(0, '#4E7A3D');
  earthGrad.addColorStop(0.24, '#36612C');
  earthGrad.addColorStop(0.65, '#2A4E24');
  earthGrad.addColorStop(1, '#1E3A1B');
  ctx.fillStyle = earthGrad;
  ctx.fillRect(-140, -140, width + 280, height + 280);

  // Subtle mowed grass / plantation soil contour terraces
  ctx.strokeStyle = 'rgba(240, 214, 148, 0.08)';
  ctx.lineWidth = 4;
  for (let i = -8; i < 24; i++) {
    const y0 = i * (height * 0.085);
    ctx.beginPath();
    ctx.moveTo(-120, y0 + 180);
    ctx.lineTo(width + 120, y0 - 180);
    ctx.stroke();
  }
  ctx.restore();

  // --- LAYER 2 (MID/MAIN): Terracotta dirt haul road, irrigation canal & isometric palm rows ---
  ctx.save();
  applyParallaxCamera(ctx, width, height, cam, 1.0);

  // Diagonal red-terracotta dirt haul road cutting cleanly through safe focus zone (25%..68%)
  const roadTopY = height * (isSquare ? 0.56 : 0.52);
  const roadSlope = -0.34;
  const roadHalfW = Math.round(width * (isSquare ? 0.056 : 0.068));

  const roadX1 = -180;
  const roadY1 = roadTopY - roadX1 * roadSlope;
  const roadX2 = width + 180;
  const roadY2 = roadTopY - roadX2 * roadSlope;

  // Drainage canal parallel just below the haul road (reflecting warm morning sky!)
  const canalOffY = roadHalfW * 1.62;
  ctx.strokeStyle = '#2B535A';
  ctx.lineWidth = Math.round(roadHalfW * 0.52);
  ctx.beginPath();
  ctx.moveTo(roadX1, roadY1 + canalOffY);
  ctx.lineTo(roadX2, roadY2 + canalOffY);
  ctx.stroke();

  ctx.strokeStyle = '#6FB0B8';
  ctx.lineWidth = Math.round(roadHalfW * 0.24);
  ctx.beginPath();
  ctx.moveTo(roadX1, roadY1 + canalOffY - 2);
  ctx.lineTo(roadX2, roadY2 + canalOffY - 2);
  ctx.stroke();

  // Subtle sunlit water glints along drainage canal
  ctx.fillStyle = 'rgba(255, 245, 200, 0.55)';
  for (let g = 0; g < 16; g++) {
    const gf = ((g / 16) + state.localT * 0.15) % 1;
    const gx = lerp(0, width, gf);
    const gy = roadTopY - gx * roadSlope + canalOffY - 3;
    ctx.fillRect(Math.round(gx), Math.round(gy), 14, 3);
  }

  // Haul road dusty shoulder & warm terracotta surface
  ctx.strokeStyle = '#7E4E34';
  ctx.lineWidth = roadHalfW * 2.25;
  ctx.beginPath();
  ctx.moveTo(roadX1, roadY1);
  ctx.lineTo(roadX2, roadY2);
  ctx.stroke();

  ctx.strokeStyle = '#B8724B';
  ctx.lineWidth = roadHalfW * 1.85;
  ctx.beginPath();
  ctx.moveTo(roadX1, roadY1);
  ctx.lineTo(roadX2, roadY2);
  ctx.stroke();

  // Subtle dual wheel-track grooves along dirt road
  ctx.strokeStyle = 'rgba(105, 58, 34, 0.42)';
  ctx.lineWidth = 6;
  for (const trackOff of [-roadHalfW * 0.36, roadHalfW * 0.36]) {
    ctx.beginPath();
    ctx.moveTo(roadX1, roadY1 + trackOff);
    ctx.lineTo(roadX2, roadY2 + trackOff);
    ctx.stroke();
  }

  // Miniature timber culvert bridge crossing drainage canal into central palm block
  const bridgeX = width * 0.48;
  const bridgeY = roadTopY - bridgeX * roadSlope + canalOffY;
  ctx.save();
  ctx.translate(bridgeX, bridgeY);
  ctx.rotate(Math.atan(-roadSlope));
  px(ctx, -28, -22, 56, 44, '#5C3B28');
  px(ctx, -24, -18, 48, 36, '#875B3F');
  for (let pl = -20; pl <= 20; pl += 8) {
    px(ctx, pl, -18, 2, 36, '#482D1E');
  }
  ctx.restore();

  // Tiny moving plantation truck speck gliding along the haul road for exhilarating drone scale!
  const truckFrac = 0.24 + state.localT * 0.52;
  const tx = lerp(width * 0.08, width * 0.92, truckFrac);
  const ty = roadTopY - tx * roadSlope - 4;
  ctx.save();
  ctx.translate(tx, ty);
  ctx.rotate(Math.atan(-roadSlope));
  ctx.fillStyle = 'rgba(20, 14, 10, 0.38)';
  ctx.fillRect(-20, -6, 46, 22);
  px(ctx, -20, -10, 26, 16, '#276B45'); // emerald cargo bed
  px(ctx, -16, -7, 18, 10, '#E65E24'); // glowing orange FFB load
  px(ctx, 7, -9, 13, 14, '#F5C42E'); // yellow cab
  px(ctx, 13, -7, 4, 10, '#8AD0EB'); // windshield
  ctx.restore();

  // Neat Staggered Isometric Grid of Oil Palm Star-Rosette Crowns!
  const spacingX = isSquare ? 124 : 134;
  const spacingY = isSquare ? 106 : 114;
  const spriteDrawSize = Math.round((isSquare ? 116 : 128) * (0.95 + (config.pixelScale - 3) * 0.015));

  ctx.imageSmoothingEnabled = false;
  let treeIndex = 0;
  for (let row = -2; row <= Math.ceil(height / spacingY) + 2; row++) {
    const rowOffX = (row % 2) * (spacingX * 0.5);
    for (let col = -2; col <= Math.ceil(width / spacingX) + 2; col++) {
      treeIndex++;
      const gx = col * spacingX + rowOffX + ((treeIndex * 19) % 7) - 3;
      const gy = row * spacingY + ((treeIndex * 13) % 7) - 3;

      // Clear neatly around the diagonal haul road & drainage canal corridor
      const roadCenterAtX = roadTopY - gx * roadSlope;
      if (gy > roadCenterAtX - roadHalfW * 1.48 && gy < roadCenterAtX + canalOffY + roadHalfW * 0.92) {
        continue;
      }

      // Gentle breeze micro-sway on each palm crown (shadow is baked cleanly into sprite!)
      const swayX = Math.sin(state.localT * Math.PI * 2 + treeIndex * 0.7) * 2.2;
      const swayY = Math.cos(state.localT * Math.PI * 2 + treeIndex * 0.5) * 1.4;
      const variant = runtime.aerialPalmSprites[treeIndex % runtime.aerialPalmSprites.length];
      ctx.drawImage(
        variant,
        Math.round(gx - spriteDrawSize * 0.5 + swayX),
        Math.round(gy - spriteDrawSize * 0.5 + swayY),
        spriteDrawSize,
        spriteDrawSize
      );
    }
  }
  ctx.imageSmoothingEnabled = true;

  // Soft Drifting Cloud Shadows gliding smoothly over the oil palm canopy
  const cloudShift = state.cloudOffset * (width + 420);
  for (let c = 0; c < 3; c++) {
    const cx = ((c * 460 + cloudShift) % (width + 520)) - 260;
    const cy = height * (0.24 + c * 0.25);
    const cr = width * (0.34 + (c % 2) * 0.08);
    const cg = ctx.createRadialGradient(cx, cy, cr * 0.12, cx, cy, cr);
    cg.addColorStop(0, 'rgba(14, 30, 26, 0.28)');
    cg.addColorStop(0.55, 'rgba(14, 30, 26, 0.12)');
    cg.addColorStop(1, 'rgba(14, 30, 26, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cr * 1.25, cr * 0.7, -0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // --- LAYER 3 (ATMOSPHERE & FOREGROUND): Warm morning mist + sweeping diagonal god rays ---
  ctx.save();
  applyParallaxCamera(ctx, width, height, cam, 1.4);

  // Warm golden tropical sunrise wash at top edge
  const morningWash = ctx.createLinearGradient(0, -60, width * 0.45, height * 0.42);
  morningWash.addColorStop(0, helpers.hexAlpha('#FFE3A3', 0.42));
  morningWash.addColorStop(0.45, helpers.hexAlpha(accent, 0.14));
  morningWash.addColorStop(1, 'rgba(255, 220, 140, 0)');
  ctx.fillStyle = morningWash;
  ctx.fillRect(-100, -100, width + 200, height * 0.55);

  // Soft feather-edged volumetric morning sunbeams sweeping gently across palm crowns (no hard ruler edges!)
  ctx.globalCompositeOperation = 'screen';
  ctx.save();
  ctx.rotate(0.24);
  for (let r = 0; r < 4; r++) {
    const beamX = width * (0.04 + r * 0.30) + state.sunbeamSweep * 48;
    const beamW = width * 0.24;
    const softBeam = ctx.createLinearGradient(beamX - beamW, 0, beamX + beamW, 0);
    softBeam.addColorStop(0, 'rgba(255, 238, 178, 0)');
    softBeam.addColorStop(0.35, 'rgba(255, 238, 178, 0.075)');
    softBeam.addColorStop(0.5, 'rgba(255, 245, 200, 0.145)');
    softBeam.addColorStop(0.65, 'rgba(255, 238, 178, 0.075)');
    softBeam.addColorStop(1, 'rgba(255, 238, 178, 0)');
    ctx.fillStyle = softBeam;
    ctx.fillRect(beamX - beamW, -260, beamW * 2, height * 1.15);
  }
  ctx.restore();
  ctx.restore();
}

// =============================================================================
// SCENE 2 RENDERER — LOW-ANGLE PANEN TBS (UPWARD POV FROM PALM TRUNK BASE)
// =============================================================================

function renderScene2LowAngleHarvest(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: DioramaConfig,
  state: PalmSceneState,
  helpers: ThemeRenderHelpers
): void {
  const isSquare = width === height;
  const cam = state.camera;
  const s = Math.max(3, Math.round(config.pixelScale * 0.95));
  const accent = config.palette.accentColor;

  // --- LAYER 1 (FAR): Bright warm tropical morning sky, clouds & radiant sunflare ---
  ctx.save();
  applyParallaxCamera(ctx, width, height, cam, 0.25);

  const skyGrad = ctx.createLinearGradient(0, -100, 0, height * 0.78);
  skyGrad.addColorStop(0, helpers.mixHex(config.palette.skyTop, '#3F8DC2', 0.4));
  skyGrad.addColorStop(0.45, '#7EC2DB');
  skyGrad.addColorStop(0.82, '#F7D79C');
  skyGrad.addColorStop(1, '#E6B373');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-160, -160, width + 320, height + 320);

  // Soft golden sun glow behind palm crown
  const sunX = width * 0.74;
  const sunY = height * 0.22;
  const sunHalo = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, width * 0.52);
  sunHalo.addColorStop(0, 'rgba(255, 252, 226, 0.88)');
  sunHalo.addColorStop(0.24, 'rgba(255, 231, 162, 0.36)');
  sunHalo.addColorStop(0.6, 'rgba(255, 200, 118, 0.10)');
  sunHalo.addColorStop(1, 'rgba(255, 200, 118, 0)');
  ctx.fillStyle = sunHalo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, width * 0.52, 0, Math.PI * 2);
  ctx.fill();

  // Soft layered tropical cumulus clouds (feathered multi-puff banks, never raw flat circles!)
  const cloudBanks = [
    { nx: 0.22, ny: 0.21, sc: 1.05 },
    { nx: 0.80, ny: 0.31, sc: 0.92 },
  ];
  for (const cb of cloudBanks) {
    const cx = cb.nx * width + state.localT * 34;
    const cy = cb.ny * height;
    const puffs = [
      { dx: -52, dy: 8, r: 58 },
      { dx: 0, dy: -10, r: 74 },
      { dx: 56, dy: 10, r: 54 },
    ];
    for (const pf of puffs) {
      const pr = pf.r * cb.sc;
      ctx.save();
      ctx.globalAlpha = 0.56;
      ctx.drawImage(helpers.smokeCanvas, cx + pf.dx * cb.sc - pr, cy + pf.dy * cb.sc - pr, pr * 2, pr * 2);
      ctx.restore();
    }
  }

  // Distant sunlit plantation mist hills anchored flush down to ground horizon (zero pale gap!)
  helpers.drawMountainRidge(
    ctx,
    width + 260,
    height * 0.67,
    62,
    46,
    22,
    0.0055,
    1.2,
    '#5C8F68'
  );
  helpers.drawMountainRidge(
    ctx,
    width + 260,
    height * 0.69,
    30,
    28,
    14,
    0.0082,
    2.6,
    '#3F734C'
  );
  ctx.restore();

  // --- LAYER 2 (MID): Background tall oil palms receding upward in low-angle perspective ---
  ctx.save();
  applyParallaxCamera(ctx, width, height, cam, 0.58);

  const midGroundY = height * 0.68;
  const midPalms = [
    { nx: 0.13, h: height * 0.36, sc: 1.05 },
    { nx: 0.33, h: height * 0.30, sc: 0.92 },
    { nx: 0.88, h: height * 0.39, sc: 1.12 },
  ];
  for (let i = 0; i < midPalms.length; i++) {
    const mp = midPalms[i];
    const sway = Math.sin(state.localT * Math.PI * 2 + i * 1.4) * 0.7;
    drawSidePalmTree(
      ctx,
      width * mp.nx,
      midGroundY,
      mp.h,
      mp.sc,
      sway,
      '#58483B',
      '#245C36',
      '#4E964D',
      i === 2
    );
  }
  ctx.restore();

  // --- LAYER 3 (MAIN HERO): Hero Palm Trunk, Fronds, Glowing FFB, Worker with Egrek & Ground Impact ---
  ctx.save();
  applyParallaxCamera(ctx, width, height, cam, 1.0);

  // Ground plane kept around 64%..100% so worker & falling FFB impact stay squarely inside 20%..70% safe focus zone!
  const groundY = Math.round(height * (isSquare ? 0.67 : 0.66));
  const groundGrad = ctx.createLinearGradient(0, groundY - 24, 0, height + 140);
  groundGrad.addColorStop(0, '#5B7D38');
  groundGrad.addColorStop(0.14, '#7E5A3A');
  groundGrad.addColorStop(0.55, '#593A25');
  groundGrad.addColorStop(1, '#2D1D14');
  ctx.fillStyle = groundGrad;
  ctx.fillRect(-160, groundY - 12, width + 320, height - groundY + 180);

  // Cozy plantation undergrowth grass tufts & terracotta soil texture patches across lower foreground
  for (let g = 0; g < 16; g++) {
    const gx = ((g * 131) % (width + 120)) - 60;
    const gy = groundY + 24 + ((g * 79) % Math.max(60, Math.round(height * 0.24)));
    px(ctx, gx, gy, 42 + (g % 3) * 14, 7, g % 2 === 0 ? 'rgba(62, 102, 42, 0.45)' : 'rgba(138, 86, 52, 0.35)');
    if (g % 3 === 0) {
      px(ctx, gx + 10, gy - 10, 6, 12, '#34632D');
      px(ctx, gx + 18, gy - 14, 6, 16, '#4B823B');
      px(ctx, gx + 26, gy - 8, 5, 10, '#2A5226');
    }
  }

  // Cushioned pruned frond bed beneath the palm tree where TBS lands
  const dropX = Math.round(width * 0.53);
  const dropY = groundY + 12;
  ctx.fillStyle = 'rgba(28, 18, 11, 0.38)';
  ctx.beginPath();
  ctx.ellipse(dropX, dropY + 10, 115, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  // Stacked pruned dark green frond cushion
  for (let p = -3; p <= 3; p++) {
    px(ctx, dropX + p * 22 - 18, dropY - 2 + (p % 2) * 3, 38, 8, '#28592E');
    px(ctx, dropX + p * 22 - 14, dropY - 2 + (p % 2) * 3, 28, 3, '#4B8A42');
  }

  // Hero Tall Oil Palm Trunk rising steeply on the right side into lush crown at y ≈ 0.30!
  const trunkBaseX = Math.round(width * 0.67);
  const crownX = Math.round(width * 0.59);
  const crownY = Math.round(height * (isSquare ? 0.31 : 0.30));
  const trunkSegs = 22;

  for (let i = 0; i < trunkSegs; i++) {
    const f = i / trunkSegs;
    // Slight dramatic worm's-eye curve & perspective taper
    const sx = lerp(trunkBaseX, crownX, easeOutCubic(f));
    const sy = lerp(groundY + 26, crownY + 28, f);
    const segW = lerp(isSquare ? 68 : 74, isSquare ? 42 : 46, f);
    const segH = Math.ceil((groundY - crownY) / trunkSegs) + 5;

    // Outline & warm bark body
    px(ctx, sx - segW * 0.5 - 3, sy - segH, segW + 6, segH, '#1E1510');
    px(ctx, sx - segW * 0.5, sy - segH, segW, segH, '#5C4332');
    // Left warm sunlight edge & right shadow
    px(ctx, sx - segW * 0.5, sy - segH, segW * 0.32, segH, '#7F5E45');
    px(ctx, sx + segW * 0.16, sy - segH, segW * 0.34, segH, '#3E2B1F');
    // Crisp diamond oil palm leaf-base scars (pelepah)
    const scarX = sx - segW * 0.36 + (i % 2) * (segW * 0.24);
    px(ctx, scarX, sy - segH + 4, segW * 0.44, 6, '#342318');
    px(ctx, scarX + 3, sy - segH + 4, segW * 0.32, 3, '#947154');
  }

  // Sweeping Majesty of Sunlit Oil Palm Fronds radiating from crownY (inside 20%..42% safe top!)
  const frondSway = Math.sin(state.localT * Math.PI * 2) * 7 + state.cutFlash * 8;
  const heroFronds = [
    { ang: -2.85, len: 255, droop: 72, front: false },
    { ang: -2.32, len: 290, droop: 52, front: false },
    { ang: -1.78, len: 245, droop: 28, front: false },
    { ang: -1.25, len: 250, droop: 30, front: false },
    { ang: -0.72, len: 285, droop: 56, front: false },
    { ang: -0.24, len: 245, droop: 80, front: false },
    { ang: -2.55, len: 230, droop: 62, front: true },
    { ang: -0.45, len: 225, droop: 68, front: true },
  ];

  const drawHeroFrond = (f: (typeof heroFronds)[number]) => {
    const scaleL = isSquare ? 0.85 : 1.0;
    const len = f.len * scaleL;
    const steps = 16;
    for (let j = 1; j <= steps; j++) {
      const u = j / steps;
      const fx = crownX + Math.cos(f.ang) * len * u + frondSway * u;
      const fy = crownY + Math.sin(f.ang) * len * u + u * u * (f.droop * 1.45) * scaleL;
      const lw = Math.max(10, Math.round((1 - u * 0.48) * 28 * scaleL));
      // Lush hanging feathery oil palm leaflets drooping downward along the arched midrib
      const leafletDrop = Math.max(10, Math.round(Math.sin(u * Math.PI) * 44 * scaleL + 10));

      px(ctx, fx - lw * 0.5, fy, lw, leafletDrop + 4, '#13361F');
      px(ctx, fx - lw * 0.42, fy, Math.max(4, lw * 0.38), leafletDrop, f.front ? '#2D7339' : '#1F582D');
      px(ctx, fx + lw * 0.04, fy + 2, Math.max(4, lw * 0.38), Math.max(6, leafletDrop - 4), f.front ? '#3F8C3D' : '#2E6E35');
      // Sunlit golden-green top arch & bright midrib spine
      px(ctx, fx - lw * 0.45, fy - 3, lw * 0.86, 8, f.front ? '#73BA4B' : '#519B41');
      px(ctx, fx - 4, fy - 1, 8, 5, '#A9DE6A');
    }
  };

  // Back fronds behind fruit clusters
  for (const f of heroFronds) {
    if (!f.front) drawHeroFrond(f);
  }

  // Glowing Crimson-Orange FFB Clusters nestled under crown!
  const targetFfbX = crownX - 36;
  const targetFfbY = crownY + 34;

  // Remaining unharvested FFB bunches tucked warmly in crown
  helpers.drawSoftGlow(ctx, crownX + 20, crownY + 32, 74, '#FF8B38', 0.34);
  drawFfbClusterPixel(ctx, crownX + 24, crownY + 30, s * 2.1, true);
  drawFfbClusterPixel(ctx, crownX - 6, crownY + 42, s * 1.9, false);

  // Target Harvested FFB Cluster (either attached at crown OR falling/landed on ground!)
  let activeFfbX = targetFfbX;
  let activeFfbY = targetFfbY;
  let activeFfbRot = 0;

  if (state.ffbDetached) {
    if (!state.ffbLanded) {
      activeFfbX = lerp(targetFfbX, dropX, state.ffbFallT);
      activeFfbY = lerp(targetFfbY, dropY - 18, state.ffbFallT);
      activeFfbRot = state.ffbFallT * Math.PI * 1.35;
    } else {
      // Tiny realistic ground bounce right after impact
      const postT = clamp01((state.localT - PALM_TBS_IMPACT_LOCAL_T) / 0.14);
      const bounce = Math.abs(Math.sin(postT * Math.PI * 2)) * Math.exp(-postT * 5) * 16;
      activeFfbX = dropX;
      activeFfbY = dropY - 18 - bounce;
      activeFfbRot = 0.25;
    }
  }

  helpers.drawSoftGlow(ctx, activeFfbX, activeFfbY, 85, accent, 0.42);
  ctx.save();
  ctx.translate(Math.round(activeFfbX), Math.round(activeFfbY));
  ctx.rotate(activeFfbRot);
  drawFfbClusterPixel(ctx, 0, 0, s * 2.45, true);
  ctx.restore();

  // Front framing fronds
  for (const f of heroFronds) {
    if (f.front) drawHeroFrond(f);
  }

  // Already harvested small TBS pile on left-ground near worker
  drawFfbClusterPixel(ctx, width * 0.22, groundY + 6, s * 1.7, true);
  drawFfbClusterPixel(ctx, width * 0.26, groundY + 12, s * 1.5, false);

  // Harvester Worker (Helmeted Silhouette + Long Curved Steel Egrek Pole!)
  const workerX = Math.round(width * 0.34);
  const workerY = groundY + 18;
  const workerScale = Math.max(4, Math.round(s * 1.45));

  // Worker ground shadow
  ctx.fillStyle = 'rgba(20, 14, 10, 0.38)';
  ctx.beginPath();
  ctx.ellipse(workerX, workerY + 4, 42, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Long telescopic aluminum Egrek pole stretching from worker's hands right up to the FFB stalk!
  const handX = workerX + 26;
  const handY = workerY - 82 - state.egrekSwing * 14;
  const pullOff = state.egrekSwing * 28;
  const bladeX = targetFfbX + 4 - pullOff * 0.45;
  const bladeY = targetFfbY - 26 + pullOff * 0.9;

  // Pole shadow & metallic body
  ctx.strokeStyle = '#1E262E';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(handX - 18, handY + 48);
  ctx.lineTo(bladeX, bladeY);
  ctx.stroke();

  ctx.strokeStyle = '#D5DFE8';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(handX - 18, handY + 48);
  ctx.lineTo(bladeX, bladeY);
  ctx.stroke();

  // Curved Gleaming Steel Egrek Sickle Blade at top tip!
  ctx.save();
  ctx.translate(Math.round(bladeX), Math.round(bladeY));
  ctx.strokeStyle = '#1A2229';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(16, 12, 24, -Math.PI * 0.95, -Math.PI * 0.05);
  ctx.stroke();
  ctx.strokeStyle = '#F2FAFF';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(16, 12, 24, -Math.PI * 0.95, -Math.PI * 0.05);
  ctx.stroke();
  ctx.restore();

  // Draw crisp Hi-Bit Harvester Worker sprite via offscreen prop canvas
  helpers.propCtx.clearRect(0, 0, 96, 96);
  drawHarvesterWorker(helpers.propCtx, 48, 86, 'harvest', 0, state.egrekSwing);
  helpers.stampProp(ctx, workerX, workerY, workerScale);

  // Crisp Cut Flash & Flying Leaf/Bark Chips when Egrek slices stalk!
  if (state.cutFlash > 0.05) {
    helpers.drawSoftGlow(ctx, targetFfbX, targetFfbY - 18, 72 * state.cutFlash, '#FFF6C8', 0.85 * state.cutFlash);
  }
  if (state.leafChipBurst > 0.02 && state.leafChipBurst < 0.98) {
    const bt = state.leafChipBurst;
    const chips = [
      { vx: -95, vy: -40, col: '#58A842', sz: 7 },
      { vx: 78, vy: -55, col: '#3B8236', sz: 8 },
      { vx: -55, vy: 20, col: '#8CCF55', sz: 6 },
      { vx: 110, vy: -15, col: '#E87A35', sz: 6 },
      { vx: -120, vy: -10, col: '#488A38', sz: 7 },
      { vx: 42, vy: -70, col: '#95D45C', sz: 5 },
    ];
    ctx.globalAlpha = 1 - bt;
    for (const c of chips) {
      const cx = targetFfbX + c.vx * bt;
      const cy = targetFfbY - 14 + c.vy * bt + bt * bt * 155;
      px(ctx, cx, cy, c.sz, c.sz, c.col);
    }
    ctx.globalAlpha = 1;
  }

  // Heavy Cushioned Dust Puff & Flying Soil Motes on FFB Ground Impact!
  if (state.dustPuff > 0.02) {
    const dt = state.dustPuff;
    const puffAlpha = Math.sin(clamp01(dt) * Math.PI) * 0.72;
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const spread = (32 + i * 24) * easeOutCubic(dt);
      const lift = (18 + (i % 3) * 18) * easeOutCubic(dt);
      const rad = 34 + i * 10 + dt * 28;
      ctx.save();
      ctx.globalAlpha = puffAlpha * (1 - i * 0.08);
      ctx.drawImage(
        helpers.smokeCanvas,
        dropX + side * spread - rad,
        dropY - lift - rad,
        rad * 2,
        rad * 2
      );
      ctx.restore();
    }
    // Crisp terracotta pixel dirt flecks kicking upward
    ctx.globalAlpha = Math.max(0, 1 - dt * 1.15);
    for (let k = -3; k <= 3; k++) {
      const dx = dropX + k * 28 * dt;
      const dy = dropY - 10 - (48 - Math.abs(k) * 8) * dt + dt * dt * 74;
      px(ctx, dx, dy, 6, 6, k % 2 === 0 ? '#A86741' : '#588C3D');
    }
    ctx.globalAlpha = 1;
  }

  ctx.restore();

  // --- LAYER 4 (FOREGROUND): Soft backlit god rays & parallax bottom frond tips ---
  ctx.save();
  applyParallaxCamera(ctx, width, height, cam, 1.45);
  ctx.globalCompositeOperation = 'screen';
  // Soft feather-edged backlit morning god ray (zero sharp stripe edge!)
  ctx.save();
  ctx.rotate(-0.36);
  const rayX = width * 0.34;
  const softRay = ctx.createLinearGradient(rayX - 180, 0, rayX + 180, 0);
  softRay.addColorStop(0, 'rgba(255, 240, 185, 0)');
  softRay.addColorStop(0.5, 'rgba(255, 240, 185, 0.16)');
  softRay.addColorStop(1, 'rgba(255, 240, 185, 0)');
  ctx.fillStyle = softRay;
  ctx.fillRect(rayX - 180, -260, 360, height * 1.15);
  ctx.restore();
  ctx.globalCompositeOperation = 'source-over';

  // Organic curved silhouette fern fronds framing lower corners (82%..100%)
  for (let side of [-1, 1]) {
    const baseX = side === -1 ? -20 : width + 20;
    const baseY = height * 0.96;
    for (let f = 0; f < 8; f++) {
      const u = f / 7;
      const fx = baseX + -side * (24 + u * 165);
      const fy = baseY - Math.sin(u * Math.PI * 0.75) * 110;
      const fw = Math.round(38 - u * 22);
      px(ctx, fx - fw * 0.5, fy, fw, 14, '#112917');
      px(ctx, fx - fw * 0.35, fy - 4, fw * 0.7, 7, '#1B3F22');
    }
  }
  ctx.restore();
}

// =============================================================================
// SCENE 3 RENDERER — TRACKING ANGKUT KE TPH (EYE-LEVEL SIDE-ANGLE DOLLY)
// =============================================================================

function renderScene3TrackingTph(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: DioramaConfig,
  state: PalmSceneState,
  helpers: ThemeRenderHelpers
): void {
  const isSquare = width === height;
  const cam = state.camera;
  const s = Math.max(3, Math.round(config.pixelScale * 0.95));
  const roadTopY = Math.round(height * (isSquare ? 0.56 : 0.54));
  const roadBottomY = Math.round(height * (isSquare ? 0.72 : 0.69));
  const actorGroundY = Math.round(lerp(roadTopY, roadBottomY, 0.56));

  // --- LAYER 1 (FAR): Warm golden afternoon tropical sky & distant hills (0.22x parallax) ---
  ctx.save();
  applyParallaxCamera(ctx, width, height, cam, 0.25);

  const skyGrad = ctx.createLinearGradient(0, -100, 0, roadTopY + 40);
  skyGrad.addColorStop(0, helpers.mixHex(config.palette.skyTop, '#3B7EA8', 0.35));
  skyGrad.addColorStop(0.45, '#86BCD0');
  skyGrad.addColorStop(0.84, '#F4D29A');
  skyGrad.addColorStop(1, '#E5B274');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-160, -160, width + 320, roadTopY + 260);

  // Soft golden sun & atmospheric mist
  const sunX = width * 0.24;
  const sunY = height * 0.24;
  helpers.drawSoftGlow(ctx, sunX, sunY, width * 0.36, '#FFE6A8', 0.58);

  // Distant misty green ridges
  const farScroll = state.dollyDistance * 120;
  helpers.drawMountainRidge(
    ctx,
    width + 360,
    roadTopY - 22,
    36,
    46,
    22,
    0.0042,
    farScroll * 0.004,
    '#5E8E6E'
  );
  helpers.drawMountainRidge(
    ctx,
    width + 360,
    roadTopY - 4,
    18,
    28,
    14,
    0.0068,
    farScroll * 0.007 + 1.8,
    '#437452'
  );
  ctx.restore();

  // --- LAYER 2 (MID-BACK): Receding Oil Palm Rows scrolling smoothly at 0.55x parallax ---
  ctx.save();
  applyParallaxCamera(ctx, width, height, cam, 0.58);

  // Sunlit plantation grass field behind road
  ctx.fillStyle = '#3C6D38';
  ctx.fillRect(-180, roadTopY - 56, width + 360, 82);

  const midScroll = state.dollyDistance * 380;
  const palmStep = 205;
  for (let i = -1; i <= Math.ceil((width + 420) / palmStep); i++) {
    const rawX = i * palmStep - (midScroll % palmStep);
    const sway = Math.sin(state.localT * Math.PI * 2 + i) * 0.55;
    drawSidePalmTree(
      ctx,
      rawX,
      roadTopY - 12,
      isSquare ? 195 : 245,
      isSquare ? 0.92 : 1.08,
      sway,
      '#594435',
      '#245934',
      '#478A45',
      i % 2 === 0
    );
  }

  // Sunlit plantation block wooden sign post passing smoothly behind road
  const signX = width * 0.78 - ((midScroll * 1.15) % (width + 380)) + 160;
  px(ctx, signX - 4, roadTopY - 56, 8, 52, '#4A3122');
  px(ctx, signX - 28, roadTopY - 64, 56, 26, '#1E2D24');
  px(ctx, signX - 25, roadTopY - 61, 50, 20, '#F5EFE0');
  px(ctx, signX - 21, roadTopY - 54, 42, 4, '#2A6B42');
  px(ctx, signX - 18, roadTopY - 47, 30, 3, '#D66A27');

  ctx.restore();

  // --- LAYER 3 (MAIN): Terracotta Dirt Road, Worker + Loaded Wheelbarrow, TPH Shelter & Yellow-Green Truck ---
  ctx.save();
  applyParallaxCamera(ctx, width, height, cam, 1.0);

  // Rich terracotta plantation dirt road & grassy verges
  const roadGrad = ctx.createLinearGradient(0, roadTopY, 0, height + 140);
  roadGrad.addColorStop(0, '#99603F');
  roadGrad.addColorStop(0.18, '#B8754D');
  roadGrad.addColorStop(0.32, '#9A5F3D');
  roadGrad.addColorStop(0.42, '#4A6E35');
  roadGrad.addColorStop(0.68, '#2A4723');
  roadGrad.addColorStop(1, '#192E16');
  ctx.fillStyle = roadGrad;
  ctx.fillRect(-180, roadTopY, width + 360, height - roadTopY + 180);

  // Scrolling road pebbles & tire tracks for crisp horizontal motion sense!
  const roadScroll = state.dollyDistance * 640;
  ctx.fillStyle = 'rgba(92, 50, 29, 0.34)';
  ctx.fillRect(-180, actorGroundY - 6, width + 360, 8);
  ctx.fillRect(-180, actorGroundY + 16, width + 360, 7);

  for (let p = 0; p < 22; p++) {
    const pxPos = ((p * 86 - roadScroll) % (width + 260) + (width + 260)) % (width + 260) - 130;
    const pyPos = roadTopY + 18 + ((p * 37) % Math.max(24, roadBottomY - roadTopY - 24));
    px(ctx, pxPos, pyPos, 10 + (p % 3) * 4, 4, p % 2 === 0 ? '#7E4A2E' : '#CF8E63');
  }

  // --- TPH (Tempat Pengumpulan Hasil) Rustic Shelter + Waiting Yellow-Green Truck (Right) ---
  const tphX = Math.round(width * state.tphXNorm);
  const tphBaseY = actorGroundY - 12;

  // Rustic wooden TPH roofed bay behind truck
  px(ctx, tphX - 95, tphBaseY - 132, 10, 128, '#4E3323');
  px(ctx, tphX + 10, tphBaseY - 132, 10, 128, '#4E3323');
  // Corrugated zinc roof sloped cleanly
  px(ctx, tphX - 114, tphBaseY - 146, 146, 18, '#2A343E');
  px(ctx, tphX - 110, tphBaseY - 143, 138, 12, '#6E7F8F');
  for (let r = -104; r <= 20; r += 12) {
    px(ctx, tphX + r, tphBaseY - 143, 4, 12, '#8CA0B2');
  }
  // Yellow "TPH" placard badge on bay fascia
  px(ctx, tphX - 66, tphBaseY - 130, 50, 16, '#1E2A22');
  px(ctx, tphX - 63, tphBaseY - 127, 44, 10, '#F5C42E');
  // Stacked FFB waiting neatly at TPH bay
  drawFfbClusterPixel(ctx, tphX - 72, tphBaseY - 10, s * 1.4, true);
  drawFfbClusterPixel(ctx, tphX - 52, tphBaseY - 8, s * 1.5, true);
  drawFfbClusterPixel(ctx, tphX - 62, tphBaseY - 22, s * 1.35, true);

  // Soft idling diesel exhaust puffs rising from truck tailpipe
  for (let e = 0; e < 3; e++) {
    const ep = ((state.localT * 3 + e * 0.33) % 1 + 1) % 1;
    const ex = tphX - 18 - ep * 28;
    const ey = tphBaseY - 14 - ep * 52;
    const er = 14 + ep * 22;
    ctx.save();
    ctx.globalAlpha = (1 - ep) * 0.36;
    ctx.drawImage(helpers.smokeCanvas, ex - er, ey - er, er * 2, er * 2);
    ctx.restore();
  }

  // Waiting Yellow-Green Plantation Dump Truck!
  const truckScale = Math.max(3.1, s * 1.05);
  const blinkerOn = Math.sin(state.localT * Math.PI * 2 * 8) > 0;
  drawPlantationTruck(
    ctx,
    tphX - 16,
    actorGroundY + 4,
    truckScale,
    state.truckIdleBounce,
    blinkerOn
  );

  // --- HERO WORKER PUSHING LOADED FFB WHEELBARROW (Locked in Center Safe Zone!) ---
  const workerX = Math.round(width * state.workerXNorm);
  const workerY = actorGroundY + 12;
  const heroScale = Math.max(4, Math.round(s * 1.35));

  // Soft trailing terracotta dust puffs kicked up behind wheelbarrow wheel & worker boots
  for (let d = 0; d < 5; d++) {
    const dp = ((state.localT * 4.5 + d * 0.2) % 1 + 1) % 1;
    const dx = workerX + 68 - dp * 145;
    const dy = workerY - 4 - dp * 26;
    const dr = 16 + dp * 26;
    ctx.save();
    ctx.globalAlpha = (1 - dp) * 0.44;
    ctx.drawImage(helpers.smokeCanvas, dx - dr, dy - dr, dr * 2, dr * 2);
    ctx.restore();
  }

  // Contact shadows
  ctx.fillStyle = 'rgba(24, 15, 10, 0.38)';
  ctx.beginPath();
  ctx.ellipse(workerX + 36, workerY + 4, 88, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp Hi-Bit Worker pushing wheelbarrow
  helpers.propCtx.clearRect(0, 0, 96, 96);
  drawHarvesterWorker(helpers.propCtx, 48, 86, 'push', state.stridePhase, 0);
  helpers.stampProp(ctx, workerX, workerY, heroScale);

  // Loaded FFB Wheelbarrow right in front of worker
  drawLoadedWheelbarrow(ctx, workerX + 62, workerY + 2, heroScale * 0.85, state.wheelAngle);

  ctx.restore();

  // --- LAYER 4 (FOREGROUND): Fast parallax organic swaying roadside grass & tropical ferns (1.55x) ---
  ctx.save();
  applyParallaxCamera(ctx, width, height, cam, 1.45);
  const fgScroll = state.dollyDistance * 1080;
  const tuftStep = 165;
  for (let i = -1; i <= Math.ceil((width + 320) / tuftStep); i++) {
    const gx = i * tuftStep - (fgScroll % tuftStep);
    const baseY = Math.round(height * (isSquare ? 0.98 : 0.95));
    const sway = Math.sin(state.localT * Math.PI * 4 + i * 1.3) * 8;
    const hVar = 75 + ((i * 29) % 45);
    // Tapered organic curved pixel blades fanning out naturally (never chunky fence posts!)
    for (let b = -2; b <= 2; b++) {
      const bladeH = Math.round(hVar * (1 - Math.abs(b) * 0.16));
      for (let step = 0; step < 6; step++) {
        const u = step / 5;
        const bx = gx + b * 12 + (b * 10 + sway) * u * u;
        const by = baseY - bladeH * u;
        const bw = Math.max(4, Math.round((1 - u * 0.72) * 14));
        const bh = Math.ceil(bladeH / 5) + 4;
        px(ctx, bx - bw * 0.5, by - bh, bw, bh, b % 2 === 0 ? '#122915' : '#1E4120');
      }
    }
  }
  ctx.restore();
}

// =============================================================================
// SCENE 4 RENDERER — CUTAWAY PABRIK KELAPA SAWIT / PKS (CROSS-SECTION CLOSE-UP)
// =============================================================================

function renderScene4PksCutaway(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: DioramaConfig,
  state: PalmSceneState,
  helpers: ThemeRenderHelpers
): void {
  const isSquare = width === height;
  const cam = state.camera;
  const s = Math.max(3, Math.round(config.pixelScale * 0.92));
  const accent = config.palette.accentColor;

  // --- LAYER 1 (FAR): Warm golden afternoon tropical mill sky & soft exterior steam plumes ---
  ctx.save();
  applyParallaxCamera(ctx, width, height, cam, 0.25);

  const skyGrad = ctx.createLinearGradient(0, -100, 0, height * 0.55);
  skyGrad.addColorStop(0, helpers.mixHex(config.palette.skyTop, '#2D5878', 0.45));
  skyGrad.addColorStop(0.55, '#6C9FB5');
  skyGrad.addColorStop(1, '#E8BA84');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-160, -160, width + 320, height + 320);

  // Exterior distant palm treeline silhouette
  helpers.drawMountainRidge(ctx, width + 240, height * 0.34, 14, 24, 10, 0.009, 0.7, '#2A4E38');
  ctx.restore();

  // --- LAYER 2 (MAIN): Architectural Industrial PKS Mill Cutaway inside 20%..70% Safe Focus Zone ---
  ctx.save();
  applyParallaxCamera(ctx, width, height, cam, 1.0);

  const millLeft = Math.round(width * 0.06);
  const millRight = Math.round(width * 0.94);
  const millW = millRight - millLeft;
  const roofPeakY = Math.round(height * (isSquare ? 0.20 : 0.22));
  const roofEavesY = Math.round(height * (isSquare ? 0.28 : 0.29));
  const floorY = Math.round(height * (isSquare ? 0.69 : 0.67));

  // Exterior sunlit plantation palms flanking left & right edges of the mill cutaway!
  drawSidePalmTree(ctx, millLeft - 42, floorY + 6, isSquare ? 210 : 250, 0.82, 0.3, '#4B3C30', '#1E4D2F', '#3C7A3D', false);
  drawSidePalmTree(ctx, millRight + 46, floorY + 6, isSquare ? 225 : 265, 0.86, -0.3, '#4B3C30', '#1E4D2F', '#3C7A3D', false);

  // Solid industrial concrete sub-floor below 68%..100% (keeps bottom subtitle zone calm & high-contrast!)
  const subFloorGrad = ctx.createLinearGradient(0, floorY, 0, height + 140);
  subFloorGrad.addColorStop(0, '#2B333B');
  subFloorGrad.addColorStop(0.18, '#1E252C');
  subFloorGrad.addColorStop(1, '#12171C');
  ctx.fillStyle = subFloorGrad;
  ctx.fillRect(-160, floorY, width + 320, height - floorY + 180);

  // Exterior roof exhaust chimney embedded squarely INTO the left gable roof slope (zero floating!)
  const roofChimX = Math.round(millLeft + millW * 0.22);
  const roofHalfW = Math.max(1, (millRight - millLeft) * 0.5);
  const slopeFrac = Math.abs(roofChimX - width * 0.5) / roofHalfW;
  const roofSlopeYAtChim = Math.round(lerp(roofPeakY, roofEavesY, slopeFrac));
  const chimTopY = roofSlopeYAtChim - 62;
  px(ctx, roofChimX - 18, chimTopY, 36, 78, '#1A2128');
  px(ctx, roofChimX - 14, chimTopY + 3, 28, 74, '#3B4652');
  px(ctx, roofChimX - 11, chimTopY + 3, 9, 74, '#5E7082');
  // Steel roof flashing collar sealing chimney cleanly into roof slope
  px(ctx, roofChimX - 22, roofSlopeYAtChim - 6, 44, 12, '#2B3540');
  px(ctx, roofChimX - 18, chimTopY - 4, 36, 6, '#5D6E80'); // chimney cap lip
  for (let i = 0; i < 4; i++) {
    const sp = ((state.localT * 2 + i * 0.25) % 1 + 1) % 1;
    const sx = roofChimX + sp * 46;
    const sy = chimTopY - 12 - sp * 95;
    const sr = 22 + sp * 36;
    ctx.save();
    ctx.globalAlpha = (1 - sp) * 0.55;
    ctx.drawImage(helpers.smokeCanvas, sx - sr, sy - sr, sr * 2, sr * 2);
    ctx.restore();
  }

  // Open-Front Mill Interior Wall (warm industrial steel-slate & brick wainscoting)
  const wallGrad = ctx.createLinearGradient(0, roofEavesY, 0, floorY);
  wallGrad.addColorStop(0, '#232C36');
  wallGrad.addColorStop(0.65, '#2E3944');
  wallGrad.addColorStop(1, '#3B4249');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(millLeft, roofEavesY, millW, floorY - roofEavesY);

  // Subtle horizontal structural wall paneling & warm brick dado
  ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
  for (let y = roofEavesY + 24; y < floorY - 40; y += 34) {
    ctx.fillRect(millLeft + 12, y, millW - 24, 3);
  }
  px(ctx, millLeft, floorY - 44, millW, 44, '#4B362E');
  px(ctx, millLeft, floorY - 44, millW, 5, '#6B5246');

  // Steel Roof Truss & Corrugated Industrial Gable Roof
  ctx.fillStyle = '#1C242C';
  ctx.beginPath();
  ctx.moveTo(millLeft - 24, roofEavesY + 4);
  ctx.lineTo(width * 0.5, roofPeakY - 8);
  ctx.lineTo(millRight + 24, roofEavesY + 4);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#3B4A58';
  ctx.beginPath();
  ctx.moveTo(millLeft - 14, roofEavesY);
  ctx.lineTo(width * 0.5, roofPeakY);
  ctx.lineTo(millRight + 14, roofEavesY);
  ctx.closePath();
  ctx.fill();

  // Cutaway Structural Steel Frame Pillars (Left, Right, Floor Slab)
  px(ctx, millLeft - 8, roofEavesY, 18, floorY - roofEavesY + 12, '#1A2128');
  px(ctx, millLeft - 4, roofEavesY, 10, floorY - roofEavesY + 8, '#4F5D6B');
  px(ctx, millRight - 10, roofEavesY, 18, floorY - roofEavesY + 12, '#1A2128');
  px(ctx, millRight - 6, roofEavesY, 10, floorY - roofEavesY + 8, '#4F5D6B');
  px(ctx, millLeft - 14, floorY - 6, millW + 28, 16, '#5D6A75');
  px(ctx, millLeft - 14, floorY + 8, millW + 28, 6, '#14191F');

  // 3 Overhead Industrial Pendant Lamps illuminating each of the 3 PKS Stations!
  const st1X = Math.round(millLeft + millW * 0.19);
  const st2X = Math.round(millLeft + millW * 0.50);
  const st3X = Math.round(millLeft + millW * 0.81);
  const lampY = roofEavesY + 26;

  const stationXs = [st1X, st2X, st3X];
  for (let i = 0; i < 3; i++) {
    const lx = stationXs[i];
    const isFocused = state.activeMillStation === i + 1;
    px(ctx, lx - 2, roofEavesY, 4, 24, '#181E24');
    px(ctx, lx - 14, lampY, 28, 10, '#2B3540');
    px(ctx, lx - 9, lampY + 9, 18, 5, isFocused ? '#FFF6C8' : '#F2D082');

    // Soft downward industrial spotlight cone
    const cone = ctx.createLinearGradient(lx, lampY + 12, lx, floorY);
    cone.addColorStop(0, helpers.hexAlpha('#FFE9A8', isFocused ? 0.28 : 0.14));
    cone.addColorStop(1, 'rgba(255, 233, 168, 0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(lx - 14, lampY + 14);
    ctx.lineTo(lx + 14, lampY + 14);
    ctx.lineTo(lx + 115, floorY);
    ctx.lineTo(lx - 115, floorY);
    ctx.closePath();
    ctx.fill();
  }

  // =========================================================================
  // CONNECTING PIPELINES BETWEEN STATIONS (1 -> 2 -> 3)
  // =========================================================================
  const pipe12Y = Math.round(lerp(roofEavesY, floorY, 0.46));
  const pipe23Y = Math.round(lerp(roofEavesY, floorY, 0.56));

  // Pipe 1 -> 2: Heated Sterilized Fruit Chute / Pipe
  px(ctx, st1X + 46, pipe12Y - 12, st2X - st1X - 92, 24, '#1A222B');
  px(ctx, st1X + 46, pipe12Y - 8, st2X - st1X - 92, 16, '#48596A');
  px(ctx, st1X + 46, pipe12Y - 6, st2X - st1X - 92, 4, '#708498');
  // Animated glowing sterilized fruit pulses moving from Station 1 -> Station 2
  for (let p = 0; p < 4; p++) {
    const pf = ((state.localT * 2.5 + p * 0.25) % 1 + 1) % 1;
    const fx = lerp(st1X + 54, st2X - 58, pf);
    px(ctx, fx, pipe12Y - 4, 14, 8, '#F27C2C');
    px(ctx, fx + 2, pipe12Y - 3, 6, 3, '#FFD980');
  }

  // Pipe 2 -> 3: Fully connected Golden Crude Palm Oil Pipeline from Screw Press Sump -> Tank Top Inlet!
  const tankWPreview = Math.round(millW * 0.22);
  const tankHPreview = Math.round((floorY - roofEavesY) * 0.58);
  const tankLeftPreview = Math.round(st3X - tankWPreview * 0.5);
  const tankTopPreview = floorY - tankHPreview - 16;
  const riserX = tankLeftPreview - 20;
  const topElbowY = tankTopPreview - 30;
  const sumpPipeY = floorY - 52;

  // Horizontal discharge pipe from Screw Press bottom oil sump -> Vertical riser elbow
  px(ctx, st2X + 36, sumpPipeY - 9, riserX - (st2X + 36) + 9, 18, '#1A222B');
  px(ctx, st2X + 36, sumpPipeY - 5, riserX - (st2X + 36) + 5, 10, '#465768');
  // Vertical riser climbing cleanly flush beside left side of CPO Tank
  px(ctx, riserX - 9, topElbowY - 9, 18, sumpPipeY - topElbowY + 18, '#1A222B');
  px(ctx, riserX - 5, topElbowY - 5, 10, sumpPipeY - topElbowY + 10, '#465768');
  // Top horizontal manifold crossing cleanly to tank center (st3X)
  px(ctx, riserX - 9, topElbowY - 9, st3X - riserX + 18, 18, '#1A222B');
  px(ctx, riserX - 5, topElbowY - 5, st3X - riserX + 10, 10, '#586C80');
  // Downward flange pipe locking straight into the CPO tank top dome!
  px(ctx, st3X - 9, topElbowY - 5, 18, tankTopPreview - topElbowY + 4, '#1A222B');
  px(ctx, st3X - 5, topElbowY - 1, 10, tankTopPreview - topElbowY, '#586C80');
  // Bolted flange collars at pipe elbows
  px(ctx, riserX - 12, sumpPipeY - 12, 24, 24, '#2B3642');
  px(ctx, riserX - 12, topElbowY - 12, 24, 24, '#2B3642');
  px(ctx, st3X - 14, tankTopPreview - 18, 28, 8, '#7A8FA3');

  // Animated bright golden CPO oil pulses pumping continuously along Pipe 2 -> 3!
  for (let d = 0; d < 6; d++) {
    const df = ((state.localT * 3.0 + d / 6) % 1 + 1) % 1;
    if (df < 0.30) {
      const gx = lerp(st2X + 42, riserX - 4, df / 0.30);
      px(ctx, gx, sumpPipeY - 3, 12, 6, '#F7A928');
      px(ctx, gx + 2, sumpPipeY - 2, 5, 2, '#FFF2AE');
    } else if (df < 0.78) {
      const gy = lerp(sumpPipeY - 6, topElbowY, (df - 0.30) / 0.48);
      px(ctx, riserX - 3, gy, 6, 12, '#F7A928');
      px(ctx, riserX - 1, gy + 2, 2, 5, '#FFF2AE');
    } else {
      const hx = lerp(riserX, st3X - 4, (df - 0.78) / 0.22);
      px(ctx, hx, topElbowY - 3, 12, 6, '#F7A928');
      px(ctx, hx + 2, topElbowY - 2, 5, 2, '#FFF2AE');
    }
  }

  // =========================================================================
  // STATION 1 (LEFT): STERILIZER / PEREBUSAN WITH WARM WHITE STEAM
  // =========================================================================
  const st1W = Math.round(millW * 0.21);
  const st1H = Math.round((floorY - roofEavesY) * 0.54);
  const st1Top = floorY - st1H - 18;

  // Steel cradle legs
  px(ctx, st1X - st1W * 0.36, floorY - 22, 14, 18, '#28323C');
  px(ctx, st1X + st1W * 0.36 - 14, floorY - 22, 14, 18, '#28323C');

  // Heavy cylindrical pressure vessel body
  px(ctx, st1X - st1W * 0.5 - 4, st1Top - 4, st1W + 8, st1H + 8, '#141B22');
  px(ctx, st1X - st1W * 0.5, st1Top, st1W, st1H, '#5C6D7E');
  px(ctx, st1X - st1W * 0.5, st1Top, st1W * 0.3, st1H, '#7B8FA3');
  px(ctx, st1X + st1W * 0.22, st1Top, st1W * 0.28, st1H, '#3E4B59');
  // Domed top cap + steam valve
  px(ctx, st1X - st1W * 0.42, st1Top - 16, st1W * 0.84, 16, '#4B5B6B');
  px(ctx, st1X - 10, st1Top - 32, 20, 18, '#C84E32'); // red safety relief valve
  px(ctx, st1X - 16, st1Top - 36, 32, 6, '#E86A4A');

  // Cutaway viewport window showing steaming orange-red FFB baskets inside!
  const winW = Math.round(st1W * 0.62);
  const winH = Math.round(st1H * 0.48);
  const winX = Math.round(st1X - winW * 0.5);
  const winY = Math.round(st1Top + st1H * 0.24);
  px(ctx, winX - 4, winY - 4, winW + 8, winH + 8, '#1B232B');
  px(ctx, winX, winY, winW, winH, '#30221C');
  // Glowing hot sterilized FFB clusters inside chamber
  drawFfbClusterPixel(ctx, st1X - 18, winY + winH * 0.64, s * 1.15, true);
  drawFfbClusterPixel(ctx, st1X + 14, winY + winH * 0.68, s * 1.1, true);
  drawFfbClusterPixel(ctx, st1X, winY + winH * 0.42, s * 1.05, true);
  // Warm interior steam haze
  ctx.fillStyle = `rgba(255, 244, 224, ${(0.22 + 0.14 * Math.sin(state.localT * Math.PI * 6)).toFixed(3)})`;
  ctx.fillRect(winX, winY, winW, winH * 0.55);

  // Brass pressure gauge dial
  const gaugeX = st1X + st1W * 0.34;
  const gaugeY = st1Top + 26;
  ctx.fillStyle = '#1B2128';
  ctx.beginPath();
  ctx.arc(gaugeX, gaugeY, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#F7F1DC';
  ctx.beginPath();
  ctx.arc(gaugeX, gaugeY, 11, 0, Math.PI * 2);
  ctx.fill();
  const needleAng = -2.2 + state.steamLevel * 1.6 + Math.sin(state.localT * Math.PI * 10) * 0.15;
  ctx.strokeStyle = '#D93B2B';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(gaugeX, gaugeY);
  ctx.lineTo(gaugeX + Math.cos(needleAng) * 9, gaugeY + Math.sin(needleAng) * 9);
  ctx.stroke();

  // Rising Warm White Sterilizer Steam Jets (crisp pixel puffs + soft billow)
  for (let i = 0; i < 7; i++) {
    const sp = ((state.localT * 3.2 + i * 0.14) % 1 + 1) % 1;
    const sx = st1X + Math.sin(sp * Math.PI * 3 + i) * 18;
    const sy = st1Top - 38 - sp * 115;
    const sr = 16 + sp * 28;
    ctx.save();
    ctx.globalAlpha = (1 - sp) * 0.65 * state.steamLevel;
    ctx.drawImage(helpers.smokeCanvas, sx - sr, sy - sr, sr * 2, sr * 2);
    ctx.restore();
    // Crisp bright Hi-Bit steam pixel core
    if (sp < 0.7) {
      ctx.globalAlpha = (1 - sp / 0.7) * 0.85 * state.steamLevel;
      px(ctx, sx - 5, sy - 5, 10, 10, '#FFFDF7');
      ctx.globalAlpha = 1;
    }
  }

  // =========================================================================
  // STATION 2 (CENTER): RHYTHMIC MECHANICAL SCREW PRESS / KEMPA ULIR
  // =========================================================================
  const st2W = Math.round(millW * 0.24);
  const st2H = Math.round((floorY - roofEavesY) * 0.44);
  const pressVibY = Math.round((state.pressPulse - 0.5) * 3.5);
  const st2Top = floorY - st2H - 22 + pressVibY;

  // Heavy industrial motor base & sump tray
  px(ctx, st2X - st2W * 0.48, floorY - 24, st2W * 0.96, 20, '#26303B');
  px(ctx, st2X - st2W * 0.42, floorY - 20, st2W * 0.84, 8, '#3B4957');

  // Top Feed Hopper holding warm orange digested palm mash
  px(ctx, st2X - 42, st2Top - 38, 84, 38, '#182028');
  px(ctx, st2X - 36, st2Top - 34, 72, 32, '#4A5D70');
  px(ctx, st2X - 28, st2Top - 28, 56, 20, '#E86E22');
  px(ctx, st2X - 22, st2Top - 26, 30, 8, '#FFB047');

  // Screw Press Main Housing (Cutaway revealing rotating helical auger!)
  px(ctx, st2X - st2W * 0.5 - 4, st2Top - 4, st2W + 8, st2H * 0.68 + 8, '#131920');
  px(ctx, st2X - st2W * 0.5, st2Top, st2W, st2H * 0.68, '#374857');
  // Warning yellow industrial trim band
  px(ctx, st2X - st2W * 0.5, st2Top, st2W, 8, '#F2BE29');

  // Cutaway Auger Chamber
  const chW = Math.round(st2W * 0.78);
  const chH = Math.round(st2H * 0.36);
  const chX = Math.round(st2X - chW * 0.5);
  const chY = Math.round(st2Top + st2H * 0.16);
  px(ctx, chX - 3, chY - 3, chW + 6, chH + 6, '#141B22');
  px(ctx, chX, chY, chW, chH, '#251914');

  // Animated Rotating Helical Screw Threads (shifts smoothly rightward with screwAngle!)
  const threadSpacing = 22;
  const threadShift = ((state.screwAngle / (Math.PI * 2)) * threadSpacing) % threadSpacing;
  // Central steel shaft
  px(ctx, chX, chY + chH * 0.36, chW, chH * 0.28, '#8B9EAE');
  px(ctx, chX, chY + chH * 0.36, chW, 4, '#C6D8E8');
  for (let tx = chX - threadSpacing + threadShift; tx < chX + chW; tx += threadSpacing) {
    if (tx + 12 < chX || tx > chX + chW) continue;
    const cx1 = Math.max(chX, tx);
    const cw1 = Math.min(chX + chW, tx + 11) - cx1;
    if (cw1 > 1) {
      px(ctx, cx1, chY + 2, cw1, chH - 4, '#B0C4D4');
      px(ctx, cx1, chY + 2, Math.max(2, cw1 * 0.45), chH * 0.5, '#EBF5FF');
      // Pressed golden-orange palm oil squeezing right between screw flights!
      px(ctx, cx1, chY + chH - 12, cw1, 10, '#F59B23');
    }
  }

  // Rhythmic Hydraulic Press Piston on right side of chamber
  const pistonPush = Math.round(state.pressPulse * 10);
  px(ctx, st2X + st2W * 0.42 - pistonPush, chY + 4, 24, chH - 8, '#D95334');
  px(ctx, st2X + st2W * 0.44 - pistonPush, chY + 8, 12, chH - 16, '#FF825C');

  // Golden Crude Palm Oil Dripping Funnel & Shimmering Oil Sump below Press!
  const funnelTopY = st2Top + st2H * 0.68;
  px(ctx, st2X - 46, funnelTopY, 92, 20, '#2B3642');
  px(ctx, st2X - 38, funnelTopY + 4, 76, 12, '#F29F24');
  // Animated golden oil drip streams
  for (let d = -2; d <= 2; d++) {
    const dropOff = ((state.localT * 6 + d * 0.31) % 1 + 1) % 1;
    const dx = st2X + d * 16;
    const dy = chY + chH + dropOff * (funnelTopY - chY - chH);
    px(ctx, dx - 2, dy, 5, 10, '#FFB838');
    px(ctx, dx - 1, dy, 2, 4, '#FFF6C8');
  }
  helpers.drawSoftGlow(ctx, st2X, funnelTopY + 10, 68, '#FFA828', 0.34 + 0.16 * state.pressPulse);

  // =========================================================================
  // STATION 3 (RIGHT): GLASS CPO STORAGE TANK FILLING WITH GOLDEN PALM OIL
  // =========================================================================
  const tankW = Math.round(millW * 0.22);
  const tankH = Math.round((floorY - roofEavesY) * 0.58);
  const tankLeft = Math.round(st3X - tankW * 0.5);
  const tankTop = floorY - tankH - 16;

  // Heavy steel tank base collar
  px(ctx, tankLeft - 8, floorY - 22, tankW + 16, 18, '#28333E');
  px(ctx, tankLeft - 4, floorY - 18, tankW + 8, 8, '#4F6173');

  // Reinforced Glass Tank Back Shell
  px(ctx, tankLeft - 5, tankTop - 5, tankW + 10, tankH + 10, '#141B22');
  px(ctx, tankLeft, tankTop, tankW, tankH, '#1D2D38');
  // Tank dome lid & inlet nozzle
  px(ctx, tankLeft - 6, tankTop - 14, tankW + 12, 16, '#485A6B');
  px(ctx, tankLeft + 4, tankTop - 12, tankW - 8, 6, '#71879C');
  px(ctx, st3X - 10, tankTop - 2, 20, 14, '#364452');

  // Golden Crude Palm Oil Liquid Fill (rises smoothly from 24% -> 92%)!
  const liquidH = Math.round(tankH * state.cpoFillLevel);
  const liquidTop = tankTop + tankH - liquidH;

  // Warm ambient golden-amber glow radiating from the CPO tank!
  helpers.drawSoftGlow(
    ctx,
    st3X,
    liquidTop + liquidH * 0.45,
    tankW * 1.15,
    accent,
    0.32 + state.cpoFillLevel * 0.28
  );

  // Liquid golden-orange vertical pour stream from top nozzle into oil surface
  if (state.cpoPourActive > 0.1) {
    const streamW = Math.round(8 + Math.sin(state.localT * Math.PI * 16) * 2);
    px(ctx, st3X - streamW * 0.5, tankTop + 10, streamW, Math.max(0, liquidTop - tankTop - 6), '#F59A20');
    px(ctx, st3X - streamW * 0.25, tankTop + 10, Math.max(2, streamW * 0.4), Math.max(0, liquidTop - tankTop - 6), '#FFE485');
    // Splash shimmer at pour impact point
    const splashR = 14 + Math.sin(state.localT * Math.PI * 14) * 4;
    px(ctx, st3X - splashR, liquidTop - 4, splashR * 2, 6, '#FFF2B2');
  }

  // Shimmering Golden-Orange CPO Liquid Body
  const oilGrad = ctx.createLinearGradient(0, liquidTop, 0, tankTop + tankH);
  oilGrad.addColorStop(0, '#FFB833');
  oilGrad.addColorStop(0.28, '#F28F1B');
  oilGrad.addColorStop(0.75, '#D46A12');
  oilGrad.addColorStop(1, '#9E450A');
  ctx.fillStyle = oilGrad;
  ctx.fillRect(tankLeft + 3, liquidTop, tankW - 6, liquidH - 2);

  // Animated waving golden meniscus highlight line at oil surface
  for (let x = tankLeft + 4; x < tankLeft + tankW - 8; x += 6) {
    const wave = Math.sin(x * 0.08 + state.localT * Math.PI * 8) * 2.5;
    px(ctx, x, liquidTop + wave - 2, 6, 5, '#FFE88A');
  }

  // Rising sparkling golden oil bubbles inside tank
  for (let b = 0; b < 8; b++) {
    const bp = ((state.localT * 2.2 + b * 0.13) % 1 + 1) % 1;
    const bx = tankLeft + 18 + ((b * 29) % Math.max(20, tankW - 36));
    const by = tankTop + tankH - 12 - bp * Math.max(12, liquidH - 22);
    if (by > liquidTop + 6) {
      px(ctx, bx, by, 5, 5, '#FFF0A8');
    }
  }

  // Glass Specular Reflection Bars & Brass Level Measurement Ticks
  ctx.fillStyle = 'rgba(220, 244, 255, 0.22)';
  ctx.fillRect(tankLeft + 10, tankTop + 8, 12, tankH - 16);
  ctx.fillRect(tankLeft + 26, tankTop + 14, 4, tankH - 28);

  // Steel glass reinforcement bands + level gauge marks
  px(ctx, tankLeft - 3, tankTop + tankH * 0.33, tankW + 6, 5, '#4A5B6C');
  px(ctx, tankLeft - 3, tankTop + tankH * 0.66, tankW + 6, 5, '#4A5B6C');
  for (let t = 1; t <= 7; t++) {
    const ty = tankTop + (tankH * t) / 8;
    px(ctx, tankLeft + tankW - 14, ty, 10, 3, '#D8E8F2');
  }

  ctx.restore();

  // --- LAYER 3 (FOREGROUND): Floating warm industrial dust motes in pendant light (1.35x parallax) ---
  ctx.save();
  applyParallaxCamera(ctx, width, height, cam, 1.35);
  for (let m = 0; m < 14; m++) {
    const mx = ((m * 97 + state.localT * 90) % width);
    const my = height * (0.26 + ((m * 0.17 + state.localT * 0.3) % 0.42));
    const alpha = 0.25 + 0.35 * Math.sin(state.localT * Math.PI * 4 + m);
    ctx.fillStyle = `rgba(255, 232, 165, ${alpha.toFixed(3)})`;
    ctx.fillRect(Math.round(mx), Math.round(my), 4, 4);
  }
  ctx.restore();
}

// =============================================================================
// SCENE DISPATCHER & RUNTIME BUFFER
// =============================================================================

interface PalmOilRuntime extends ThemeRuntimeInstance {
  aerialPalmSprites: HTMLCanvasElement[];
  transitionCanvas: HTMLCanvasElement;
  transitionCtx: CanvasRenderingContext2D;
  pausedCanvas: HTMLCanvasElement;
  pausedCtx: CanvasRenderingContext2D;
  pausedKey: string;
  lastProgress: number;
}

function createPalmOilRuntime(): PalmOilRuntime {
  const aerialPalmSprites: HTMLCanvasElement[] = [];
  for (let v = 0; v < 3; v++) {
    const c = document.createElement('canvas');
    c.width = 46;
    c.height = 46;
    const cctx = c.getContext('2d')!;
    cctx.imageSmoothingEnabled = false;
    paintAerialPalmRosette(cctx, v);
    aerialPalmSprites.push(c);
  }

  const transitionCanvas = document.createElement('canvas');
  transitionCanvas.width = 1080;
  transitionCanvas.height = 1920;
  const transitionCtx = transitionCanvas.getContext('2d')!;

  const pausedCanvas = document.createElement('canvas');
  pausedCanvas.width = 1080;
  pausedCanvas.height = 1920;
  const pausedCtx = pausedCanvas.getContext('2d')!;

  // Deterministic RNG touch to verify module purity
  const rng = createSeededRng(20260817);
  void rng();

  return {
    aerialPalmSprites,
    transitionCanvas,
    transitionCtx,
    pausedCanvas,
    pausedCtx,
    pausedKey: '',
    lastProgress: -1,
    resetClock() {
      this.lastProgress = -1;
      this.pausedKey = '';
      palmAudioTelemetry.activeScene = 1;
      palmAudioTelemetry.breezeLevel = 0.7;
      palmAudioTelemetry.birdLevel = 0.6;
      palmAudioTelemetry.truckEngineLevel = 0;
      palmAudioTelemetry.wheelbarrowLevel = 0;
      palmAudioTelemetry.millSteamAudio = 0;
      palmAudioTelemetry.millPressAudio = 0;
      palmAudioTelemetry.millPourAudio = 0;
    },
  };
}

function renderSinglePalmScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: DioramaConfig,
  sceneState: PalmSceneState,
  helpers: ThemeRenderHelpers,
  runtime: PalmOilRuntime
): void {
  if (sceneState.scene === 1) {
    renderScene1AerialDrone(ctx, width, height, config, sceneState, helpers, runtime);
  } else if (sceneState.scene === 2) {
    renderScene2LowAngleHarvest(ctx, width, height, config, sceneState, helpers);
  } else if (sceneState.scene === 3) {
    renderScene3TrackingTph(ctx, width, height, config, sceneState, helpers);
  } else {
    renderScene4PksCutaway(ctx, width, height, config, sceneState, helpers);
  }

  // Dynamic focus framing / vignette (~15%..25%) & warm rim spotlight on active focal subject
  drawDynamicFocusVignette(ctx, width, height, sceneState.camera, config.palette.accentColor, helpers);
}

// =============================================================================
// THEME PLUGIN EXPORT
// =============================================================================

export const palmOilPlantationTheme: ThemePlugin = {
  id: 'palm-oil-plantation' as ThemeId,
  label: 'Kelapa Sawit — Multi-Angle Edukasi',
  subtitle: '4 POV sinematik · Drone, panen TBS, angkut TPH & cutaway PKS',
  category: 'Edukasi',
  keywords: [
    'kelapa sawit',
    'sawit',
    'palm oil',
    'perkebunan',
    'panen',
    'tbs',
    'egrek',
    'tph',
    'pks',
    'pabrik',
    'cpo',
    'agrikultur',
    'edukasi',
    'drone',
  ],
  defaultWeather: 'none',
  defaultPalette: {
    skyTop: '#2D6B8E',
    groundBottom: '#2B4B24',
    accentColor: '#F59E2D',
  },
  defaultCharacterCount: 2,
  minCharacters: 1,
  maxCharacters: 3,
  fixedStoryCharacterLabel: 'Pemanen Sawit + Truk TPH + PKS',
  defaultFrostedText: '',
  isStoryLoop: true,
  cameraModes: PALM_OIL_CAMERA_OPTIONS,
  defaultCameraMode: 'full-cycle',
  bgmPrompt:
    'Warm tropical educational ambient instrumental, soft wooden marimba pulses, light acoustic guitar and airy warm synth pads, gentle uplifting cinematic progression for agriculture documentary, crisp minimal mix leaving space for voiceover, seamless loop, 92 BPM, no vocals',
  audio: {
    harmony: {
      // Warm sunny tropical educational Cmaj9 -> Am9 -> Fmaj9 -> G6
      chords: [
        [48, 55, 59, 62, 64],
        [45, 52, 55, 59, 60],
        [41, 48, 52, 55, 57],
        [43, 50, 55, 59, 64],
      ],
      melodyScale: [64, 67, 69, 72, 74, 76, 79, 81],
      stepMs: 680,
      filterCutoff: 1650,
      padType: 'sine',
      pluckType: 'triangle', // soft wooden marimba warmth
      padGain: 0.125,
      pluckGain: 0.088,
      pluckDuration: 0.92,
      harmonicGain: 0.18,
      shouldPluck: (beatInBar) => beatInBar === 0 || beatInBar === 1 || beatInBar === 3 || Math.random() > 0.42,
      selectMelodyIndex: (beatInBar, chordIdx, step, scaleLen) =>
        (step * 2 + chordIdx + beatInBar * 2) % scaleLen,
    },
    ambientBed: {
      // Soft tropical plantation morning breeze bed
      filterType: 'bandpass',
      frequency: 520,
      q: 1.0,
      lfoFrequency: 0.16,
      lfoGain: 140,
      gain: 0.14,
    },
    tickAmbientSfx: (sfx) => {
      const tel = palmAudioTelemetry;

      // Scene 1 (and mild Scene 2): Tropical morning breeze & distant plantation bird chirps
      if (tel.birdLevel > 0.15 && Math.random() < 0.36 * tel.birdLevel) {
        const baseFreq = 2350 + Math.random() * 900;
        for (let n = 0; n < 2; n++) {
          const t = sfx.now + n * 0.11;
          const osc = sfx.ctx.createOscillator();
          const g = sfx.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(baseFreq, t);
          osc.frequency.exponentialRampToValueAtTime(baseFreq * (n === 0 ? 1.24 : 0.92), t + 0.08);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.022 * tel.birdLevel, t + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
          osc.connect(g);
          g.connect(sfx.sfxBus);
          osc.start(t);
          osc.stop(t + 0.11);
        }
      }

      // Scene 3: Soft plantation truck diesel engine idle hum + rolling wheelbarrow dirt texture
      if (tel.truckEngineLevel > 0.15) {
        const osc = sfx.ctx.createOscillator();
        const filt = sfx.ctx.createBiquadFilter();
        const g = sfx.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(56 + Math.random() * 4, sfx.now);
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(145, sfx.now);
        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(0.032 * tel.truckEngineLevel, sfx.now + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.32);
        osc.connect(filt);
        filt.connect(g);
        g.connect(sfx.sfxBus);
        osc.start(sfx.now);
        osc.stop(sfx.now + 0.35);
      }

      if (tel.wheelbarrowLevel > 0.2 && Math.random() < 0.65) {
        // Subtle rolling terracotta gravel crunch & light wheel creak
        sfx.playFilteredBurst(
          sfx.now + Math.random() * 0.08,
          0.075,
          'bandpass',
          950 + Math.random() * 450,
          1.6,
          0.045 * tel.wheelbarrowLevel
        );
      }

      // Scene 4: Sterilizer steam hiss + rhythmic mechanical screw press pulse + CPO liquid pour
      if (tel.millSteamAudio > 0.18 && Math.random() < 0.72) {
        sfx.playFilteredBurst(
          sfx.now,
          0.22,
          'bandpass',
          2450 + Math.random() * 650,
          1.4,
          0.048 * tel.millSteamAudio
        );
      }

      if (tel.millPressAudio > 0.25 && Math.random() < 0.68) {
        // Rhythmic mechanical screw press thrum
        const osc = sfx.ctx.createOscillator();
        const g = sfx.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(92, sfx.now);
        osc.frequency.exponentialRampToValueAtTime(64, sfx.now + 0.14);
        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(0.055 * tel.millPressAudio, sfx.now + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.16);
        osc.connect(g);
        g.connect(sfx.sfxBus);
        osc.start(sfx.now);
        osc.stop(sfx.now + 0.18);
      }

      if (tel.millPourAudio > 0.25 && Math.random() < 0.58) {
        // Gentle golden CPO liquid pouring shimmer into tank
        sfx.playFilteredBurst(
          sfx.now + Math.random() * 0.1,
          0.09,
          'bandpass',
          1180 + Math.random() * 520,
          3.2,
          0.036 * tel.millPourAudio
        );
      }
    },
    handleAudioEvent: (event, sfx) => {
      if (event.kind === 'egrek_cut') {
        // Crisp metallic egrek blade slice + palm frond snap
        sfx.playFilteredBurst(sfx.now, 0.095, 'highpass', 2600, 1.8, 0.14 * event.intensity);
        const osc = sfx.ctx.createOscillator();
        const g = sfx.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1480, sfx.now);
        osc.frequency.exponentialRampToValueAtTime(620, sfx.now + 0.085);
        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(0.055 * event.intensity, sfx.now + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.1);
        osc.connect(g);
        g.connect(sfx.sfxBus);
        osc.start(sfx.now);
        osc.stop(sfx.now + 0.11);
        return;
      }

      if (event.kind === 'tbs_thud') {
        // Weighted cushioned "bruk" impact right when heavy FFB lands on ground!
        const osc = sfx.ctx.createOscillator();
        const g = sfx.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(118, sfx.now);
        osc.frequency.exponentialRampToValueAtTime(38, sfx.now + 0.22);
        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(0.24 * event.intensity, sfx.now + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.28);
        osc.connect(g);
        g.connect(sfx.sfxBus);
        osc.start(sfx.now);
        osc.stop(sfx.now + 0.30);

        // Soft earthy frond cushion puff accompanying the thud
        sfx.playFilteredBurst(sfx.now, 0.16, 'lowpass', 420, 0.9, 0.16 * event.intensity);
      }
    },
  },
  createRuntimeState: createPalmOilRuntime,
  renderBackdrop(ctx, config, bounds) {
    // Lightweight base clear — each of the 4 multi-angle POVs renders its own parallax backdrop dynamically
    const { width, height } = bounds;
    ctx.fillStyle = config.palette.groundBottom;
    ctx.fillRect(0, 0, width, height);
  },
  renderDynamic(ctx, config, bounds, frame, helpers, runtimeBase) {
    const runtime = (runtimeBase as PalmOilRuntime | undefined) ?? createPalmOilRuntime();
    const { width, height } = bounds;
    const progress = ((frame.simTime / config.exportDuration) % 1 + 1) % 1;

    // Fast paused-frame cache: when paused with unchanged config/time, blit cached frame in <0.5ms
    const frameKey = `${width}x${height}|${config.oilRigCameraMode}|${config.pixelScale}|${config.palette.skyTop}|${config.palette.groundBottom}|${config.palette.accentColor}|${config.weather}|${config.frostedText}|${config.frostedTextOpacity}|${progress.toFixed(5)}`;
    if (frame.effectiveDt === 0 && runtime.pausedKey === frameKey) {
      ctx.drawImage(runtime.pausedCanvas, 0, 0);
      return;
    }

    // 1. Frame-accurate synchronized SFX triggers (egrek slice & heavy TBS thud)
    if (frame.effectiveDt > 0) {
      const audioEvents = detectPalmAudioEvents(
        runtime.lastProgress,
        progress,
        config.oilRigCameraMode
      );
      for (const evt of audioEvents) {
        frame.onAudioTrigger?.(evt);
      }
    }
    runtime.lastProgress = progress;

    // 2. Resolve Director's Cut or individual selected camera angle
    const cut = resolvePalmDirectorCut(progress, config.oilRigCameraMode);
    const primaryState = evaluatePalmSceneState(
      cut.primaryScene,
      cut.primaryLocalT,
      config.exportDuration
    );

    // Update scene-adaptive audio telemetry every frame
    palmAudioTelemetry.activeScene = primaryState.scene;
    palmAudioTelemetry.breezeLevel = primaryState.breezeLevel;
    palmAudioTelemetry.birdLevel = primaryState.birdLevel;
    palmAudioTelemetry.truckEngineLevel = primaryState.truckEngineLevel;
    palmAudioTelemetry.wheelbarrowLevel = primaryState.wheelbarrowLevel;
    palmAudioTelemetry.millSteamAudio = primaryState.millSteamAudio;
    palmAudioTelemetry.millPressAudio = primaryState.millPressAudio;
    palmAudioTelemetry.millPourAudio = primaryState.millPourAudio;

    // Target either direct ctx (playing) or pausedCanvas (paused first paint, then blit)
    let drawTarget = ctx;
    if (frame.effectiveDt === 0) {
      if (runtime.pausedCanvas.width !== width || runtime.pausedCanvas.height !== height) {
        runtime.pausedCanvas.width = width;
        runtime.pausedCanvas.height = height;
      }
      runtime.pausedCtx.clearRect(0, 0, width, height);
      drawTarget = runtime.pausedCtx;
    }

    // 3. Render Primary POV Scene
    renderSinglePalmScene(drawTarget, width, height, config, primaryState, helpers, runtime);

    // 4. Fast Smooth Cinematic Dissolve/Wipe Transition between angles in Director's Cut
    if (cut.secondaryScene !== null && cut.transitionAlpha > 0.005) {
      if (
        runtime.transitionCanvas.width !== width ||
        runtime.transitionCanvas.height !== height
      ) {
        runtime.transitionCanvas.width = width;
        runtime.transitionCanvas.height = height;
      }
      const nextState = evaluatePalmSceneState(
        cut.secondaryScene,
        cut.secondaryLocalT,
        config.exportDuration
      );
      runtime.transitionCtx.clearRect(0, 0, width, height);
      renderSinglePalmScene(
        runtime.transitionCtx,
        width,
        height,
        config,
        nextState,
        helpers,
        runtime
      );

      // Smooth cinematic dissolve + subtle directional slide-in
      drawTarget.save();
      drawTarget.globalAlpha = cut.transitionAlpha;
      const slideX = Math.round((1 - cut.transitionAlpha) * 26);
      drawTarget.drawImage(runtime.transitionCanvas, slideX, 0);
      drawTarget.restore();
    }

    // Optional user-toggled weather overlay (if user enables rain/embers/snow)
    if (config.weather !== 'none') {
      helpers.drawWeatherLayer(drawTarget, bounds, config, frame.simTime);
    }

    // Optional subtle frosted text if user types custom text
    if (config.frostedText.trim().length > 0) {
      helpers.compositeFrostedText(drawTarget, config, width, height);
    }

    if (frame.effectiveDt === 0) {
      runtime.pausedKey = frameKey;
      ctx.drawImage(runtime.pausedCanvas, 0, 0);
    }
  },
};
