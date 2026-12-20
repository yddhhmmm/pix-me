import { createSeededRng, loopOmega } from '../diorama/simulation';
import type {
  DioramaConfig,
  ExportDuration,
  OilRigCameraMode,
  ThemeId,
} from '../diorama/types';
import type {
  ThemeAudioEvent,
  ThemeCameraModeOption,
  ThemeCameraTransform,
  ThemePlugin,
  ThemeRuntimeInstance,
} from './types';

export type SantaPhase =
  | 'sleigh_approach'
  | 'chimney_delivery'
  | 'fireplace_magic'
  | 'fly_away';

export type SantaCameraMode =
  | OilRigCameraMode
  | 'scene-1-sleigh'
  | 'scene-2-chimney'
  | 'scene-3-fireplace'
  | 'scene-4-village';

export interface SantaGiftDrop {
  active: boolean;
  progress: number; // 0..1 from sleigh hand to chimney top
  x: number;
  y: number;
  glow: number;
  color: string;
  ribbon: string;
}

export interface SantaDeliveryState {
  phase: SantaPhase;
  progress: number;
  phaseProgress: number;
  sleighX: number; // normalized 0..1 (can extend -0.3..1.35)
  sleighY: number; // normalized 0..1
  sleighScale: number;
  sleighPitch: number; // gentle tilt in radians
  sleighVisible: boolean;
  gallopPhase: number;
  armRaised: boolean;
  stardustIntensity: number;
  giftDrops: [SantaGiftDrop, SantaGiftDrop];
  neighborSparkle: { active: boolean; progress: number; glow: number };
  chimneySparkle: number; // 0..1 magic trail descending flue into hearth
  stockingFill: number; // 0..1 plumpness of the 4 stockings
  stockingSway: number; // 0..1 joyful bounce intensity
  giftPop: number; // 0..1 wrapped gifts appearing under Christmas tree
  roomGlowBoost: number; // extra golden magic glow inside cutaway room
  sleighBellLevel: number; // 0..1 synchronized sleigh bell volume
  fireplaceLevel: number; // 0..1 fireplace crackle level
}

export const SANTA_CAMERA_OPTIONS: ThemeCameraModeOption[] = [
  {
    value: 'full-cycle',
    label: 'Siklus Penuh (Loop Utuh)',
    shortLabel: 'Siklus Penuh',
  },
  {
    value: 'scene-1-overview',
    label: 'Adegan 1: Kereta Santa & Bulan',
    shortLabel: 'Adegan 1: Kereta & Bulan',
  },
  {
    value: 'scene-2-drilling',
    label: 'Adegan 2: Atap Bersalju & Cerobong',
    shortLabel: 'Adegan 2: Atap & Cerobong',
  },
  {
    value: 'scene-3-reservoir',
    label: 'Adegan 3: Ruang Perapian & Kaos Kaki',
    shortLabel: 'Adegan 3: Perapian & Kaos Kaki',
  },
  {
    value: 'scene-4-flare',
    label: 'Adegan 4: Desa Natal & Penutup',
    shortLabel: 'Adegan 4: Desa Natal',
  },
];

export const SANTA_GIFT_DROP_POINTS = [0.30, 0.39] as const;
export const SANTA_STOCKING_MAGIC_POINT = 0.58;

// Lightweight per-frame audio telemetry shared strictly inside this plugin
const santaAudioTelemetry = {
  sleighBellLevel: 0.45,
  fireplaceLevel: 0.45,
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function easeOutBack(t: number): number {
  const c = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function normalizeCameraMode(mode: SantaCameraMode | string | undefined): OilRigCameraMode {
  switch (mode) {
    case 'scene-1-overview':
    case 'scene-1-sleigh':
      return 'scene-1-overview';
    case 'scene-2-drilling':
    case 'scene-2-chimney':
      return 'scene-2-drilling';
    case 'scene-3-reservoir':
    case 'scene-3-fireplace':
      return 'scene-3-reservoir';
    case 'scene-4-flare':
    case 'scene-4-village':
      return 'scene-4-flare';
    default:
      return 'full-cycle';
  }
}

interface SantaLayout {
  width: number;
  height: number;
  isSquare: boolean;
  skyBottomY: number;
  villageTopY: number;
  villageBottomY: number;
  cutawayTopY: number;
  cutawayBottomY: number;
  moonX: number;
  moonY: number;
  moonRadius: number;
  roofPeakY: number;
  eavesY: number;
  chimneyX: number;
  chimneyTopY: number;
  roomLeft: number;
  roomRight: number;
  roomTop: number;
  roomBottom: number;
  hearthCenterX: number;
  hearthFloorY: number;
  mantelY: number;
  treeX: number;
  treeBaseY: number;
}

function getSantaLayout(width: number, height: number): SantaLayout {
  const isSquare = width === height;
  const skyBottomY = Math.round(height * 0.52);
  const villageTopY = skyBottomY;
  const villageBottomY = Math.round(height * 0.72);
  const cutawayTopY = villageBottomY;
  const cutawayBottomY = Math.round(height * 0.985);

  const roomMarginX = isSquare ? 0.14 : 0.13;
  const roomLeft = Math.round(width * roomMarginX);
  const roomRight = Math.round(width * (1 - roomMarginX));
  const roomTop = Math.round(height * 0.725);
  const roomBottom = Math.round(height * 0.965);
  const roomW = roomRight - roomLeft;

  const chimneyX = Math.round(roomLeft + roomW * 0.64);
  const roofPeakY = Math.round(height * 0.545);
  const eavesY = Math.round(height * 0.715);
  const chimneyTopY = Math.round(height * 0.545);

  const hearthCenterX = chimneyX;
  const hearthFloorY = roomBottom - Math.round(height * 0.018);
  const mantelY = Math.round(roomTop + (roomBottom - roomTop) * 0.36);

  const treeX = Math.round(roomLeft + roomW * 0.25);
  const treeBaseY = hearthFloorY;

  return {
    width,
    height,
    isSquare,
    skyBottomY,
    villageTopY,
    villageBottomY,
    cutawayTopY,
    cutawayBottomY,
    moonX: Math.round(width * 0.30),
    moonY: Math.round(height * (isSquare ? 0.185 : 0.165)),
    moonRadius: Math.round(Math.min(width, height) * (isSquare ? 0.088 : 0.095)),
    roofPeakY,
    eavesY,
    chimneyX,
    chimneyTopY,
    roomLeft,
    roomRight,
    roomTop,
    roomBottom,
    hearthCenterX,
    hearthFloorY,
    mantelY,
    treeX,
    treeBaseY,
  };
}

/**
 * Pure deterministic camera zoom/pan for all 5 Santa Delivery camera modes.
 * Clamped strictly inside the canvas bounds so zero blank margins ever appear.
 */
export function evaluateSantaCamera(
  modeInput: SantaCameraMode | string,
  progressRaw: number,
  width: number,
  height: number
): ThemeCameraTransform {
  const mode = normalizeCameraMode(modeInput);
  const p = ((progressRaw % 1) + 1) % 1;
  const breath = Math.sin(p * Math.PI * 2);

  let zoom = 1;
  let focusX = 0.5;
  let focusY = 0.5;

  switch (mode) {
    case 'full-cycle':
      return { zoom: 1, tx: 0, ty: 0 };
    case 'scene-1-overview':
      // Wide focus on night sky, full moon, mountains, and flying sleigh
      zoom = 1.24 + breath * 0.018;
      focusX = 0.48 + Math.sin(p * Math.PI * 2) * 0.014;
      focusY = 0.27 + Math.cos(p * Math.PI * 2) * 0.008;
      break;
    case 'scene-2-drilling':
      // Smooth zoom on snowy village roofs, Christmas lights, and chimney drop
      zoom = 1.44 + breath * 0.016;
      focusX = 0.54;
      focusY = 0.54 + Math.sin(p * Math.PI * 2) * 0.006;
      break;
    case 'scene-3-reservoir':
      // Cozy warm zoom into the cutaway living room (fireplace, stockings, tree & gifts)
      zoom = 1.52 + breath * 0.015;
      focusX = 0.50;
      focusY = 0.88;
      break;
    case 'scene-4-flare':
      // Serene wide shot of the entire illuminated Christmas village
      zoom = 1.04 + breath * 0.014;
      focusX = 0.50;
      focusY = 0.52 + Math.cos(p * Math.PI * 2) * 0.008;
      break;
  }

  const rawTx = width * 0.5 - focusX * width * zoom;
  const rawTy = height * 0.5 - focusY * height * zoom;
  const minTx = width * (1 - zoom);
  const minTy = height * (1 - zoom);

  return {
    zoom,
    tx: Math.max(minTx, Math.min(0, rawTx)),
    ty: Math.max(minTy, Math.min(0, rawTy)),
  };
}

/**
 * Pure deterministic 4-phase story state machine for Santa Delivery (0%..100%),
 * plus seamless continuous choreography for individual camera modes 1..4.
 */
export function evaluateSantaState(
  progressRaw: number,
  duration: ExportDuration = 15,
  cameraModeInput: SantaCameraMode | string = 'full-cycle'
): SantaDeliveryState {
  const mode = normalizeCameraMode(cameraModeInput);
  const p = ((progressRaw % 1) + 1) % 1;
  const gallopCycles = duration === 10 ? 18 : duration === 15 ? 24 : 44;
  const gallopPhase = p * Math.PI * 2 * gallopCycles;
  const gentleBob = Math.sin(p * Math.PI * 2 * (duration === 30 ? 6 : 3));

  const emptyGift1: SantaGiftDrop = {
    active: false,
    progress: 0,
    x: 0.56,
    y: 0.42,
    glow: 0,
    color: '#E3434E',
    ribbon: '#F8D46A',
  };
  const emptyGift2: SantaGiftDrop = {
    active: false,
    progress: 0,
    x: 0.56,
    y: 0.42,
    glow: 0,
    color: '#34A86E',
    ribbon: '#FF5E6A',
  };

  // Dedicated continuous Scene 1: Sleigh & Moon continuous flyby loop
  if (mode === 'scene-1-overview') {
    const sleighX = lerp(-0.26, 1.28, p);
    const arcY = 0.24 - Math.sin(p * Math.PI) * 0.07 + gentleBob * 0.012;
    const bellEnv = Math.sin(p * Math.PI);
    return {
      phase: 'sleigh_approach',
      progress: p,
      phaseProgress: p,
      sleighX,
      sleighY: arcY,
      sleighScale: 1.02,
      sleighPitch: -Math.cos(p * Math.PI) * 0.08 + gentleBob * 0.025,
      sleighVisible: true,
      gallopPhase,
      armRaised: false,
      stardustIntensity: 1.0,
      giftDrops: [emptyGift1, emptyGift2],
      neighborSparkle: { active: false, progress: 0, glow: 0 },
      chimneySparkle: 0,
      stockingFill: 0,
      stockingSway: 0,
      giftPop: 0,
      roomGlowBoost: 0,
      sleighBellLevel: 0.28 + bellEnv * 0.72,
      fireplaceLevel: 0.22,
    };
  }

  // Dedicated continuous Scene 2: Snowy roofs & continuous chimney gift drops
  if (mode === 'scene-2-drilling') {
    const hoverX = 0.54 + Math.sin(p * Math.PI * 2) * 0.055;
    const hoverY = 0.415 + Math.sin(p * Math.PI * 4) * 0.012;
    const d1 = ((p * 2) % 1 + 1) % 1;
    const d2 = (((p * 2 + 0.5) % 1) + 1) % 1;
    const dropActive1 = d1 < 0.78;
    const dropActive2 = d2 < 0.78;
    const nProg = ((p * 2 + 0.25) % 1 + 1) % 1;

    return {
      phase: 'chimney_delivery',
      progress: p,
      phaseProgress: p,
      sleighX: hoverX,
      sleighY: hoverY,
      sleighScale: 0.96,
      sleighPitch: Math.cos(p * Math.PI * 2) * 0.04,
      sleighVisible: true,
      gallopPhase,
      armRaised: d1 < 0.35 || d2 < 0.35,
      stardustIntensity: 0.92,
      giftDrops: [
        {
          ...emptyGift1,
          active: dropActive1,
          progress: clamp01(d1 / 0.78),
          glow: dropActive1 ? Math.sin(clamp01(d1 / 0.78) * Math.PI) : 0,
        },
        {
          ...emptyGift2,
          active: dropActive2,
          progress: clamp01(d2 / 0.78),
          glow: dropActive2 ? Math.sin(clamp01(d2 / 0.78) * Math.PI) : 0,
        },
      ],
      neighborSparkle: {
        active: nProg < 0.75,
        progress: clamp01(nProg / 0.75),
        glow: nProg < 0.75 ? Math.sin(clamp01(nProg / 0.75) * Math.PI) : 0,
      },
      chimneySparkle: 0.55 + 0.35 * Math.sin(p * Math.PI * 4),
      stockingFill: 0.5,
      stockingSway: 0.35,
      giftPop: 0.4,
      roomGlowBoost: 0.35,
      sleighBellLevel: 0.85,
      fireplaceLevel: 0.38,
    };
  }

  // Dedicated continuous Scene 3: Cozy cutaway fireplace, swaying/plump stockings & gifts
  if (mode === 'scene-3-reservoir') {
    const wave = 0.5 + 0.5 * Math.sin(p * Math.PI * 2 - Math.PI * 0.5);
    const sparkleWave = 0.5 + 0.5 * Math.sin(p * Math.PI * 4);
    const fill = 0.55 + 0.45 * easeInOutCubic(wave);
    const pop = 0.65 + 0.35 * easeInOutCubic(wave);
    return {
      phase: 'fireplace_magic',
      progress: p,
      phaseProgress: p,
      sleighX: 0.56,
      sleighY: 0.38,
      sleighScale: 0.9,
      sleighPitch: 0,
      sleighVisible: false,
      gallopPhase,
      armRaised: false,
      stardustIntensity: 0,
      giftDrops: [emptyGift1, emptyGift2],
      neighborSparkle: { active: false, progress: 0, glow: 0 },
      chimneySparkle: 0.4 + 0.6 * sparkleWave,
      stockingFill: fill,
      stockingSway: 0.45 + 0.55 * sparkleWave,
      giftPop: pop,
      roomGlowBoost: 0.5 + 0.5 * wave,
      sleighBellLevel: 0.16,
      fireplaceLevel: 0.96,
    };
  }

  // Dedicated continuous Scene 4: Serene Christmas village & distant moonlit sleigh
  if (mode === 'scene-4-flare') {
    const distantX = lerp(0.12, 1.18, p);
    const distantY = 0.17 - Math.sin(p * Math.PI) * 0.045;
    return {
      phase: 'fly_away',
      progress: p,
      phaseProgress: p,
      sleighX: distantX,
      sleighY: distantY,
      sleighScale: 0.62,
      sleighPitch: -0.06,
      sleighVisible: true,
      gallopPhase,
      armRaised: false,
      stardustIntensity: 0.65,
      giftDrops: [emptyGift1, emptyGift2],
      neighborSparkle: { active: false, progress: 0, glow: 0 },
      chimneySparkle: 0.15 + 0.15 * Math.sin(p * Math.PI * 2),
      stockingFill: 1.0,
      stockingSway: 0.18,
      giftPop: 1.0,
      roomGlowBoost: 0.55,
      sleighBellLevel: 0.25 + 0.25 * Math.sin(p * Math.PI),
      fireplaceLevel: 0.65,
    };
  }

  // =========================================================================
  // FULL-CYCLE 4-PHASE STATE MACHINE (0%..100% SEAMLESS LOOP)
  // =========================================================================
  let phase: SantaPhase = 'sleigh_approach';
  let phaseProgress = 0;
  let sleighX = -0.25;
  let sleighY = 0.25;
  let sleighScale = 1.0;
  let sleighPitch = 0;
  let armRaised = false;
  let stardustIntensity = 0.85;
  let sleighBellLevel = 0.3;

  if (p < 0.25) {
    // Phase 1: Sleigh approaches from upper-left right across the full moon (0% - 25%)
    phase = 'sleigh_approach';
    phaseProgress = p / 0.25;
    const t = easeInOutCubic(phaseProgress);
    sleighX = lerp(-0.24, 0.44, t);
    sleighY = lerp(0.24, 0.36, t) - Math.sin(phaseProgress * Math.PI) * 0.095 + gentleBob * 0.01;
    sleighScale = lerp(0.88, 1.0, t);
    sleighPitch = lerp(-0.12, 0.08, t);
    stardustIntensity = 0.8 + 0.2 * Math.sin(phaseProgress * Math.PI);
    sleighBellLevel = lerp(0.22, 0.92, t);
  } else if (p < 0.52) {
    // Phase 2: Slows & dips gently above main chimney, drops 2 gifts + neighbor sparkle (25% - 52%)
    phase = 'chimney_delivery';
    phaseProgress = (p - 0.25) / 0.27;
    const t = easeInOutCubic(phaseProgress);
    sleighX = lerp(0.44, 0.61, t);
    sleighY = lerp(0.36, 0.405, Math.sin(phaseProgress * Math.PI)) + gentleBob * 0.008;
    sleighScale = 1.0;
    sleighPitch = Math.sin(phaseProgress * Math.PI * 2) * 0.04;
    armRaised = (p >= 0.28 && p <= 0.35) || (p >= 0.37 && p <= 0.45);
    stardustIntensity = 0.95;
    sleighBellLevel = lerp(0.92, 0.78, phaseProgress);
  } else if (p < 0.78) {
    // Phase 3: Magic descends into cutaway fireplace; stockings fill & gifts appear (52% - 78%)
    phase = 'fireplace_magic';
    phaseProgress = (p - 0.52) / 0.26;
    const t = easeInOutCubic(phaseProgress);
    sleighX = lerp(0.61, 0.88, t);
    sleighY = lerp(0.37, 0.24, t) + gentleBob * 0.009;
    sleighScale = lerp(1.0, 0.9, t);
    sleighPitch = -0.10;
    stardustIntensity = 0.9;
    sleighBellLevel = lerp(0.78, 0.48, t);
  } else {
    // Phase 4: Flies away into upper-right night sky; interior dissolves gently back for 0% loop (78% - 100%)
    phase = 'fly_away';
    phaseProgress = (p - 0.78) / 0.22;
    const t = easeInOutCubic(phaseProgress);
    sleighX = lerp(0.88, 1.32, t);
    sleighY = lerp(0.24, 0.09, t) + gentleBob * 0.006;
    sleighScale = lerp(0.9, 0.68, t);
    sleighPitch = -0.15;
    stardustIntensity = lerp(0.85, 0.2, t);
    sleighBellLevel = lerp(0.48, 0.16, t);
  }

  // Gift drop 1 (29%..43%) and Gift drop 2 (38%..52%)
  const g1Active = p >= 0.29 && p <= 0.43;
  const g1Prog = g1Active ? clamp01((p - 0.29) / 0.14) : 0;
  const g2Active = p >= 0.38 && p <= 0.52;
  const g2Prog = g2Active ? clamp01((p - 0.38) / 0.14) : 0;

  // Neighbor cottage sparkle (33%..51%)
  const nbActive = p >= 0.33 && p <= 0.51;
  const nbProg = nbActive ? clamp01((p - 0.33) / 0.18) : 0;

  // Chimney magic trail descending into fireplace (50%..65%)
  let chimneySparkle = 0;
  if (p >= 0.50 && p <= 0.65) {
    chimneySparkle = Math.sin(((p - 0.50) / 0.15) * Math.PI);
  }

  // Stockings plump up & sway joyfully (55%..88%), then smoothly dissolve (88%..99%) for seamless loop!
  let stockingFill = 0;
  let stockingSway = 0;
  let giftPop = 0;
  let roomGlowBoost = 0;

  if (p >= 0.55 && p < 0.65) {
    const f = (p - 0.55) / 0.10;
    stockingFill = easeOutCubic(f);
    stockingSway = Math.sin(f * Math.PI);
    roomGlowBoost = easeOutCubic(f);
  } else if (p >= 0.65 && p < 0.88) {
    stockingFill = 1;
    stockingSway = p < 0.76 ? (1 - (p - 0.65) / 0.11) * 0.75 : 0.08;
    roomGlowBoost = 1;
  } else if (p >= 0.88 && p < 0.99) {
    const fade = 1 - easeInOutCubic((p - 0.88) / 0.11);
    stockingFill = fade;
    stockingSway = 0;
    roomGlowBoost = fade;
  }

  if (p >= 0.59 && p < 0.69) {
    giftPop = easeOutBack((p - 0.59) / 0.10);
  } else if (p >= 0.69 && p < 0.88) {
    giftPop = 1;
  } else if (p >= 0.88 && p < 0.99) {
    giftPop = 1 - easeInOutCubic((p - 0.88) / 0.11);
  }

  const fireplaceLevel = phase === 'fireplace_magic' ? 0.82 : 0.46;

  return {
    phase,
    progress: p,
    phaseProgress,
    sleighX,
    sleighY,
    sleighScale,
    sleighPitch,
    sleighVisible: sleighX > -0.35 && sleighX < 1.36,
    gallopPhase,
    armRaised,
    stardustIntensity,
    giftDrops: [
      {
        ...emptyGift1,
        active: g1Active,
        progress: g1Prog,
        glow: g1Active ? Math.sin(g1Prog * Math.PI) : 0,
      },
      {
        ...emptyGift2,
        active: g2Active,
        progress: g2Prog,
        glow: g2Active ? Math.sin(g2Prog * Math.PI) : 0,
      },
    ],
    neighborSparkle: {
      active: nbActive,
      progress: nbProg,
      glow: nbActive ? Math.sin(nbProg * Math.PI) : 0,
    },
    chimneySparkle,
    stockingFill: clamp01(stockingFill),
    stockingSway: clamp01(stockingSway),
    giftPop: Math.max(0, Math.min(1.12, giftPop)),
    roomGlowBoost: clamp01(roomGlowBoost),
    sleighBellLevel,
    fireplaceLevel,
  };
}

/**
 * Detects frame-accurate magical chime & gift-drop SFX triggers once per threshold crossing.
 */
export function detectSantaAudioEvents(
  prevProgress: number,
  nextProgress: number,
  cameraModeInput: SantaCameraMode | string = 'full-cycle'
): ThemeAudioEvent[] {
  if (prevProgress < 0) return [];
  const mode = normalizeCameraMode(cameraModeInput);
  const events: ThemeAudioEvent[] = [];

  const crossed = (threshold: number): boolean => {
    if (nextProgress >= prevProgress) {
      return prevProgress < threshold && nextProgress >= threshold;
    }
    return prevProgress < threshold || nextProgress >= threshold;
  };

  if (mode === 'full-cycle') {
    for (const dropAt of SANTA_GIFT_DROP_POINTS) {
      if (crossed(dropAt)) {
        events.push({ kind: 'gift_drop', intensity: 0.9 });
      }
    }
    if (crossed(SANTA_STOCKING_MAGIC_POINT)) {
      events.push({ kind: 'stocking_magic', intensity: 1.0 });
    }
  } else if (mode === 'scene-2-drilling') {
    if (crossed(0.05) || crossed(0.55)) {
      events.push({ kind: 'gift_drop', intensity: 0.85 });
    }
  } else if (mode === 'scene-3-reservoir') {
    if (crossed(0.35)) {
      events.push({ kind: 'stocking_magic', intensity: 0.8 });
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
 * Draws a cozy snowy village cottage with warm glowing window & brick chimney onto a pixel grid.
 */
function drawSnowyVillageHouse(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  widthPx: number,
  heightPx: number,
  wallColor: string,
  wallShade: string,
  accentColor: string
): void {
  const half = Math.floor(widthPx / 2);
  const wallTop = oy - heightPx;

  // Brick chimney
  const chX = ox + Math.floor(half * 0.42);
  const chY = wallTop - 12;
  px(ctx, chX - 1, chY - 1, 7, 13, '#171C2B');
  px(ctx, chX, chY, 5, 11, '#8D4942');
  px(ctx, chX + 3, chY, 2, 11, '#612E2C');
  px(ctx, chX - 1, chY - 1, 7, 2, '#EEF6FF');

  // Timber walls with sel-out outline
  px(ctx, ox - half - 1, wallTop - 1, widthPx + 2, heightPx + 2, '#151B2A');
  px(ctx, ox - half, wallTop, widthPx, heightPx, wallColor);
  px(ctx, ox - half, wallTop, 3, heightPx, wallShade);
  px(ctx, ox + half - 3, wallTop, 3, heightPx, wallShade);
  // Horizontal timber clapboard shadow lines
  for (let y = wallTop + 3; y < oy; y += 4) {
    px(ctx, ox - half, y, widthPx, 1, wallShade);
  }

  // Gabled steep snow-covered roof
  const roofH = Math.floor(widthPx * 0.46) + 2;
  for (let row = 0; row <= roofH; row++) {
    const span = Math.round(((row + 2) / (roofH + 1)) * (half + 4));
    const ry = wallTop - roofH + row;
    px(ctx, ox - span - 1, ry, span * 2 + 2, 1, '#1A2438');
    px(ctx, ox - span, ry, span * 2, 1, row < roofH - 2 ? '#DDECF9' : '#B7CFE6');
    if (row < roofH - 4) {
      px(ctx, ox - span + 1, ry, Math.max(2, span - 2), 1, '#F5FAFF');
    }
  }
  // Eaves snow fringe & tiny icicles
  px(ctx, ox - half - 3, wallTop, widthPx + 6, 2, '#EEF6FF');
  px(ctx, ox - half - 2, wallTop + 2, 1, 2, '#CBE6FA');
  px(ctx, ox + half + 1, wallTop + 2, 1, 2, '#CBE6FA');

  // Warm wooden door
  px(ctx, ox - 3, oy - 9, 6, 9, '#492C23');
  px(ctx, ox - 2, oy - 8, 4, 8, '#6B4232');
  px(ctx, ox + 1, oy - 4, 1, 1, '#F8D46A');

  // Glowing paned windows
  const winOffsets = widthPx >= 24 ? [-half + 4, half - 9] : [-half + 3];
  for (const wx of winOffsets) {
    const wy = wallTop + 5;
    px(ctx, ox + wx - 1, wy - 1, 7, 7, '#2A1D1B');
    px(ctx, ox + wx, wy, 5, 5, accentColor);
    px(ctx, ox + wx, wy, 2, 2, '#FFF6D4');
    // Window muntin cross
    px(ctx, ox + wx + 2, wy, 1, 5, '#4A2F24');
    px(ctx, ox + wx, wy + 2, 5, 1, '#4A2F24');
    // Snow sill
    px(ctx, ox + wx - 1, wy + 5, 7, 1, '#E6F2FC');
  }
}

/**
 * Draws a crisp Hi-Bit decorated Christmas pine tree onto a pixel buffer.
 */
function drawChristmasPineSprite(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  heightPx: number,
  snowCapped: boolean,
  time: number,
  withStar: boolean
): void {
  // Trunk
  px(ctx, cx - 2, baseY - 4, 4, 5, '#3D251C');
  px(ctx, cx - 1, baseY - 4, 2, 4, '#5B392B');

  const tiers = 4;
  for (let t = 0; t < tiers; t++) {
    const tierFrac = t / tiers;
    const tierTop = baseY - heightPx + Math.round(tierFrac * (heightPx - 6));
    const tierH = Math.max(5, Math.round(heightPx * 0.34));
    const maxW = Math.round(3 + (t + 1) * (heightPx * 0.12));

    for (let r = 0; r < tierH; r++) {
      const w = Math.max(1, Math.round(((r + 1) / tierH) * maxW));
      const ry = tierTop + r;
      if (ry >= baseY - 3) continue;
      px(ctx, cx - w - 1, ry, w * 2 + 2, 1, '#0F1C1A');
      px(ctx, cx - w, ry, w * 2, 1, '#1E4A36');
      px(ctx, cx - w + 1, ry, Math.max(1, w), 1, '#2D6B4B');
      if (snowCapped && r <= 1 && w >= 2) {
        px(ctx, cx - w + 1, ry, Math.max(2, Math.floor(w * 1.1)), 1, '#E5F2FC');
      }
    }
  }

  // Twinkling festive ornaments / lights
  const lights = [
    { dx: -1, dy: -Math.round(heightPx * 0.72), color: '#FFE066' },
    { dx: 2, dy: -Math.round(heightPx * 0.56), color: '#FF5D6C' },
    { dx: -3, dy: -Math.round(heightPx * 0.44), color: '#63D2FF' },
    { dx: 3, dy: -Math.round(heightPx * 0.32), color: '#FFE066' },
    { dx: -4, dy: -Math.round(heightPx * 0.24), color: '#FF5D6C' },
    { dx: 0, dy: -Math.round(heightPx * 0.36), color: '#78F0A5' },
  ];
  for (let i = 0; i < lights.length; i++) {
    const blink = 0.55 + 0.45 * Math.sin(time * 4.2 + i * 1.4);
    if (blink > 0.35) {
      px(ctx, cx + lights[i].dx, baseY + lights[i].dy, 1, 1, lights[i].color);
    }
  }

  if (withStar) {
    const sy = baseY - heightPx - 2;
    px(ctx, cx, sy - 1, 1, 3, '#FFF4B8');
    px(ctx, cx - 1, sy, 3, 1, '#F8C94D');
    px(ctx, cx, sy, 1, 1, '#FFFFFF');
  }
}

/**
 * Draws Santa's red-and-gold pixel sleigh + 3 galloping pixel reindeer (with glowing red-nosed lead reindeer!)
 * onto a crisp Hi-Bit offscreen sprite buffer (144x44 logical pixels).
 */
function drawSantaSleighAndReindeer(
  ctx: CanvasRenderingContext2D,
  gallopPhase: number,
  armRaised: boolean
): { handPxX: number; handPxY: number; rudolphNoseX: number; rudolphNoseY: number } {
  ctx.clearRect(0, 0, 144, 44);

  // --- 1. SANTA'S RED & GOLD SLEIGH (left side: x = 10..48, y = 14..34) ---
  // Golden curved sleigh runners
  px(ctx, 11, 33, 35, 2, '#E8B84B');
  px(ctx, 45, 31, 3, 2, '#FFE28A');
  px(ctx, 47, 29, 2, 2, '#FFF2BE');
  px(ctx, 17, 30, 2, 3, '#B88324');
  px(ctx, 35, 30, 2, 3, '#B88324');

  // Overflowing toy sack behind Santa
  px(ctx, 11, 15, 13, 12, '#3D221E');
  px(ctx, 12, 16, 11, 10, '#8A5236');
  px(ctx, 13, 17, 6, 6, '#A86A48');
  // Wrapped mini gift peeking out of sack
  px(ctx, 14, 13, 4, 4, '#34A86E');
  px(ctx, 15, 13, 1, 4, '#F8D46A');
  px(ctx, 19, 14, 4, 3, '#4B97E8');
  px(ctx, 20, 14, 1, 3, '#FFF2BE');

  // Santa Claus sitting inside sleigh (x = 24..36, y = 11..26)
  // Red velvet coat + white fur trim
  px(ctx, 24, 18, 11, 9, '#241118');
  px(ctx, 25, 19, 9, 7, '#D82E3A');
  px(ctx, 26, 19, 4, 6, '#F04A54');
  px(ctx, 25, 23, 9, 1, '#1C161D'); // black belt
  px(ctx, 29, 23, 2, 1, '#F8D46A'); // gold buckle
  px(ctx, 25, 25, 9, 1, '#F4F7FA'); // white fur hem

  // Santa head, rosy cheek & fluffy white beard
  px(ctx, 27, 13, 6, 6, '#241418');
  px(ctx, 28, 14, 4, 4, '#F8CCA9');
  px(ctx, 31, 15, 1, 1, '#1E1A22'); // eye
  px(ctx, 28, 17, 5, 3, '#FFFFFF'); // beard
  px(ctx, 29, 19, 4, 2, '#E4EDF5');
  // Iconic Santa hat with bobbing white pom-pom
  px(ctx, 26, 13, 7, 1, '#FFFFFF');
  px(ctx, 27, 11, 5, 2, '#D82E3A');
  px(ctx, 25, 12, 3, 2, '#B21E2A');
  px(ctx, 24, 13, 2, 2, '#FFFFFF');

  // Santa arm (holds reins OR raises happily to drop glowing gift!)
  let handPxX = 36;
  let handPxY = 20;
  if (armRaised) {
    px(ctx, 32, 14, 3, 6, '#D82E3A');
    px(ctx, 33, 12, 2, 2, '#FFFFFF'); // cuff
    px(ctx, 34, 11, 2, 2, '#341D1D'); // mitten
    handPxX = 35;
    handPxY = 12;
  } else {
    px(ctx, 32, 20, 5, 2, '#D82E3A');
    px(ctx, 36, 20, 2, 2, '#FFFFFF');
    handPxX = 37;
    handPxY = 21;
  }

  // Sleigh crimson body with golden scroll trim
  px(ctx, 9, 22, 34, 9, '#241019');
  px(ctx, 10, 23, 32, 7, '#C42533');
  px(ctx, 11, 24, 28, 3, '#E33B47');
  px(ctx, 10, 23, 32, 1, '#F8D46A'); // golden top rim
  px(ctx, 10, 29, 32, 1, '#D89F34'); // golden bottom trim
  px(ctx, 40, 21, 4, 6, '#C42533'); // curved front prow
  px(ctx, 41, 20, 3, 2, '#F8D46A');
  // Decorative gold star on sleigh flank
  px(ctx, 25, 26, 3, 2, '#FFE28A');

  // --- 2. GOLDEN REINS curving gracefully to the 3 reindeer ---
  ctx.fillStyle = 'rgba(248, 212, 106, 0.85)';
  for (let x = 38; x <= 118; x += 2) {
    const frac = (x - 38) / 80;
    const sag = Math.sin(frac * Math.PI) * 3.5;
    const ry = Math.round(21 + sag - frac * 2.5);
    ctx.fillRect(x, ry, 2, 1);
  }

  // --- 3. THREE GALLOPING PIXEL REINDEER (back -> middle -> lead Rudolph) ---
  const reindeerX = [60, 88, 116];
  let rudolphNoseX = 128;
  let rudolphNoseY = 15;

  for (let i = 0; i < 3; i++) {
    const rx = reindeerX[i];
    const phase = gallopPhase + i * 1.25;
    const bobY = Math.round(Math.sin(phase) * 1.8);
    const ry = 20 + bobY - i; // graceful slight upward climb toward lead reindeer
    const stride = Math.sin(phase);
    const frontLegDx = Math.round(stride * 2.5);
    const backLegDx = Math.round(-stride * 2.5);

    const coat = i === 2 ? '#9E623A' : i === 1 ? '#8C5432' : '#7C492C';
    const coatHi = i === 2 ? '#BE7E52' : '#A86B43';
    const coatShade = '#56301D';

    // Animated galloping legs
    px(ctx, rx + 1 + backLegDx, ry + 7, 2, 5, coatShade);
    px(ctx, rx + 3 - backLegDx, ry + 7, 2, 4, coat);
    px(ctx, rx + 10 + frontLegDx, ry + 7, 2, 5, coat);
    px(ctx, rx + 8 - frontLegDx, ry + 7, 2, 4, coatShade);

    // Body + fluffy cream tail & belly
    px(ctx, rx - 1, ry + 1, 14, 7, '#1B1317');
    px(ctx, rx, ry + 2, 12, 5, coat);
    px(ctx, rx + 1, ry + 2, 9, 2, coatHi);
    px(ctx, rx + 2, ry + 6, 7, 1, '#D8B796');
    px(ctx, rx - 1, ry + 2, 2, 2, '#F3EAE0'); // tail

    // Festive red-and-gold jingle harness collar
    px(ctx, rx + 9, ry + 2, 2, 5, '#D82E3A');
    px(ctx, rx + 10, ry + 5, 1, 1, '#FFE28A');

    // Neck & head
    px(ctx, rx + 9, ry - 3, 5, 6, '#1B1317');
    px(ctx, rx + 10, ry - 2, 3, 5, coat);
    px(ctx, rx + 11, ry - 4, 6, 4, coat);
    px(ctx, rx + 12, ry - 4, 3, 2, coatHi);
    px(ctx, rx + 14, ry - 3, 1, 1, '#1A1317'); // eye

    // Branching pixel antlers
    px(ctx, rx + 11, ry - 7, 1, 3, '#D8C29D');
    px(ctx, rx + 10, ry - 8, 2, 1, '#EFE0C4');
    px(ctx, rx + 13, ry - 8, 1, 4, '#C5AD86');
    px(ctx, rx + 14, ry - 9, 2, 1, '#EFE0C4');

    // Lead reindeer (index 2) gets Rudolph's glowing crimson nose!
    if (i === 2) {
      px(ctx, rx + 16, ry - 3, 2, 2, '#FF3B47');
      px(ctx, rx + 16, ry - 3, 1, 1, '#FF9EA6');
      rudolphNoseX = rx + 17;
      rudolphNoseY = ry - 2;
    } else {
      px(ctx, rx + 16, ry - 3, 1, 1, '#26181A');
    }
  }

  return { handPxX, handPxY, rudolphNoseX, rudolphNoseY };
}

/**
 * Draws a single crisp Hi-Bit Christmas stocking (slim when fill=0, plump & stuffed when fill=1).
 */
function drawStocking(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  mainColor: string,
  shadeColor: string,
  cuffColor: string,
  fill: number,
  swayRad: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(swayRad);

  const s = Math.max(2, Math.round(scale * 0.9));
  const plump = Math.round(fill * 2.2);

  // Candy cane / mini toy peeking out when filled!
  if (fill > 0.25) {
    ctx.globalAlpha = Math.min(1, (fill - 0.25) / 0.5);
    px(ctx, -1 * s, -4 * s, 2 * s, 4 * s, '#F5F7FA');
    px(ctx, -1 * s, -3 * s, 2 * s, 1 * s, '#E33B47');
    px(ctx, 1 * s, -4 * s, 1 * s, 1 * s, '#E33B47');
    px(ctx, 1 * s, -3 * s, 2 * s, 3 * s, '#F8D46A');
    ctx.globalAlpha = 1;
  }

  // White fluffy cuff
  px(ctx, (-3 - plump * 0.2) * s, 0, (6 + plump * 0.4) * s, 2.2 * s, '#1B1622');
  px(ctx, (-2.5 - plump * 0.2) * s, 0.3 * s, (5 + plump * 0.4) * s, 1.6 * s, cuffColor);

  // Stocking leg + plump belly expansion
  const bodyW = 4.6 + plump * 1.1;
  const bodyX = -bodyW * 0.5;
  px(ctx, (bodyX - 0.5) * s, 2 * s, (bodyW + 1) * s, 6.8 * s, '#1B1622');
  px(ctx, bodyX * s, 2.2 * s, bodyW * s, 6.2 * s, mainColor);
  px(ctx, (bodyX + bodyW * 0.55) * s, 2.2 * s, (bodyW * 0.45) * s, 6.2 * s, shadeColor);

  // Toe pointing right
  const toeW = 4.5 + plump * 0.8;
  px(ctx, (bodyX - 0.5) * s, 7.2 * s, (bodyW + toeW * 0.7) * s, 3.6 * s, '#1B1622');
  px(ctx, bodyX * s, 7.4 * s, (bodyW + toeW * 0.58) * s, 2.8 * s, mainColor);
  px(ctx, (bodyX + bodyW + toeW * 0.15) * s, 7.6 * s, 1.6 * s, 2.4 * s, cuffColor); // heel/toe accent

  ctx.restore();
}

/**
 * Draws a crisp wrapped Christmas gift box with ribbon & bow.
 */
function drawGiftBox(
  ctx: CanvasRenderingContext2D,
  cx: number,
  bottomY: number,
  wPx: number,
  hPx: number,
  scale: number,
  boxColor: string,
  shadeColor: string,
  ribbonColor: string,
  popScale: number
): void {
  if (popScale <= 0.02) return;
  ctx.save();
  ctx.translate(cx, bottomY);
  ctx.scale(popScale, popScale);
  const w = wPx * scale;
  const h = hPx * scale;
  const x = -w / 2;
  const y = -h;

  // Outline & box body
  px(ctx, x - scale * 0.5, y - scale * 0.5, w + scale, h + scale, '#1A131C');
  px(ctx, x, y, w, h, boxColor);
  px(ctx, x + w * 0.68, y, w * 0.32, h, shadeColor);
  // Lid overhang
  px(ctx, x - scale * 0.4, y, w + scale * 0.8, scale * 1.8, boxColor);
  // Crossed ribbons
  px(ctx, -scale * 0.8, y, scale * 1.6, h, ribbonColor);
  px(ctx, x, y + h * 0.45, w, scale * 1.3, ribbonColor);
  // Bow on top
  px(ctx, -scale * 2.2, y - scale * 1.6, scale * 1.8, scale * 1.4, ribbonColor);
  px(ctx, scale * 0.4, y - scale * 1.6, scale * 1.8, scale * 1.4, ribbonColor);
  px(ctx, -scale * 0.6, y - scale * 1.2, scale * 1.2, scale * 1.2, '#FFF7D6');

  ctx.restore();
}

interface SantaRuntime extends ThemeRuntimeInstance {
  sleighCanvas: HTMLCanvasElement;
  sleighCtx: CanvasRenderingContext2D;
  bgFlakes: Array<{ x: number; y: number; speedY: number; sway: number; size: number; phase: number }>;
  lastProgress: number;
}

function createSantaRuntime(): SantaRuntime {
  const sleighCanvas = document.createElement('canvas');
  sleighCanvas.width = 144;
  sleighCanvas.height = 44;
  const sleighCtx = sleighCanvas.getContext('2d')!;
  sleighCtx.imageSmoothingEnabled = false;

  const rng = createSeededRng(12252026);
  const bgFlakes: SantaRuntime['bgFlakes'] = [];
  for (let i = 0; i < 42; i++) {
    bgFlakes.push({
      x: rng(),
      y: rng(),
      speedY: 0.04 + rng() * 0.05,
      sway: 0.008 + rng() * 0.014,
      size: rng() > 0.72 ? 3 : 2,
      phase: rng() * Math.PI * 2,
    });
  }

  return {
    sleighCanvas,
    sleighCtx,
    bgFlakes,
    lastProgress: -1,
    resetClock() {
      this.lastProgress = -1;
      santaAudioTelemetry.sleighBellLevel = 0.45;
      santaAudioTelemetry.fireplaceLevel = 0.45;
    },
  };
}

export const santaDeliveryTheme: ThemePlugin = {
  id: 'santa-delivery' as ThemeId,
  label: 'Santa Delivery — Malam Natal',
  subtitle: 'Kereta rusa & bulan purnama · Cutaway perapian hangat',
  category: 'Ambient',
  keywords: [
    'santa',
    'natal',
    'christmas',
    'rusa',
    'reindeer',
    'sleigh',
    'hadiah',
    'kado',
    'perapian',
    'kaos kaki',
    'salju',
    'malam',
    'desa',
  ],
  defaultWeather: 'snow',
  defaultPalette: {
    skyTop: '#081224',
    groundBottom: '#162842',
    accentColor: '#F8C962',
  },
  defaultCharacterCount: 3,
  minCharacters: 1,
  maxCharacters: 3,
  fixedStoryCharacterLabel: 'Santa + 3 Rusa',
  defaultFrostedText: '',
  isStoryLoop: true,
  cameraModes: SANTA_CAMERA_OPTIONS,
  defaultCameraMode: 'full-cycle',
  bgmPrompt:
    'Cozy Christmas music box ambient loop, delicate sparkling celesta bells, warm nostalgic chamber strings pad, gentle hearth fireplace warmth, peaceful snowy Christmas Eve village atmosphere, slow 72 BPM, seamless loop, no vocals',
  audio: {
    harmony: {
      // Nostalgic warm Christmas Eve Fmaj9 -> Dm9 -> Bbmaj7 -> C9sus4
      chords: [
        [53, 60, 64, 67, 72],
        [50, 57, 60, 64, 69],
        [46, 53, 57, 62, 65],
        [48, 55, 60, 62, 67],
      ],
      melodyScale: [72, 74, 76, 77, 79, 81, 84, 86],
      stepMs: 820,
      filterCutoff: 1550,
      padType: 'sine',
      pluckType: 'sine',
      padGain: 0.135,
      pluckGain: 0.095,
      pluckDuration: 1.45,
      harmonicGain: 0.28,
      shouldPluck: (beatInBar) => beatInBar === 0 || beatInBar === 1 || beatInBar === 2 || Math.random() > 0.35,
      selectMelodyIndex: (beatInBar, chordIdx, step, scaleLen) =>
        (step * 2 + chordIdx * 3 + beatInBar) % scaleLen,
    },
    ambientBed: {
      // Soft snowy midnight winter wind
      filterType: 'bandpass',
      frequency: 460,
      q: 1.1,
      lfoFrequency: 0.15,
      lfoGain: 115,
      gain: 0.19,
    },
    tickAmbientSfx: (sfx) => {
      // 1. Rhythmic Sleigh Bells — swells warmly in Phase 1-2, fades softly in Phase 4
      const bellLvl = santaAudioTelemetry.sleighBellLevel;
      if (bellLvl > 0.12 && Math.random() < 0.72) {
        const jinglePeak = 0.065 * bellLvl;
        sfx.playFilteredBurst(
          sfx.now,
          0.075,
          'bandpass',
          5200 + Math.random() * 1400,
          4.2,
          jinglePeak
        );
        sfx.playFilteredBurst(
          sfx.now + 0.085,
          0.06,
          'bandpass',
          6100 + Math.random() * 1100,
          4.8,
          jinglePeak * 0.72
        );
        // Tiny metallic sleigh bell ping overtone
        const osc = sfx.ctx.createOscillator();
        const g = sfx.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(3136 + Math.random() * 520, sfx.now);
        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(0.015 * bellLvl, sfx.now + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.12);
        osc.connect(g);
        g.connect(sfx.sfxBus);
        osc.start(sfx.now);
        osc.stop(sfx.now + 0.13);
      }

      // 2. Cozy Fireplace Crackle inside the cutaway living room
      const fireLvl = santaAudioTelemetry.fireplaceLevel;
      if (fireLvl > 0.15 && Math.random() < 0.52) {
        sfx.playFilteredBurst(
          sfx.now + Math.random() * 0.15,
          0.025 + Math.random() * 0.02,
          'highpass',
          2100 + Math.random() * 1200,
          1.4,
          0.085 * fireLvl
        );
      }
    },
    handleAudioEvent: (event, sfx) => {
      if (event.kind === 'gift_drop') {
        // Sparkling falling fairy-dust chime right as Santa drops gift into chimney
        const notes = [1567.98, 1318.51, 1046.5, 1396.91];
        for (let i = 0; i < notes.length; i++) {
          const t = sfx.now + i * 0.07;
          const osc = sfx.ctx.createOscillator();
          const g = sfx.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(notes[i], t);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.055 * event.intensity, t + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
          osc.connect(g);
          g.connect(sfx.sfxBus);
          osc.start(t);
          osc.stop(t + 0.45);
        }
        return;
      }

      if (event.kind === 'stocking_magic') {
        // Warm ascending Christmas celesta magic chord when stockings plump & gifts appear
        const arpeggio = [698.46, 880.0, 1046.5, 1318.51, 1567.98];
        for (let i = 0; i < arpeggio.length; i++) {
          const t = sfx.now + i * 0.065;
          const osc = sfx.ctx.createOscillator();
          const harm = sfx.ctx.createOscillator();
          const g = sfx.ctx.createGain();
          const hg = sfx.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(arpeggio[i], t);
          harm.type = 'sine';
          harm.frequency.setValueAtTime(arpeggio[i] * 2, t);
          hg.gain.value = 0.25;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.062 * event.intensity, t + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
          osc.connect(g);
          harm.connect(hg);
          hg.connect(g);
          g.connect(sfx.sfxBus);
          osc.start(t);
          harm.start(t);
          osc.stop(t + 0.9);
          harm.stop(t + 0.9);
        }
      }
    },
  },
  createRuntimeState: createSantaRuntime,
  getCameraTransform(config, simTime, width, height) {
    const progress = ((simTime / config.exportDuration) % 1 + 1) % 1;
    return evaluateSantaCamera(config.oilRigCameraMode, progress, width, height);
  },
  renderBackdrop(ctx, config, bounds, helpers) {
    const { width, height } = bounds;
    const layout = getSantaLayout(width, height);
    const scale = config.pixelScale;
    const accent = config.palette.accentColor;

    // 1. UPPER SKY (0% - 52%): Smooth HD-2D deep starry midnight sky
    const skyGrad = ctx.createLinearGradient(0, 0, 0, layout.skyBottomY + 40);
    skyGrad.addColorStop(0, config.palette.skyTop);
    skyGrad.addColorStop(0.55, helpers.mixHex(config.palette.skyTop, '#13284A', 0.65));
    skyGrad.addColorStop(1, helpers.mixHex(config.palette.groundBottom, '#22456D', 0.45));
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, layout.skyBottomY + 40);

    // Subtle soft aurora-like winter horizon glow behind village
    const horizonMist = ctx.createLinearGradient(0, layout.skyBottomY - 120, 0, layout.skyBottomY + 40);
    horizonMist.addColorStop(0, 'rgba(130, 190, 240, 0)');
    horizonMist.addColorStop(0.7, helpers.hexAlpha('#6CA8D9', 0.14));
    horizonMist.addColorStop(1, 'rgba(130, 190, 240, 0)');
    ctx.fillStyle = horizonMist;
    ctx.fillRect(0, layout.skyBottomY - 120, width, 160);

    // Glowing Full Moon with multi-ring soft halo & delicate lunar craters
    const { moonX, moonY, moonRadius } = layout;
    const outerHalo = ctx.createRadialGradient(
      moonX,
      moonY,
      moonRadius * 0.6,
      moonX,
      moonY,
      moonRadius * 3.4
    );
    outerHalo.addColorStop(0, 'rgba(255, 245, 212, 0.34)');
    outerHalo.addColorStop(0.38, 'rgba(196, 224, 255, 0.12)');
    outerHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = outerHalo;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonRadius * 3.4, 0, Math.PI * 2);
    ctx.fill();

    const moonDisc = ctx.createRadialGradient(
      moonX - moonRadius * 0.25,
      moonY - moonRadius * 0.25,
      moonRadius * 0.1,
      moonX,
      moonY,
      moonRadius
    );
    moonDisc.addColorStop(0, '#FFFDF2');
    moonDisc.addColorStop(0.72, '#FAF0CE');
    moonDisc.addColorStop(1, '#E0D2AC');
    ctx.fillStyle = moonDisc;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonRadius, 0, Math.PI * 2);
    ctx.fill();

    // Subtle soft moon craters (separate paths so no connecting lines ever draw)
    ctx.fillStyle = 'rgba(182, 165, 134, 0.18)';
    const craters = [
      { dx: -0.28, dy: -0.14, r: 0.18 },
      { dx: 0.24, dy: 0.22, r: 0.15 },
      { dx: 0.14, dy: -0.32, r: 0.10 },
      { dx: -0.10, dy: 0.28, r: 0.11 },
    ];
    for (const c of craters) {
      ctx.beginPath();
      ctx.arc(
        moonX + moonRadius * c.dx,
        moonY + moonRadius * c.dy,
        moonRadius * c.r,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    // Distant snow-capped mountain silhouettes along horizon
    helpers.drawMountainRidge(
      ctx,
      width,
      layout.skyBottomY + 18,
      36,
      62,
      26,
      0.0052,
      0.8,
      helpers.mixHex(config.palette.skyTop, '#1E3554', 0.72)
    );
    helpers.drawMountainRidge(
      ctx,
      width,
      layout.skyBottomY + 26,
      14,
      38,
      18,
      0.0078,
      2.6,
      helpers.mixHex(config.palette.groundBottom, '#29476B', 0.65)
    );

    // 2. MIDDLE VILLAGE ZONE (52% - 72%): Moonlit twilight snow hills & winter village cottages
    const groundGrad = ctx.createLinearGradient(0, layout.villageTopY, 0, height);
    groundGrad.addColorStop(0, helpers.mixHex(config.palette.groundBottom, '#5B84AE', 0.36));
    groundGrad.addColorStop(0.28, config.palette.groundBottom);
    groundGrad.addColorStop(1, helpers.mixHex(config.palette.groundBottom, '#0A1322', 0.62));
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, layout.villageTopY, width, height - layout.villageTopY);

    // Soft moonlit twilight snow hillside (darker than bright house roofs so roofs pop cleanly!)
    const hillGrad = ctx.createLinearGradient(0, layout.villageTopY, 0, layout.villageBottomY + 20);
    hillGrad.addColorStop(0, '#6E95BC');
    hillGrad.addColorStop(0.55, '#89B0D4');
    hillGrad.addColorStop(1, '#587CA3');
    ctx.fillStyle = hillGrad;
    ctx.beginPath();
    ctx.moveTo(0, layout.villageBottomY + 12);
    for (let x = 0; x <= width; x += 24) {
      const hill =
        layout.villageTopY +
        36 -
        Math.sin((x / width) * Math.PI) * 26 -
        Math.cos(x * 0.014) * 10;
      ctx.lineTo(x, hill);
    }
    ctx.lineTo(width, layout.villageBottomY + 12);
    ctx.closePath();
    ctx.fill();

    // Neighbor snowy village cottages framing the central cutaway house
    const houseScale = Math.max(3, Math.min(4.5, scale * 1.0));
    const neighbors = [
      { nx: 0.13, w: 28, h: 19, wall: '#6F4A3B', shade: '#4D3129' },
      { nx: 0.87, w: 28, h: 19, wall: '#5D4540', shade: '#3F2D2B' },
    ];
    for (const nb of neighbors) {
      const hx = Math.round(width * nb.nx);
      const hy = Math.round(layout.villageBottomY - height * 0.02);

      // Soft warm window glow on surrounding snow
      const wGlow = ctx.createRadialGradient(hx, hy - 22, 6, hx, hy - 22, 130);
      wGlow.addColorStop(0, helpers.hexAlpha(accent, 0.28));
      wGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = wGlow;
      ctx.beginPath();
      ctx.arc(hx, hy - 22, 130, 0, Math.PI * 2);
      ctx.fill();

      helpers.propCtx.clearRect(0, 0, 96, 96);
      drawSnowyVillageHouse(
        helpers.propCtx,
        48,
        86,
        nb.w,
        nb.h,
        nb.wall,
        nb.shade,
        accent
      );
      helpers.stampProp(ctx, hx, hy, houseScale);
    }

    // 3. MAIN CENTRAL HOUSE ROOF + CHIMNEY + CUTAWAY INTERIOR SHELL (54% - 98%)
    const {
      roomLeft,
      roomRight,
      roomTop,
      roomBottom,
      roofPeakY,
      eavesY,
      chimneyX,
      chimneyTopY,
      hearthCenterX,
      hearthFloorY,
      mantelY,
    } = layout;
    const roomW = roomRight - roomLeft;
    const roomH = roomBottom - roomTop;
    const roofLeft = roomLeft - Math.round(width * 0.05);
    const roofRight = roomRight + Math.round(width * 0.05);
    const roofCenterX = (roofLeft + roofRight) * 0.5;

    // Exterior snow banks cradling the lower house
    ctx.fillStyle = '#9BC0DE';
    ctx.beginPath();
    ctx.ellipse(width * 0.5, roomBottom + 14, width * 0.56, height * 0.055, 0, 0, Math.PI * 2);
    ctx.fill();

    // Compute exact roof slope Y at chimney left & right edges so chimney embeds cleanly into roof!
    const chimW = Math.round(scale * 13);
    const chimLeft = Math.round(chimneyX - chimW / 2);
    const roofHalfSpan = roofRight - roofCenterX;
    const slopeAtX = (x: number) =>
      roofPeakY + (Math.abs(x - roofCenterX) / Math.max(1, roofHalfSpan)) * (eavesY - roofPeakY);
    const chimSlopeLeftY = Math.round(slopeAtX(chimLeft));
    const chimSlopeRightY = Math.round(slopeAtX(chimLeft + chimW));

    // Broad Gabled Snowy Roof over Main Cutaway House
    ctx.save();
    // Timber roof underlay + rich dark fascia shadow so roof silhouette pops sharply
    ctx.beginPath();
    ctx.moveTo(roofLeft - 8, eavesY + 4);
    ctx.lineTo(roofCenterX, roofPeakY - 8);
    ctx.lineTo(roofRight + 8, eavesY + 4);
    ctx.lineTo(roofRight + 6, eavesY + 12);
    ctx.lineTo(roofLeft - 6, eavesY + 12);
    ctx.closePath();
    ctx.fillStyle = '#2A1D1B';
    ctx.fill();

    // Thick scalloped moonlit snow blanket on the gabled roof
    const snowRoofGrad = ctx.createLinearGradient(0, roofPeakY, 0, eavesY);
    snowRoofGrad.addColorStop(0, '#FAFDFF');
    snowRoofGrad.addColorStop(0.62, '#E2F0FC');
    snowRoofGrad.addColorStop(1, '#BCD6EC');
    ctx.beginPath();
    ctx.moveTo(roofLeft - 4, eavesY - 1);
    ctx.lineTo(roofCenterX, roofPeakY - 4);
    ctx.lineTo(roofRight + 4, eavesY - 1);
    ctx.lineTo(roofRight + 2, eavesY + 7);
    ctx.lineTo(roofLeft - 2, eavesY + 7);
    ctx.closePath();
    ctx.fillStyle = snowRoofGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(26, 40, 62, 0.52)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Cozy timber gable fascia beam + warm circular attic window
    ctx.fillStyle = '#4A2E23';
    ctx.fillRect(roofLeft - 2, eavesY + 5, roofRight - roofLeft + 4, 8);
    const atticR = Math.round(Math.min(width, height) * 0.022);
    const atticY = Math.round(roofPeakY + (eavesY - roofPeakY) * 0.44);
    const atticGlow = ctx.createRadialGradient(roofCenterX, atticY, 4, roofCenterX, atticY, atticR * 3.2);
    atticGlow.addColorStop(0, helpers.hexAlpha(accent, 0.42));
    atticGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = atticGlow;
    ctx.beginPath();
    ctx.arc(roofCenterX, atticY, atticR * 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#2B1D1B';
    ctx.beginPath();
    ctx.arc(roofCenterX, atticY, atticR + 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(roofCenterX, atticY, atticR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4A2E23';
    ctx.fillRect(roofCenterX - 1.5, atticY - atticR, 3, atticR * 2);
    ctx.fillRect(roofCenterX - atticR, atticY - 1.5, atticR * 2, 3);
    ctx.restore();

    // Brick Chimney cleanly clipped diagonally into the pitched snow roof slope + cozy snow saddle!
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(chimLeft - 6, chimneyTopY - 8);
    ctx.lineTo(chimLeft + chimW + 6, chimneyTopY - 8);
    ctx.lineTo(chimLeft + chimW + 6, chimSlopeRightY + 4);
    ctx.lineTo(chimLeft - 6, chimSlopeLeftY + 4);
    ctx.closePath();
    ctx.clip();

    const chimMaxH = chimSlopeRightY - chimneyTopY + 12;
    ctx.fillStyle = '#1B141C';
    ctx.fillRect(chimLeft - 3, chimneyTopY - 4, chimW + 6, chimMaxH);
    ctx.fillStyle = '#94483F';
    ctx.fillRect(chimLeft, chimneyTopY, chimW, chimMaxH);
    ctx.fillStyle = '#682F2C';
    ctx.fillRect(chimLeft + Math.round(chimW * 0.64), chimneyTopY, Math.round(chimW * 0.36), chimMaxH);
    ctx.fillStyle = 'rgba(24, 16, 20, 0.36)';
    for (let by = chimneyTopY + 10; by < chimSlopeRightY + 8; by += 11) {
      ctx.fillRect(chimLeft, by, chimW, 2);
    }
    ctx.restore();

    // Chimney rim, fluffy snow cap, dark flue mouth, and soft snow drift saddle at roof junction
    ctx.fillStyle = '#733530';
    ctx.fillRect(chimLeft - 5, chimneyTopY, chimW + 10, 9);
    ctx.fillStyle = '#F2F8FF';
    ctx.fillRect(chimLeft - 7, chimneyTopY - 6, chimW + 14, 7);
    ctx.fillStyle = '#110D14';
    ctx.fillRect(chimLeft + 5, chimneyTopY - 3, chimW - 10, 5);
    // Snow drift collar hugging the diagonal chimney-to-roof seam
    ctx.strokeStyle = '#F2F9FF';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(chimLeft - 4, chimSlopeLeftY + 2);
    ctx.lineTo(chimLeft + chimW + 4, chimSlopeRightY + 2);
    ctx.stroke();

    // Cutaway Living Room Interior Backdrop (72% - 97%)
    const wallGrad = ctx.createLinearGradient(0, roomTop, 0, roomBottom);
    wallGrad.addColorStop(0, '#3B2521');
    wallGrad.addColorStop(0.55, '#533329');
    wallGrad.addColorStop(1, '#3D231C');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(roomLeft, roomTop, roomW, roomH);

    // Subtle warm vertical wood wainscoting paneling
    ctx.fillStyle = 'rgba(22, 12, 10, 0.24)';
    for (let wx = roomLeft + 24; wx < roomRight; wx += 28) {
      ctx.fillRect(wx, roomTop, 2, roomH);
    }
    // Wainscoting chair rail
    ctx.fillStyle = '#2B1915';
    ctx.fillRect(roomLeft, Math.round(roomTop + roomH * 0.52), roomW, 4);

    // Cozy frosted interior window looking out to starry snowy night (between tree & fireplace)
    const iWinX = Math.round(roomLeft + roomW * 0.42);
    const iWinY = Math.round(roomTop + roomH * 0.18);
    const iWinW = Math.round(roomW * 0.12);
    const iWinH = Math.round(roomH * 0.26);
    ctx.fillStyle = '#2A1814';
    ctx.fillRect(iWinX - 4, iWinY - 4, iWinW + 8, iWinH + 8);
    ctx.fillStyle = '#122645';
    ctx.fillRect(iWinX, iWinY, iWinW, iWinH);
    ctx.fillStyle = '#E5F2FC';
    ctx.fillRect(iWinX, iWinY + iWinH - 5, iWinW, 5);
    ctx.fillStyle = '#4B2D22';
    ctx.fillRect(iWinX + Math.round(iWinW * 0.5) - 2, iWinY, 4, iWinH);
    ctx.fillRect(iWinX, iWinY + Math.round(iWinH * 0.5) - 2, iWinW, 4);

    // Warm Wooden Floorboards & Woven Crimson Holiday Rug
    const floorY = hearthFloorY;
    ctx.fillStyle = '#4B2C20';
    ctx.fillRect(roomLeft, floorY, roomW, roomBottom - floorY);
    ctx.fillStyle = '#2A1611';
    ctx.fillRect(roomLeft, floorY, roomW, 3);
    // Cozy oval holiday rug in center of living room
    ctx.fillStyle = '#7D2630';
    ctx.beginPath();
    ctx.ellipse(roomLeft + roomW * 0.48, floorY + 10, roomW * 0.26, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#E8B84B';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Stone Fireplace & Brick Chimney Breast inside Cutaway Room (aligned under roof chimney!)
    const fpW = Math.round(roomW * 0.36);
    const fpLeft = Math.round(hearthCenterX - fpW * 0.5);
    const flueW = Math.round(fpW * 0.48);
    const flueLeft = Math.round(hearthCenterX - flueW * 0.5);

    // Upper chimney breast leading straight down from the ceiling
    ctx.fillStyle = '#5C4B4C';
    ctx.fillRect(flueLeft, roomTop, flueW, mantelY - roomTop);
    ctx.fillStyle = '#433539';
    ctx.fillRect(flueLeft + Math.round(flueW * 0.68), roomTop, Math.round(flueW * 0.32), mantelY - roomTop);
    // Stone blocks on chimney breast
    ctx.fillStyle = 'rgba(24, 18, 22, 0.38)';
    for (let sy = roomTop + 14; sy < mantelY; sy += 16) {
      ctx.fillRect(flueLeft, sy, flueW, 2);
    }

    // Lower stone hearth surround
    ctx.fillStyle = '#22191E';
    ctx.fillRect(fpLeft - 4, mantelY, fpW + 8, floorY - mantelY);
    ctx.fillStyle = '#6A5859';
    ctx.fillRect(fpLeft, mantelY + 4, fpW, floorY - mantelY - 4);
    ctx.fillStyle = '#4E3F43';
    ctx.fillRect(fpLeft + Math.round(fpW * 0.78), mantelY + 4, Math.round(fpW * 0.22), floorY - mantelY - 4);
    // Individual stone mortar highlights
    ctx.fillStyle = '#7D6A6B';
    for (let sy = mantelY + 14; sy < floorY - 12; sy += 18) {
      ctx.fillRect(fpLeft + 6, sy, 14, 10);
      ctx.fillRect(fpLeft + fpW - 22, sy, 16, 10);
    }

    // Dark recessed firebox opening
    const boxW = Math.round(fpW * 0.56);
    const boxH = Math.round((floorY - mantelY) * 0.64);
    const boxLeft = Math.round(hearthCenterX - boxW * 0.5);
    const boxTop = floorY - boxH;
    ctx.fillStyle = '#180E10';
    ctx.fillRect(boxLeft, boxTop, boxW, boxH);
    ctx.fillStyle = '#2D1615';
    ctx.fillRect(boxLeft + 6, boxTop + 6, boxW - 12, boxH - 6);

    // Hearth firewood logs inside firebox
    ctx.fillStyle = '#4C291B';
    ctx.fillRect(hearthCenterX - 24, floorY - 12, 48, 10);
    ctx.fillStyle = '#6A3A25';
    ctx.fillRect(hearthCenterX - 18, floorY - 16, 36, 7);

    // Thick carved wooden mantelpiece shelf (where the 4 Christmas stockings hang!)
    ctx.fillStyle = '#241410';
    ctx.fillRect(fpLeft - 12, mantelY - 4, fpW + 24, 16);
    ctx.fillStyle = '#7A4732';
    ctx.fillRect(fpLeft - 9, mantelY - 1, fpW + 18, 10);
    ctx.fillStyle = '#9D6246';
    ctx.fillRect(fpLeft - 9, mantelY - 1, fpW + 18, 3);

    // Decorative green pine garland on mantelpiece
    ctx.fillStyle = '#1E5238';
    ctx.fillRect(fpLeft - 4, mantelY - 7, fpW + 8, 6);
    ctx.fillStyle = '#2F7850';
    ctx.fillRect(fpLeft, mantelY - 6, fpW, 3);
    // Tiny garland red berries & gold candles on mantel
    for (let bx = fpLeft + 10; bx < fpLeft + fpW - 8; bx += 22) {
      ctx.fillStyle = '#E84351';
      ctx.fillRect(bx, mantelY - 5, 4, 4);
    }

    // Thick Timber Cutaway Frame Walls (gives unmistakable miniature diorama dollhouse cutaway depth!)
    const frameThick = Math.round(Math.max(12, width * 0.016));
    ctx.fillStyle = '#221514';
    ctx.fillRect(roomLeft - frameThick, roomTop - 4, frameThick, roomH + 12);
    ctx.fillRect(roomRight, roomTop - 4, frameThick, roomH + 12);
    ctx.fillRect(roomLeft - frameThick, roomBottom, roomW + frameThick * 2, frameThick);
    ctx.fillRect(roomLeft - frameThick, roomTop - 8, roomW + frameThick * 2, 10);

    // Warm inner wood trim highlight on cutaway frame
    ctx.fillStyle = '#5E3B2C';
    ctx.fillRect(roomLeft - frameThick + 3, roomTop, frameThick - 6, roomH + 4);
    ctx.fillRect(roomRight + 3, roomTop, frameThick - 6, roomH + 4);
    ctx.fillRect(roomLeft - frameThick + 3, roomBottom + 3, roomW + frameThick * 2 - 6, frameThick - 6);

    // Optional frosted text behind the snow sky/ground if user enters custom text
    helpers.compositeFrostedText(ctx, config, width, height);
  },
  renderDynamic(ctx, config, bounds, frame, helpers, runtimeRaw) {
    const runtime = runtimeRaw as SantaRuntime;
    const { width, height } = bounds;
    const layout = getSantaLayout(width, height);
    const scale = config.pixelScale;
    const accent = config.palette.accentColor;
    const { simTime, onAudioTrigger } = frame;

    const progress = ((simTime / config.exportDuration) % 1 + 1) % 1;
    const state = evaluateSantaState(
      progress,
      config.exportDuration,
      config.oilRigCameraMode
    );

    // Feed live SFX modulation telemetry to this plugin's Web Audio scheduler
    santaAudioTelemetry.sleighBellLevel = state.sleighBellLevel;
    santaAudioTelemetry.fireplaceLevel = state.fireplaceLevel;

    // Emit frame-accurate chime SFX events when crossing drop/magic thresholds
    const audioEvents = detectSantaAudioEvents(
      runtime.lastProgress,
      progress,
      config.oilRigCameraMode
    );
    runtime.lastProgress = progress;
    if (onAudioTrigger && audioEvents.length > 0) {
      for (const evt of audioEvents) {
        onAudioTrigger(evt);
      }
    }

    // 1. Twinkling Stars in upper night sky
    helpers.drawTwinklingStars(
      ctx,
      { ...bounds, horizonY: layout.skyBottomY },
      simTime,
      config.exportDuration,
      config.seamlessLoop,
      0.95
    );

    // 2. Background Parallax Fine Snow Layer in the night sky
    const wSway = loopOmega(1.5, config.exportDuration, config.seamlessLoop);
    ctx.save();
    ctx.fillStyle = '#D9EEFF';
    for (const f of runtime.bgFlakes) {
      const fy = (((f.y + simTime * f.speedY) % 1) + 1) % 1;
      const fx = (((f.x + Math.sin(simTime * wSway + f.phase) * f.sway) % 1) + 1) % 1;
      const sy = fy * layout.villageBottomY;
      ctx.globalAlpha = 0.22 + (f.size === 3 ? 0.24 : 0.12);
      ctx.fillRect(Math.round(fx * width), Math.round(sy), f.size, f.size);
    }
    ctx.restore();

    // 3. Village Animated Pine Trees (decorated with blinking fairy lights) & Chimney Smoke
    const pineScale = Math.max(3, Math.min(4.2, scale * 0.95));
    const villagePines = [
      { nx: 0.05, ny: 0.69, h: 24 },
      { nx: 0.22, ny: 0.66, h: 20 },
      { nx: 0.78, ny: 0.66, h: 20 },
      { nx: 0.95, ny: 0.69, h: 25 },
    ];
    for (const vp of villagePines) {
      helpers.propCtx.clearRect(0, 0, 96, 96);
      drawChristmasPineSprite(helpers.propCtx, 48, 86, vp.h, true, simTime, false);
      helpers.stampProp(ctx, width * vp.nx, height * vp.ny, pineScale);
    }

    // Gentle chimney smoke wisps rising from neighbor houses & main house chimney
    const wSmoke = loopOmega(1.4, config.exportDuration, config.seamlessLoop);
    const chimneys = [
      { x: width * 0.152, y: layout.villageBottomY - height * 0.088, alpha: 0.22 },
      { x: width * 0.892, y: layout.villageBottomY - height * 0.088, alpha: 0.22 },
      { x: layout.chimneyX, y: layout.chimneyTopY - 8, alpha: 0.28 },
    ];
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    for (let ci = 0; ci < chimneys.length; ci++) {
      const ch = chimneys[ci];
      for (let s = 0; s < 5; s++) {
        const cyc = (((simTime * 0.22 + s / 5 + ci * 0.17) % 1) + 1) % 1;
        const sx = ch.x + Math.sin(simTime * wSmoke + s * 1.4 + ci) * (6 + cyc * 18) + cyc * 14;
        const sy = ch.y - cyc * (height * 0.085);
        const sr = 10 + cyc * 24;
        ctx.globalAlpha = Math.sin(cyc * Math.PI) * ch.alpha;
        ctx.drawImage(helpers.smokeCanvas, sx - sr, sy - sr, sr * 2, sr * 2);
      }
    }
    ctx.restore();

    // 4. Rhythmically Blinking Colorful Christmas Lights draped along roof eaves!
    const roofLeft = layout.roomLeft - Math.round(width * 0.05);
    const roofRight = layout.roomRight + Math.round(width * 0.05);
    const lightColors = ['#FF5964', '#FFE066', '#4FE38D', '#5CC8FF'];
    const bulbCount = 21;
    const wBulb = loopOmega(4.2, config.exportDuration, config.seamlessLoop);

    // Delicate dark festoon wire draped in 4 cozy scallops beneath eaves
    ctx.save();
    ctx.strokeStyle = 'rgba(20, 14, 18, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < bulbCount; i++) {
      const frac = i / (bulbCount - 1);
      const bx = lerp(roofLeft + 6, roofRight - 6, frac);
      const sag = Math.abs(Math.sin(frac * Math.PI * 4)) * 10;
      const by = layout.eavesY + 9 + sag;
      if (i === 0) ctx.moveTo(bx, by);
      else ctx.lineTo(bx, by);
    }
    ctx.stroke();
    ctx.restore();

    for (let i = 0; i < bulbCount; i++) {
      const frac = i / (bulbCount - 1);
      const bx = lerp(roofLeft + 6, roofRight - 6, frac);
      const sag = Math.abs(Math.sin(frac * Math.PI * 4)) * 10;
      const by = layout.eavesY + 10 + sag;
      const col = lightColors[i % lightColors.length];
      const twinkle = 0.55 + 0.45 * Math.sin(simTime * wBulb + i * 0.9);

      helpers.drawSoftGlow(ctx, bx, by, 18, col, 0.46 * twinkle);
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.8 + 0.2 * twinkle;
      const bSz = Math.max(4, Math.round(scale * 1.45));
      ctx.fillRect(Math.round(bx - bSz / 2), Math.round(by - bSz / 2), bSz, bSz);
      ctx.fillStyle = '#FFFFFF';
      ctx.globalAlpha = 0.7 * twinkle;
      ctx.fillRect(Math.round(bx - 1), Math.round(by - 1), 2, 2);
    }
    ctx.globalAlpha = 1;

    // 5. SANTA'S SLEIGH, 3 FLYING PIXEL REINDEER & GOLDEN STARDUST TRAIL!
    const sleighPxX = state.sleighX * width;
    const sleighPxY = state.sleighY * height;
    const sleighSpriteScale = Math.max(2.2, scale * 0.86) * state.sleighScale;
    let handWorldX = sleighPxX;
    let handWorldY = sleighPxY;

    if (state.sleighVisible) {
      // Golden stardust sparkling ribbon trailing behind sleigh
      if (state.stardustIntensity > 0.05) {
        const dustCount = 26;
        for (let i = 0; i < dustCount; i++) {
          const frac = i / dustCount;
          const tailDist = (16 + frac * 195) * state.sleighScale;
          const dx = sleighPxX - tailDist - 35 * sleighSpriteScale * 0.5;
          const dy =
            sleighPxY +
            6 +
            Math.sin(simTime * 5.2 - frac * 7.5 + i) * (4 + frac * 14) +
            frac * 18;
          const fade = (1 - frac) * state.stardustIntensity;
          const sparkle = 0.45 + 0.55 * Math.sin(simTime * 9.0 + i * 1.7);
          const dustCol = i % 3 === 0 ? '#FFF7D0' : accent;

          helpers.drawSoftGlow(ctx, dx, dy, (7 + (1 - frac) * 9) * state.sleighScale, dustCol, 0.36 * fade * sparkle);
          ctx.fillStyle = dustCol;
          ctx.globalAlpha = 0.75 * fade * sparkle;
          const ds = Math.max(2, Math.round(scale * (i % 4 === 0 ? 0.95 : 0.65)));
          ctx.fillRect(Math.round(dx - ds / 2), Math.round(dy - ds / 2), ds, ds);
        }
        ctx.globalAlpha = 1;
      }

      // Draw crisp Hi-Bit Santa Sleigh + 3 Reindeer into dedicated offscreen sprite buffer
      const anchors = drawSantaSleighAndReindeer(
        runtime.sleighCtx,
        state.gallopPhase,
        state.armRaised
      );

      ctx.save();
      ctx.translate(sleighPxX, sleighPxY);
      ctx.rotate(state.sleighPitch);
      ctx.imageSmoothingEnabled = false;
      const drawW = 144 * sleighSpriteScale;
      const drawH = 44 * sleighSpriteScale;
      ctx.drawImage(
        runtime.sleighCanvas,
        0,
        0,
        144,
        44,
        -drawW * 0.5,
        -drawH * 0.5,
        drawW,
        drawH
      );

      // Soft warm crimson glow right on lead reindeer Rudolph's red nose!
      const noseLocalX = (anchors.rudolphNoseX - 72) * sleighSpriteScale;
      const noseLocalY = (anchors.rudolphNoseY - 22) * sleighSpriteScale;
      helpers.drawSoftGlow(ctx, noseLocalX, noseLocalY, 16 * state.sleighScale, '#FF4757', 0.65);

      // Compute Santa's gift-dropping hand world coordinates
      const handLocalX = (anchors.handPxX - 72) * sleighSpriteScale;
      const handLocalY = (anchors.handPxY - 22) * sleighSpriteScale;
      handWorldX =
        sleighPxX +
        handLocalX * Math.cos(state.sleighPitch) -
        handLocalY * Math.sin(state.sleighPitch);
      handWorldY =
        sleighPxY +
        handLocalX * Math.sin(state.sleighPitch) +
        handLocalY * Math.cos(state.sleighPitch);
      ctx.restore();
    }

    // 6. PHASE 2: FALLING GLOWING GIFT PACKAGES INTO MAIN CHIMNEY & NEIGHBOR SPARKLE
    for (const drop of state.giftDrops) {
      if (!drop.active) continue;
      const t = drop.progress;
      const gx = lerp(handWorldX, layout.chimneyX, easeOutCubic(t));
      const gy = lerp(handWorldY, layout.chimneyTopY + 4, t * t);

      // Soft falling light trail above package
      for (let tr = 1; tr <= 5; tr++) {
        const tt = Math.max(0, t - tr * 0.055);
        const tx = lerp(handWorldX, layout.chimneyX, easeOutCubic(tt));
        const ty = lerp(handWorldY, layout.chimneyTopY + 4, tt * tt);
        helpers.drawSoftGlow(ctx, tx, ty, 12 - tr * 1.4, accent, (0.35 - tr * 0.05) * drop.glow);
      }

      helpers.drawSoftGlow(ctx, gx, gy, 28, accent, 0.55 * drop.glow);
      drawGiftBox(
        ctx,
        gx,
        gy + 6,
        7,
        6,
        Math.max(2.4, scale * 0.75),
        drop.color,
        '#7A1F28',
        drop.ribbon,
        0.95 - t * 0.18
      );
    }

    // Neighbor cottage arcing gift sparkle
    if (state.neighborSparkle.active) {
      const nt = state.neighborSparkle.progress;
      const targetX = width * 0.892;
      const targetY = layout.villageBottomY - height * 0.088;
      const sx = lerp(handWorldX, targetX, nt);
      const sy = lerp(handWorldY, targetY, nt) - Math.sin(nt * Math.PI) * height * 0.065;
      helpers.drawSoftGlow(ctx, sx, sy, 22, '#FFE88A', 0.65 * state.neighborSparkle.glow);
      ctx.fillStyle = '#FFF9DC';
      const ssz = Math.max(3, scale);
      ctx.fillRect(Math.round(sx - ssz / 2), Math.round(sy - ssz / 2), ssz, ssz);
    }

    // 7. CUTAWAY LIVING ROOM ANIMATIONS (72% - 98%): Fireplace, Magic Sparkles, 4 Stockings, Tree & Gifts!
    const {
      roomLeft,
      roomRight,
      roomTop,
      roomBottom,
      hearthCenterX,
      hearthFloorY,
      mantelY,
      treeX,
      treeBaseY,
    } = layout;
    const roomW = roomRight - roomLeft;

    // Warm flickering hearth firelight pool bathing the entire cutaway room
    const wFire = loopOmega(8.4, config.exportDuration, config.seamlessLoop);
    const fireFlicker = 0.88 + 0.12 * Math.sin(simTime * wFire) + 0.05 * Math.cos(simTime * wFire * 2);

    ctx.save();
    ctx.beginPath();
    ctx.rect(roomLeft, roomTop, roomW, roomBottom - roomTop);
    ctx.clip();

    helpers.drawSoftGlow(
      ctx,
      hearthCenterX,
      hearthFloorY - 26,
      roomW * 0.56 * fireFlicker,
      '#FF943B',
      0.32 + state.roomGlowBoost * 0.14
    );

    // Extra warm holiday golden aura around Christmas tree when gifts appear in Phase 3
    if (state.giftPop > 0.05) {
      helpers.drawSoftGlow(
        ctx,
        treeX,
        treeBaseY - 24,
        roomW * 0.28,
        accent,
        0.28 * Math.min(1, state.giftPop)
      );
    }

    // Crisp Hi-Bit Flickering Hearth Flames inside firebox (warm, lively & prominent!)
    const fBaseY = hearthFloorY - 12;
    const fScale = Math.max(3.2, scale * 1.05);
    const flameUnit = layout.isSquare ? 1.0 : 1.45;
    const flames = [
      { dx: -18, h: Math.round(28 * flameUnit), col: '#DE4B21', core: '#FFAF38', phase: 0 },
      { dx: -5, h: Math.round(42 * flameUnit), col: '#F26B24', core: '#FFE278', phase: 1.5 },
      { dx: 8, h: Math.round(36 * flameUnit), col: '#EA5C23', core: '#FFC954', phase: 2.9 },
      { dx: 19, h: Math.round(24 * flameUnit), col: '#DE4B21', core: '#FFAF38', phase: 4.1 },
    ];
    helpers.drawSoftGlow(
      ctx,
      hearthCenterX,
      fBaseY - Math.round(22 * flameUnit),
      72 * fireFlicker,
      '#FF9D3B',
      0.52
    );
    for (const fl of flames) {
      const fh = Math.round(fl.h * (0.82 + 0.22 * Math.sin(simTime * wFire + fl.phase)));
      const sway = Math.round(Math.sin(simTime * wFire * 0.5 + fl.phase) * 2.5);
      px(ctx, hearthCenterX + fl.dx - fScale * 2.1, fBaseY - fh, fScale * 4.2, fh, fl.col);
      px(
        ctx,
        hearthCenterX + fl.dx + sway - fScale * 1.2,
        fBaseY - Math.round(fh * 0.72),
        fScale * 2.4,
        Math.round(fh * 0.72),
        fl.core
      );
      px(
        ctx,
        hearthCenterX + fl.dx + sway - fScale * 0.5,
        fBaseY - Math.round(fh * 0.36),
        fScale * 1.0,
        Math.round(fh * 0.36),
        '#FFF8D4'
      );
    }

    // Phase 3: Golden Magic Sparkles cascading down the chimney flue into the cutaway hearth!
    if (state.chimneySparkle > 0.02) {
      const sparkCount = 14;
      for (let i = 0; i < sparkCount; i++) {
        const cyc = (((simTime * 0.9 + i / sparkCount) % 1) + 1) % 1;
        const spread = Math.sin(cyc * Math.PI) * (i % 2 === 0 ? 28 : -28);
        const sx = hearthCenterX + spread * (cyc > 0.45 ? 1.8 : 0.35) + Math.sin(simTime * 7 + i) * 6;
        const sy = lerp(roomTop + 6, mantelY + 34, cyc);
        const a = Math.sin(cyc * Math.PI) * state.chimneySparkle;
        helpers.drawSoftGlow(ctx, sx, sy, 14, '#FFE68A', 0.55 * a);
        ctx.fillStyle = '#FFFDF0';
        ctx.globalAlpha = 0.9 * a;
        ctx.fillRect(Math.round(sx - 2), Math.round(sy - 2), 4, 4);
      }
      ctx.globalAlpha = 1;
    }

    // 4 Colorful Christmas Stockings hanging neatly along the wooden mantelpiece!
    const fpW = Math.round(roomW * 0.36);
    const stockingSpecs = [
      { main: '#D93845', shade: '#961E2B', cuff: '#F5F7FA' },
      { main: '#2F945B', shade: '#1B613B', cuff: '#F8E3A3' },
      { main: '#3978C9', shade: '#214D8A', cuff: '#EFF7FF' },
      { main: '#C44A7E', shade: '#872954', cuff: '#FBF0D9' },
    ];
    for (let i = 0; i < stockingSpecs.length; i++) {
      const frac = (i + 0.5) / stockingSpecs.length;
      const sx = Math.round(hearthCenterX - fpW * 0.42 + frac * fpW * 0.84);
      const sy = mantelY + 7;
      const swayFreq = loopOmega(7.2, config.exportDuration, config.seamlessLoop);
      const swayAngle =
        Math.sin(simTime * swayFreq + i * 1.1) * (0.04 + state.stockingSway * 0.22);

      if (state.stockingFill > 0.2) {
        helpers.drawSoftGlow(
          ctx,
          sx,
          sy + 18,
          22,
          accent,
          0.26 * state.stockingFill * (0.65 + 0.35 * state.stockingSway)
        );
      }

      drawStocking(
        ctx,
        sx,
        sy,
        scale,
        stockingSpecs[i].main,
        stockingSpecs[i].shade,
        stockingSpecs[i].cuff,
        state.stockingFill,
        swayAngle
      );
    }

    // Decorated Christmas Tree inside left side of living room (generous cozy scale!)
    const innerTreeScale = Math.max(3.8, Math.min(5.8, scale * (layout.isSquare ? 1.18 : 1.42)));
    helpers.propCtx.clearRect(0, 0, 96, 96);
    drawChristmasPineSprite(helpers.propCtx, 48, 86, 40, false, simTime, true);
    helpers.stampProp(ctx, treeX, treeBaseY, innerTreeScale);
    // Warm glowing golden star halo atop indoor tree
    helpers.drawSoftGlow(
      ctx,
      treeX,
      treeBaseY - 42 * innerTreeScale,
      32,
      '#FFE98A',
      0.56 + 0.16 * Math.sin(simTime * 3.8)
    );

    // Colorful Wrapped Gift Boxes appearing beneath the indoor Christmas tree in Phase 3!
    if (state.giftPop > 0.02) {
      const gScale = Math.max(3.0, scale * (layout.isSquare ? 0.92 : 1.08));
      const boxes = [
        { dx: -34, w: 10, h: 9, col: '#DE3C4B', shade: '#99202D', rib: '#F8D46A', delay: 0.0 },
        { dx: 30, w: 11, h: 8, col: '#2E9A62', shade: '#1C663F', rib: '#FF5E6A', delay: 0.12 },
        { dx: 2, w: 9, h: 10, col: '#3B82D6', shade: '#235391', rib: '#FFF2B2', delay: 0.22 },
        { dx: -14, w: 8, h: 7, col: '#E89B3C', shade: '#A6671E', rib: '#FFF7E0', delay: 0.30 },
      ];
      for (const b of boxes) {
        const localPop = clamp01((state.giftPop - b.delay) / (1 - b.delay));
        if (localPop <= 0.01) continue;
        drawGiftBox(
          ctx,
          treeX + b.dx,
          treeBaseY,
          b.w,
          b.h,
          gScale,
          b.col,
          b.shade,
          b.rib,
          localPop
        );
      }
    }

    ctx.restore();

    // 8. Foreground User-Controlled Snow / Weather Layer (parallax over entire diorama)
    helpers.drawWeatherLayer(ctx, bounds, config, simTime);
  },
};
