import { loopOmega, smoothstep } from './simulation';
import type {
  ExportDuration,
  OilRigCameraMode,
  OilRigPhase,
  OilRigState,
} from './types';

export interface OilRigAudioTrigger {
  kind: 'reservoir_breach';
  intensity: number;
}

export interface OilRigContinuousAudio {
  drillLevel: number; // 0..1 mechanical rotary drill during Phase 1-2 / Scene 2
  pumpLevel: number; // 0..1 hydraulic oil pump during Phase 3 / Scene 3-4
  phase: OilRigPhase;
}

export interface OilRigCameraTransform {
  zoom: number;
  /** Viewport translation in canvas pixels (clamped so edges never expose blank space) */
  tx: number;
  ty: number;
  /** Normalized focus point (0..1) before clamping */
  focusX: number;
  focusY: number;
}

export interface UnderwaterActorPose {
  id: number;
  kind: 'rov' | 'fish';
  x: number;
  y: number;
  facing: 1 | -1;
  swimPhase: number;
  scale: number;
}

// Exact moment drill punches into the crude oil reservoir inside Phase 2 (0.35..0.48)
export const OIL_RIG_BREAKTHROUGH_POINT = 0.365;

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

/**
 * Pure deterministic camera zoom & breathing transform for all 5 Offshore Oil Rig camera modes.
 * Uses integer-cycle sinusoidal breathing so 0% and 100% match identically on 10s, 15s, and 30s loops,
 * and strictly clamps translation inside [0, width] x [0, height] so no empty border ever appears.
 */
export function evaluateOilRigCamera(
  mode: OilRigCameraMode,
  rawProgress: number,
  width: number,
  height: number
): OilRigCameraTransform {
  const progress = ((rawProgress % 1) + 1) % 1;
  const breath = Math.sin(progress * Math.PI * 2);
  const sway = Math.sin(progress * Math.PI * 2 + 0.7);
  const isSquare = width === height;

  let zoom = 1.0;
  let focusX = 0.5;
  let focusY = 0.5;

  switch (mode) {
    case 'full-cycle':
      zoom = 1.0;
      focusX = 0.5;
      focusY = 0.5;
      break;
    case 'scene-1-overview':
      // Wide gently breathing shot framing the offshore rig, dusk sky, waves & upper subsea riser
      zoom = (isSquare ? 1.1 : 1.14) + breath * 0.015;
      focusX = 0.5 + sway * 0.008;
      focusY = isSquare ? 0.36 : 0.34;
      break;
    case 'scene-2-drilling':
      // Smooth 1.38x–1.46x zoom into deep sea, subsea BOP wellhead & seabed strata with active drill bit
      zoom = (isSquare ? 1.38 : 1.44) + breath * 0.016;
      focusX = 0.5 + sway * 0.006;
      focusY = isSquare ? 0.72 : 0.74;
      break;
    case 'scene-3-reservoir':
      // Smooth 1.42x–1.50x zoom onto the breached dark-amber oil reservoir & rising crude pulse column
      zoom = (isSquare ? 1.42 : 1.48) + breath * 0.016;
      focusX = 0.5;
      focusY = isSquare ? 0.87 : 0.88;
      break;
    case 'scene-4-flare':
      // Gentle 1.18x–1.24x return zoom on upper platform deck, derrick beacons & blazing flare stack
      zoom = (isSquare ? 1.18 : 1.23) + breath * 0.014;
      focusX = 0.54 + sway * 0.007;
      focusY = isSquare ? 0.25 : 0.23;
      break;
  }

  // Compute clamped screen translation so scaled world fills 100% of canvas viewport
  const rawTx = width * 0.5 - width * focusX * zoom;
  const rawTy = height * 0.5 - height * focusY * zoom;
  const minTx = width * (1 - zoom);
  const minTy = height * (1 - zoom);
  const tx = Math.max(minTx, Math.min(0, rawTx));
  const ty = Math.max(minTy, Math.min(0, rawTy));

  return { zoom, tx, ty, focusX, focusY };
}

/**
 * Pure deterministic state evaluator for Offshore Oil Rig across:
 * - 'full-cycle'       : Complete 4-phase seamless story (drilling -> breakthrough -> pumping -> stabilizing)
 * - 'scene-1-overview' : Continuous calm rig & ocean overview (no full drilling reset)
 * - 'scene-2-drilling' : Continuous active seabed drilling with rock debris & rising bubbles (no reset)
 * - 'scene-3-reservoir': Continuous breached reservoir & steady upward crude oil pumping (no reset)
 * - 'scene-4-flare'    : Continuous active flare stack, pulsing rig lights & steady arriving oil (no reset)
 */
export function evaluateOilRigState(
  rawProgress: number,
  durationSeconds: ExportDuration,
  cameraMode: OilRigCameraMode = 'full-cycle'
): OilRigState {
  const progress = ((rawProgress % 1) + 1) % 1;
  const timeScale = Math.max(1, durationSeconds / 15);
  const oilScrollPhase = progress * 14 * timeScale;
  const bitAngle = progress * Math.PI * 36 * timeScale;
  const twoPi = progress * Math.PI * 2;

  // =========================================================================
  // Dedicated Continuous Scene Modes (Adegan 1–4): Zero mid-loop position resets!
  // =========================================================================
  if (cameraMode === 'scene-1-overview') {
    return {
      phase: 'stabilizing',
      progress,
      phaseProgress: progress,
      drillDepth: 0.08,
      bitAngle: progress * Math.PI * 10 * timeScale,
      bitRotationSpeed: 0.2,
      pipeVibrationX: 0,
      debrisIntensity: 0,
      gasBurstIntensity: 0,
      oilFlowRate: 0,
      oilScrollPhase,
      flareScale: 1.04 + 0.05 * Math.sin(twoPi * 2),
      indicatorRate: 1.0,
      cameraShakeX: 0,
      cameraShakeY: 0,
      sedimentHeal: 0.65,
      drillAudioLevel: 0,
      pumpAudioLevel: 0,
    };
  }

  if (cameraMode === 'scene-2-drilling') {
    // Continuous active rotary rock boring deep in sandstone/shale strata with smooth cyclic pressure!
    const rockBite = Math.sin(twoPi * 2) * 0.028 + Math.sin(twoPi * 4) * 0.008;
    return {
      phase: 'drilling',
      progress,
      phaseProgress: progress,
      drillDepth: 0.56 + rockBite,
      bitAngle,
      bitRotationSpeed: 1.0,
      pipeVibrationX: Math.sin(progress * Math.PI * 96 * timeScale) * 1.9,
      debrisIntensity: 0.88 + 0.12 * Math.sin(twoPi * 3),
      gasBurstIntensity: 0.14 + 0.06 * Math.sin(twoPi * 2),
      oilFlowRate: 0,
      oilScrollPhase,
      flareScale: 1.05 + 0.05 * Math.sin(twoPi * 2),
      indicatorRate: 1.0,
      cameraShakeX: 0,
      cameraShakeY: 0,
      sedimentHeal: 0,
      drillAudioLevel: 0.88,
      pumpAudioLevel: 0,
    };
  }

  if (cameraMode === 'scene-3-reservoir') {
    // Continuous pierced oil reservoir pocket & stable upward crude pulse stream without returning/resetting
    return {
      phase: 'pumping',
      progress,
      phaseProgress: progress,
      drillDepth: 1.0,
      bitAngle: progress * Math.PI * 8 * timeScale,
      bitRotationSpeed: 0.18,
      pipeVibrationX: Math.sin(progress * Math.PI * 44 * timeScale) * 0.65,
      debrisIntensity: 0,
      gasBurstIntensity: 0.24 + 0.08 * Math.sin(twoPi * 2),
      oilFlowRate: 0.94 + 0.06 * Math.sin(twoPi * 2),
      oilScrollPhase,
      flareScale: 1.38 + 0.08 * Math.sin(twoPi * 3),
      indicatorRate: 2.0,
      cameraShakeX: 0,
      cameraShakeY: 0,
      sedimentHeal: 0,
      drillAudioLevel: 0,
      pumpAudioLevel: 0.92,
    };
  }

  if (cameraMode === 'scene-4-flare') {
    // Continuous active upper deck stabilization: steady arriving crude, regular rig beacons & bright active flare
    return {
      phase: 'pumping',
      progress,
      phaseProgress: progress,
      drillDepth: 1.0,
      bitAngle: progress * Math.PI * 6 * timeScale,
      bitRotationSpeed: 0.14,
      pipeVibrationX: Math.sin(progress * Math.PI * 36 * timeScale) * 0.45,
      debrisIntensity: 0,
      gasBurstIntensity: 0.08,
      oilFlowRate: 0.88 + 0.08 * Math.sin(twoPi * 2),
      oilScrollPhase,
      flareScale: 1.48 + 0.1 * Math.sin(twoPi * 3),
      indicatorRate: 2.0,
      cameraShakeX: 0,
      cameraShakeY: 0,
      sedimentHeal: 0,
      drillAudioLevel: 0,
      pumpAudioLevel: 0.68,
    };
  }

  // =========================================================================
  // Default Mode ('full-cycle'): Complete 4-Phase Seamless Story Cycle
  // =========================================================================
  let phase: OilRigPhase = 'drilling';
  let phaseProgress = 0;

  if (progress < 0.35) {
    phase = 'drilling';
    phaseProgress = progress / 0.35;
  } else if (progress < 0.48) {
    phase = 'breakthrough';
    phaseProgress = (progress - 0.35) / 0.13;
  } else if (progress < 0.85) {
    phase = 'pumping';
    phaseProgress = (progress - 0.48) / 0.37;
  } else {
    phase = 'stabilizing';
    phaseProgress = (progress - 0.85) / 0.15;
  }

  let drillDepth = 0.06;
  let bitRotationSpeed = 0.25;
  let pipeVibrationX = 0;
  let debrisIntensity = 0;
  let gasBurstIntensity = 0;
  let oilFlowRate = 0;
  let flareScale = 1.0;
  let indicatorRate = 1.0;
  let cameraShakeX = 0;
  let cameraShakeY = 0;
  let sedimentHeal = 0;
  let drillAudioLevel = 0;
  let pumpAudioLevel = 0;

  if (phase === 'drilling') {
    const ease = easeInOutCubic(phaseProgress);
    const resistance = Math.sin(phaseProgress * Math.PI * 6) * 0.008;
    drillDepth = 0.06 + (0.86 - 0.06) * ease + resistance;
    bitRotationSpeed = 1.0;

    const rampIn = smoothstep(0, 0.12, phaseProgress);
    debrisIntensity = rampIn * (0.72 + 0.28 * Math.sin(phaseProgress * Math.PI * 10));
    pipeVibrationX = Math.sin(progress * Math.PI * 96 * timeScale) * 1.8 * rampIn;
    flareScale = 1.0 + 0.06 * Math.sin(phaseProgress * Math.PI * 4);
    indicatorRate = 1.0;
    drillAudioLevel = rampIn * 0.92;
  } else if (phase === 'breakthrough') {
    const punchT = easeOutCubic(Math.min(1, phaseProgress / 0.45));
    drillDepth = 0.86 + 0.14 * punchT;
    bitRotationSpeed = 1.0 - 0.65 * smoothstep(0.35, 1.0, phaseProgress);

    const breachT = Math.max(0, (phaseProgress - 0.1) / 0.9);
    const shakeDecay = Math.max(0, 1 - breachT * 1.35);
    cameraShakeX = Math.sin(breachT * Math.PI * 12) * shakeDecay * 6.2;
    cameraShakeY = Math.cos(breachT * Math.PI * 9) * shakeDecay * 4.6;
    pipeVibrationX = Math.sin(progress * Math.PI * 110 * timeScale) * 2.5 * shakeDecay;

    debrisIntensity = Math.max(0, 1 - phaseProgress * 1.4) * 0.85;
    gasBurstIntensity = Math.sin(Math.min(1, breachT * 1.08) * Math.PI);

    oilFlowRate = smoothstep(0.55, 1.0, phaseProgress) * 0.35;
    flareScale = 1.0 + 0.22 * smoothstep(0.4, 1.0, phaseProgress);
    indicatorRate = 1.8;
    drillAudioLevel = Math.max(0, 1 - smoothstep(0.25, 0.9, phaseProgress)) * 0.85;
    pumpAudioLevel = smoothstep(0.65, 1.0, phaseProgress) * 0.35;
  } else if (phase === 'pumping') {
    drillDepth = 1.0;
    bitRotationSpeed = 0.16;

    const rampUp = smoothstep(0, 0.14, phaseProgress);
    const easeTail = 1 - smoothstep(0.88, 1.0, phaseProgress) * 0.15;
    oilFlowRate = (0.35 + 0.65 * rampUp) * easeTail;

    flareScale = 1.22 + 0.38 * rampUp + Math.sin(phaseProgress * Math.PI * 8) * 0.08;
    indicatorRate = 2.4;
    pipeVibrationX = Math.sin(progress * Math.PI * 44 * timeScale) * 0.7;
    gasBurstIntensity = Math.max(0, 1 - phaseProgress * 3.5) * 0.35;
    pumpAudioLevel = oilFlowRate;
  } else {
    const t = easeInOutCubic(phaseProgress);
    oilFlowRate = Math.max(0, (1 - smoothstep(0, 0.55, phaseProgress)) * 0.85);
    drillDepth = 1.0 + (0.06 - 1.0) * smoothstep(0.18, 0.96, phaseProgress);
    sedimentHeal = smoothstep(0.15, 0.95, phaseProgress);
    bitRotationSpeed = 0.16 + 0.14 * t;
    flareScale = 1.22 + (1.0 - 1.22) * smoothstep(0, 0.7, phaseProgress);
    indicatorRate = 2.4 + (1.0 - 2.4) * t;
    pumpAudioLevel = oilFlowRate * 0.8;
  }

  return {
    phase,
    progress,
    phaseProgress,
    drillDepth,
    bitAngle,
    bitRotationSpeed,
    pipeVibrationX,
    debrisIntensity,
    gasBurstIntensity,
    oilFlowRate,
    oilScrollPhase,
    flareScale,
    indicatorRate,
    cameraShakeX,
    cameraShakeY,
    sedimentHeal,
    drillAudioLevel,
    pumpAudioLevel,
  };
}

/**
 * Pure threshold detector for the subsea reservoir breakthrough audio burst.
 * Only triggers in 'full-cycle' mode (dedicated scenes 1-4 loop continuously without breakthrough resets).
 */
export function detectOilRigAudioEvents(
  prevProgress: number,
  nextProgress: number,
  cameraMode: OilRigCameraMode = 'full-cycle'
): OilRigAudioTrigger[] {
  if (cameraMode !== 'full-cycle') return [];

  const prev = ((prevProgress % 1) + 1) % 1;
  const next = ((nextProgress % 1) + 1) % 1;
  if (Math.abs(next - prev) < 1e-6) return [];

  const crossed =
    next >= prev
      ? prev < OIL_RIG_BREAKTHROUGH_POINT && next >= OIL_RIG_BREAKTHROUGH_POINT
      : prev < OIL_RIG_BREAKTHROUGH_POINT || next >= OIL_RIG_BREAKTHROUGH_POINT;

  if (crossed) {
    return [{ kind: 'reservoir_breach', intensity: 1.0 }];
  }
  return [];
}

/**
 * Computes smoothly gliding underwater marine silhouettes (1 mini ROV submarine + 1-3 deep-sea fish)
 * traversing the mid-ocean zone (35%..75% height) with exact seamless closure across 10s, 15s, and 30s.
 */
export function sampleUnderwaterActors(
  count: number,
  time: number,
  width: number,
  seaTopY: number,
  seabedY: number,
  durationSeconds: ExportDuration,
  seamlessLoop: boolean
): UnderwaterActorPose[] {
  const clamped = Math.max(1, Math.min(4, Math.round(count)));
  const seaDepth = Math.max(40, seabedY - seaTopY);
  const spanX = width + 180;

  const specs: Array<{
    kind: 'rov' | 'fish';
    depthRatio: number;
    dir: 1 | -1;
    basePhase: number;
    cyclesPerLoop: number;
    bobAmp: number;
    scale: number;
  }> = [
    { kind: 'rov', depthRatio: 0.54, dir: 1, basePhase: 0.14, cyclesPerLoop: 1, bobAmp: 10, scale: 1.0 },
    { kind: 'fish', depthRatio: 0.28, dir: -1, basePhase: 0.62, cyclesPerLoop: 1, bobAmp: 8, scale: 0.95 },
    { kind: 'fish', depthRatio: 0.72, dir: 1, basePhase: 0.82, cyclesPerLoop: 1, bobAmp: 6, scale: 0.82 },
    { kind: 'fish', depthRatio: 0.40, dir: -1, basePhase: 0.34, cyclesPerLoop: 2, bobAmp: 7, scale: 0.75 },
  ];

  const wBob = loopOmega(1.7, durationSeconds, seamlessLoop);
  const wSwim = loopOmega(5.2, durationSeconds, seamlessLoop);

  const actors: UnderwaterActorPose[] = [];
  for (let i = 0; i < clamped; i++) {
    const spec = specs[i % specs.length];
    const speedNorm = seamlessLoop
      ? spec.cyclesPerLoop / durationSeconds
      : (spec.cyclesPerLoop * 0.9) / 15;

    const rawU = spec.basePhase + spec.dir * time * speedNorm;
    const u = ((rawU % 1) + 1) % 1;
    const x = -90 + u * spanX;
    const baseY = seaTopY + seaDepth * spec.depthRatio;
    const y = baseY + Math.sin(time * wBob + i * 2.1) * spec.bobAmp;

    actors.push({
      id: i,
      kind: spec.kind,
      x,
      y,
      facing: spec.dir,
      swimPhase: time * wSwim + i * 1.4,
      scale: spec.scale,
    });
  }

  return actors;
}
