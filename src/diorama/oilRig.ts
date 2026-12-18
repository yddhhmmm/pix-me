import { loopOmega, smoothstep } from './simulation';
import type { ExportDuration, OilRigPhase, OilRigState } from './types';

export interface OilRigAudioTrigger {
  kind: 'reservoir_breach';
  intensity: number;
}

export interface OilRigContinuousAudio {
  drillLevel: number; // 0..1 mechanical rotary drill during Phase 1-2
  pumpLevel: number; // 0..1 hydraulic oil pump during Phase 3
  phase: OilRigPhase;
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
 * Pure deterministic 4-phase Offshore Oil Rig state machine.
 * Synchronized directly to normalized loop progress in [0, 1) so 10s, 15s, and 30s
 * exports always complete the full subsea drilling cycle and loop seamlessly at 100% -> 0%.
 *
 * Phases:
 * 1. drilling     (0.00 - 0.35): Drill bit spins fast & bores down through seabed strata with rock debris & pipe vibration.
 * 2. breakthrough (0.35 - 0.48): Drill punctures the oil reservoir -> micro screen-shake & rising gas bubble eruption.
 * 3. pumping      (0.48 - 0.85): Dark-amber crude oil pulses pump steadily up the riser pipe, rig beacons pulse & flare grows.
 * 4. stabilizing  (0.85 - 1.00): Flow slows smoothly & bit/strata transition back to 0% start for a seamless loop.
 */
export function evaluateOilRigState(
  rawProgress: number,
  durationSeconds: ExportDuration
): OilRigState {
  const progress = ((rawProgress % 1) + 1) % 1;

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

  // Normalized drill depth inside seabed cross-section (0.06 = top sediment entry, 1.0 = deep inside oil reservoir)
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

  const timeScale = Math.max(1, durationSeconds / 15);

  if (phase === 'drilling') {
    // Smooth mechanical descent with slight geological resistance ripples
    const ease = easeInOutCubic(phaseProgress);
    const resistance = Math.sin(phaseProgress * Math.PI * 6) * 0.008;
    drillDepth = 0.06 + (0.86 - 0.06) * ease + resistance;
    bitRotationSpeed = 1.0;

    // Active rock/mud debris & subtle pipe vibration ramping smoothly in at loop start
    const rampIn = smoothstep(0, 0.12, phaseProgress);
    debrisIntensity = rampIn * (0.72 + 0.28 * Math.sin(phaseProgress * Math.PI * 10));
    pipeVibrationX = Math.sin(progress * Math.PI * 96 * timeScale) * 1.8 * rampIn;
    flareScale = 1.0 + 0.06 * Math.sin(phaseProgress * Math.PI * 4);
    indicatorRate = 1.0;
    drillAudioLevel = rampIn * 0.92;
  } else if (phase === 'breakthrough') {
    // Punctures final caprock into the reservoir (0.86 -> 1.0)
    const punchT = easeOutCubic(Math.min(1, phaseProgress / 0.45));
    drillDepth = 0.86 + 0.14 * punchT;
    bitRotationSpeed = 1.0 - 0.65 * smoothstep(0.35, 1.0, phaseProgress);

    // Peak micro screen-shake & gas bubble burst right around breakthrough impact
    const breachT = Math.max(0, (phaseProgress - 0.1) / 0.9);
    const shakeDecay = Math.max(0, 1 - breachT * 1.35);
    cameraShakeX = Math.sin(breachT * Math.PI * 12) * shakeDecay * 6.2;
    cameraShakeY = Math.cos(breachT * Math.PI * 9) * shakeDecay * 4.6;
    pipeVibrationX = Math.sin(progress * Math.PI * 110 * timeScale) * 2.5 * shakeDecay;

    debrisIntensity = Math.max(0, 1 - phaseProgress * 1.4) * 0.85;
    gasBurstIntensity = Math.sin(Math.min(1, breachT * 1.08) * Math.PI);

    // Oil begins pressurizing upward near the tail end of Phase 2
    oilFlowRate = smoothstep(0.55, 1.0, phaseProgress) * 0.35;
    flareScale = 1.0 + 0.22 * smoothstep(0.4, 1.0, phaseProgress);
    indicatorRate = 1.8;
    drillAudioLevel = Math.max(0, 1 - smoothstep(0.25, 0.9, phaseProgress)) * 0.85;
    pumpAudioLevel = smoothstep(0.65, 1.0, phaseProgress) * 0.35;
  } else if (phase === 'pumping') {
    drillDepth = 1.0;
    bitRotationSpeed = 0.16;

    // Steady high-volume oil extraction rising up the riser pipe
    const rampUp = smoothstep(0, 0.14, phaseProgress);
    const easeTail = 1 - smoothstep(0.88, 1.0, phaseProgress) * 0.15;
    oilFlowRate = (0.35 + 0.65 * rampUp) * easeTail;

    // Noticeably larger, brighter flare stack & rhythmic pulsing rig beacons!
    flareScale = 1.22 + 0.38 * rampUp + Math.sin(phaseProgress * Math.PI * 8) * 0.08;
    indicatorRate = 2.4;
    pipeVibrationX = Math.sin(progress * Math.PI * 44 * timeScale) * 0.7;
    gasBurstIntensity = Math.max(0, 1 - phaseProgress * 3.5) * 0.35;
    pumpAudioLevel = oilFlowRate;
  } else {
    // Phase 4: stabilizing (0.85..1.00) — decelerate flow & smoothly reset strata/bit to 0%
    const t = easeInOutCubic(phaseProgress);
    oilFlowRate = Math.max(0, (1 - smoothstep(0, 0.55, phaseProgress)) * 0.85);
    drillDepth = 1.0 + (0.06 - 1.0) * smoothstep(0.18, 0.96, phaseProgress);
    sedimentHeal = smoothstep(0.15, 0.95, phaseProgress);
    bitRotationSpeed = 0.16 + 0.14 * t;
    flareScale = 1.22 + (1.0 - 1.22) * smoothstep(0, 0.7, phaseProgress);
    indicatorRate = 2.4 + (1.0 - 2.4) * t;
    pumpAudioLevel = oilFlowRate * 0.8;
  }

  // Continuous integer-looped phase for oil pulse offsets & bit rotation so seamless loops stay crisp
  const oilScrollPhase = progress * 14 * timeScale;
  const bitAngle = progress * Math.PI * 36 * timeScale;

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
 */
export function detectOilRigAudioEvents(
  prevProgress: number,
  nextProgress: number
): OilRigAudioTrigger[] {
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
