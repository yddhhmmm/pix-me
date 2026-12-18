import { smoothstep } from './simulation';
import type {
  ExportDuration,
  LumberjackPhase,
  LumberjackState,
  SceneBounds,
} from './types';

export interface LumberjackAudioTrigger {
  kind: 'axe_hit' | 'tree_fall';
  intensity: number;
}

// 5 rhythmic axe impact moments inside Phase 2 (0.18..0.48)
export const LUMBERJACK_CHOP_IMPACTS = [0.215, 0.275, 0.335, 0.395, 0.455] as const;
// Exact ground impact moment of the falling pine tree inside Phase 3 (0.48..0.60)
export const LUMBERJACK_TREE_FALL_IMPACT = 0.568;

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeInCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * c;
}

function easeOutBack(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

/**
 * Pure deterministic 6-phase Lumberjack Forest story state machine.
 * Synchronized directly to normalized loop progress in [0, 1) so 10s, 15s, and 30s
 * exports always complete the entire story and loop seamlessly at 100% -> 0%.
 *
 * Phases:
 * 1. walk_to_tree (0.00 - 0.18): Walk from cozy left cabin to large right pine tree.
 * 2. chop         (0.18 - 0.48): 5 rhythmic axe swings with wood chips, leaves & trunk shake.
 * 3. tree_fall    (0.48 - 0.60): Weighted fall, micro screen-shake, dust cloud, becomes logs + stump.
 * 4. pickup       (0.60 - 0.70): Bend down and hoist cut logs onto shoulder.
 * 5. walk_home    (0.70 - 0.92): Carry logs back to cabin porch & set down neatly.
 * 6. regrow       (0.92 - 1.00): New pine tree gently sprouts from stump for seamless 0% loop.
 */
export function evaluateLumberjackState(
  rawProgress: number,
  durationSeconds: ExportDuration,
  bounds: SceneBounds
): LumberjackState {
  const progress = ((rawProgress % 1) + 1) % 1;
  const { width, groundTopY, groundBottomY } = bounds;
  const groundH = groundBottomY - groundTopY;

  // Key spatial anchors (work cleanly on both 9:16 and 1:1)
  const cabinDoorX = width * 0.255;
  const woodpileX = width * 0.305;
  const treeBaseX = width * 0.745;
  const chopStandX = width * 0.655;
  const pickupX = width * 0.715;
  const pathY = groundTopY + groundH * 0.56;

  // Determine active phase and local 0..1 progress
  let phase: LumberjackPhase = 'walk_to_tree';
  let phaseProgress = 0;

  if (progress < 0.18) {
    phase = 'walk_to_tree';
    phaseProgress = progress / 0.18;
  } else if (progress < 0.48) {
    phase = 'chop';
    phaseProgress = (progress - 0.18) / 0.30;
  } else if (progress < 0.60) {
    phase = 'tree_fall';
    phaseProgress = (progress - 0.48) / 0.12;
  } else if (progress < 0.70) {
    phase = 'pickup';
    phaseProgress = (progress - 0.60) / 0.10;
  } else if (progress < 0.92) {
    phase = 'walk_home';
    phaseProgress = (progress - 0.70) / 0.22;
  } else {
    phase = 'regrow';
    phaseProgress = (progress - 0.92) / 0.08;
  }

  let charX = cabinDoorX;
  const charY = pathY;
  let facing: 1 | -1 = 1;
  let pose: LumberjackState['pose'] = 'idle_axe';
  let walkPhase = 0;
  let axeSwingAngle = 0; // -1 = raised back, 0 = neutral, +1 = forward strike
  let carryLogs = false;
  let cabinLogsAdded = false;

  let chopIndex = -1;
  let chopImpact = 0;
  let treeShakeX = 0;
  let treeFallAngle = 0; // radians clockwise (0 = upright, PI/2 = flat)
  let treeOpacity = 1;
  let treeScaleY = 1;
  let stumpVisible = false;
  let felledLogsVisible = false;
  let felledLogsAlpha = 0;
  let cameraShakeX = 0;
  let cameraShakeY = 0;
  let dustBurst = 0;
  let regrowGlow = 0;

  const strideScale = Math.max(1, durationSeconds / 15);

  if (phase === 'walk_to_tree') {
    const ease = easeInOutCubic(phaseProgress);
    charX = cabinDoorX + (chopStandX - cabinDoorX) * ease;
    facing = 1;
    pose = 'walk_axe';
    walkPhase = phaseProgress * Math.PI * 10 * strideScale;
  } else if (phase === 'chop') {
    charX = chopStandX;
    facing = 1;
    pose = 'chop';

    // 5 full chop cycles across 0.18..0.48 (each cycle is 0.06 wide)
    const cycleFloat = phaseProgress * 5;
    chopIndex = Math.min(4, Math.floor(cycleFloat));
    const local = cycleFloat - chopIndex; // 0..1 within a single swing

    // Wind-up (0..0.46), fast strike (0.46..0.58), impact hold & rebound (0.58..1.0)
    if (local < 0.46) {
      axeSwingAngle = -smoothstep(0, 0.46, local);
    } else if (local < 0.58) {
      const strikeT = (local - 0.46) / 0.12;
      axeSwingAngle = -1 + 2 * easeInCubic(strikeT);
    } else {
      const reboundT = (local - 0.58) / 0.42;
      axeSwingAngle = 1 - smoothstep(0, 1, reboundT);
    }

    // Impact burst right after local = 0.583 (matches LUMBERJACK_CHOP_IMPACTS!)
    if (local >= 0.56 && local <= 0.92) {
      const decay = 1 - (local - 0.56) / 0.36;
      chopImpact = decay;
      treeShakeX = Math.sin(decay * Math.PI * 5) * decay * 5.5;
    }
  } else if (phase === 'tree_fall') {
    // Lumberjack steps slightly back watching the tree fall
    const stepBack = smoothstep(0, 0.35, phaseProgress);
    charX = chopStandX - stepBack * (width * 0.032);
    facing = 1;
    pose = 'idle_axe';
    stumpVisible = true;

    // Weighted fall: slow initial lean (0..0.73), accelerating crash at ~0.733 (progress = 0.568)
    const impactPhase = (LUMBERJACK_TREE_FALL_IMPACT - 0.48) / 0.12; // ~0.733
    if (phaseProgress < impactPhase) {
      const fallT = phaseProgress / impactPhase;
      treeFallAngle = easeInCubic(fallT) * (Math.PI * 0.49);
    } else {
      // Tiny weighted bounce & settle, then crossfade fallen canopy into neatly cut log stack
      const afterT = (phaseProgress - impactPhase) / (1 - impactPhase);
      const bounce = Math.sin(afterT * Math.PI) * (1 - afterT) * 0.055;
      treeFallAngle = Math.PI * 0.49 - bounce;

      // Micro screen-shake right at impact
      const shakeDecay = Math.max(0, 1 - afterT * 1.45);
      cameraShakeX = Math.sin(afterT * Math.PI * 9) * shakeDecay * 7.5;
      cameraShakeY = Math.cos(afterT * Math.PI * 7) * shakeDecay * 5.5;

      dustBurst = Math.sin(Math.min(1, afterT * 1.1) * Math.PI);
      treeOpacity = 1 - smoothstep(0.28, 0.92, afterT);
      felledLogsVisible = afterT > 0.2;
      felledLogsAlpha = smoothstep(0.2, 0.78, afterT);
    }
  } else if (phase === 'pickup') {
    stumpVisible = true;
    treeOpacity = 0;

    // Walk slightly closer to logs (0..0.28), bend & hoist logs (0.28..0.82), stand holding logs (0.82..1.0)
    if (phaseProgress < 0.28) {
      const t = easeInOutCubic(phaseProgress / 0.28);
      charX = chopStandX - width * 0.032 + (pickupX - (chopStandX - width * 0.032)) * t;
      facing = 1;
      pose = 'walk_axe';
      walkPhase = (phaseProgress / 0.28) * Math.PI * 2;
      felledLogsVisible = true;
      felledLogsAlpha = 1;
    } else if (phaseProgress < 0.76) {
      charX = pickupX;
      facing = 1;
      pose = 'pickup';
      const liftT = (phaseProgress - 0.28) / 0.48;
      felledLogsVisible = liftT < 0.65;
      felledLogsAlpha = liftT < 0.65 ? 1 - smoothstep(0.35, 0.65, liftT) : 0;
      carryLogs = liftT >= 0.55;
    } else {
      charX = pickupX;
      facing = -1;
      pose = 'carry_logs';
      carryLogs = true;
      felledLogsVisible = false;
    }
  } else if (phase === 'walk_home') {
    stumpVisible = true;
    treeOpacity = 0;

    // Carry logs home to woodpile near cabin porch (0..0.82), set down & walk to cabin door (0.82..1.0)
    if (phaseProgress < 0.82) {
      const t = easeInOutCubic(phaseProgress / 0.82);
      charX = pickupX + (woodpileX - pickupX) * t;
      facing = -1;
      pose = 'carry_logs';
      carryLogs = true;
      walkPhase = (phaseProgress / 0.82) * Math.PI * 10 * strideScale;
    } else {
      const t = easeInOutCubic((phaseProgress - 0.82) / 0.18);
      charX = woodpileX + (cabinDoorX - woodpileX) * t;
      facing = t > 0.7 ? 1 : -1;
      pose = t < 0.45 ? 'pickup' : 'walk_axe';
      carryLogs = false;
      cabinLogsAdded = true;
      walkPhase = t * Math.PI * 2;
    }
  } else {
    // Phase 6: regrow (0.92..1.00) — smooth new pine sprout back to 100% seamless loop!
    charX = cabinDoorX;
    facing = 1;
    pose = 'idle_axe';
    cabinLogsAdded = phaseProgress < 0.78;
    stumpVisible = phaseProgress < 0.65;

    const sprout = easeOutBack(phaseProgress);
    treeScaleY = Math.max(0.08, Math.min(1.06, sprout));
    treeOpacity = smoothstep(0, 0.35, phaseProgress);
    regrowGlow = Math.sin(phaseProgress * Math.PI);
  }

  return {
    phase,
    progress,
    phaseProgress,
    charX,
    charY,
    facing,
    pose,
    walkPhase,
    axeSwingAngle,
    carryLogs,
    cabinLogsAdded,
    chopIndex,
    chopImpact,
    treeBaseX,
    treeBaseY: pathY - 4,
    treeShakeX,
    treeFallAngle,
    treeOpacity,
    treeScaleY,
    stumpVisible,
    felledLogsVisible,
    felledLogsAlpha,
    cameraShakeX,
    cameraShakeY,
    dustBurst,
    regrowGlow,
    woodpileX,
  };
}

/**
 * Pure threshold detector that triggers exact synchronized SFX events
 * when loop progress crosses any of the 5 axe impacts or the tree-fall crash moment.
 */
export function detectLumberjackAudioEvents(
  prevProgress: number,
  nextProgress: number
): LumberjackAudioTrigger[] {
  const prev = ((prevProgress % 1) + 1) % 1;
  const next = ((nextProgress % 1) + 1) % 1;
  if (Math.abs(next - prev) < 1e-6) return [];

  const crossed = (threshold: number): boolean => {
    if (next >= prev) {
      return prev < threshold && next >= threshold;
    }
    // Wrapped around 1.0 -> 0.0
    return prev < threshold || next >= threshold;
  };

  const events: LumberjackAudioTrigger[] = [];
  for (let i = 0; i < LUMBERJACK_CHOP_IMPACTS.length; i++) {
    if (crossed(LUMBERJACK_CHOP_IMPACTS[i])) {
      events.push({
        kind: 'axe_hit',
        intensity: 0.82 + i * 0.045,
      });
    }
  }
  if (crossed(LUMBERJACK_TREE_FALL_IMPACT)) {
    events.push({
      kind: 'tree_fall',
      intensity: 1.0,
    });
  }
  return events;
}
