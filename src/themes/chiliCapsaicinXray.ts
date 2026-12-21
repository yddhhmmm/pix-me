import { createSeededRng, getPixelGridDimensions } from '../diorama/simulation';
import type {
  DioramaConfig,
  ExportDuration,
  SceneBounds,
  ThemeId,
} from '../diorama/types';
import {
  Camera2D,
  clamp01,
  drawCallout,
  drawMeasure,
  drawSoundPulse,
  drawTelemetryHUD,
  easeInOutCubic,
  easeOutCubic,
  lerp,
  renderLayeredXRayObject,
  TimeDilation,
  type CameraKeyframe,
  type CameraPose,
  type TelemetryHUDState,
  type TimeBadgeTone,
} from '../engine/explainerKit';
import type {
  ThemeAudioEvent,
  ThemePlugin,
  ThemeRenderHelpers,
  ThemeRuntimeInstance,
} from './types';

// =============================================================================
// CONSTANTS & PURE STATE TYPES (TESTABLE WITHOUT DOM)
// =============================================================================

export type ChiliExplainerPhase =
  | 'chili_xray'
  | 'tongue_slowmo'
  | 'trpv1_hijack'
  | 'nerve_brain'
  | 'false_alarm_loop';

export interface ChiliCapsaicinState {
  progress: number; // 0..1
  phase: ChiliExplainerPhase;
  stepNumber: 1 | 2 | 3 | 4 | 5;
  stepTitle: string;
  stepSubtitle: string;
  camera: CameraPose;
  timeScale: number; // 1.0 -> 1/128 slow-mo -> 2.0 signal accel -> 1.0
  perceivedTempC: number; // 37.0 -> 43.5 -> 48.0 -> 52.0 -> 37.0
  heatRatio: number; // 0..1 mapped across 34°C..54°C (43°C threshold = 0.45)
  badgeText: string; // REAL SPEED -> X-RAY SCAN -> 128x SLOWER -> SIGNAL x2! -> FALSE ALARM!
  badgeTone: TimeBadgeTone;
  pulseFlash: number; // 0..1 HUD border flash on LOCK! / SIGNAL x2! / BURN ALARM!
  simPhase: number; // monotonic seamless cumulative phase (exact 2*PI multiple at 1.0)
  chiliLayerAlpha: number; // 1.0 in Phase 1 & end of Phase 5, 0.0 during microscopic/neural cutaway
  bioWorldAlpha: number; // 0.0 at start/end, 1.0 across Phases 2-4 + early Phase 5
  chiliSkinAlpha: number; // 1.0 solid glossy red chili -> 0.14 translucent X-Ray glass -> 1.0
  bgDim: number; // 0 warm tabletop -> 0.92 deep dark contrast microscopic lab
  capsaicinDockT: number; // 0 approaching -> 1 locked in TRPV1 pocket
  trpv1Open: number; // 0 closed protein gate -> 1 wide open ion channel
  lockPulseProgress: number; // 0..1 LOCK! shockwave ring
  ionFlowIntensity: number; // 0..1 Ca2+/Na+ ion stream intensity
  nerveSignalIntensity: number; // 0..1 ascending electric nerve signal
  brainAlarmIntensity: number; // 0..1 crimson-orange pain center glow & body response icons
  burnAlarmPulseProgress: number; // 0..1 BURN ALARM! shockwave ring
  chainHighlightNode: number; // -1 inactive, 0..4 CAPSAICIN->TRPV1->ION->NERVE->BRAIN
  heatAuraFade: number; // 0..1 warm residual heat aura fading in Phase 5
  ambientHumLevel: number; // 0..1 continuous Web Audio slow-mo / thermal hum
  ambientPitchRatio: number; // 0.15..1.15 pitch drop in 128x slow-mo, rises in Phase 4
}

// Canonical world coordinates for both Macro Chili and Microscopic Tongue -> Nerve -> Brain stack
export const CHILI_WORLD = {
  CHILI_CENTER_Y: 8,
  PLACENTA_Y: -12,
  SEED_SAMPLE_X: 14,
  SEED_SAMPLE_Y: 16,
  TONGUE_TOP_Y: 26,
  MEMBRANE_Y: 60,
  TRPV1_X: 0,
  TRPV1_Y: 60,
  CELL_CENTER_Y: 82,
  NERVE_MID_X: 16,
  NERVE_MID_Y: -4,
  BRAIN_CENTER_X: 4,
  BRAIN_CENTER_Y: -88,
  HEAT_MIN_C: 34,
  HEAT_MAX_C: 54,
  HEAT_THRESHOLD_C: 43,
} as const;

export const HEAT_THRESHOLD_RATIO =
  (CHILI_WORLD.HEAT_THRESHOLD_C - CHILI_WORLD.HEAT_MIN_C) /
  (CHILI_WORLD.HEAT_MAX_C - CHILI_WORLD.HEAT_MIN_C); // 0.45

// Exact synchronized audio milestone thresholds (normalized 0..1)
export const CHILI_LOCK_POINT = 0.405;
export const CHILI_ION_RUSH_POINT = 0.435;
export const CHILI_NERVE_PULSE_POINTS = [
  0.605,
  0.638,
  0.668,
  0.694,
  0.716,
  0.736,
] as const;
export const CHILI_BURN_ALARM_POINT = 0.722;

// Continuous One-Take Camera Keyframes (9:16 & 1:1 — zero hard cuts, exact t=0 === t=1)
const CAMERA_KEYFRAMES_9X16: CameraKeyframe[] = [
  { t: 0.00, x: 0, y: 6, zoom: 1.00 }, // Phase 1: Wide red chili
  { t: 0.08, x: 0, y: 4, zoom: 1.18 }, // Push-in as X-Ray reveals placenta & seeds
  { t: 0.16, x: 0, y: 12, zoom: 1.48 }, // Closer on glowing capsaicin droplets
  { t: 0.22, x: 0, y: 58, zoom: 2.38 }, // Phase 2: Macro tongue papilla & closed TRPV1
  { t: 0.37, x: 0, y: 60, zoom: 2.46 }, // Hold 128x slow-mo approach
  { t: 0.43, x: 0, y: 64, zoom: 2.48 }, // Phase 3: LOCK! & open TRPV1 ion flood
  { t: 0.58, x: 0, y: 66, zoom: 2.30 }, // Read contrast 37°C vs >43°C callouts
  { t: 0.65, x: 10, y: 2, zoom: 1.72 }, // Phase 4: Vertical pan up TRIGEMINAL NERVE
  { t: 0.73, x: 0, y: -86, zoom: 1.62 }, // Arrive at BRAIN PAIN CENTER (52.0°C)
  { t: 0.81, x: 0, y: -86, zoom: 1.56 }, // Hold BURN ALARM! + sweat/heat icons
  { t: 0.87, x: 0, y: -12, zoom: 1.05 }, // Phase 5: Pull-back full diagram + FALSE ALARM!
  { t: 0.94, x: 0, y: 6, zoom: 1.00 }, // Seamless re-merge into red chili
  { t: 1.00, x: 0, y: 6, zoom: 1.00 }, // Exact 0%===100% seamless loop
];

const CAMERA_KEYFRAMES_1X1: CameraKeyframe[] = [
  { t: 0.00, x: 0, y: 6, zoom: 1.00 },
  { t: 0.08, x: 0, y: 4, zoom: 1.16 },
  { t: 0.16, x: 0, y: 12, zoom: 1.44 },
  { t: 0.22, x: 0, y: 58, zoom: 2.26 },
  { t: 0.37, x: 0, y: 60, zoom: 2.34 },
  { t: 0.43, x: 0, y: 64, zoom: 2.36 },
  { t: 0.58, x: 0, y: 66, zoom: 2.18 },
  { t: 0.65, x: 10, y: 2, zoom: 1.58 },
  { t: 0.73, x: 0, y: -84, zoom: 1.50 },
  { t: 0.81, x: 0, y: -84, zoom: 1.46 },
  { t: 0.87, x: 0, y: -12, zoom: 1.02 },
  { t: 0.94, x: 0, y: 6, zoom: 1.00 },
  { t: 1.00, x: 0, y: 6, zoom: 1.00 },
];

const CAMERA_9X16 = new Camera2D(CAMERA_KEYFRAMES_9X16);
const CAMERA_1X1 = new Camera2D(CAMERA_KEYFRAMES_1X1);

// =============================================================================
// PURE TIME-DILATION PROFILE & SEAMLESS CUMULATIVE PHASE TABLE
// =============================================================================

export function sampleChiliTimeScale(progressRaw: number): number {
  const p = ((progressRaw % 1) + 1) % 1;
  // Phase 1: Real Speed (1.0)
  if (p < 0.16) return 1.0;
  // Smooth drop into 128x slow-mo entering microscopic tongue surface (0.16..0.21)
  if (p < 0.21) {
    const t = easeInOutCubic((p - 0.16) / 0.05);
    return Math.pow(2, lerp(0, -7, t));
  }
  // Phase 2 & Phase 3: Extreme 128x slow-mo so molecular binding & ion influx read clearly
  if (p < 0.58) return 1 / 128;
  // Phase 4: Accelerate rapidly into SIGNAL x2! as electric impulses race to brain (0.58..0.64)
  if (p < 0.64) {
    const t = easeInOutCubic((p - 0.58) / 0.06);
    return Math.pow(2, lerp(-7, 1, t));
  }
  if (p < 0.82) return 2.0;
  // Phase 5: Ease smoothly from 2.0 back to 1.0 Real Speed
  if (p < 0.92) {
    const t = easeInOutCubic((p - 0.82) / 0.10);
    return lerp(2.0, 1.0, t);
  }
  return 1.0;
}

function sampleVisualPulseWeight(p: number): number {
  const ts = sampleChiliTimeScale(p);
  return 0.08 + Math.pow(Math.min(2, ts), 0.55) * 0.92;
}

const PHASE_TABLE_10S = TimeDilation.buildSeamlessPhaseTable(sampleVisualPulseWeight, 18, 1024);
const PHASE_TABLE_15S = TimeDilation.buildSeamlessPhaseTable(sampleVisualPulseWeight, 26, 1024);
const PHASE_TABLE_30S = TimeDilation.buildSeamlessPhaseTable(sampleVisualPulseWeight, 48, 1024);

function getPhaseTable(duration: ExportDuration): Float64Array {
  if (duration === 10) return PHASE_TABLE_10S;
  if (duration === 30) return PHASE_TABLE_30S;
  return PHASE_TABLE_15S;
}

/**
 * Evaluates perceived brain heat temperature (°C):
 * 37.0°C (normal) -> spikes past 43.0°C to 43.5°C on LOCK! -> climbs to 48.0°C on ion flood
 * -> surges to 52.0°C peak at Brain Pain Center -> cools smoothly back to 37.0°C by loop end.
 */
export function evaluatePerceivedTempC(p: number): number {
  if (p < CHILI_LOCK_POINT) return 37.0;
  if (p < 0.45) {
    return lerp(37.0, 43.5, easeOutCubic((p - CHILI_LOCK_POINT) / (0.45 - CHILI_LOCK_POINT)));
  }
  if (p < 0.60) {
    return lerp(43.5, 48.0, easeInOutCubic((p - 0.45) / 0.15));
  }
  if (p < 0.74) {
    return lerp(48.0, 52.0, easeInOutCubic((p - 0.60) / 0.14));
  }
  if (p < 0.84) {
    return 52.0;
  }
  if (p < 0.955) {
    return lerp(52.0, 37.0, easeInOutCubic((p - 0.84) / 0.115));
  }
  return 37.0;
}

// =============================================================================
// PURE STATE EVALUATOR (100% DETERMINISTIC, SEAMLESS 0% === 100%)
// =============================================================================

export function evaluateChiliCapsaicinState(
  progressRaw: number,
  duration: ExportDuration = 30,
  isSquare = false
): ChiliCapsaicinState {
  const p = ((progressRaw % 1) + 1) % 1;
  const camera = (isSquare ? CAMERA_1X1 : CAMERA_9X16).evaluate(p);
  const timeScale = sampleChiliTimeScale(p);
  const simPhase = TimeDilation.samplePhaseTable(getPhaseTable(duration), p);

  const perceivedTempC = evaluatePerceivedTempC(p);
  const heatRatio = clamp01(
    (perceivedTempC - CHILI_WORLD.HEAT_MIN_C) /
      (CHILI_WORLD.HEAT_MAX_C - CHILI_WORLD.HEAT_MIN_C)
  );

  // Phase & HUD Metadata
  let phase: ChiliExplainerPhase = 'chili_xray';
  let stepNumber: 1 | 2 | 3 | 4 | 5 = 1;
  let stepTitle = 'BUKAN DI BIJI, INI SUMBER PEDASNYA';
  let stepSubtitle = 'X-Ray Cabai · Capsaicin Terkonsentrasi di Plasenta (Dinding Putih)';
  let badgeText = 'REAL SPEED';
  let badgeTone: TimeBadgeTone = 'normal';
  let pulseFlash = 0;

  if (p < 0.18) {
    phase = 'chili_xray';
    stepNumber = 1;
    stepTitle = 'BUKAN DI BIJI, INI SUMBER PEDASNYA';
    stepSubtitle = 'X-Ray Cabai · Capsaicin Terkonsentrasi di Plasenta (Dinding Putih)';
    if (p < 0.07) {
      badgeText = 'REAL SPEED';
      badgeTone = 'normal';
    } else {
      badgeText = 'X-RAY SCAN';
      badgeTone = 'slow';
    }
  } else if (p < 0.38) {
    phase = 'tongue_slowmo';
    stepNumber = 2;
    stepTitle = 'MOLEKUL CAPSAICIN MENYENTUH LIDAH';
    stepSubtitle = 'Slow-Mo 128× · Gerbang Reseptor Panas TRPV1 Masih Tertutup';
    badgeText = '128x SLOWER';
    badgeTone = 'slow';
  } else if (p < 0.60) {
    phase = 'trpv1_hijack';
    stepNumber = 3;
    stepTitle = 'MEMBAJAK SENSOR PANAS (>43°C)';
    stepSubtitle = 'Capsaicin Mengunci TRPV1 · Ion Ca²⁺/Na⁺ Membanjiri Ujung Saraf';
    badgeText = '128x SLOWER';
    badgeTone = p >= CHILI_LOCK_POINT ? 'accel' : 'slow';
    if (p >= CHILI_LOCK_POINT && p < CHILI_LOCK_POINT + 0.03) {
      pulseFlash = 1 - (p - CHILI_LOCK_POINT) / 0.03;
    }
  } else if (p < 0.82) {
    phase = 'nerve_brain';
    stepNumber = 4;
    stepTitle = 'SINYAL DARURAT MELESAT KE OTAK';
    stepSubtitle = 'Saraf Trigeminal Menyala · Pusat Nyeri Otak Memicu Alarm 52.0°C';
    badgeText = 'SIGNAL x2!';
    badgeTone = 'accel';
    if (p >= CHILI_BURN_ALARM_POINT && p < CHILI_BURN_ALARM_POINT + 0.05) {
      pulseFlash = 1 - (p - CHILI_BURN_ALARM_POINT) / 0.05;
    }
  } else {
    phase = 'false_alarm_loop';
    stepNumber = 5;
    stepTitle = 'RASA PEDAS = ILUSI PANAS DI OTAK';
    stepSubtitle = 'Tidak Ada Luka Bakar Asli · Suhu Persepsi Kembali ke 37.0°C';
    if (p < 0.945) {
      badgeText = 'FALSE ALARM!';
      badgeTone = 'accel';
    } else {
      badgeText = 'REAL SPEED';
      badgeTone = 'normal';
    }
  }

  // Smooth layer crossfade: Macro Chili <-> Microscopic Anatomical Vertical Stack (zero hard cuts!)
  let chiliLayerAlpha = 1;
  if (p >= 0.16 && p < 0.215) {
    chiliLayerAlpha = 1 - easeInOutCubic((p - 0.16) / 0.055);
  } else if (p >= 0.215 && p < 0.885) {
    chiliLayerAlpha = 0;
  } else if (p >= 0.885 && p < 0.955) {
    chiliLayerAlpha = easeInOutCubic((p - 0.885) / 0.07);
  }

  let bioWorldAlpha = 0;
  if (p >= 0.165 && p < 0.22) {
    bioWorldAlpha = easeInOutCubic((p - 0.165) / 0.055);
  } else if (p >= 0.22 && p < 0.88) {
    bioWorldAlpha = 1;
  } else if (p >= 0.88 && p < 0.945) {
    bioWorldAlpha = 1 - easeInOutCubic((p - 0.88) / 0.065);
  }

  // Chili skin X-Ray transparency (1.0 solid crimson -> 0.14 X-Ray glass -> 1.0 solid)
  let chiliSkinAlpha = 1.0;
  if (p >= 0.055 && p < 0.115) {
    chiliSkinAlpha = lerp(1.0, 0.14, easeInOutCubic((p - 0.055) / 0.06));
  } else if (p >= 0.115 && p < 0.90) {
    chiliSkinAlpha = 0.14;
  } else if (p >= 0.90 && p < 0.97) {
    chiliSkinAlpha = lerp(0.14, 1.0, easeInOutCubic((p - 0.90) / 0.07));
  }

  // Dark high-contrast microscopic lab backdrop dim
  let bgDim = 0;
  if (p >= 0.14 && p < 0.21) {
    bgDim = lerp(0, 0.92, easeInOutCubic((p - 0.14) / 0.07));
  } else if (p >= 0.21 && p < 0.89) {
    bgDim = 0.92;
  } else if (p >= 0.89 && p < 0.965) {
    bgDim = lerp(0.92, 0, easeInOutCubic((p - 0.89) / 0.075));
  }

  // Hero Capsaicin key docking progress (glides down in Phase 2, locks at CHILI_LOCK_POINT)
  let capsaicinDockT = 0;
  if (p >= 0.20 && p < CHILI_LOCK_POINT) {
    capsaicinDockT = easeInOutCubic((p - 0.20) / (CHILI_LOCK_POINT - 0.20));
  } else if (p >= CHILI_LOCK_POINT && p < 0.89) {
    capsaicinDockT = 1;
  } else if (p >= 0.89 && p < 0.95) {
    capsaicinDockT = 1 - easeInOutCubic((p - 0.89) / 0.06);
  }

  // TRPV1 protein channel gate opening (0 closed -> 1 wide open right after LOCK!)
  let trpv1Open = 0;
  if (p >= CHILI_LOCK_POINT && p < 0.455) {
    trpv1Open = easeOutCubic((p - CHILI_LOCK_POINT) / (0.455 - CHILI_LOCK_POINT));
  } else if (p >= 0.455 && p < 0.87) {
    trpv1Open = 1;
  } else if (p >= 0.87 && p < 0.935) {
    trpv1Open = 1 - easeInOutCubic((p - 0.87) / 0.065);
  }

  // LOCK! shockwave pulse
  const lockPulseProgress =
    p >= CHILI_LOCK_POINT && p <= CHILI_LOCK_POINT + 0.065
      ? clamp01((p - CHILI_LOCK_POINT) / 0.065)
      : 0;

  // Ion rush (Ca2+ / Na+) through open TRPV1 pore
  let ionFlowIntensity = 0;
  if (p >= 0.415 && p < 0.465) {
    ionFlowIntensity = easeInOutCubic((p - 0.415) / 0.05);
  } else if (p >= 0.465 && p < 0.86) {
    ionFlowIntensity = 1;
  } else if (p >= 0.86 && p < 0.925) {
    ionFlowIntensity = 1 - easeInOutCubic((p - 0.86) / 0.065);
  }

  // Ascending electric nerve pulses along Trigeminal Nerve
  let nerveSignalIntensity = 0;
  if (p >= 0.56 && p < 0.625) {
    nerveSignalIntensity = easeInOutCubic((p - 0.56) / 0.065);
  } else if (p >= 0.625 && p < 0.855) {
    nerveSignalIntensity = 1;
  } else if (p >= 0.855 && p < 0.92) {
    nerveSignalIntensity = 1 - easeInOutCubic((p - 0.855) / 0.065);
  }

  // Brain Pain Center crimson-orange ignition & micro body response icons
  let brainAlarmIntensity = 0;
  if (p >= 0.68 && p < 0.735) {
    brainAlarmIntensity = easeOutCubic((p - 0.68) / 0.055);
  } else if (p >= 0.735 && p < 0.845) {
    brainAlarmIntensity = 1;
  } else if (p >= 0.845 && p < 0.92) {
    brainAlarmIntensity = 1 - easeInOutCubic((p - 0.845) / 0.075);
  }

  // BURN ALARM! shockwave ring at brain pain center
  const burnAlarmPulseProgress =
    p >= CHILI_BURN_ALARM_POINT && p <= CHILI_BURN_ALARM_POINT + 0.095
      ? clamp01((p - CHILI_BURN_ALARM_POINT) / 0.095)
      : 0;

  // Phase 5 glowing diagram chain: CAPSAICIN -> TRPV1 -> ION -> NERVE -> BRAIN
  const chainHighlightNode =
    p >= 0.82 && p <= 0.935
      ? Math.min(4, Math.floor(((p - 0.82) / 0.085) * 5))
      : -1;

  // Residual warm heat aura fading during Phase 5
  const heatAuraFade =
    p >= 0.72 && p <= 0.95
      ? p < 0.85
        ? easeInOutCubic((p - 0.72) / 0.13)
        : 1 - easeInOutCubic((p - 0.85) / 0.10)
      : 0;

  // Continuous Web Audio modulation: subtle slow-mo low hum drop in Phase 2, rising tension in Phase 4
  const slowFactor = timeScale < 0.25 ? 1 : 0;
  const ambientPitchRatio =
    slowFactor > 0.5
      ? 0.18 + trpv1Open * 0.22
      : 0.42 + nerveSignalIntensity * 0.55 + brainAlarmIntensity * 0.18;
  const ambientHumLevel =
    p < 0.14 || p > 0.94
      ? 0.08
      : p < 0.58
        ? 0.28 + trpv1Open * 0.14
        : 0.36 + brainAlarmIntensity * 0.32;

  return {
    progress: p,
    phase,
    stepNumber,
    stepTitle,
    stepSubtitle,
    camera,
    timeScale,
    perceivedTempC,
    heatRatio,
    badgeText,
    badgeTone,
    pulseFlash,
    simPhase,
    chiliLayerAlpha,
    bioWorldAlpha,
    chiliSkinAlpha,
    bgDim,
    capsaicinDockT,
    trpv1Open,
    lockPulseProgress,
    ionFlowIntensity,
    nerveSignalIntensity,
    brainAlarmIntensity,
    burnAlarmPulseProgress,
    chainHighlightNode,
    heatAuraFade,
    ambientHumLevel,
    ambientPitchRatio,
  };
}

/**
 * Detects frame-accurate synchronized bio-mechanical audio cues:
 * - `trpv1_lock`: crisp bio-mechanical click right when Capsaicin binds TRPV1 (`LOCK!`)
 * - `ion_rush`: shimmering ion-flow hiss right as `Ca²⁺ / Na⁺` flood the nerve terminal
 * - `nerve_pulse_0..5`: accelerating electric arpeggio pulses climbing up the Trigeminal Nerve
 * - `burn_alarm`: intense heat sizzle + thermal chime at the 52.0°C Brain Pain Center climax
 */
export function detectChiliAudioEvents(
  prevProgress: number,
  nextProgress: number
): ThemeAudioEvent[] {
  if (prevProgress < 0) return [];
  const events: ThemeAudioEvent[] = [];

  const crossed = (threshold: number): boolean => {
    if (nextProgress >= prevProgress) {
      return prevProgress < threshold && nextProgress >= threshold;
    }
    return prevProgress < threshold || nextProgress >= threshold;
  };

  if (crossed(CHILI_LOCK_POINT)) {
    events.push({ kind: 'trpv1_lock', intensity: 1.0 });
  }
  if (crossed(CHILI_ION_RUSH_POINT)) {
    events.push({ kind: 'ion_rush', intensity: 0.85 });
  }
  for (let i = 0; i < CHILI_NERVE_PULSE_POINTS.length; i++) {
    if (crossed(CHILI_NERVE_PULSE_POINTS[i])) {
      events.push({ kind: `nerve_pulse_${i}`, intensity: 0.65 + i * 0.06 });
    }
  }
  if (crossed(CHILI_BURN_ALARM_POINT)) {
    events.push({ kind: 'burn_alarm', intensity: 1.0 });
  }

  return events;
}

// =============================================================================
// HI-BIT 2D PIXEL ART HELPERS (Sharp integer rects + clean dark outlines)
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

function drawOutlinedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  outline = '#120A10'
): void {
  px(ctx, x - 1, y - 1, w + 2, h + 2, outline);
  px(ctx, x, y, w, h, fill);
}

/**
 * Evaluates a point along the continuous Trigeminal Nerve curve from the tongue nerve ending
 * `(18, +80)` up through the sensory tract `(0, -52)` into the brainstem!
 */
function sampleTrigeminalNervePoint(u: number): { x: number; y: number } {
  const t = clamp01(u);
  // 4-point cubic Bezier curve: Nerve Ending -> Outer Bend -> Mid Ascending Trunk -> Brainstem
  const p0 = { x: 14, y: 82 };
  const p1 = { x: 52, y: 54 };
  const p2 = { x: -12, y: -12 };
  const p3 = { x: 0, y: -54 };

  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
}

/**
 * Draws the warm botanical studio backdrop (Phase 1 & end of Phase 5) smoothly transitioning
 * into a deep dark contrast microscopic lab backdrop (Phases 2–4) with faint subtle bio-grid.
 */
function drawLabBackdrop(
  ctx: CanvasRenderingContext2D,
  pw: number,
  ph: number,
  state: ChiliCapsaicinState
): void {
  // 1. Warm dark kitchen/botanical slate gradient (high contrast against bright red chili!)
  const bgGrad = ctx.createLinearGradient(0, 0, 0, ph);
  bgGrad.addColorStop(0, '#1B1115');
  bgGrad.addColorStop(0.5, '#2A181B');
  bgGrad.addColorStop(0.84, '#1D1215');
  bgGrad.addColorStop(1, '#120B0E');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, pw, ph);

  // Subtle warm radial spotlight behind the fresh chili
  const spotGrad = ctx.createRadialGradient(
    pw * 0.5,
    ph * 0.52,
    8,
    pw * 0.5,
    ph * 0.52,
    pw * 0.58
  );
  spotGrad.addColorStop(0, 'rgba(249, 115, 22, 0.22)');
  spotGrad.addColorStop(0.55, 'rgba(220, 38, 38, 0.08)');
  spotGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = spotGrad;
  ctx.fillRect(0, 0, pw, ph);

  // 2. Smooth dim into ultra-dark microscopic mode (high contrast for neon orange/cyan elements)
  if (state.bgDim > 0.01) {
    ctx.fillStyle = `rgba(7, 9, 17, ${(state.bgDim * 0.96).toFixed(3)})`;
    ctx.fillRect(0, 0, pw, ph);

    // Subtle scientific calibration grid in dark microscopic view
    ctx.save();
    ctx.globalAlpha = state.bgDim * 0.14;
    const step = Math.max(14, Math.round(pw / 16));
    ctx.fillStyle = '#FB923C';
    for (let gx = 0; gx < pw; gx += step) {
      ctx.fillRect(gx, 0, 1, ph);
    }
    for (let gy = 0; gy < ph; gy += step) {
      ctx.fillRect(0, gy, pw, 1);
    }
    ctx.restore();
  }

  // 3. Fiery subtle peripheral heat aura glow during high perceived temperature (>43°C)
  if (state.heatRatio > HEAT_THRESHOLD_RATIO) {
    const heatIntensity = clamp01(
      (state.heatRatio - HEAT_THRESHOLD_RATIO) / (1 - HEAT_THRESHOLD_RATIO)
    );
    const pulse = 0.8 + 0.2 * Math.sin(state.simPhase * 2);
    const aura = ctx.createRadialGradient(
      pw * 0.5,
      ph * 0.45,
      pw * 0.15,
      pw * 0.5,
      ph * 0.45,
      pw * 0.72
    );
    aura.addColorStop(0, 'rgba(239, 68, 68, 0)');
    aura.addColorStop(1, `rgba(239, 68, 68, ${(heatIntensity * 0.26 * pulse).toFixed(3)})`);
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, pw, ph);
  }
}

// =============================================================================
// MACRO CHILI PEPPER (LAYERED X-RAY: SOLID RED SKIN -> WHITE PLACENTA + SEEDS)
// =============================================================================

interface ChiliSlice {
  y: number;
  cx: number;
  halfW: number;
}

/**
 * Generates crisp organic pixel scan-slices for a classic tapered curved red chili pepper.
 */
function buildChiliProfile(): ChiliSlice[] {
  const slices: ChiliSlice[] = [];
  for (let y = -54; y <= 84; y += 2) {
    const t = (y + 54) / 138; // 0 top shoulder -> 1 sharp curved tip
    // Graceful organic curve swinging gently right toward the pointed tip
    const cx = -6 + Math.pow(t, 1.75) * 30 - Math.sin(t * Math.PI) * 5;
    // Plump shoulder tapering smoothly down to sharp point
    let halfW: number;
    if (t < 0.12) {
      halfW = lerp(14, 29, easeOutCubic(t / 0.12));
    } else {
      const u = (t - 0.12) / 0.88;
      halfW = Math.max(1.5, 29 * Math.pow(1 - u, 1.15) + Math.sin(u * Math.PI) * 3);
    }
    slices.push({ y, cx, halfW });
  }
  return slices;
}

const CHILI_SLICES = buildChiliProfile();

/**
 * Draws the vibrant green calyx crown & curved stem at the top of the chili pepper.
 */
function drawChiliStemAndCalyx(ctx: CanvasRenderingContext2D): void {
  // Curved green stalk rising from (-6, -54) up to (+8, -82)
  const stemPts = [
    { x: -6, y: -56, w: 6 },
    { x: -6, y: -60, w: 5 },
    { x: -5, y: -64, w: 5 },
    { x: -3, y: -68, w: 4 },
    { x: 0, y: -72, w: 4 },
    { x: 4, y: -75, w: 4 },
    { x: 8, y: -78, w: 4 },
    { x: 11, y: -80, w: 3 },
  ];
  for (const s of stemPts) {
    drawOutlinedRect(ctx, s.x - s.w * 0.5, s.y, s.w, 5, '#16A34A', '#0B1D12');
    px(ctx, s.x - s.w * 0.5, s.y, 2, 4, '#4ADE80');
  }

  // Leafy green calyx cap gripping the chili shoulder
  drawOutlinedRect(ctx, -22, -58, 32, 8, '#15803D', '#0B1D12');
  px(ctx, -20, -57, 14, 3, '#4ADE80');
  px(ctx, -18, -51, 5, 6, '#15803D');
  px(ctx, -9, -51, 6, 8, '#16A34A');
  px(ctx, 1, -51, 5, 6, '#15803D');
  // Dark crisp leaf tips
  px(ctx, -18, -45, 4, 1, '#0B1D12');
  px(ctx, -8, -43, 4, 1, '#0B1D12');
  px(ctx, 1, -45, 4, 1, '#0B1D12');
}

/**
 * Layer 1 (Internal X-Ray): Hollow deep ruby cavity, glowing pale-cream WHITE PLACENTA
 * packed with golden-orange capsaicin droplets, and dimmer small yellow seeds!
 */
function drawChiliInternals(
  ctx: CanvasRenderingContext2D,
  state: ChiliCapsaicinState
): void {
  // 1. Inner hollow ruby chamber matching chili contour
  for (const s of CHILI_SLICES) {
    const innerW = Math.max(1, s.halfW - 3.5);
    px(ctx, s.cx - innerW, s.y, innerW * 2, 3, '#3B080E');
    if (innerW > 5) {
      px(ctx, s.cx - innerW + 2, s.y, (innerW - 2) * 2, 3, '#5C0D16');
    }
  }

  // 2. Hero Centerpiece: WHITE PLACENTA (DINDING PUTIH) running vertically along the upper/mid spine
  const pulse = 0.72 + 0.28 * Math.sin(state.simPhase * 2.5);
  for (const s of CHILI_SLICES) {
    if (s.y < -48 || s.y > 46) continue;
    const pt = (s.y + 48) / 94;
    const ribW = Math.max(2, (1 - pt * 0.65) * 6.5);
    // Warm golden-orange aura directly hugging the placenta wall (showing capsaicin richness!)
    ctx.fillStyle = `rgba(251, 146, 60, ${(0.38 * pulse).toFixed(2)})`;
    ctx.fillRect(Math.round(s.cx - ribW - 4), s.y, Math.round((ribW + 4) * 2), 3);

    // Crisp pale-white placenta rib tissue
    px(ctx, s.cx - ribW, s.y, ribW * 2, 3, '#FEF3C7');
    px(ctx, s.cx - ribW + 1, s.y, Math.max(2, ribW), 3, '#FFFBEB');
  }

  // 3. Glowing neon orange-gold Capsaicin oil glands embedded along the placenta wall!
  const glandOffsets = [
    { y: -38, dx: -3 },
    { y: -28, dx: 2 },
    { y: -18, dx: -4 },
    { y: -8, dx: 3 },
    { y: 2, dx: -2 },
    { y: 12, dx: 3 },
    { y: 22, dx: -2 },
    { y: 32, dx: 1 },
  ];
  for (let i = 0; i < glandOffsets.length; i++) {
    const g = glandOffsets[i];
    const sl = CHILI_SLICES.find((s) => s.y === g.y) ?? CHILI_SLICES[10];
    const gx = sl.cx + g.dx;
    const glow = 0.7 + 0.3 * Math.sin(state.simPhase * 3 + i * 1.1);
    ctx.fillStyle = `rgba(249, 115, 22, ${(glow * 0.55).toFixed(2)})`;
    ctx.fillRect(Math.round(gx - 3), g.y - 2, 7, 7);
    px(ctx, gx - 1, g.y - 1, 3, 3, '#FB923C');
    px(ctx, gx, g.y, 1, 1, '#FEF08A');
  }

  // 4. Small muted yellow-cream ovoid SEEDS attached beside placenta (distinctly NOT glowing!)
  const seedSpecs = [
    { y: -34, side: -1, dist: 10 },
    { y: -24, side: 1, dist: 11 },
    { y: -14, side: -1, dist: 12 },
    { y: -4, side: 1, dist: 12 },
    { y: 6, side: -1, dist: 10 },
    { y: 16, side: 1, dist: 11 },
    { y: 26, side: -1, dist: 9 },
    { y: 34, side: 1, dist: 8 },
  ];
  for (const sd of seedSpecs) {
    const sl = CHILI_SLICES.find((s) => s.y === sd.y);
    if (!sl) continue;
    const sx = sl.cx + sd.side * sd.dist;
    // Crisp ovoid seed with dark rim and pale un-glowing kernel
    px(ctx, sx - 2, sd.y - 2, 5, 5, '#2A140B');
    px(ctx, sx - 1, sd.y - 1, 3, 3, '#D6B06A');
    px(ctx, sx - 1, sd.y - 1, 2, 1, '#F3DFAC');
  }

  // 5. Animated glowing Capsaicin droplets detaching from the white placenta during X-Ray scan!
  if (state.chiliSkinAlpha < 0.7) {
    const emitAlpha = clamp01((0.7 - state.chiliSkinAlpha) / 0.55);
    ctx.save();
    ctx.globalAlpha = emitAlpha;
    for (let k = 0; k < 6; k++) {
      const u = ((state.progress * 6 + k / 6) % 1 + 1) % 1;
      const dx = Math.sin(u * Math.PI * 2 + k) * 7 + k * 2 - 5;
      const dy = lerp(-24, 58, u);
      px(ctx, dx - 2, dy - 2, 4, 4, 'rgba(249, 115, 22, 0.5)');
      px(ctx, dx - 1, dy - 1, 2, 2, '#FDBA74');
      px(ctx, dx, dy, 1, 1, '#FFFFFF');
    }
    ctx.restore();
  }
}

/**
 * Layer 2 (Outer Solid Chili Skin): Glossy vibrant crimson red Hi-Bit chili skin with crisp outline.
 */
function drawChiliOuterSkin(ctx: CanvasRenderingContext2D): void {
  // Crisp dark pixel silhouette outline first
  for (const s of CHILI_SLICES) {
    px(ctx, s.cx - s.halfW - 1.5, s.y - 1, s.halfW * 2 + 3, 4, '#1B070B');
  }
  // Rich scarlet body + glossy left highlight + deep right shading
  for (const s of CHILI_SLICES) {
    const left = s.cx - s.halfW;
    const totalW = s.halfW * 2;
    px(ctx, left, s.y, totalW, 3, '#DC2626');
    // Deep shade right edge
    const shadeW = Math.max(2, totalW * 0.28);
    px(ctx, s.cx + s.halfW - shadeW, s.y, shadeW, 3, '#991B1B');
    // Bright glossy highlight ribbon left-of-center
    if (s.halfW > 6 && s.y > -46 && s.y < 52) {
      px(ctx, left + 3, s.y, Math.max(2, totalW * 0.14), 3, '#F87171');
      if (s.y > -38 && s.y < 24) {
        px(ctx, left + 5, s.y, 2, 3, '#FECACA');
      }
    }
  }
}

/**
 * Layer 3 (X-Ray Glass Outline): Crisp luminous orange-cyan rim silhouette so the chili shape stays clear.
 */
function drawChiliXRayOutline(
  ctx: CanvasRenderingContext2D,
  weights: { xrayOutlineAlpha: number; xrayGlassTintAlpha: number }
): void {
  // Faint X-Ray glass tint inside contour
  ctx.fillStyle = `rgba(251, 146, 60, ${(weights.xrayGlassTintAlpha * 0.45).toFixed(3)})`;
  for (const s of CHILI_SLICES) {
    px(ctx, s.cx - s.halfW, s.y, s.halfW * 2, 2, ctx.fillStyle);
  }

  // Crisp glowing left & right glass contour pixels
  const edgeColor = `rgba(253, 186, 116, ${(weights.xrayOutlineAlpha * 0.92).toFixed(3)})`;
  for (const s of CHILI_SLICES) {
    px(ctx, s.cx - s.halfW - 1, s.y, 1.5, 2.5, edgeColor);
    px(ctx, s.cx + s.halfW - 0.5, s.y, 1.5, 2.5, edgeColor);
  }
}

// =============================================================================
// MICROSCOPIC ANATOMICAL WORLD (TONGUE PAPILLA -> TRPV1 -> TRIGEMINAL NERVE -> BRAIN)
// =============================================================================

/**
 * Draws a crisp glowing neon-orange pixel KEY-SHAPED Capsaicin molecule (`CAPSAICIN`).
 */
function drawCapsaicinKeyMolecule(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale = 1,
  glowBoost = 1
): void {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(scale, scale);

  // Soft neon orange-red outer glow halo
  ctx.fillStyle = `rgba(249, 115, 22, ${(0.34 * glowBoost).toFixed(2)})`;
  ctx.fillRect(-7, -7, 14, 15);

  // Key bow (hexagonal ring head at top) with crisp dark outline
  drawOutlinedRect(ctx, -4, -6, 8, 6, '#EA580C', '#1A0805');
  px(ctx, -3, -5, 6, 4, '#FB923C');
  px(ctx, -2, -4, 4, 2, '#1A0805'); // keyhole ring center
  px(ctx, -3, -5, 2, 1, '#FEF08A'); // bright specular dot

  // Key blade shaft extending downward + dual molecular teeth (fits TRPV1 pocket!)
  drawOutlinedRect(ctx, -1, 0, 3, 7, '#F97316', '#1A0805');
  px(ctx, 0, 0, 1, 6, '#FEF08A');
  // Key bit teeth on left/right bottom
  drawOutlinedRect(ctx, 2, 3, 3, 2, '#FB923C', '#1A0805');
  drawOutlinedRect(ctx, 2, 6, 2, 2, '#FDE047', '#1A0805');

  ctx.restore();
}

/**
 * Draws the Tongue Papilla X-Ray Cutaway, Phospholipid Membrane, TRPV1 Protein Gate,
 * floating & locking Capsaicin keys, and flooding cyan-yellow `Ca²⁺ / Na⁺` ions!
 */
function drawTongueAndTRPV1(
  ctx: CanvasRenderingContext2D,
  state: ChiliCapsaicinState,
  ambientMolecules: Array<{ x: number; y: number; amp: number; phase: number; scale: number }>,
  ions: Array<{ lane: number; phase: number; isCalcium: boolean }>
): void {
  const memY = CHILI_WORLD.MEMBRANE_Y; // +60

  // 1. Intracellular Nerve Ending Chamber below membrane (y = +64 .. +108)
  const depol = state.ionFlowIntensity;
  const cellGrad = ctx.createLinearGradient(0, memY, 0, 112);
  cellGrad.addColorStop(0, depol > 0.2 ? '#162844' : '#0B1222');
  cellGrad.addColorStop(1, depol > 0.2 ? '#2A1818' : '#070B14');
  ctx.fillStyle = cellGrad;
  ctx.fillRect(-100, memY + 3, 200, 52);

  // Subtle internal nerve depolarization glow radiating beneath open TRPV1
  if (depol > 0.05) {
    const depolPulse = 0.78 + 0.22 * Math.sin(state.simPhase * 3.5);
    const rg = ctx.createRadialGradient(0, memY + 14, 3, 0, memY + 22, 48);
    rg.addColorStop(0, `rgba(56, 189, 248, ${(depol * 0.36 * depolPulse).toFixed(2)})`);
    rg.addColorStop(0.55, `rgba(251, 146, 60, ${(depol * 0.24 * depolPulse).toFixed(2)})`);
    rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(-60, memY + 4, 120, 48);
  }

  // 2. X-Ray Tongue Surface (Papillae) curving gracefully above the nerve membrane (y = +20 .. +38)
  for (let x = -96; x <= 96; x += 2) {
    // Organic rounded tongue papilla bumps
    const hill =
      Math.sin((x + 12) * 0.14) * 5.5 +
      Math.cos((x - 8) * 0.28) * 2.5;
    const topY = Math.round(28 + hill);
    // Crisp dark mucosal outline & layered rose-pink papilla epithelium
    px(ctx, x, topY - 1, 2, 1, '#1E0812');
    px(ctx, x, topY, 2, 3, '#F472B6');
    px(ctx, x, topY + 3, 2, 4, '#DB2777');
    px(ctx, x, topY + 7, 2, 4, '#831843');
    // Faint translucent X-Ray cross-section fade into sub-mucosal cavity
    px(ctx, x, topY + 11, 2, 3, 'rgba(131, 24, 67, 0.35)');
  }

  // 3. Phospholipid Bilayer Nerve Membrane (Left & Right of TRPV1 channel)
  const gateOpen = state.trpv1Open;
  const channelHalf = 11 + gateOpen * 5;
  for (let x = -94; x <= 94; x += 5) {
    if (Math.abs(x) < channelHalf) continue;
    // Upper lipid head
    drawOutlinedRect(ctx, x - 2, memY - 4, 4, 4, '#64748B', '#0B101C');
    px(ctx, x - 1, memY - 3, 2, 1, '#CBD5E1');
    // Hydrophobic lipid tails
    px(ctx, x - 1, memY, 1, 5, '#334155');
    px(ctx, x + 1, memY, 1, 5, '#475569');
    // Lower lipid head
    drawOutlinedRect(ctx, x - 2, memY + 5, 4, 4, '#64748B', '#0B101C');
    px(ctx, x - 1, memY + 6, 2, 1, '#94A3B8');
  }

  // 4. TRPV1 PROTEIN RECEPTOR GATE (Centered at x = 0, y = +60)
  // Color shifts smoothly from cool closed indigo (#6366F1) to hot activated orange-gold (#F97316)!
  const activeHot = gateOpen > 0.15;
  const subunitShift = gateOpen * 5.5;
  const bodyColor = activeHot ? '#EA580C' : '#4F46E5';
  const hiColor = activeHot ? '#FDBA74' : '#818CF8';
  const rimColor = activeHot ? '#FEF08A' : '#C7D2FE';

  // Glowing open pore channel backdrop when TRPV1 opens!
  if (gateOpen > 0.05) {
    const poreW = Math.max(2, Math.round(gateOpen * 12));
    ctx.fillStyle = `rgba(56, 189, 248, ${(gateOpen * 0.42).toFixed(2)})`;
    ctx.fillRect(-Math.round(poreW * 0.5) - 2, memY - 12, poreW + 4, 28);
    ctx.fillStyle = `rgba(254, 240, 138, ${(gateOpen * 0.55).toFixed(2)})`;
    ctx.fillRect(-Math.round(poreW * 0.5), memY - 10, poreW, 24);
  }

  // Left TRPV1 Transmembrane Subunit (with Capsaicin binding keyhole notch on upper-left)
  const leftX = Math.round(-11 - subunitShift);
  drawOutlinedRect(ctx, leftX, memY - 11, 10, 26, bodyColor, '#0B0F1A');
  px(ctx, leftX + 1, memY - 10, 3, 24, hiColor);
  px(ctx, leftX + 2, memY - 9, 1, 18, rimColor);
  // Binding pocket recess glowing amber waiting for Capsaicin key
  px(ctx, leftX - 2, memY - 7, 4, 8, '#0B0F1A');
  px(ctx, leftX - 1, memY - 6, 2, 6, activeHot ? '#FEF08A' : '#F59E0B');

  // Right TRPV1 Transmembrane Subunit
  const rightX = Math.round(1 + subunitShift);
  drawOutlinedRect(ctx, rightX, memY - 11, 10, 26, bodyColor, '#0B0F1A');
  px(ctx, rightX + 6, memY - 10, 3, 24, hiColor);
  px(ctx, rightX + 7, memY - 9, 1, 18, rimColor);

  // Inner seal bar visible ONLY when TRPV1 is tightly shut (<43°C)
  if (gateOpen < 0.25) {
    ctx.save();
    ctx.globalAlpha = 1 - gateOpen / 0.25;
    px(ctx, -2, memY - 4, 4, 12, '#312E81');
    px(ctx, -1, memY - 2, 2, 8, '#A5B4FC');
    ctx.restore();
  }

  // 5. Ion Influx Stream (`Ca²⁺ / Na⁺`) flooding down through the open TRPV1 channel into nerve cell!
  if (state.ionFlowIntensity > 0.02) {
    ctx.save();
    ctx.globalAlpha = state.ionFlowIntensity;
    for (const ion of ions) {
      const u = ((state.progress * 11 + ion.phase) % 1 + 1) % 1;
      const iy = lerp(memY - 16, memY + 38, u);
      // Narrow through channel pore, then fan out inside nerve cell!
      const spread = u < 0.45 ? 1.8 : 1.8 + ((u - 0.45) / 0.55) * 26;
      const ix = ion.lane * spread;
      const coreColor = ion.isCalcium ? '#38BDF8' : '#FACC15';
      const glowColor = ion.isCalcium ? 'rgba(56, 189, 248, 0.45)' : 'rgba(250, 204, 21, 0.45)';
      ctx.fillStyle = glowColor;
      ctx.fillRect(Math.round(ix - 2.5), Math.round(iy - 2.5), 5, 5);
      px(ctx, ix - 1.5, iy - 1.5, 3, 3, coreColor);
      px(ctx, ix - 0.5, iy - 0.5, 1, 1, '#FFFFFF');
    }
    ctx.restore();
  }

  // 6. Floating background Capsaicin molecules slowly drifting in extracellular space
  for (const m of ambientMolecules) {
    const mx = m.x + Math.sin(state.simPhase * 0.45 + m.phase) * m.amp;
    const my = m.y + Math.cos(state.simPhase * 0.35 + m.phase) * 2.5;
    drawCapsaicinKeyMolecule(ctx, mx, my, m.scale, 0.72);
  }

  // 7. Hero Capsaicin Key Molecule gliding smoothly down & LOCKING into the TRPV1 pocket!
  const dockT = state.capsaicinDockT;
  const heroStartX = -22;
  const heroStartY = 34;
  const heroLockX = leftX - 2;
  const heroLockY = memY - 6;
  const hx = lerp(heroStartX, heroLockX, dockT);
  const hy = lerp(heroStartY, heroLockY, dockT);
  drawCapsaicinKeyMolecule(ctx, hx, hy, 1.15, dockT >= 0.99 ? 1.45 : 1.0);
}

/**
 * Draws the Ascending Trigeminal Nerve Fiber (`TRIGEMINAL NERVE`) with segmented myelin sheaths
 * and blazing neon-orange electric Action Potential pulses racing upward into the brain!
 */
function drawTrigeminalNerve(
  ctx: CanvasRenderingContext2D,
  state: ChiliCapsaicinState
): void {
  // Smoothly reveal the ascending Trigeminal Nerve as the camera prepares to pan upward in Phase 4,
  // keeping the dark microscopic background clean & uncluttered during Phases 2–3!
  let nerveVis = 0;
  if (state.progress >= 0.55 && state.progress < 0.61) {
    nerveVis = easeInOutCubic((state.progress - 0.55) / 0.06);
  } else if (state.progress >= 0.61 && state.progress < 0.89) {
    nerveVis = 1;
  } else if (state.progress >= 0.89 && state.progress < 0.94) {
    nerveVis = 1 - easeInOutCubic((state.progress - 0.89) / 0.05);
  }
  if (nerveVis <= 0.01) return;

  const sig = state.nerveSignalIntensity;
  ctx.save();
  ctx.globalAlpha *= nerveVis;

  // Draw crisp segmented pixel myelin blocks along the nerve spine
  const samples = 44;
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const pt = sampleTrigeminalNervePoint(u);
    const isNodeOfRanvier = i % 7 === 0;
    const radius = isNodeOfRanvier ? 3 : 5;

    // Outer dark neural sheath outline
    px(ctx, pt.x - radius - 1, pt.y - radius - 1, (radius + 1) * 2, (radius + 1) * 2, '#0B0F1A');
    // Myelin sheath segment vs exposed orange-tinted Node of Ranvier
    const fill = isNodeOfRanvier
      ? sig > 0.2
        ? '#FB923C'
        : '#64748B'
      : '#334155';
    px(ctx, pt.x - radius, pt.y - radius, radius * 2, radius * 2, fill);
    if (!isNodeOfRanvier) {
      px(ctx, pt.x - radius + 1, pt.y - radius + 1, 2, radius * 2 - 2, '#475569');
    }
    // Inner axon core (illuminates blazing orange-red as signal travels up!)
    px(
      ctx,
      pt.x - 1.5,
      pt.y - 1.5,
      3,
      3,
      sig > 0.25 ? '#EA580C' : '#1E293B'
    );
  }

  // Blazing electric Action Potential Pulses racing rapidly UPWARD along the nerve fiber!
  if (sig > 0.04) {
    ctx.save();
    ctx.globalAlpha *= sig;
    const pulseCount = 5;
    for (let k = 0; k < pulseCount; k++) {
      // Rapid upward travel along u: 0 -> 1
      const uHead = ((state.progress * 14 + k / pulseCount) % 1 + 1) % 1;
      for (let tr = 0; tr < 6; tr++) {
        const u = uHead - tr * 0.022;
        if (u < 0 || u > 1) continue;
        const pt = sampleTrigeminalNervePoint(u);
        const fade = 1 - tr / 6;
        // Soft neon orange glow around electric pulse
        ctx.fillStyle = `rgba(249, 115, 22, ${(fade * 0.55).toFixed(2)})`;
        ctx.fillRect(Math.round(pt.x - 6), Math.round(pt.y - 6), 12, 12);
        // Bright yellow-white electric bolt core
        const sz = tr === 0 ? 5 : 3;
        px(ctx, pt.x - sz * 0.5, pt.y - sz * 0.5, sz, sz, tr < 2 ? '#FEF08A' : '#FB923C');
        if (tr === 0) {
          px(ctx, pt.x - 1, pt.y - 1, 2, 2, '#FFFFFF');
        }
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Draws the Hi-Bit Lateral-Cutaway Pixel Brain with glowing crimson-orange `BRAIN PAIN CENTER`
 * and animated flanking micro body-response icons (cyan sweat droplets & fiery heat aura waves)!
 */
function drawPixelBrainAndResponse(
  ctx: CanvasRenderingContext2D,
  state: ChiliCapsaicinState
): void {
  const bx = CHILI_WORLD.BRAIN_CENTER_X; // +4
  const by = CHILI_WORLD.BRAIN_CENTER_Y; // -88
  const alarm = state.brainAlarmIntensity;
  const pulse = 0.72 + 0.28 * Math.sin(state.simPhase * 5);

  // 1. Brainstem connecting smoothly to incoming Trigeminal Nerve at (0, -54)
  drawOutlinedRect(ctx, -6, -68, 12, 18, '#5B4B8A', '#0B0D18');
  px(ctx, -4, -67, 4, 16, '#7C6BA8');

  // 2. Cerebellum (lower-back lobe)
  drawOutlinedRect(ctx, -30, -72, 24, 16, '#4C3D75', '#0B0D18');
  px(ctx, -28, -68, 20, 2, '#6D5C9E');
  px(ctx, -28, -63, 20, 2, '#6D5C9E');
  px(ctx, -28, -59, 18, 2, '#3B2F5C');

  // 3. Main Cerebral Cortex Silhouette (chunky organic Hi-Bit pixel bands)
  const cortexRows: Array<{ dy: number; x0: number; w: number }> = [
    { dy: -32, x0: -22, w: 46 },
    { dy: -28, x0: -32, w: 66 },
    { dy: -22, x0: -38, w: 78 },
    { dy: -14, x0: -41, w: 84 },
    { dy: -6, x0: -42, w: 85 },
    { dy: 2, x0: -40, w: 80 },
    { dy: 10, x0: -34, w: 70 },
    { dy: 16, x0: -20, w: 48 },
  ];

  // Dark outline silhouette pass
  for (const r of cortexRows) {
    px(ctx, bx + r.x0 - 2, by + r.dy - 1, r.w + 4, 10, '#090B14');
  }
  // Base neural tissue fill (shifts subtly warmer when alarm fires!)
  const baseTissue = alarm > 0.25 ? '#5E3868' : '#4B3E72';
  const hiTissue = alarm > 0.25 ? '#9D507B' : '#7362A3';
  const sulcusLine = '#261E3D';
  for (const r of cortexRows) {
    px(ctx, bx + r.x0, by + r.dy, r.w, 8, baseTissue);
    px(ctx, bx + r.x0 + 2, by + r.dy, r.w - 14, 3, hiTissue);
  }

  // Crisp Hi-Bit gyri/sulci brain folds so the brain silhouette reads unmistakably!
  const folds: Array<[number, number, number, number]> = [
    [-26, -22, 16, 2],
    [-4, -24, 18, 2],
    [18, -16, 14, 2],
    [-32, -10, 14, 2],
    [-12, -12, 2, 14],
    [12, -14, 2, 16],
    [-24, 2, 18, 2],
    [10, 4, 20, 2],
    [-2, -2, 12, 2],
  ];
  for (const [fx, fy, fw, fh] of folds) {
    px(ctx, bx + fx, by + fy, fw, fh, sulcusLine);
  }

  // 4. BRAIN PAIN CENTER (Somatosensory / Insula Hotspot glowing crimson-orange on alarm!)
  const hotspotX = bx + 4;
  const hotspotY = by - 6;
  const hotR = 14 + alarm * 20 * pulse;

  const hGrad = ctx.createRadialGradient(hotspotX, hotspotY, 2, hotspotX, hotspotY, hotR);
  hGrad.addColorStop(0, `rgba(254, 240, 138, ${(0.28 + alarm * 0.72).toFixed(2)})`);
  hGrad.addColorStop(0.42, `rgba(249, 115, 22, ${(0.22 + alarm * 0.68).toFixed(2)})`);
  hGrad.addColorStop(0.75, `rgba(239, 68, 68, ${(alarm * 0.45).toFixed(2)})`);
  hGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(hotspotX - hotR, hotspotY - hotR, hotR * 2, hotR * 2);

  // Crisp glowing pixel core inside pain center
  const coreSz = alarm > 0.3 ? 8 : 4;
  drawOutlinedRect(
    ctx,
    hotspotX - coreSz * 0.5,
    hotspotY - coreSz * 0.5,
    coreSz,
    coreSz,
    alarm > 0.3 ? '#EF4444' : '#F97316',
    '#2B0707'
  );
  px(ctx, hotspotX - 2, hotspotY - 2, 4, 4, alarm > 0.3 ? '#FEF08A' : '#FDBA74');

  // 5. Flanking Micro Body-Response Pixel Icons (Sweat Drops on Left + Heat Aura Waves on Right!)
  if (alarm > 0.08) {
    ctx.save();
    ctx.globalAlpha = alarm;

    // LEFT: Animated cyan Sweat Droplets (3 crisp pixel teardrops dripping downward)
    const dropSpecs = [
      { ox: -56, oy: -18, phase: 0.0 },
      { ox: -49, oy: -4, phase: 0.35 },
      { ox: -59, oy: 8, phase: 0.7 },
    ];
    for (const d of dropSpecs) {
      const u = ((state.progress * 10 + d.phase) % 1 + 1) % 1;
      const dx = bx + d.ox;
      const dy = by + d.oy + u * 10;
      const a = u < 0.75 ? 1 : (1 - u) / 0.25;
      ctx.save();
      ctx.globalAlpha = alarm * a;
      // Teardrop pixel sprite with dark outline
      px(ctx, dx - 1, dy - 4, 2, 2, '#082F49');
      px(ctx, dx - 2, dy - 2, 4, 2, '#082F49');
      px(ctx, dx - 3, dy, 6, 4, '#082F49');
      px(ctx, dx - 2, dy + 4, 4, 1, '#082F49');
      // Bright cyan water fill & specular dot
      px(ctx, dx, dy - 3, 1, 2, '#38BDF8');
      px(ctx, dx - 2, dy, 4, 3, '#38BDF8');
      px(ctx, dx - 1, dy + 1, 2, 2, '#BAE6FD');
      px(ctx, dx - 1, dy, 1, 1, '#FFFFFF');
      ctx.restore();
    }

    // RIGHT: Animated fiery Heat Aura Waves (3 rising wavy orange-red thermal ribbons!)
    for (let w = 0; w < 3; w++) {
      const wxBase = bx + 48 + w * 7;
      for (let seg = 0; seg < 10; seg++) {
        const sy = by + 12 - seg * 3;
        const sway = Math.round(Math.sin(state.simPhase * 4 + seg * 0.65 + w * 1.4) * 2);
        const col = seg < 3 ? '#EF4444' : seg < 7 ? '#FB923C' : '#FDE047';
        px(ctx, wxBase + sway - 1, sy, 4, 2, '#2B0707');
        px(ctx, wxBase + sway, sy, 2, 2, col);
      }
    }

    ctx.restore();
  }
}

// =============================================================================
// HIGH-RES OVERLAY LAYER (Telemetry HUD, Anchored Callouts, Measure, Pulses, Chain Bar)
// =============================================================================

/**
 * Draws the Phase 5 summary pathway diagram bar:
 * `CAPSAICIN → TRPV1 → ION → NERVE → BRAIN` with sequentially lit thermal glow.
 */
function drawCapsaicinChainBar(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  activeNode: number,
  alpha: number
): void {
  if (alpha <= 0.02) return;
  const isSquare = width === height;
  const nodes = ['CAPSAICIN', 'TRPV1', 'ION', 'NERVE', 'BRAIN'];
  const barW = width - (isSquare ? 64 : 72);
  const barH = isSquare ? 64 : 74;
  const left = (width - barW) * 0.5;
  const top = height - barH - (isSquare ? 34 : 74);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = true;

  ctx.fillStyle = 'rgba(14, 10, 18, 0.92)';
  ctx.beginPath();
  ctx.roundRect(left, top, barW, barH, 12);
  ctx.fill();

  ctx.strokeStyle = '#F97316';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(left, top, barW, barH, 12);
  ctx.stroke();

  const stepW = barW / nodes.length;
  for (let i = 0; i < nodes.length; i++) {
    const cx = left + stepW * (i + 0.5);
    const cy = top + barH * 0.5;
    const isLit = i <= activeNode;
    const isCurrent = i === activeNode;

    const pillW = stepW - 22;
    const pillH = barH - 22;
    ctx.fillStyle = isCurrent
      ? 'rgba(239, 68, 68, 0.34)'
      : isLit
        ? 'rgba(249, 115, 22, 0.22)'
        : 'rgba(30, 41, 59, 0.55)';
    ctx.beginPath();
    ctx.roundRect(cx - pillW * 0.5, cy - pillH * 0.5, pillW, pillH, 8);
    ctx.fill();

    ctx.strokeStyle = isCurrent
      ? '#EF4444'
      : isLit
        ? '#FB923C'
        : 'rgba(148, 163, 184, 0.30)';
    ctx.lineWidth = isCurrent ? 2.4 : 1.5;
    ctx.beginPath();
    ctx.roundRect(cx - pillW * 0.5, cy - pillH * 0.5, pillW, pillH, 8);
    ctx.stroke();

    ctx.fillStyle = isCurrent ? '#FEF08A' : isLit ? '#FFEDD5' : '#94A3B8';
    ctx.font = `700 ${isSquare ? 16 : 18}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(nodes[i], cx, cy + 1);

    if (i < nodes.length - 1) {
      const ax = left + stepW * (i + 1);
      ctx.fillStyle = i < activeNode ? '#FACC15' : '#64748B';
      ctx.font = `800 ${isSquare ? 17 : 19}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillText('→', ax, cy + 1);
    }
  }

  ctx.restore();
}

function renderChiliOverlay(
  ctx: CanvasRenderingContext2D,
  config: DioramaConfig,
  bounds: SceneBounds,
  state: ChiliCapsaicinState,
  pixelW: number,
  pixelH: number,
  worldUnitScale: number
): void {
  const showHud = config.showExplainerHud ?? true;
  if (!showHud) return;

  const { width, height } = bounds;
  const isSquare = width === height;
  const cam = isSquare ? CAMERA_1X1 : CAMERA_9X16;
  const project = (wx: number, wy: number) =>
    cam.worldToScreen(wx, wy, state.camera, width, height, worldUnitScale, pixelW, pixelH);

  // 1. High-Res Upper Telemetry HUD (Perceived Heat Gauge + Digital °C Readout + Step Banner 1–5)
  const overThreshold = state.perceivedTempC >= CHILI_WORLD.HEAT_THRESHOLD_C;
  const hud: TelemetryHUDState = {
    badgeText: state.badgeText,
    badgeTone: state.badgeTone,
    speedRatio: state.heatRatio,
    rpm: Math.round(state.perceivedTempC * 10),
    snipsPerSec: 0,
    dialMode: 'heat',
    dialLabel: 'HEAT',
    dialThresholdRatio: HEAT_THRESHOLD_RATIO,
    primaryValueText: state.perceivedTempC.toFixed(1),
    primaryUnitText: '°C',
    secondaryReadoutText: overThreshold ? 'BRAIN: BURN!' : 'REAL: 37.0°C',
    bannerBorderColor: overThreshold ? '#EF4444' : '#F97316',
    stepNumber: state.stepNumber,
    stepTotal: 5,
    stepTitle: state.stepTitle,
    stepSubtitle: state.stepSubtitle,
    accentColor: '#F97316',
    pulseFlash: state.pulseFlash,
  };
  drawTelemetryHUD(ctx, width, height, hud);

  const pulseTime = state.progress * config.exportDuration;

  // 2. Phase 1 Callouts: PLACENTA (DINDING PUTIH) + BIJI (BUKAN SUMBER UTAMA)
  if (state.progress >= 0.065 && state.progress <= 0.175) {
    const fadeIn = clamp01((state.progress - 0.065) / 0.022);
    const fadeOut = clamp01((0.175 - state.progress) / 0.022);
    const alpha = Math.min(fadeIn, fadeOut);

    const placentaPt = project(-4, CHILI_WORLD.PLACENTA_Y);
    const seedPt = project(CHILI_WORLD.SEED_SAMPLE_X, CHILI_WORLD.SEED_SAMPLE_Y);

    drawCallout(
      ctx,
      placentaPt.x,
      placentaPt.y,
      isSquare ? 42 : 46,
      Math.max(isSquare ? 228 : 288, placentaPt.y - (isSquare ? 96 : 165)),
      'PLACENTA (DINDING PUTIH)',
      'PUSAT CAPSAICIN',
      { alpha, accentColor: '#FB923C', align: 'left', pulseTime }
    );

    drawCallout(
      ctx,
      seedPt.x,
      seedPt.y,
      width - (isSquare ? 42 : 46),
      seedPt.y + (isSquare ? 95 : 140),
      'BIJI',
      'BUKAN SUMBER UTAMA',
      { alpha, accentColor: '#94A3B8', align: 'right', pulseTime }
    );
  }

  // 3. Phase 2 Callouts & Thermal Threshold Measure (`TRPV1 RECEPTOR` + `AMBANG PANAS ASLI: 43°C`)
  if (state.progress >= 0.215 && state.progress <= 0.39) {
    const fadeIn = clamp01((state.progress - 0.215) / 0.025);
    const fadeOut = clamp01((0.39 - state.progress) / 0.02);
    const alpha = Math.min(fadeIn, fadeOut);

    const receptorPt = project(8, CHILI_WORLD.TRPV1_Y + 4);
    const molPt = project(
      lerp(-22, -13, state.capsaicinDockT),
      lerp(34, CHILI_WORLD.MEMBRANE_Y - 6, state.capsaicinDockT)
    );

    drawCallout(
      ctx,
      molPt.x,
      molPt.y,
      isSquare ? 44 : 48,
      Math.max(isSquare ? 245 : 310, molPt.y - (isSquare ? 62 : 98)),
      'CAPSAICIN',
      'MOLEKUL KUNCI PEDAS',
      { alpha, accentColor: '#FB923C', align: 'left', pulseTime }
    );

    drawCallout(
      ctx,
      receptorPt.x,
      receptorPt.y,
      width - (isSquare ? 44 : 48),
      receptorPt.y + (isSquare ? 98 : 138),
      'TRPV1 RECEPTOR',
      'GERBANG SENSOR PANAS',
      { alpha, accentColor: '#818CF8', align: 'right', pulseTime }
    );

    // Thermal threshold measurement line (`AMBANG PANAS ASLI: 43°C`) cleanly right of TRPV1
    const mLeft = project(-18, CHILI_WORLD.MEMBRANE_Y + 18);
    const mRight = project(18, CHILI_WORLD.MEMBRANE_Y + 18);
    drawMeasure(ctx, mLeft.x, mLeft.y, mRight.x, mRight.y, 'AMBANG PANAS ASLI: 43°C', {
      alpha,
      color: '#FACC15',
      labelOffsetY: 36,
    });
  }

  // 4. Phase 3: LOCK! Shockwave Pulse + Contrast Callouts (`SUHU MULUT ASLI: 37°C` vs `LAPORAN SARAF: >43°C`)
  if (state.lockPulseProgress > 0 && state.lockPulseProgress < 1) {
    const lockPt = project(-14, CHILI_WORLD.MEMBRANE_Y - 4);
    drawSoundPulse(ctx, lockPt.x, lockPt.y, state.lockPulseProgress, 'LOCK!', {
      maxRadius: isSquare ? 140 : 175,
      color: '#FB923C',
      ringCount: 3,
    });
  }

  if (state.progress >= 0.435 && state.progress <= 0.595) {
    const fadeIn = clamp01((state.progress - 0.435) / 0.025);
    const fadeOut = clamp01((0.595 - state.progress) / 0.025);
    const alpha = Math.min(fadeIn, fadeOut);

    const mouthPt = project(-26, CHILI_WORLD.TONGUE_TOP_Y + 8);
    const nervePt = project(8, CHILI_WORLD.CELL_CENTER_Y);

    drawCallout(
      ctx,
      mouthPt.x,
      mouthPt.y,
      isSquare ? 44 : 48,
      Math.max(isSquare ? 245 : 300, mouthPt.y - (isSquare ? 48 : 82)),
      'SUHU MULUT ASLI: 37°C',
      'NORMAL · TIDAK TERBAKAR',
      { alpha, accentColor: '#34D399', align: 'left', pulseTime }
    );

    drawCallout(
      ctx,
      nervePt.x,
      nervePt.y,
      width - (isSquare ? 44 : 48),
      Math.min(height - (isSquare ? 88 : 130), nervePt.y + (isSquare ? 62 : 108)),
      'LAPORAN SARAF: >43°C',
      'TERBAKAR! (ION Ca²⁺/Na⁺)',
      { alpha, accentColor: '#EF4444', align: 'right', pulseTime }
    );
  }

  // 5. Phase 4: Vertical Pan Callouts (`TRIGEMINAL NERVE` -> `BRAIN PAIN CENTER` + `BURN ALARM!`)
  if (state.progress >= 0.61 && state.progress <= 0.70) {
    const fadeIn = clamp01((state.progress - 0.61) / 0.02);
    const fadeOut = clamp01((0.70 - state.progress) / 0.02);
    const alpha = Math.min(fadeIn, fadeOut);
    const nerveMid = sampleTrigeminalNervePoint(0.52);
    const pt = project(nerveMid.x, nerveMid.y);

    drawCallout(
      ctx,
      pt.x,
      pt.y,
      width - (isSquare ? 44 : 48),
      pt.y - 16,
      'TRIGEMINAL NERVE',
      'PULSA LISTRIK DARURAT',
      { alpha, accentColor: '#FB923C', align: 'right', pulseTime }
    );
  }

  if (state.progress >= 0.705 && state.progress <= 0.825) {
    const fadeIn = clamp01((state.progress - 0.705) / 0.022);
    const fadeOut = clamp01((0.825 - state.progress) / 0.02);
    const alpha = Math.min(fadeIn, fadeOut);
    const brainPt = project(CHILI_WORLD.BRAIN_CENTER_X + 4, CHILI_WORLD.BRAIN_CENTER_Y - 6);

    drawCallout(
      ctx,
      brainPt.x,
      brainPt.y,
      width - (isSquare ? 44 : 48),
      Math.min(height - (isSquare ? 96 : 160), brainPt.y + (isSquare ? 155 : 225)),
      'BRAIN PAIN CENTER',
      'PUNCAK ALARM: 52.0°C',
      { alpha, accentColor: '#EF4444', align: 'right', pulseTime }
    );
  }

  // Expanding BURN ALARM! shockwave rings around Brain Pain Center (offset cleanly above hotspot core)
  if (state.burnAlarmPulseProgress > 0 && state.burnAlarmPulseProgress < 1) {
    const hotPt = project(CHILI_WORLD.BRAIN_CENTER_X + 4, CHILI_WORLD.BRAIN_CENTER_Y - 12);
    drawSoundPulse(ctx, hotPt.x, hotPt.y, state.burnAlarmPulseProgress, 'BURN ALARM!', {
      maxRadius: isSquare ? 155 : 195,
      color: '#EF4444',
      ringCount: 3,
    });
  } else if (state.progress >= 0.75 && state.progress <= 0.825) {
    // Secondary repeating crimson thermal pulse rings while holding 52.0°C peak
    const hotPt = project(CHILI_WORLD.BRAIN_CENTER_X + 4, CHILI_WORLD.BRAIN_CENTER_Y - 6);
    const loopRing = (((state.progress - 0.75) * 18) % 1 + 1) % 1;
    drawSoundPulse(ctx, hotPt.x, hotPt.y, loopRing, undefined, {
      maxRadius: isSquare ? 135 : 170,
      color: '#FB923C',
      ringCount: 2,
    });
  }

  // 6. Phase 5: Glowing Summary Pathway Diagram (`CAPSAICIN -> TRPV1 -> ION -> NERVE -> BRAIN`)
  if (state.progress >= 0.82 && state.progress <= 0.935) {
    const fadeIn = clamp01((state.progress - 0.82) / 0.018);
    const fadeOut = clamp01((0.935 - state.progress) / 0.025);
    drawCapsaicinChainBar(
      ctx,
      width,
      height,
      Math.max(0, state.chainHighlightNode),
      Math.min(fadeIn, fadeOut)
    );
  }
}

// =============================================================================
// RUNTIME STATE & CACHED BUFFERS
// =============================================================================

interface ChiliRuntime extends ThemeRuntimeInstance {
  pixelCanvas: HTMLCanvasElement;
  pixelCtx: CanvasRenderingContext2D;
  ambientMolecules: Array<{ x: number; y: number; amp: number; phase: number; scale: number }>;
  ions: Array<{ lane: number; phase: number; isCalcium: boolean }>;
  lastProgress: number;
  lastState: ChiliCapsaicinState | null;
  lastPixelW: number;
  lastPixelH: number;
  lastWorldScale: number;
}

function createChiliRuntime(): ChiliRuntime {
  const pixelCanvas = document.createElement('canvas');
  pixelCanvas.width = 270;
  pixelCanvas.height = 480;
  const pixelCtx = pixelCanvas.getContext('2d')!;
  pixelCtx.imageSmoothingEnabled = false;

  const rng = createSeededRng(20260809);
  const ambientMolecules: ChiliRuntime['ambientMolecules'] = [
    { x: -46, y: 40, amp: 3.5, phase: 0.4, scale: 0.82 },
    { x: 24, y: 44, amp: 3.0, phase: 1.9, scale: 0.88 },
    { x: 48, y: 38, amp: 4.0, phase: 3.4, scale: 0.78 },
    { x: -34, y: 49, amp: 2.5, phase: 4.8, scale: 0.75 },
  ];

  const ions: ChiliRuntime['ions'] = [];
  for (let i = 0; i < 18; i++) {
    ions.push({
      lane: -1 + rng() * 2,
      phase: i / 18 + rng() * 0.04,
      isCalcium: i % 2 === 0,
    });
  }

  return {
    pixelCanvas,
    pixelCtx,
    ambientMolecules,
    ions,
    lastProgress: -1,
    lastState: null,
    lastPixelW: 270,
    lastPixelH: 480,
    lastWorldScale: 1,
    resetClock() {
      this.lastProgress = -1;
      this.lastState = null;
    },
  };
}

// =============================================================================
// THEME PLUGIN EXPORT — CABAI & RASA PEDAS (2D X-RAY EXPLAINER)
// =============================================================================

// Accelerating neural electric arpeggio pitches (D5 -> F5 -> A5 -> C6 -> D6 -> F6)
const NERVE_ARPEGGIO_NOTES = [587.33, 698.46, 880.0, 1046.5, 1174.66, 1396.91];

export const chiliCapsaicinXrayTheme: ThemePlugin = {
  id: 'chili-capsaicin-xray' as ThemeId,
  label: 'Cabai & Rasa Pedas — 2D X-Ray Explainer',
  subtitle: 'Sains 2D X-Ray · Capsaicin, Reseptor TRPV1 & Alarm Otak 52°C',
  category: 'Edukasi',
  supportsExplainerHud: true,
  keywords: [
    'cabai',
    'cabe',
    'chili',
    'pedas',
    'capsaicin',
    'trpv1',
    'lidah',
    'saraf',
    'otak',
    'panas',
    'xray',
    'x-ray',
    'explainer',
    'sains',
    'biologi',
    'edukasi',
    'slow-mo',
  ],
  defaultWeather: 'none',
  defaultPalette: {
    skyTop: '#1B1115',
    groundBottom: '#070911',
    accentColor: '#F97316',
  },
  defaultCharacterCount: 1,
  minCharacters: 1,
  maxCharacters: 1,
  fixedStoryCharacterLabel: 'X-Ray Sains One-Take',
  defaultFrostedText: '',
  isStoryLoop: true,
  bgmPrompt:
    'sleek science explainer ambient instrumental, subtle pulsing synth, curious electronic plucks, building tension on climax, clean minimal mix, no vocals',
  audio: {
    harmony: {
      // Sleek modern science explainer progression: Dm9 -> Bbmaj7 -> Gm9 -> Asus4
      chords: [
        [50, 57, 60, 64],
        [46, 53, 57, 62],
        [43, 50, 53, 57],
        [45, 52, 55, 62],
      ],
      melodyScale: [62, 65, 69, 72, 74, 76, 77, 81],
      stepMs: 700,
      filterCutoff: 1850,
      padType: 'sine',
      pluckType: 'triangle',
      padGain: 0.08,
      pluckGain: 0.055,
      pluckDuration: 0.85,
      harmonicGain: 0.14,
      shouldPluck: (beatInBar) => beatInBar === 0 || beatInBar === 2 || beatInBar === 3,
      selectMelodyIndex: (beatInBar, chordIdx, step, scaleLen) =>
        (step * 2 + chordIdx + beatInBar) % scaleLen,
    },
    ambientBed: {
      filterType: 'lowpass',
      frequency: 240,
      q: 0.9,
      lfoFrequency: 0.14,
      lfoGain: 45,
      gain: 0.022,
    },
    handleAudioEvent: (event, sfx) => {
      // 1. Crisp bio-mechanical LOCK! click right when Capsaicin binds TRPV1
      if (event.kind === 'trpv1_lock') {
        sfx.playFilteredBurst(sfx.now, 0.045, 'bandpass', 2800, 3.0, 0.20);
        const osc = sfx.ctx.createOscillator();
        const click = sfx.ctx.createOscillator();
        const g = sfx.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(980, sfx.now);
        osc.frequency.exponentialRampToValueAtTime(1480, sfx.now + 0.045);
        click.type = 'sine';
        click.frequency.setValueAtTime(320, sfx.now);
        click.frequency.exponentialRampToValueAtTime(110, sfx.now + 0.06);
        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(0.16, sfx.now + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.09);
        osc.connect(g);
        click.connect(g);
        g.connect(sfx.sfxBus);
        osc.start(sfx.now);
        click.start(sfx.now);
        osc.stop(sfx.now + 0.10);
        click.stop(sfx.now + 0.10);
        return;
      }

      // 2. Smooth shimmering ion-flow rush (Ca²⁺ / Na⁺ flooding nerve terminal)
      if (event.kind === 'ion_rush') {
        sfx.playFilteredBurst(sfx.now, 0.42, 'bandpass', 1900, 1.4, 0.11);
        const osc = sfx.ctx.createOscillator();
        const g = sfx.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, sfx.now);
        osc.frequency.exponentialRampToValueAtTime(1120, sfx.now + 0.35);
        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(0.065, sfx.now + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.42);
        osc.connect(g);
        g.connect(sfx.sfxBus);
        osc.start(sfx.now);
        osc.stop(sfx.now + 0.44);
        return;
      }

      // 3. Accelerating electric arpeggio pulses climbing up the Trigeminal Nerve
      if (event.kind.startsWith('nerve_pulse_')) {
        const idx = Math.min(
          NERVE_ARPEGGIO_NOTES.length - 1,
          Math.max(0, parseInt(event.kind.replace('nerve_pulse_', ''), 10) || 0)
        );
        const freq = NERVE_ARPEGGIO_NOTES[idx];
        const osc = sfx.ctx.createOscillator();
        const sub = sfx.ctx.createOscillator();
        const g = sfx.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, sfx.now);
        sub.type = 'sine';
        sub.frequency.setValueAtTime(freq * 1.5, sfx.now);
        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(0.095 * event.intensity, sfx.now + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.24);
        osc.connect(g);
        sub.connect(g);
        g.connect(sfx.sfxBus);
        osc.start(sfx.now);
        sub.start(sfx.now);
        osc.stop(sfx.now + 0.26);
        sub.stop(sfx.now + 0.26);
        return;
      }

      // 4. Soft heat sizzle / ember hiss + glowing thermal climax at 52.0°C BURN ALARM!
      if (event.kind === 'burn_alarm') {
        sfx.playFilteredBurst(sfx.now, 0.72, 'highpass', 3600, 1.2, 0.095);
        const osc = sfx.ctx.createOscillator();
        const g = sfx.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(440, sfx.now);
        osc.frequency.exponentialRampToValueAtTime(660, sfx.now + 0.16);
        const lp = sfx.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1400, sfx.now);
        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(0.09, sfx.now + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.55);
        osc.connect(lp);
        lp.connect(g);
        g.connect(sfx.sfxBus);
        osc.start(sfx.now);
        osc.stop(sfx.now + 0.58);
      }
    },
  },
  createRuntimeState: createChiliRuntime,
  renderBackdrop(ctx, config, bounds) {
    ctx.fillStyle = config.palette.groundBottom;
    ctx.fillRect(0, 0, bounds.width, bounds.height);
  },
  renderDynamic(ctx, config, bounds, frame, helpers, runtimeBase) {
    const runtime = (runtimeBase as ChiliRuntime | undefined) ?? createChiliRuntime();
    const { width, height } = bounds;
    const isSquare = width === height;
    const progress = ((frame.simTime / config.exportDuration) % 1 + 1) % 1;

    // 1. Evaluate deterministic 5-phase state & dispatch time-dilated Web Audio cues
    const state = evaluateChiliCapsaicinState(progress, config.exportDuration, isSquare);

    if (frame.effectiveDt > 0) {
      const audioEvents = detectChiliAudioEvents(runtime.lastProgress, progress);
      for (const evt of audioEvents) {
        frame.onAudioTrigger?.(evt);
      }
      frame.onContinuousAudio?.({
        motorHumLevel: state.ambientHumLevel,
        motorPitchRatio: state.ambientPitchRatio,
      });
    }
    runtime.lastProgress = progress;

    // 2. Render crisp 2D Hi-Bit Pixel Art onto internal low-res pixel canvas
    const grid = getPixelGridDimensions(config.pixelScale, config.aspectRatio);
    const pw = grid.width;
    const ph = grid.height;
    if (runtime.pixelCanvas.width !== pw || runtime.pixelCanvas.height !== ph) {
      runtime.pixelCanvas.width = pw;
      runtime.pixelCanvas.height = ph;
    }

    const pctx = runtime.pixelCtx;
    pctx.imageSmoothingEnabled = false;
    pctx.clearRect(0, 0, pw, ph);

    // 2a. Warm studio backdrop -> dark contrast microscopic lab
    drawLabBackdrop(pctx, pw, ph, state);

    // 2b. Apply continuous Camera2D world transform inside pixel-art canvas
    const worldUnitScale = isSquare ? (ph / 270) * 0.72 : pw / 270;
    const cam = isSquare ? CAMERA_1X1 : CAMERA_9X16;

    pctx.save();
    cam.applyTransform(pctx, state.camera, pw, ph, worldUnitScale);

    // Layer A: Microscopic Tongue -> TRPV1 -> Trigeminal Nerve -> Pixel Brain
    if (state.bioWorldAlpha > 0.01) {
      pctx.save();
      pctx.globalAlpha = state.bioWorldAlpha;
      drawTrigeminalNerve(pctx, state);
      drawTongueAndTRPV1(pctx, state, runtime.ambientMolecules, runtime.ions);
      drawPixelBrainAndResponse(pctx, state);
      pctx.restore();
    }

    // Layer B: Macro Fresh Red Chili Pepper (Layered X-Ray: Solid Skin -> White Placenta & Seeds)
    if (state.chiliLayerAlpha > 0.01) {
      pctx.save();
      pctx.globalAlpha = state.chiliLayerAlpha;
      pctx.translate(0, CHILI_WORLD.CHILI_CENTER_Y);

      // Grounded dark elliptical shadow beneath chili
      pctx.fillStyle = `rgba(6, 4, 8, ${(0.42 * state.chiliSkinAlpha).toFixed(2)})`;
      pctx.fillRect(-18, 86, 52, 6);

      renderLayeredXRayObject(
        pctx,
        state.chiliSkinAlpha,
        (innerCtx) => drawChiliInternals(innerCtx, state),
        (outerCtx) => drawChiliOuterSkin(outerCtx),
        (xrayCtx, weights) => drawChiliXRayOutline(xrayCtx, weights)
      );

      // Green leafy calyx & curved stalk always crisp on top
      drawChiliStemAndCalyx(pctx);
      pctx.restore();
    }

    pctx.restore();

    // 3. Upscale crisp Hi-Bit pixel art cleanly to full HD resolution (nearest-neighbor!)
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(runtime.pixelCanvas, 0, 0, pw, ph, 0, 0, width, height);
    ctx.restore();

    if (config.weather !== 'none') {
      helpers.drawWeatherLayer(ctx, bounds, config, frame.simTime);
    }
    if (config.frostedText.trim().length > 0) {
      helpers.compositeFrostedText(ctx, config, width, height);
    }

    runtime.lastState = state;
    runtime.lastPixelW = pw;
    runtime.lastPixelH = ph;
    runtime.lastWorldScale = worldUnitScale;
  },
  renderOverlay(ctx, config, bounds, frame, _helpers, runtimeBase) {
    const runtime = runtimeBase as ChiliRuntime | undefined;
    const isSquare = bounds.width === bounds.height;
    const progress = ((frame.simTime / config.exportDuration) % 1 + 1) % 1;
    const grid = getPixelGridDimensions(config.pixelScale, config.aspectRatio);
    const pw = runtime?.lastPixelW ?? grid.width;
    const ph = runtime?.lastPixelH ?? grid.height;
    const worldScale = runtime?.lastWorldScale ?? (isSquare ? (ph / 270) * 0.72 : pw / 270);
    const state =
      runtime?.lastState ??
      evaluateChiliCapsaicinState(progress, config.exportDuration, isSquare);

    renderChiliOverlay(ctx, config, bounds, state, pw, ph, worldScale);
  },
};
