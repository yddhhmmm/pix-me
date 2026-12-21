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

export type HairClipperPhase =
  | 'hook'
  | 'macro_snip'
  | 'xray_yoke'
  | 'energy_pan'
  | 'accel_reassemble';

export interface HairClipperState {
  progress: number; // 0..1
  phase: HairClipperPhase;
  stepNumber: 1 | 2 | 3 | 4 | 5;
  stepTitle: string;
  stepSubtitle: string;
  camera: CameraPose;
  timeScale: number; // 1.0 -> 1/128 -> x2 steps -> 1.0
  speedRatio: number; // 0..1 speedometer needle
  rpm: number; // 7200 -> 56 -> 112 -> ... -> 7200
  snipsPerSec: number; // 240 -> 2 -> ... -> 240
  badgeText: string;
  badgeTone: TimeBadgeTone;
  accelStepIndex: number; // -1 outside ramp, 0..6 during x2 ramp
  accelFlash: number; // 0..1 HUD flash on x2 jump
  mechPhase: number; // strictly monotonic accumulated phase (exact 2*PI multiple at 1.0)
  bladeOffsetX: number; // horizontal linear stroke (-strokeAmp .. +strokeAmp)
  pinAngle: number; // radians
  casingAlpha: number; // 1.0 solid crimson -> 0.12 translucent X-Ray glass
  guardLift: number; // 0 seated on blades .. 1 lifted out of frame
  bgDim: number; // 0 warm barbershop .. 0.88 dark engineering focus
  macroHairProgress: number; // 0..1 strand entering & cut at 0.235
  macroHairCut: boolean;
  snipPulseProgress: number; // 0..1 expanding SNIP! shockwave ring
  energyFlowPulse: number; // 0..1 upward current packet animation
  flowChainHighlight: number; // 0..5 active chain node in Phase 4
  motorHumLevel: number; // 0..1 continuous audio hum level
  motorPitchRatio: number; // 0.15..1.0 pitch drop during slow-mo
}

// Physical mechanical geometry in canonical world units (clipper centered at x=0, y=-114..+112)
export const CLIPPER_WORLD = {
  STILL_TIP_Y: -114,
  MOVING_TIP_Y: -108, // 1.7 MM safety setback (6 world units)
  BLADE_BASE_Y: -86,
  YOKE_CENTER_Y: -62,
  SHAFT_HUB_Y: -56,
  PIN_RADIUS: 6, // 2 MM eccentric radius -> 4 MM total peak-to-peak stroke
  MOTOR_TOP_Y: -36,
  MOTOR_BOT_Y: 34,
  BATTERY_TOP_Y: 42,
  BATTERY_BOT_Y: 102,
} as const;

// Exact synchronized audio trigger milestones (normalized 0..1)
export const CLIPPER_MACRO_SNIP_POINT = 0.235;
export const CLIPPER_ACCEL_STEP_POINTS = [
  0.720, // x2 -> 0112 RPM
  0.748, // x2 -> 0225 RPM
  0.776, // x2 -> 0450 RPM
  0.804, // x2 -> 0900 RPM
  0.832, // x2 -> 1800 RPM
  0.860, // x2 -> 3600 RPM
  0.888, // REAL SPEED -> 7200 RPM
] as const;

const ACCEL_LADDER: ReadonlyArray<{
  start: number;
  timeScale: number;
  rpm: number;
  snips: number;
  badge: string;
  tone: TimeBadgeTone;
}> = [
  { start: 0.720, timeScale: 1 / 64, rpm: 112, snips: 4, badge: 'x2 FASTER!', tone: 'accel' },
  { start: 0.748, timeScale: 1 / 32, rpm: 225, snips: 8, badge: 'x2 FASTER!', tone: 'accel' },
  { start: 0.776, timeScale: 1 / 16, rpm: 450, snips: 15, badge: 'x2 FASTER!', tone: 'accel' },
  { start: 0.804, timeScale: 1 / 8, rpm: 900, snips: 30, badge: 'x2 FASTER!', tone: 'accel' },
  { start: 0.832, timeScale: 1 / 4, rpm: 1800, snips: 60, badge: 'x2 FASTER!', tone: 'accel' },
  { start: 0.860, timeScale: 1 / 2, rpm: 3600, snips: 120, badge: 'x2 FASTER!', tone: 'accel' },
  { start: 0.888, timeScale: 1.0, rpm: 7200, snips: 240, badge: 'REAL SPEED', tone: 'normal' },
];

// Continuous One-Take Camera Keyframes (9:16 vertical & 1:1 square — zero hard cuts, t=0 === t=1)
const CAMERA_KEYFRAMES_9X16: CameraKeyframe[] = [
  { t: 0.00, x: 0, y: -18, zoom: 1.00 }, // Phase 1: Wide barbershop hook
  { t: 0.07, x: 0, y: -26, zoom: 1.08 }, // Subtle push-in as clipper runs
  { t: 0.14, x: 0, y: -74, zoom: 1.56 }, // Guard No.2 lifting off
  { t: 0.18, x: 0, y: -102, zoom: 2.66 }, // Phase 2: Ultra macro blade teeth with generous margin
  { t: 0.31, x: 0, y: -102, zoom: 2.70 }, // Hold macro through SNIP!
  { t: 0.36, x: 0, y: -58, zoom: 2.04 }, // Phase 3: X-Ray Pin & Yoke cutaway
  { t: 0.54, x: 0, y: -56, zoom: 2.04 }, // Study Scotch-yoke kinematics
  { t: 0.60, x: 0, y: 2, zoom: 1.92 }, // Phase 4: Vertical pan past Magnet + Copper Coil
  { t: 0.65, x: 0, y: 60, zoom: 1.94 }, // Reach green Battery at bottom
  { t: 0.72, x: 0, y: -14, zoom: 1.12 }, // Fast upward sweep showing full power chain
  { t: 0.88, x: 0, y: -16, zoom: 1.04 }, // Phase 5: Full X-Ray x2 acceleration climax
  { t: 0.96, x: 0, y: -18, zoom: 1.00 }, // Smooth pull-back + re-assembly
  { t: 1.00, x: 0, y: -18, zoom: 1.00 }, // Exact 0%===100% seamless loop
];

const CAMERA_KEYFRAMES_1X1: CameraKeyframe[] = [
  { t: 0.00, x: 0, y: -16, zoom: 1.00 },
  { t: 0.07, x: 0, y: -24, zoom: 1.08 },
  { t: 0.14, x: 0, y: -72, zoom: 1.52 },
  { t: 0.18, x: 0, y: -100, zoom: 2.55 },
  { t: 0.31, x: 0, y: -100, zoom: 2.60 },
  { t: 0.36, x: 0, y: -56, zoom: 1.82 },
  { t: 0.54, x: 0, y: -54, zoom: 1.80 },
  { t: 0.60, x: 0, y: 4, zoom: 1.66 },
  { t: 0.65, x: 0, y: 58, zoom: 1.68 },
  { t: 0.72, x: 0, y: -14, zoom: 1.08 },
  { t: 0.88, x: 0, y: -16, zoom: 1.02 },
  { t: 0.96, x: 0, y: -16, zoom: 1.00 },
  { t: 1.00, x: 0, y: -16, zoom: 1.00 },
];

const CAMERA_9X16 = new Camera2D(CAMERA_KEYFRAMES_9X16);
const CAMERA_1X1 = new Camera2D(CAMERA_KEYFRAMES_1X1);

// =============================================================================
// PURE TIME-DILATION PROFILE & SEAMLESS CUMULATIVE PHASE TABLE
// =============================================================================

export function sampleClipperTimeScale(progressRaw: number): number {
  const p = ((progressRaw % 1) + 1) % 1;
  // Phase 1: Real Speed (1.0)
  if (p < 0.14) return 1.0;
  // Smooth tape-stop deceleration into 128x slow-mo (0.14 .. 0.18)
  if (p < 0.18) {
    const t = easeInOutCubic((p - 0.14) / 0.04);
    // Logarithmic interpolation feels natural for extreme 128x slow-down
    return Math.pow(2, lerp(0, -7, t));
  }
  // Phases 2, 3, 4: Extreme slow-mo (1/128) so teeth & Scotch-yoke pin are crystal clear
  if (p < 0.72) return 1 / 128;

  // Phase 5: Stepped x2 acceleration ladder back to Real Speed (1.0)
  for (let i = ACCEL_LADDER.length - 1; i >= 0; i--) {
    if (p >= ACCEL_LADDER[i].start) {
      return ACCEL_LADDER[i].timeScale;
    }
  }
  return 1.0;
}

// Effective mechanical angular velocity weighting for smooth visual oscillation:
// Uses a gentle visibility floor in slow-mo so the blade/pin makes ~2.5 clear readable
// revolutions across Phases 2-4 while still speeding up dramatically on every x2 step!
function sampleVisualAngularWeight(p: number): number {
  const ts = sampleClipperTimeScale(p);
  // Real speed (1.0) -> fast electric vibration; 1/128 -> deliberate readable slow-mo
  return 0.035 + Math.pow(ts, 0.58) * 0.965;
}

// Exact integer cycles per duration -> guarantees mechPhase(0) === mechPhase(1) mod 2π!
const PHASE_TABLE_10S = TimeDilation.buildSeamlessPhaseTable(sampleVisualAngularWeight, 44, 1024);
const PHASE_TABLE_15S = TimeDilation.buildSeamlessPhaseTable(sampleVisualAngularWeight, 64, 1024);
const PHASE_TABLE_30S = TimeDilation.buildSeamlessPhaseTable(sampleVisualAngularWeight, 118, 1024);

function getPhaseTable(duration: ExportDuration): Float64Array {
  if (duration === 10) return PHASE_TABLE_10S;
  if (duration === 30) return PHASE_TABLE_30S;
  return PHASE_TABLE_15S;
}

// =============================================================================
// PURE STATE EVALUATOR (100% DETERMINISTIC, SEAMLESS 0% === 100%)
// =============================================================================

export function evaluateHairClipperState(
  progressRaw: number,
  duration: ExportDuration = 30,
  isSquare = false
): HairClipperState {
  const p = ((progressRaw % 1) + 1) % 1;
  const camera = (isSquare ? CAMERA_1X1 : CAMERA_9X16).evaluate(p);
  const timeScale = sampleClipperTimeScale(p);
  const speedRatio = TimeDilation.computeNeedleRatio(timeScale, 1 / 128);
  const mechPhase = TimeDilation.samplePhaseTable(getPhaseTable(duration), p);

  // Scotch-Yoke kinematics: eccentric pin orbits in circle, white yoke translates purely in X
  const pinAngle = mechPhase;
  const bladeOffsetX = Math.sin(pinAngle) * CLIPPER_WORLD.PIN_RADIUS;

  // Phase & Step Metadata
  let phase: HairClipperPhase = 'hook';
  let stepNumber: 1 | 2 | 3 | 4 | 5 = 1;
  let stepTitle = 'REAL SPEED — 7,200 RPM';
  let stepSubtitle = 'Lepas Sisir Pelindung (Guard No.2 • 6 mm)';
  let badgeText = 'REAL SPEED';
  let badgeTone: TimeBadgeTone = 'normal';
  let rpm = Math.round(7200 * timeScale);
  let snipsPerSec = Math.round(240 * timeScale);
  let accelStepIndex = -1;
  let accelFlash = 0;

  if (p < 0.14) {
    phase = 'hook';
    stepNumber = 1;
    stepTitle = 'REAL SPEED — 7,200 RPM';
    stepSubtitle = 'Lepas Sisir Pelindung (Guard No.2 • 6 mm)';
    badgeText = 'REAL SPEED';
    badgeTone = 'normal';
    rpm = 7200;
    snipsPerSec = 240;
  } else if (p < 0.32) {
    phase = 'macro_snip';
    stepNumber = 2;
    stepTitle = 'MACRO GIGI PISAU — 128× SLOW-MO';
    stepSubtitle = 'Pisau Atas Bergeser · Pisau Bawah Diam';
    badgeText = p < 0.17 ? 'SLOWING DOWN' : '128x SLOWER';
    badgeTone = 'slow';
    rpm = Math.max(56, Math.round(7200 * timeScale));
    snipsPerSec = Math.max(2, Math.round(240 * timeScale));
  } else if (p < 0.55) {
    phase = 'xray_yoke';
    stepNumber = 3;
    stepTitle = 'X-RAY — PIN EKSENTRIK & YOKE';
    stepSubtitle = 'Gerak Putar Motor -> Bolak-Balik Lurus (2→4 mm)';
    badgeText = '128x SLOWER';
    badgeTone = 'slow';
    rpm = 56;
    snipsPerSec = 2;
  } else if (p < 0.72) {
    phase = 'energy_pan';
    stepNumber = 4;
    stepTitle = 'ALIRAN ENERGI INTERNAL';
    stepSubtitle = 'Battery -> Motor -> Pin -> Yoke -> Blade';
    badgeText = '128x SLOWER';
    badgeTone = 'slow';
    rpm = 56;
    snipsPerSec = 2;
  } else {
    phase = 'accel_reassemble';
    stepNumber = 5;
    stepTitle = 'AKSELERASI x2 -> REAL SPEED';
    stepSubtitle = '7,200 RPM · 240 Potongan / Detik';

    for (let i = ACCEL_LADDER.length - 1; i >= 0; i--) {
      if (p >= ACCEL_LADDER[i].start) {
        const step = ACCEL_LADDER[i];
        accelStepIndex = i;
        rpm = step.rpm;
        snipsPerSec = step.snips;
        badgeText = step.badge;
        badgeTone = step.tone;
        const sinceStep = p - step.start;
        accelFlash = step.tone === 'accel' ? clamp01(1 - sinceStep / 0.016) : 0;
        break;
      }
    }
    if (p >= 0.91) {
      stepTitle = 'REAL SPEED — RE-ASSEMBLY';
      stepSubtitle = 'Casing & Guard Kembali Terpasang Mulus';
    }
  }

  // Guard comb lift (0 = seated on blades, 1 = slid up out of view)
  let guardLift = 0;
  if (p >= 0.055 && p < 0.135) {
    guardLift = easeInOutCubic((p - 0.055) / 0.08);
  } else if (p >= 0.135 && p < 0.915) {
    guardLift = 1;
  } else if (p >= 0.915 && p < 0.985) {
    guardLift = 1 - easeInOutCubic((p - 0.915) / 0.07);
  }

  // X-Ray Casing Alpha (1.0 solid crimson -> 0.12 translucent X-Ray glass -> 1.0 solid)
  let casingAlpha = 1.0;
  if (p >= 0.32 && p < 0.375) {
    casingAlpha = lerp(1.0, 0.12, easeInOutCubic((p - 0.32) / 0.055));
  } else if (p >= 0.375 && p < 0.895) {
    casingAlpha = 0.12;
  } else if (p >= 0.895 && p < 0.96) {
    casingAlpha = lerp(0.12, 1.0, easeInOutCubic((p - 0.895) / 0.065));
  }

  // Background dim (0 = warm barbershop, 0.88 = crisp dark blueprint focus)
  let bgDim = 0;
  if (p >= 0.13 && p < 0.185) {
    bgDim = lerp(0, 0.88, easeInOutCubic((p - 0.13) / 0.055));
  } else if (p >= 0.185 && p < 0.90) {
    bgDim = 0.88;
  } else if (p >= 0.90 && p < 0.975) {
    bgDim = lerp(0.88, 0, easeInOutCubic((p - 0.90) / 0.075));
  }

  // Macro hair strand animation & SNIP! shockwave ring
  const macroHairProgress =
    p >= 0.16 && p <= 0.315 ? clamp01((p - 0.16) / (0.315 - 0.16)) : 0;
  const macroHairCut = p >= CLIPPER_MACRO_SNIP_POINT && p <= 0.32;
  const snipPulseProgress =
    p >= CLIPPER_MACRO_SNIP_POINT && p <= CLIPPER_MACRO_SNIP_POINT + 0.065
      ? clamp01((p - CLIPPER_MACRO_SNIP_POINT) / 0.065)
      : 0;

  // Upward electrical flow animation & Phase 4 chain node highlight (0..4: Battery->Motor->Pin->Yoke->Blade)
  const energyFlowPulse = ((p * 10) % 1 + 1) % 1;
  const flowChainHighlight =
    p >= 0.65 && p <= 0.73
      ? Math.min(4, Math.floor(((p - 0.65) / 0.08) * 5))
      : -1;

  // Continuous audio motor hum modulation synced directly to timeScale!
  const motorPitchRatio = 0.14 + speedRatio * 0.86;
  const motorHumLevel =
    p < 0.14 || p >= 0.888
      ? 0.82
      : p < 0.72
        ? 0.36
        : 0.42 + speedRatio * 0.48;

  return {
    progress: p,
    phase,
    stepNumber,
    stepTitle,
    stepSubtitle,
    camera,
    timeScale,
    speedRatio,
    rpm,
    snipsPerSec,
    badgeText,
    badgeTone,
    accelStepIndex,
    accelFlash,
    mechPhase,
    bladeOffsetX,
    pinAngle,
    casingAlpha,
    guardLift,
    bgDim,
    macroHairProgress,
    macroHairCut,
    snipPulseProgress,
    energyFlowPulse,
    flowChainHighlight,
    motorHumLevel,
    motorPitchRatio,
  };
}

/**
 * Detects frame-accurate synchronized mechanical snip clicks & rising x2 acceleration arpeggio cues.
 */
export function detectHairClipperAudioEvents(
  prevProgress: number,
  nextProgress: number,
  duration: ExportDuration = 30
): ThemeAudioEvent[] {
  if (prevProgress < 0) return [];
  const events: ThemeAudioEvent[] = [];

  const crossed = (threshold: number): boolean => {
    if (nextProgress >= prevProgress) {
      return prevProgress < threshold && nextProgress >= threshold;
    }
    return prevProgress < threshold || nextProgress >= threshold;
  };

  // Macro hair SNIP! impact
  if (crossed(CLIPPER_MACRO_SNIP_POINT)) {
    events.push({ kind: 'macro_snip', intensity: 1.0 });
  }

  // Rising x2 FASTER! acceleration steps (each raises pitch by one musical step/octave)
  for (let i = 0; i < CLIPPER_ACCEL_STEP_POINTS.length; i++) {
    if (crossed(CLIPPER_ACCEL_STEP_POINTS[i])) {
      events.push({ kind: `accel_step_${i}`, intensity: 0.72 + i * 0.04 });
    }
  }

  // Mechanical blade snip ticks synced to blade reversals (half-cycle crossings of mechPhase)
  const table = getPhaseTable(duration);
  const prevPhase = TimeDilation.samplePhaseTable(table, prevProgress);
  const nextPhase = TimeDilation.samplePhaseTable(table, nextProgress);
  if (nextPhase >= prevPhase) {
    const prevHalf = Math.floor(prevPhase / Math.PI);
    const nextHalf = Math.floor(nextPhase / Math.PI);
    if (nextHalf > prevHalf) {
      // Emit crisp percussive snip ticks clearly during slow-mo & acceleration ramp (avoid over-spam at full buzz)
      const st = evaluateHairClipperState(nextProgress, duration, false);
      if (st.progress >= 0.17 && st.progress <= 0.90) {
        events.push({
          kind: 'blade_tick',
          intensity: 0.32 + st.speedRatio * 0.55,
        });
      }
    }
  }

  return events;
}

// =============================================================================
// HI-BIT 2D PIXEL ART PAINTERS (Sharp nearest-neighbor pixel blocks & clean outlines)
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
  outline = '#141821'
): void {
  px(ctx, x - 1, y - 1, w + 2, h + 2, outline);
  px(ctx, x, y, w, h, fill);
}

/**
 * Draws the warm barbershop background (wood paneling, classic spinning barber pole on left,
 * subtle warm pendant glow & counter shelf) + smooth dimming overlay into dark engineering blueprint mode.
 */
function drawBarbershopBackdrop(
  ctx: CanvasRenderingContext2D,
  pw: number,
  ph: number,
  state: HairClipperState
): void {
  // 1. Warm barbershop wall paneling (visible in Phase 1 & Phase 5 re-assembly)
  const wallGrad = ctx.createLinearGradient(0, 0, 0, ph);
  wallGrad.addColorStop(0, '#3D271E');
  wallGrad.addColorStop(0.55, '#593A2B');
  wallGrad.addColorStop(0.84, '#3F281E');
  wallGrad.addColorStop(1, '#261812');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, pw, ph);

  // Subtle vertical wood planks
  const plankW = Math.max(12, Math.round(pw / 12));
  for (let x = 0; x < pw; x += plankW) {
    ctx.fillStyle = 'rgba(20, 11, 7, 0.24)';
    ctx.fillRect(x, 0, 1, ph);
    ctx.fillStyle = 'rgba(255, 214, 165, 0.05)';
    ctx.fillRect(x + 1, 0, 1, ph);
  }

  // Warm overhead Edison lamp glow behind clipper
  const lampGrad = ctx.createRadialGradient(pw * 0.5, ph * 0.34, 8, pw * 0.5, ph * 0.34, pw * 0.62);
  lampGrad.addColorStop(0, 'rgba(255, 206, 134, 0.30)');
  lampGrad.addColorStop(0.5, 'rgba(245, 158, 72, 0.10)');
  lampGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = lampGrad;
  ctx.fillRect(0, 0, pw, ph);

  // Classic retro pixel barber pole softly positioned on left background wall
  const poleW = Math.max(10, Math.round(pw * 0.055));
  const poleH = Math.round(ph * 0.24);
  const poleX = Math.round(pw * 0.11);
  const poleY = Math.round(ph * 0.34);
  const poleShift = Math.floor(state.progress * 96) % 12;

  ctx.save();
  ctx.globalAlpha = 0.58 * (1 - state.bgDim * 0.85);
  px(ctx, poleX - 2, poleY - 5, poleW + 4, 5, '#CBD5E1');
  px(ctx, poleX - 2, poleY + poleH, poleW + 4, 5, '#CBD5E1');
  px(ctx, poleX, poleY, poleW, poleH, '#F8FAFC');
  for (let y = 0; y < poleH; y++) {
    const band = (y + poleShift) % 12;
    if (band < 4) {
      px(ctx, poleX, poleY + y, poleW, 1, '#DC2626');
    } else if (band >= 6 && band < 10) {
      px(ctx, poleX, poleY + y, poleW, 1, '#2563EB');
    }
  }
  // Glass specular highlight stripe
  px(ctx, poleX + 2, poleY, 2, poleH, 'rgba(255,255,255,0.45)');
  ctx.restore();

  // Barbershop wood counter ledge near bottom
  const shelfY = Math.round(ph * 0.83);
  px(ctx, 0, shelfY, pw, 3, '#7C4D33');
  px(ctx, 0, shelfY + 3, pw, ph - shelfY, '#2B1A13');

  // 2. Smooth darken into crisp dark blueprint focus backdrop during Phases 2-4
  if (state.bgDim > 0.01) {
    ctx.fillStyle = `rgba(9, 14, 24, ${(state.bgDim * 0.94).toFixed(3)})`;
    ctx.fillRect(0, 0, pw, ph);

    // Subtle crisp blueprint engineering grid lines inside darkened focus mode
    ctx.save();
    ctx.globalAlpha = state.bgDim * 0.22;
    const gridStep = Math.max(12, Math.round(pw / 18));
    ctx.fillStyle = '#38BDF8';
    for (let gx = 0; gx < pw; gx += gridStep) {
      ctx.fillRect(gx, 0, 1, ph);
    }
    for (let gy = 0; gy < ph; gy += gridStep) {
      ctx.fillRect(0, gy, pw, 1);
    }
    ctx.restore();
  }
}

/**
 * Draws the metallic stationary Still Blade (bottom) and oscillating Moving Blade (top, 1.7 MM recessed).
 */
function drawClipperBlades(
  ctx: CanvasRenderingContext2D,
  state: HairClipperState
): void {
  const stillTop = CLIPPER_WORLD.STILL_TIP_Y; // -114
  const movingTop = CLIPPER_WORLD.MOVING_TIP_Y; // -108 (6 units = 1.7 MM behind still tips)
  const baseY = CLIPPER_WORLD.BLADE_BASE_Y; // -86
  const moveDx = state.bladeOffsetX;

  // --- 1. STILL BLADE (Bottom Fixed Steel Comb — 13 crisp pixel teeth) ---
  // Mounting plate
  drawOutlinedRect(ctx, -35, baseY - 12, 70, 13, '#64748B', '#0F172A');
  px(ctx, -34, baseY - 11, 68, 3, '#94A3B8');
  px(ctx, -34, baseY - 3, 68, 3, '#475569');

  // Fixed comb teeth extending up to STILL_TIP_Y (-114)
  const stillTeeth = 13;
  const pitch = 5; // 5 world units per tooth
  const startX = -((stillTeeth - 1) * pitch) * 0.5;
  for (let i = 0; i < stillTeeth; i++) {
    const tx = Math.round(startX + i * pitch);
    px(ctx, tx - 2, stillTop - 1, 4, baseY - 11 - stillTop + 1, '#0F172A');
    px(ctx, tx - 1, stillTop, 2, baseY - 11 - stillTop, '#94A3B8');
    px(ctx, tx - 1, stillTop, 1, baseY - 11 - stillTop, '#CBD5E1');
    // Rounded safety tip pixel
    px(ctx, tx - 1, stillTop, 2, 2, '#E2E8F0');
  }

  // Two steel mounting screws on still blade base
  for (const sx of [-20, 20]) {
    drawOutlinedRect(ctx, sx - 2, baseY - 8, 4, 4, '#CBD5E1', '#0F172A');
    px(ctx, sx - 1, baseY - 7, 2, 1, '#475569');
  }

  // --- 2. MOVING BLADE (Top Oscillating Cutter — recessed 1.7 MM behind still blade tips) ---
  ctx.save();
  ctx.translate(moveDx, 0);

  // Moving blade carriage bar
  drawOutlinedRect(ctx, -30, baseY - 9, 60, 10, '#CBD5E1', '#0F172A');
  px(ctx, -29, baseY - 8, 58, 2, '#F8FAFC');
  px(ctx, -29, baseY - 2, 58, 2, '#64748B');

  // 11 razor-bevel moving teeth
  const movTeeth = 11;
  const mStartX = -((movTeeth - 1) * pitch) * 0.5;
  for (let i = 0; i < movTeeth; i++) {
    const tx = Math.round(mStartX + i * pitch);
    px(ctx, tx - 2, movingTop - 1, 4, baseY - 8 - movingTop + 1, '#0F172A');
    px(ctx, tx - 1, movingTop, 2, baseY - 8 - movingTop, '#E2E8F0');
    px(ctx, tx - 1, movingTop, 1, baseY - 8 - movingTop, '#FFFFFF');
    // Sharp gold-steel cutting bevel tip
    px(ctx, tx - 1, movingTop, 2, 2, '#FEF08A');
  }

  // Center guide bridge connecting moving blade down to white Yoke
  drawOutlinedRect(ctx, -10, baseY - 2, 20, 6, '#E2E8F0', '#0F172A');

  ctx.restore();
}

/**
 * Draws the detachable black/charcoal plastic guard comb ("GUARD NO.2 • 6 MM").
 */
function drawGuardComb(
  ctx: CanvasRenderingContext2D,
  guardLift: number
): void {
  if (guardLift >= 0.995) return;

  const liftY = -guardLift * 96;
  const alpha = clamp01(1 - Math.max(0, (guardLift - 0.72) / 0.28));

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(0, liftY);

  // Comb body clipping over blades
  drawOutlinedRect(ctx, -37, -101, 74, 22, '#1E293B', '#090D14');
  px(ctx, -36, -100, 72, 3, '#475569');
  px(ctx, -36, -82, 72, 3, '#0F172A');

  // Embossed "NO.2" silver badge stripe on comb base
  px(ctx, -16, -93, 32, 7, '#334155');
  px(ctx, -14, -91, 28, 3, '#94A3B8');

  // Long protective 6mm guard comb prongs
  for (let i = 0; i < 11; i++) {
    const tx = -30 + i * 6;
    px(ctx, tx - 2, -125, 4, 25, '#090D14');
    px(ctx, tx - 1, -124, 2, 24, '#334155');
    px(ctx, tx - 1, -124, 1, 22, '#64748B');
  }

  ctx.restore();
}

/**
 * Draws Layer 1: Complete Internal Engineering Mechanism
 * (Green Li-Ion Battery -> Copper Wire Energy Pulses -> DC Motor Magnet & Spinning Copper Coil
 * -> Brass Off-Center Eccentric Pin with dashed orbit -> White Yoke linear cam follower).
 */
function drawClipperInternals(
  ctx: CanvasRenderingContext2D,
  state: HairClipperState
): void {
  // Inner structural chassis cavity
  drawOutlinedRect(ctx, -32, -84, 64, 194, '#111827', '#090D14');
  px(ctx, -30, -82, 60, 190, '#162032');

  // Subtle internal mounting ribs
  px(ctx, -30, -40, 60, 2, '#1E293B');
  px(ctx, -30, 36, 60, 2, '#1E293B');

  // --- 1. GREEN LI-ION BATTERY (Bottom: y = +42 .. +102) ---
  const batTop = CLIPPER_WORLD.BATTERY_TOP_Y;
  const batH = CLIPPER_WORLD.BATTERY_BOT_Y - batTop;
  // Silver positive terminal cap on top of battery
  drawOutlinedRect(ctx, -7, batTop - 5, 14, 5, '#CBD5E1', '#0F172A');
  px(ctx, -6, batTop - 4, 12, 2, '#F8FAFC');

  // Emerald green cylindrical cell body with crisp pixel shading
  drawOutlinedRect(ctx, -19, batTop, 38, batH, '#16A34A', '#0A1610');
  px(ctx, -18, batTop + 1, 6, batH - 2, '#4ADE80'); // specular ridge left
  px(ctx, -12, batTop + 1, 4, batH - 2, '#22C55E');
  px(ctx, 11, batTop + 1, 7, batH - 2, '#15803D'); // deep shade right
  // Crisp "+" polarity icon & charge indicator bars
  px(ctx, -3, batTop + 8, 6, 2, '#DCFCE7');
  px(ctx, -1, batTop + 6, 2, 6, '#DCFCE7');
  for (let b = 0; b < 3; b++) {
    const glow = 0.65 + 0.35 * Math.sin(state.progress * Math.PI * 16 + b * 1.4);
    ctx.fillStyle = `rgba(187, 247, 208, ${glow.toFixed(2)})`;
    ctx.fillRect(-10, batTop + 26 + b * 8, 20, 4);
  }
  // Bottom negative silver base plate
  px(ctx, -18, batTop + batH - 4, 36, 3, '#94A3B8');

  // --- 2. POWER WIRES & UPWARD ELECTRIC CURRENT PULSES (Battery -> Motor Brushes) ---
  // Left (Red +) and Right (Cyan/Blue -) copper bus wires
  px(ctx, -26, 24, 3, 28, '#DC2626');
  px(ctx, -26, 49, 9, 3, '#DC2626');
  px(ctx, -26, 24, 10, 3, '#DC2626');

  px(ctx, 23, 24, 3, 28, '#0284C7');
  px(ctx, 17, 49, 9, 3, '#0284C7');
  px(ctx, 16, 24, 10, 3, '#0284C7');

  // Luminous energy packets flowing UPWARD along wires from Battery into Motor!
  for (let k = 0; k < 3; k++) {
    const u = (state.energyFlowPulse + k / 3) % 1;
    const py = Math.round(lerp(50, 24, u));
    px(ctx, -27, py - 1, 5, 4, '#FDE047');
    px(ctx, -26, py, 3, 2, '#FFFFFF');
    px(ctx, 22, py - 1, 5, 4, '#38BDF8');
    px(ctx, 23, py, 3, 2, '#FFFFFF');
  }

  // --- 3. DC ELECTRIC MOTOR (MAGNET + SPINNING COPPER COIL: y = -36 .. +34) ---
  const mTop = CLIPPER_WORLD.MOTOR_TOP_Y;
  const mBot = CLIPPER_WORLD.MOTOR_BOT_Y;
  const mH = mBot - mTop;

  // Outer steel motor can
  drawOutlinedRect(ctx, -24, mTop, 48, mH, '#334155', '#0B1120');
  px(ctx, -22, mTop + 2, 44, mH - 4, '#1E293B');

  // Curved Permanent Stator MAGNETS on left (North Red) & right (South Blue)
  drawOutlinedRect(ctx, -22, mTop + 6, 8, mH - 18, '#DC2626', '#0F172A');
  px(ctx, -21, mTop + 7, 2, mH - 20, '#F87171');
  drawOutlinedRect(ctx, 14, mTop + 6, 8, mH - 18, '#2563EB', '#0F172A');
  px(ctx, 15, mTop + 7, 2, mH - 20, '#60A5FA');

  // Spinning Copper Coil Armature (animated winding lines synced to pinAngle!)
  const coilX = -12;
  const coilY = mTop + 8;
  const coilW = 24;
  const coilH = mH - 24;
  drawOutlinedRect(ctx, coilX, coilY, coilW, coilH, '#B45309', '#0F172A');

  // Copper wire windings scrolling vertically/horizontally to visually convey rotor spin
  const spinShift = ((state.pinAngle / (Math.PI * 2)) * 12) % 4;
  for (let row = 0; row < coilH - 2; row += 3) {
    const bright = (Math.floor(row + spinShift) % 6) < 2;
    px(ctx, coilX + 1, coilY + 1 + row, coilW - 2, 2, bright ? '#F59E0B' : '#D97706');
  }
  // Center spinning iron rotor slot highlight
  const slotX = Math.round(Math.sin(state.pinAngle) * 7);
  px(ctx, slotX - 2, coilY + 1, 4, coilH - 2, '#64748B');
  px(ctx, slotX - 1, coilY + 1, 2, coilH - 2, '#CBD5E1');
  // Luminous electric shimmer across copper coil
  const coilGlow = 0.25 + 0.25 * Math.sin(state.progress * Math.PI * 24);
  ctx.fillStyle = `rgba(253, 224, 71, ${coilGlow.toFixed(2)})`;
  ctx.fillRect(coilX, coilY, coilW, coilH);

  // Commutator copper ring + carbon brushes + live electric sparks at motor base
  drawOutlinedRect(ctx, -7, mBot - 13, 14, 10, '#D97706', '#0F172A');
  px(ctx, -5, mBot - 12, 10, 8, '#F59E0B');
  px(ctx, -14, mBot - 11, 6, 6, '#475569');
  px(ctx, 8, mBot - 11, 6, 6, '#475569');
  // Electric sparks flickering at commutator brushes
  const sparkOn = Math.sin(state.pinAngle * 3) > 0.2;
  if (sparkOn) {
    px(ctx, -9, mBot - 10, 3, 3, '#38BDF8');
    px(ctx, -8, mBot - 9, 1, 1, '#FFFFFF');
    px(ctx, 6, mBot - 8, 3, 3, '#FDE047');
    px(ctx, 7, mBot - 7, 1, 1, '#FFFFFF');
  }

  // Motor steel drive shaft extending upward to the Eccentric Pin Hub
  drawOutlinedRect(ctx, -3, CLIPPER_WORLD.SHAFT_HUB_Y, 6, mTop - CLIPPER_WORLD.SHAFT_HUB_Y + 2, '#94A3B8', '#0F172A');
  px(ctx, -2, CLIPPER_WORLD.SHAFT_HUB_Y, 2, mTop - CLIPPER_WORLD.SHAFT_HUB_Y, '#E2E8F0');

  // --- 4. WHITE NYLON YOKE (Linear Cam Follower attached to Moving Blade) ---
  const hubY = CLIPPER_WORLD.SHAFT_HUB_Y; // -56
  const yokeDx = state.bladeOffsetX;

  ctx.save();
  ctx.translate(yokeDx, 0);
  // Yoke body bridging Moving Blade (-84) down around the eccentric pin (-44)
  drawOutlinedRect(ctx, -18, -83, 36, 12, '#F1F5F9', '#0F172A');
  px(ctx, -17, -82, 34, 3, '#FFFFFF');
  // Left & Right vertical fork arms forming the central vertical cam slot!
  drawOutlinedRect(ctx, -13, -72, 8, 28, '#F1F5F9', '#0F172A');
  px(ctx, -12, -71, 3, 26, '#FFFFFF');
  drawOutlinedRect(ctx, 5, -72, 8, 28, '#F1F5F9', '#0F172A');
  px(ctx, 6, -71, 3, 26, '#FFFFFF');
  // Bottom Yoke bridge closing the slot cleanly
  drawOutlinedRect(ctx, -13, -46, 26, 6, '#CBD5E1', '#0F172A');
  // Dark vertical slot recess interior
  px(ctx, -4, -71, 8, 25, '#0F172A');
  ctx.restore();

  // --- 5. ECCENTRIC CAM HUB & OFF-CENTER BRASS PIN (Scotch-Yoke Rotary Drive) ---
  // Dashed circular orbit path of the off-center pin (crystal clear engineering visual!)
  const r = CLIPPER_WORLD.PIN_RADIUS; // 6 world units
  const orbitDots = 16;
  for (let i = 0; i < orbitDots; i++) {
    if (i % 2 !== 0) continue;
    const a = (i / orbitDots) * Math.PI * 2;
    px(ctx, Math.round(Math.sin(a) * r), Math.round(hubY - Math.cos(a) * r), 1, 1, '#38BDF8');
  }

  // Center shaft pivot dot
  px(ctx, -2, hubY - 2, 4, 4, '#64748B');
  px(ctx, -1, hubY - 1, 2, 2, '#E2E8F0');

  // Brass crank arm & Off-Center Pin riding smoothly inside the Yoke vertical slot!
  const pinX = Math.sin(state.pinAngle) * r;
  const pinY = hubY - Math.cos(state.pinAngle) * r;

  // Crank link connecting center shaft to pin
  ctx.strokeStyle = '#D97706';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, hubY);
  ctx.lineTo(pinX, pinY);
  ctx.stroke();

  // Off-Center Brass Cam Pin (bright gold with crisp dark outline)
  drawOutlinedRect(ctx, pinX - 3, pinY - 3, 6, 6, '#F59E0B', '#0F172A');
  px(ctx, pinX - 2, pinY - 2, 3, 3, '#FEF08A');
  px(ctx, pinX - 1, pinY - 1, 1, 1, '#FFFFFF');
}

/**
 * Draws Layer 2: Solid Crimson-Red & Brushed-Silver Barbershop Clipper Outer Casing.
 */
function drawClipperOuterCasing(
  ctx: CanvasRenderingContext2D,
  accentColor: string
): void {
  // Outer tapered crimson body with clean pixel silhouette & dark outline
  // Upper silver blade collar
  drawOutlinedRect(ctx, -35, -86, 70, 12, '#CBD5E1', '#0F172A');
  px(ctx, -34, -85, 18, 10, '#F1F5F9');
  px(ctx, 18, -85, 16, 10, '#64748B');

  // Main upper crimson shell (y = -74 .. +48)
  drawOutlinedRect(ctx, -36, -74, 72, 124, '#DC2626', '#140B0D');
  // Glossy left highlight bevel
  px(ctx, -33, -72, 11, 120, '#EF4444');
  px(ctx, -30, -70, 4, 116, '#FCA5A5');
  // Deep right shaded contour
  px(ctx, 21, -72, 14, 120, '#991B1B');
  px(ctx, 29, -72, 6, 120, '#7F1D1D');

  // Lower tapered ergonomic handle (y = +50 .. +112)
  drawOutlinedRect(ctx, -31, 50, 62, 62, '#DC2626', '#140B0D');
  px(ctx, -28, 51, 9, 59, '#EF4444');
  px(ctx, -26, 52, 3, 57, '#FCA5A5');
  px(ctx, 17, 51, 13, 59, '#991B1B');

  // Silver center racing emblem & grip stripes
  drawOutlinedRect(ctx, -18, -28, 36, 48, '#B91C1C', '#7F1D1D');
  px(ctx, -15, -24, 30, 5, '#E2E8F0');
  px(ctx, -15, -16, 30, 2, accentColor);
  // Textured grip ribs
  for (let g = 0; g < 6; g++) {
    px(ctx, -14, -4 + g * 5, 28, 2, '#7F1D1D');
    px(ctx, -14, -3 + g * 5, 28, 1, '#EF4444');
  }

  // Ergonomic side rubber grip & chrome power slide switch on left side
  drawOutlinedRect(ctx, -40, -52, 6, 34, '#1E293B', '#090D14');
  drawOutlinedRect(ctx, -41, -48, 7, 13, '#E2E8F0', '#090D14');
  px(ctx, -40, -46, 2, 9, '#FFFFFF');
  // Green ON power LED dot on casing front
  px(ctx, -24, -58, 4, 4, '#22C55E');
  px(ctx, -23, -57, 2, 2, '#DCFCE7');

  // Taper lever chrome handle on right side
  drawOutlinedRect(ctx, 35, -70, 7, 24, '#CBD5E1', '#0F172A');
  px(ctx, 36, -69, 3, 22, '#F8FAFC');

  // Bottom chrome end-cap & hanging loop
  drawOutlinedRect(ctx, -26, 110, 52, 7, '#CBD5E1', '#0F172A');
  px(ctx, -25, 111, 20, 5, '#F8FAFC');
  drawOutlinedRect(ctx, -8, 117, 16, 5, '#64748B', '#0F172A');
}

/**
 * Draws the translucent X-Ray glass shell outline over the exposed internal mechanism.
 */
function drawClipperXRayOutline(
  ctx: CanvasRenderingContext2D,
  weights: { xrayOutlineAlpha: number; xrayGlassTintAlpha: number }
): void {
  // Subtle frosted cyan-tinted X-Ray glass sheen
  ctx.fillStyle = `rgba(56, 189, 248, ${(weights.xrayGlassTintAlpha * 0.65).toFixed(3)})`;
  ctx.fillRect(-35, -73, 70, 123);
  ctx.fillRect(-30, 50, 60, 61);

  // Crisp technical silhouette edge (glass casing shell)
  ctx.strokeStyle = `rgba(186, 230, 253, ${(weights.xrayOutlineAlpha * 0.85).toFixed(3)})`;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(-36, -86);
  ctx.lineTo(36, -86);
  ctx.lineTo(36, 50);
  ctx.lineTo(31, 50);
  ctx.lineTo(31, 112);
  ctx.lineTo(-31, 112);
  ctx.lineTo(-31, 50);
  ctx.lineTo(-36, 50);
  ctx.closePath();
  ctx.stroke();

  // Subtle glass specular reflection line along left X-Ray edge
  ctx.fillStyle = `rgba(224, 242, 254, ${(weights.xrayOutlineAlpha * 0.35).toFixed(3)})`;
  ctx.fillRect(-33, -70, 2, 116);
  ctx.fillRect(-28, 52, 2, 56);
}

/**
 * Draws falling clipped hair strands in Phase 1 (Real Speed) and the hero close-up hair strand
 * entering between two teeth and getting cleanly sliced at Phase 2 (`CLIPPER_MACRO_SNIP_POINT`).
 */
function drawHairStrands(
  ctx: CanvasRenderingContext2D,
  state: HairClipperState,
  clippings: Array<{ x0: number; y0: number; vx: number; vy: number; phase: number; len: number }>
): void {
  // 1. Phase 1 & Phase 5 Real-Speed falling hair clippings
  const realSpeedActive = state.progress < 0.135 || state.progress > 0.90;
  if (realSpeedActive) {
    const alpha = state.progress < 0.135
      ? clamp01(1 - Math.max(0, (state.progress - 0.10) / 0.035))
      : clamp01((state.progress - 0.90) / 0.05);
    ctx.save();
    ctx.globalAlpha = alpha * 0.85;
    for (const c of clippings) {
      const localT = ((state.progress * 7 + c.phase) % 1 + 1) % 1;
      const hx = c.x0 + c.vx * localT;
      const hy = c.y0 + c.vy * localT + 22 * localT * localT;
      px(ctx, hx, hy, 2, c.len, '#1C1410');
      px(ctx, hx + 1, hy, 1, Math.max(1, c.len - 1), '#3F2D24');
    }
    ctx.restore();
  }

  // 2. Phase 2 Hero Close-Up Hair Strand entering tooth slot and getting sheared cleanly!
  if (state.macroHairProgress > 0 && state.macroHairProgress < 1) {
    const slotX = 2.5; // right in the gap between center still-blade teeth (x=0 and x=5)
    const cutY = CLIPPER_WORLD.MOVING_TIP_Y; // -108
    const enterT = clamp01((state.progress - 0.16) / (CLIPPER_MACRO_SNIP_POINT - 0.16));

    if (!state.macroHairCut) {
      // Intact dark hair strand gliding smoothly down into the blade tooth slot
      const tipY = lerp(-136, cutY + 5, easeInOutCubic(enterT));
      const topY = tipY - 26;
      px(ctx, slotX - 1, topY, 3, tipY - topY, '#0F0A08');
      px(ctx, slotX, topY, 2, tipY - topY, '#3B281E');
      px(ctx, slotX, topY + 2, 1, tipY - topY - 4, '#6B4E3D');
    } else {
      // Sheared cleanly into 2 pieces right at the moving blade bevel!
      const afterCut = clamp01((state.progress - CLIPPER_MACRO_SNIP_POINT) / 0.085);
      // Lower stub remaining briefly in tooth gap
      px(ctx, slotX - 1, cutY, 3, 6, '#0F0A08');
      px(ctx, slotX, cutY, 2, 5, '#3B281E');

      // Upper severed hair piece flying gracefully upward-right!
      const flyX = slotX + afterCut * 18;
      const flyY = cutY - 2 - afterCut * 16;
      ctx.save();
      ctx.translate(flyX, flyY);
      ctx.rotate(afterCut * 0.95);
      ctx.globalAlpha = clamp01(1 - Math.max(0, (afterCut - 0.65) / 0.35));
      px(ctx, -1, -20, 3, 20, '#0F0A08');
      px(ctx, 0, -20, 2, 19, '#3B281E');
      px(ctx, 0, -18, 1, 15, '#6B4E3D');
      ctx.restore();
    }
  }
}

// =============================================================================
// HIGH-RES OVERLAY LAYER (Telemetry HUD, Anchored Callouts, Measures, SNIP! Pulse)
// =============================================================================

/**
 * Draws the concise Phase 4 bottom energy-flow chain bar:
 * `BATTERY -> MOTOR -> PIN -> YOKE -> BLADE` with animated active highlight node.
 */
function drawEnergyFlowChainBar(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  activeNode: number,
  alpha: number
): void {
  if (alpha <= 0.02) return;
  const isSquare = width === height;
  const nodes = ['BATTERY', 'MOTOR', 'PIN', 'YOKE', 'BLADE'];
  const barW = width - (isSquare ? 68 : 76);
  const barH = isSquare ? 64 : 74;
  const left = (width - barW) * 0.5;
  const top = height - barH - (isSquare ? 34 : 72);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = true;

  ctx.fillStyle = 'rgba(9, 15, 25, 0.90)';
  ctx.beginPath();
  ctx.roundRect(left, top, barW, barH, 12);
  ctx.fill();
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(left, top, barW, barH, 12);
  ctx.stroke();

  const stepW = barW / nodes.length;
  for (let i = 0; i < nodes.length; i++) {
    const cx = left + stepW * (i + 0.5);
    const cy = top + barH * 0.5;
    const isLit = i <= activeNode;
    const isCurrent = i === activeNode;

    // Node pill
    const pillW = stepW - 26;
    const pillH = barH - 22;
    ctx.fillStyle = isCurrent
      ? 'rgba(251, 146, 60, 0.28)'
      : isLit
        ? 'rgba(56, 189, 248, 0.18)'
        : 'rgba(30, 41, 59, 0.55)';
    ctx.beginPath();
    ctx.roundRect(cx - pillW * 0.5, cy - pillH * 0.5, pillW, pillH, 8);
    ctx.fill();

    ctx.strokeStyle = isCurrent
      ? '#FB923C'
      : isLit
        ? '#38BDF8'
        : 'rgba(148, 163, 184, 0.30)';
    ctx.lineWidth = isCurrent ? 2.4 : 1.5;
    ctx.beginPath();
    ctx.roundRect(cx - pillW * 0.5, cy - pillH * 0.5, pillW, pillH, 8);
    ctx.stroke();

    ctx.fillStyle = isCurrent ? '#FFEDD5' : isLit ? '#E0F2FE' : '#94A3B8';
    ctx.font = `700 ${isSquare ? 17 : 19}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(nodes[i], cx, cy + 1);

    // Connecting arrow between nodes
    if (i < nodes.length - 1) {
      const ax = left + stepW * (i + 1);
      ctx.fillStyle = i < activeNode ? '#FACC15' : '#64748B';
      ctx.font = `800 ${isSquare ? 18 : 20}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillText('→', ax, cy + 1);
    }
  }

  ctx.restore();
}

function renderHairClipperOverlay(
  ctx: CanvasRenderingContext2D,
  config: DioramaConfig,
  bounds: SceneBounds,
  state: HairClipperState,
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

  // 1. High-Res Upper Telemetry HUD + Step Banner
  const hud: TelemetryHUDState = {
    badgeText: state.badgeText,
    badgeTone: state.badgeTone,
    speedRatio: state.speedRatio,
    rpm: state.rpm,
    snipsPerSec: state.snipsPerSec,
    stepNumber: state.stepNumber,
    stepTotal: 5,
    stepTitle: state.stepTitle,
    stepSubtitle: state.stepSubtitle,
    accentColor: config.palette.accentColor,
    pulseFlash: state.accelFlash,
  };
  drawTelemetryHUD(ctx, width, height, hud);

  const pulseTime = state.progress * config.exportDuration;

  // 2. Phase 1 Callout: GUARD NO.2 • 6 MM releasing upward
  if (state.progress >= 0.045 && state.progress <= 0.135) {
    const fadeIn = clamp01((state.progress - 0.045) / 0.02);
    const fadeOut = clamp01((0.135 - state.progress) / 0.02);
    const alpha = Math.min(fadeIn, fadeOut);
    const liftY = -state.guardLift * 96;
    const anchor = project(24, -108 + liftY);
    const labelX = Math.min(width - 44, anchor.x + (isSquare ? 108 : 118));
    const labelY = Math.max(isSquare ? 240 : 300, anchor.y - 12);
    drawCallout(ctx, anchor.x, anchor.y, labelX, labelY, 'GUARD NO.2', '6 MM COMB', {
      alpha,
      accentColor: '#F59E0B',
      align: 'right',
      pulseTime,
    });
  }

  // 3. Phase 2 Macro Callouts, 1.7 MM Setback Measure & SNIP! Acoustic Pulse
  if (state.progress >= 0.165 && state.progress <= 0.325) {
    const fadeIn = clamp01((state.progress - 0.165) / 0.022);
    const fadeOut = clamp01((0.325 - state.progress) / 0.02);
    const alpha = Math.min(fadeIn, fadeOut);

    const stillAnchor = project(-20, CLIPPER_WORLD.STILL_TIP_Y + 2);
    const movingAnchor = project(18 + state.bladeOffsetX, CLIPPER_WORLD.MOVING_TIP_Y + 2);

    drawCallout(
      ctx,
      stillAnchor.x,
      stillAnchor.y,
      isSquare ? 54 : 58,
      stillAnchor.y - (isSquare ? 78 : 115),
      'STILL BLADE',
      'FIXED GUARD TEETH',
      { alpha, accentColor: '#94A3B8', align: 'left', pulseTime }
    );

    drawCallout(
      ctx,
      movingAnchor.x,
      movingAnchor.y,
      width - (isSquare ? 54 : 58),
      movingAnchor.y + (isSquare ? 135 : 180),
      'MOVING BLADE',
      '1.7 MM BACK',
      { alpha, accentColor: '#FACC15', align: 'right', pulseTime }
    );

    // 1.7 MM vertical safety setback measurement bracket (cleanly inside right margin!)
    const mTop = project(34, CLIPPER_WORLD.STILL_TIP_Y);
    const mBot = project(34, CLIPPER_WORLD.MOVING_TIP_Y);
    drawMeasure(ctx, mTop.x, mTop.y, mBot.x, mBot.y, '1.7 MM', {
      alpha,
      color: '#FACC15',
      labelOffsetX: isSquare ? 58 : 64,
    });
  }

  // SNIP! kinetic shockwave ring on macro hair cut!
  if (state.snipPulseProgress > 0 && state.snipPulseProgress < 1) {
    const cutPt = project(2.5, CLIPPER_WORLD.MOVING_TIP_Y);
    drawSoundPulse(ctx, cutPt.x, cutPt.y, state.snipPulseProgress, 'SNIP!', {
      maxRadius: isSquare ? 135 : 165,
      color: '#FDE047',
      ringCount: 3,
    });
  }

  // 4. Phase 3 X-Ray Callouts: OFF-CENTER PIN + YOKE + 2 MM -> 4 MM Stroke Measure
  if (state.progress >= 0.355 && state.progress <= 0.545) {
    const fadeIn = clamp01((state.progress - 0.355) / 0.025);
    const fadeOut = clamp01((0.545 - state.progress) / 0.025);
    const alpha = Math.min(fadeIn, fadeOut);

    const r = CLIPPER_WORLD.PIN_RADIUS;
    const pinAnchor = project(
      Math.sin(state.pinAngle) * r,
      CLIPPER_WORLD.SHAFT_HUB_Y - Math.cos(state.pinAngle) * r
    );
    const yokeAnchor = project(-13 + state.bladeOffsetX, -76);

    drawCallout(
      ctx,
      pinAnchor.x,
      pinAnchor.y,
      width - (isSquare ? 48 : 54),
      pinAnchor.y + (isSquare ? 36 : 48),
      'OFF-CENTER PIN',
      'ROTARY CAM DRIVE',
      { alpha, accentColor: '#F59E0B', align: 'right', pulseTime }
    );

    drawCallout(
      ctx,
      yokeAnchor.x,
      yokeAnchor.y,
      isSquare ? 48 : 54,
      yokeAnchor.y - (isSquare ? 64 : 92),
      'YOKE',
      'LINEAR RECIPROCATOR',
      { alpha, accentColor: '#38BDF8', align: 'left', pulseTime }
    );

    // Measure transitions smoothly from 2 MM crank radius -> 4 MM full stroke travel cleanly below Yoke!
    const showFullStroke = state.progress >= 0.45;
    const mLeft = project(showFullStroke ? -r : 0, CLIPPER_WORLD.SHAFT_HUB_Y + 17);
    const mRight = project(r, CLIPPER_WORLD.SHAFT_HUB_Y + 17);
    drawMeasure(
      ctx,
      mLeft.x,
      mLeft.y,
      mRight.x,
      mRight.y,
      showFullStroke ? '4 MM' : '2 MM',
      {
        alpha,
        color: '#38BDF8',
        labelOffsetY: 32,
      }
    );
  }

  // 5. Phase 4 Vertical Pan Energy Flow Callouts (MAGNET, COPPER COIL, BATTERY + Chain Bar)
  if (state.progress >= 0.565 && state.progress <= 0.65) {
    const fadeIn = clamp01((state.progress - 0.565) / 0.02);
    const fadeOut = clamp01((0.65 - state.progress) / 0.02);
    const alpha = Math.min(fadeIn, fadeOut);

    const magPt = project(-18, -4);
    const coilPt = project(10, -2);
    drawCallout(ctx, magPt.x, magPt.y, isSquare ? 46 : 52, magPt.y - 44, 'MAGNET', 'N / S STATOR', {
      alpha,
      accentColor: '#F87171',
      align: 'left',
      pulseTime,
    });
    drawCallout(
      ctx,
      coilPt.x,
      coilPt.y,
      width - (isSquare ? 46 : 52),
      coilPt.y + 44,
      'COPPER COIL',
      'ELECTROMAGNETIC ROTOR',
      { alpha, accentColor: '#F59E0B', align: 'right', pulseTime }
    );
  }

  if (state.progress >= 0.625 && state.progress <= 0.695) {
    const fadeIn = clamp01((state.progress - 0.625) / 0.018);
    const fadeOut = clamp01((0.695 - state.progress) / 0.018);
    const alpha = Math.min(fadeIn, fadeOut);
    const batPt = project(14, 72);
    drawCallout(
      ctx,
      batPt.x,
      batPt.y,
      width - (isSquare ? 48 : 54),
      batPt.y - 24,
      'BATTERY',
      '3.7V DC POWER CELL',
      { alpha, accentColor: '#4ADE80', align: 'right', pulseTime }
    );
  }

  if (state.progress >= 0.65 && state.progress <= 0.735) {
    const fadeIn = clamp01((state.progress - 0.65) / 0.015);
    const fadeOut = clamp01((0.735 - state.progress) / 0.018);
    drawEnergyFlowChainBar(
      ctx,
      width,
      height,
      Math.max(0, state.flowChainHighlight),
      Math.min(fadeIn, fadeOut)
    );
  }

  // 6. Phase 5 Full-Body X-Ray Labels & Accelerating Acoustic Sound Pulse Rings!
  if (state.progress >= 0.725 && state.progress <= 0.895) {
    const fadeIn = clamp01((state.progress - 0.725) / 0.02);
    const fadeOut = clamp01((0.895 - state.progress) / 0.02);
    const alpha = Math.min(fadeIn, fadeOut);

    const bladePt = project(-26, -100);
    const yokePt = project(16, -64);
    const motorPt = project(-20, -2);
    const batPt = project(16, 72);

    drawCallout(ctx, bladePt.x, bladePt.y, isSquare ? 46 : 52, bladePt.y - 16, 'BLADE', undefined, {
      alpha,
      accentColor: '#FACC15',
      align: 'left',
      pulseTime,
    });
    drawCallout(ctx, yokePt.x, yokePt.y, width - (isSquare ? 46 : 52), yokePt.y - 8, 'PIN & YOKE', undefined, {
      alpha,
      accentColor: '#38BDF8',
      align: 'right',
      pulseTime,
    });
    drawCallout(ctx, motorPt.x, motorPt.y, isSquare ? 46 : 52, motorPt.y, 'DC MOTOR', undefined, {
      alpha,
      accentColor: '#F59E0B',
      align: 'left',
      pulseTime,
    });
    drawCallout(ctx, batPt.x, batPt.y, width - (isSquare ? 46 : 52), batPt.y, 'BATTERY', undefined, {
      alpha,
      accentColor: '#4ADE80',
      align: 'right',
      pulseTime,
    });
  }

  // Accelerating acoustic rings radiating from the blade head during Phase 5 x2 ramp!
  if (state.progress >= 0.72 && state.progress <= 0.925) {
    const bladeCenter = project(0, -104);
    const rate = 2 + state.speedRatio * 10; // rings accelerate faster & denser as RPM doubles!
    const ringPhase1 = ((state.progress * rate) % 1 + 1) % 1;
    const ringPhase2 = (((state.progress * rate + 0.5) % 1) + 1) % 1;
    const maxR = (isSquare ? 120 : 155) * (0.75 + state.speedRatio * 0.45);
    const ringColor = state.badgeTone === 'accel' ? '#FB923C' : '#34D399';

    drawSoundPulse(ctx, bladeCenter.x, bladeCenter.y, ringPhase1, undefined, {
      maxRadius: maxR,
      color: ringColor,
      ringCount: 2,
    });
    if (state.speedRatio > 0.35) {
      drawSoundPulse(ctx, bladeCenter.x, bladeCenter.y, ringPhase2, undefined, {
        maxRadius: maxR * 0.85,
        color: '#FDE047',
        ringCount: 2,
      });
    }
  }
}

// =============================================================================
// RUNTIME STATE & CACHED BUFFERS
// =============================================================================

interface HairClipperRuntime extends ThemeRuntimeInstance {
  pixelCanvas: HTMLCanvasElement;
  pixelCtx: CanvasRenderingContext2D;
  clippings: Array<{ x0: number; y0: number; vx: number; vy: number; phase: number; len: number }>;
  lastProgress: number;
  lastState: HairClipperState | null;
  lastPixelW: number;
  lastPixelH: number;
  lastWorldScale: number;
}

function createHairClipperRuntime(): HairClipperRuntime {
  const pixelCanvas = document.createElement('canvas');
  pixelCanvas.width = 270;
  pixelCanvas.height = 480;
  const pixelCtx = pixelCanvas.getContext('2d')!;
  pixelCtx.imageSmoothingEnabled = false;

  const rng = createSeededRng(20260720);
  const clippings: HairClipperRuntime['clippings'] = [];
  for (let i = 0; i < 16; i++) {
    clippings.push({
      x0: -32 + rng() * 64,
      y0: -116 + rng() * 14,
      vx: -14 + rng() * 28,
      vy: 12 + rng() * 24,
      phase: rng(),
      len: 3 + Math.floor(rng() * 4),
    });
  }

  return {
    pixelCanvas,
    pixelCtx,
    clippings,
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
// THEME PLUGIN EXPORT — HAIR CLIPPER 2D X-RAY EXPLAINER
// =============================================================================

// Ascending synth arpeggio pitches for the 7 x2 FASTER! ramp steps (C5 -> D5 -> E5 -> G5 -> A5 -> C6 -> E6)
const ACCEL_SYNTH_NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1318.51];

export const hairClipperXrayTheme: ThemePlugin = {
  id: 'hair-clipper-xray' as ThemeId,
  label: 'Hair Clipper — 2D X-Ray Explainer',
  subtitle: 'Mekanik 2D X-Ray · Slow-Mo 128×, Pin–Yoke & Akselerasi x2',
  category: 'Edukasi',
  supportsExplainerHud: true,
  keywords: [
    'hair clipper',
    'clipper',
    'cukur',
    'rambut',
    'xray',
    'x-ray',
    'mekanik',
    'explainer',
    'yoke',
    'pin',
    'motor',
    'baterai',
    'slow-mo',
    'rpm',
    'edukasi',
    'engineering',
  ],
  defaultWeather: 'none',
  defaultPalette: {
    skyTop: '#3D271E',
    groundBottom: '#0B1120',
    accentColor: '#F59E0B',
  },
  defaultCharacterCount: 1,
  minCharacters: 1,
  maxCharacters: 1,
  fixedStoryCharacterLabel: 'X-Ray Mekanik One-Take',
  defaultFrostedText: '',
  isStoryLoop: true,
  bgmPrompt:
    'Clean modern tech documentary & engineering explainer instrumental loop, crisp minimal marimba & soft analog synth pulse, subtle curiosity groove, light rhythmic electronic percussion, seamless loop, 104 BPM, no vocals',
  audio: {
    harmony: {
      // Crisp bright tech-explainer progression: Cmaj7 -> Am9 -> Fmaj7 -> G6
      chords: [
        [48, 55, 59, 64],
        [45, 52, 55, 59],
        [41, 48, 52, 57],
        [43, 50, 55, 59],
      ],
      melodyScale: [60, 64, 67, 69, 72, 74, 76, 79],
      stepMs: 680,
      filterCutoff: 1900,
      padType: 'triangle',
      pluckType: 'sine',
      padGain: 0.085,
      pluckGain: 0.055,
      pluckDuration: 0.9,
      harmonicGain: 0.16,
      shouldPluck: (beatInBar) => beatInBar === 0 || beatInBar === 2,
      selectMelodyIndex: (beatInBar, chordIdx, step, scaleLen) =>
        (step + chordIdx * 2 + beatInBar) % scaleLen,
    },
    ambientBed: {
      filterType: 'lowpass',
      frequency: 260,
      q: 0.8,
      lfoFrequency: 0.12,
      lfoGain: 40,
      gain: 0.025,
    },
    handleAudioEvent: (event, sfx) => {
      // 1. Crisp Hero Macro SNIP! sound (percussive shear click + metallic shimmer)
      if (event.kind === 'macro_snip') {
        sfx.playFilteredBurst(sfx.now, 0.055, 'highpass', 3200, 2.2, 0.22);
        const osc = sfx.ctx.createOscillator();
        const g = sfx.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1680, sfx.now);
        osc.frequency.exponentialRampToValueAtTime(640, sfx.now + 0.065);
        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(0.16, sfx.now + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.075);
        osc.connect(g);
        g.connect(sfx.sfxBus);
        osc.start(sfx.now);
        osc.stop(sfx.now + 0.085);
        return;
      }

      // 2. Soft crisp mechanical blade snip tick synced to time-dilated blade stroke
      if (event.kind === 'blade_tick') {
        sfx.playFilteredBurst(
          sfx.now,
          0.024,
          'bandpass',
          2600 + event.intensity * 1400,
          3.0,
          0.075 * event.intensity
        );
        return;
      }

      // 3. Ascending x2 FASTER! synth arpeggio chime (steps up musically with each doubling!)
      if (event.kind.startsWith('accel_step_')) {
        const idx = Math.min(
          ACCEL_SYNTH_NOTES.length - 1,
          Math.max(0, parseInt(event.kind.replace('accel_step_', ''), 10) || 0)
        );
        const freq = ACCEL_SYNTH_NOTES[idx];
        const osc = sfx.ctx.createOscillator();
        const overtone = sfx.ctx.createOscillator();
        const g = sfx.ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, sfx.now);
        overtone.type = 'sine';
        overtone.frequency.setValueAtTime(freq * 2, sfx.now);

        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(0.11 * event.intensity, sfx.now + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.28);

        osc.connect(g);
        overtone.connect(g);
        g.connect(sfx.sfxBus);

        osc.start(sfx.now);
        overtone.start(sfx.now);
        osc.stop(sfx.now + 0.30);
        overtone.stop(sfx.now + 0.30);
      }
    },
  },
  createRuntimeState: createHairClipperRuntime,
  renderBackdrop(ctx, config, bounds) {
    ctx.fillStyle = config.palette.groundBottom;
    ctx.fillRect(0, 0, bounds.width, bounds.height);
  },
  renderDynamic(ctx, config, bounds, frame, helpers, runtimeBase) {
    const runtime = (runtimeBase as HairClipperRuntime | undefined) ?? createHairClipperRuntime();
    const { width, height } = bounds;
    const isSquare = width === height;
    const progress = ((frame.simTime / config.exportDuration) % 1 + 1) % 1;

    // 1. Evaluate deterministic 5-phase continuous state + fire synced audio events & motor hum
    const state = evaluateHairClipperState(progress, config.exportDuration, isSquare);

    if (frame.effectiveDt > 0) {
      const audioEvents = detectHairClipperAudioEvents(
        runtime.lastProgress,
        progress,
        config.exportDuration
      );
      for (const evt of audioEvents) {
        frame.onAudioTrigger?.(evt);
      }
      frame.onContinuousAudio?.({
        motorHumLevel: state.motorHumLevel,
        motorPitchRatio: state.motorPitchRatio,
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

    // 2a. Warm barbershop wall / dimmed engineering blueprint background
    drawBarbershopBackdrop(pctx, pw, ph, state);

    // 2b. Apply continuous Camera2D world transform inside pixel-art canvas
    const worldUnitScale = isSquare ? (ph / 270) * 0.72 : pw / 270;
    const cam = isSquare ? CAMERA_1X1 : CAMERA_9X16;

    pctx.save();
    cam.applyTransform(pctx, state.camera, pw, ph, worldUnitScale);

    // Subtle real-speed micro-vibration on clipper body (damps out cleanly in slow-mo!)
    const buzzAmp = state.speedRatio > 0.7 ? (state.speedRatio - 0.7) * 1.6 : 0;
    if (buzzAmp > 0.05) {
      pctx.translate(Math.sin(state.mechPhase * 2) * buzzAmp, 0);
    }

    // Soft grounded drop shadow behind clipper body
    pctx.fillStyle = `rgba(6, 10, 18, ${(0.34 - state.bgDim * 0.14).toFixed(2)})`;
    pctx.fillRect(-31, -82, 72, 198);

    // Metallic cutting blades (always crisp at top)
    drawClipperBlades(pctx, state);

    // 2-Layer X-Ray Crossfade Body: Internal Mechanism + Red Casing + Translucent X-Ray Shell!
    renderLayeredXRayObject(
      pctx,
      state.casingAlpha,
      (innerCtx) => drawClipperInternals(innerCtx, state),
      (outerCtx) => drawClipperOuterCasing(outerCtx, config.palette.accentColor),
      (xrayCtx, weights) => drawClipperXRayOutline(xrayCtx, weights)
    );

    // Detachable Guard No.2 Comb (6 MM)
    drawGuardComb(pctx, state.guardLift);

    // Falling clippings (Phase 1) & Macro cut hair strand (Phase 2)
    drawHairStrands(pctx, state, runtime.clippings);

    pctx.restore();

    // 3. Upscale crisp Hi-Bit pixel canvas cleanly to full HD resolution (nearest-neighbor!)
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

    // Cache projected state for post-upscale high-res overlay pass
    runtime.lastState = state;
    runtime.lastPixelW = pw;
    runtime.lastPixelH = ph;
    runtime.lastWorldScale = worldUnitScale;
  },
  renderOverlay(ctx, config, bounds, frame, _helpers, runtimeBase) {
    const runtime = runtimeBase as HairClipperRuntime | undefined;
    const isSquare = bounds.width === bounds.height;
    const progress = ((frame.simTime / config.exportDuration) % 1 + 1) % 1;
    const state =
      runtime?.lastState ??
      evaluateHairClipperState(progress, config.exportDuration, isSquare);
    const grid = getPixelGridDimensions(config.pixelScale, config.aspectRatio);
    const pw = runtime?.lastPixelW ?? grid.width;
    const ph = runtime?.lastPixelH ?? grid.height;
    const worldUnitScale =
      runtime?.lastWorldScale ?? (isSquare ? (ph / 270) * 0.72 : pw / 270);

    renderHairClipperOverlay(ctx, config, bounds, state, pw, ph, worldUnitScale);
  },
};
