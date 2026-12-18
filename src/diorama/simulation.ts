import {
  AUTO_CYCLE_SECONDS,
  CHARACTER_OUTFITS,
  KITE_PALETTES,
  UMBRELLA_PALETTES,
  type AspectRatio,
  type CamperPose,
  type CozyNightActorPose,
  type ExportDuration,
  type KiteRig,
  type PixelScale,
  type Point2D,
  type RainWalkerPose,
  type SceneBounds,
  type SceneMode,
  type SceneTransitionState,
  type SkaterPose,
  type WeatherParticle,
} from './types';

export function getCanvasDimensions(aspectRatio: AspectRatio): {
  width: number;
  height: number;
} {
  return aspectRatio === '1:1'
    ? { width: 1080, height: 1080 }
    : { width: 1080, height: 1920 };
}

export function getPixelGridDimensions(
  pixelScale: PixelScale,
  aspectRatio: AspectRatio = '9:16'
): {
  width: number;
  height: number;
} {
  const { width, height } = getCanvasDimensions(aspectRatio);
  return {
    width: Math.round(width / pixelScale),
    height: Math.round(height / pixelScale),
  };
}

export function getSceneBounds(
  width: number,
  height: number,
  aspectRatio: AspectRatio = '9:16'
): SceneBounds {
  const isSquare = aspectRatio === '1:1';
  const horizonY = Math.round(height * (isSquare ? 0.42 : 0.36));
  const groundTopY = Math.round(height * (isSquare ? 0.49 : 0.43));
  const groundBottomY = Math.round(height * (isSquare ? 0.92 : 0.91));
  const marginX = Math.max(18, Math.round(width * 0.09));
  return { width, height, horizonY, groundTopY, groundBottomY, marginX };
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Returns an exact angular frequency omega so that sin(omega * t) completes
 * an integer number of full cycles over durationSeconds when seamlessLoop is active.
 */
export function loopOmega(
  baseFreq: number,
  durationSeconds: ExportDuration,
  seamlessLoop: boolean
): number {
  if (!seamlessLoop) return baseFreq;
  const rawCycles = (baseFreq * durationSeconds) / (Math.PI * 2);
  const integerCycles = Math.max(1, Math.round(rawCycles));
  return (integerCycles * Math.PI * 2) / durationSeconds;
}

/**
 * Computes active scene and cross-fade weights for Winter Ice.
 * In seamless loop mode, splits the export duration cleanly in half so the loop
 * returns to the exact initial scene weight at t = durationSeconds.
 */
export function computeSceneTransitionState(
  mode: SceneMode,
  elapsedSeconds: number,
  cycleSeconds: number = AUTO_CYCLE_SECONDS,
  fadeSeconds: number = 1.1,
  seamlessLoop: boolean = false,
  exportDuration: ExportDuration = 15
): SceneTransitionState {
  if (mode === 'kite') {
    return {
      activeScene: 'kite',
      kiteWeight: 1,
      skatingWeight: 0,
      cycleProgress: 0,
      secondsUntilSwitch: cycleSeconds,
    };
  }

  if (mode === 'skating') {
    return {
      activeScene: 'skating',
      kiteWeight: 0,
      skatingWeight: 1,
      cycleProgress: 0,
      secondsUntilSwitch: cycleSeconds,
    };
  }

  const effectiveCycle = seamlessLoop ? exportDuration / 2 : cycleSeconds;
  const safeElapsed = Math.max(0, elapsedSeconds);
  const totalPeriod = effectiveCycle * 2;
  const periodTime = safeElapsed % totalPeriod;
  const inKiteSlot = periodTime < effectiveCycle;
  const slotTime = inKiteSlot ? periodTime : periodTime - effectiveCycle;
  const activeScene = inKiteSlot ? 'kite' : 'skating';
  const secondsUntilSwitch = Math.max(0, effectiveCycle - slotTime);

  const clampedFade = Math.min(fadeSeconds, effectiveCycle * 0.3);
  let blendToNext = 0;
  if (slotTime > effectiveCycle - clampedFade) {
    blendToNext = smoothstep(effectiveCycle - clampedFade, effectiveCycle, slotTime);
  }

  const kiteWeight = inKiteSlot ? 1 - blendToNext : blendToNext;
  const skatingWeight = 1 - kiteWeight;

  return {
    activeScene,
    kiteWeight,
    skatingWeight,
    cycleProgress: slotTime / effectiveCycle,
    secondsUntilSwitch,
  };
}

/**
 * Exact integer Bresenham line algorithm for crisp 1px pixel-art lines.
 */
export function bresenhamLine(
  x0: number,
  y0: number,
  x1: number,
  y1: number
): Point2D[] {
  let cx = Math.round(x0);
  let cy = Math.round(y0);
  const tx = Math.round(x1);
  const ty = Math.round(y1);

  const points: Point2D[] = [];
  const dx = Math.abs(tx - cx);
  const dy = Math.abs(ty - cy);
  const sx = cx < tx ? 1 : -1;
  const sy = cy < ty ? 1 : -1;
  let err = dx - dy;

  while (true) {
    points.push({ x: cx, y: cy });
    if (cx === tx && cy === ty) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
  }
  return points;
}

/**
 * Smooth quadratic Bezier samples for fluid 60 FPS kite strings (rendered cleanly on pixel grid).
 */
export function sampleQuadraticCurve(
  start: Point2D,
  control: Point2D,
  end: Point2D,
  steps: number = 28
): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    pts.push({
      x: inv * inv * start.x + 2 * inv * t * control.x + t * t * end.x,
      y: inv * inv * start.y + 2 * inv * t * control.y + t * t * end.y,
    });
  }
  return pts;
}

/**
 * Computes Hi-Bit Winter Ice kite flyers & soaring colorful kites in HD canvas coordinates.
 */
export function computeKiteRigs(
  count: number,
  time: number,
  bounds: SceneBounds,
  durationSeconds: ExportDuration = 15,
  seamlessLoop: boolean = false
): KiteRig[] {
  const clampedCount = Math.max(1, Math.min(6, Math.round(count)));
  const rigs: KiteRig[] = [];

  const layoutSlots: Array<{
    nx: number;
    ny: number;
    kiteNx: number;
    kiteNy: number;
    facing: 1 | -1;
  }> = [
    { nx: 0.30, ny: 0.72, kiteNx: 0.38, kiteNy: 0.14, facing: 1 },
    { nx: 0.69, ny: 0.63, kiteNx: 0.75, kiteNy: 0.21, facing: 1 },
    { nx: 0.50, ny: 0.80, kiteNx: 0.57, kiteNy: 0.11, facing: 1 },
    { nx: 0.20, ny: 0.59, kiteNx: 0.23, kiteNy: 0.23, facing: 1 },
    { nx: 0.80, ny: 0.75, kiteNx: 0.84, kiteNy: 0.16, facing: -1 },
    { nx: 0.44, ny: 0.57, kiteNx: 0.48, kiteNy: 0.25, facing: 1 },
  ];

  const usableW = bounds.width - bounds.marginX * 2;
  const usableGroundH = bounds.groundBottomY - bounds.groundTopY;
  const maxSkyKiteY = Math.max(
    bounds.height * 0.08,
    bounds.horizonY - bounds.height * 0.08
  );

  const wSwayX = loopOmega(1.15, durationSeconds, seamlessLoop);
  const wSwayX2 = loopOmega(2.3, durationSeconds, seamlessLoop);
  const wSwayY = loopOmega(1.55, durationSeconds, seamlessLoop);
  const wTug = loopOmega(2.1, durationSeconds, seamlessLoop);
  const wTail = loopOmega(4.6, durationSeconds, seamlessLoop);

  for (let i = 0; i < clampedCount; i++) {
    const slot = layoutSlots[i % layoutSlots.length];
    const phase = i * 1.9 + 0.4;

    const charX = bounds.marginX + usableW * slot.nx;
    const charY = bounds.groundTopY + usableGroundH * ((slot.ny - 0.43) / 0.48);

    // Smooth sinusoidal arm tug
    const tugWave = Math.sin(time * wTug + phase);
    const tugAmount = Math.max(0, tugWave) * 0.85;

    const handX = charX + slot.facing * (bounds.width * 0.015);
    const handY = charY - bounds.height * 0.028 - tugAmount * (bounds.height * 0.004);

    const windSwayX =
      Math.sin(time * wSwayX + phase) * (bounds.width * 0.055) +
      Math.sin(time * wSwayX2 + phase * 1.7) * (bounds.width * 0.014);
    const windSwayY =
      Math.cos(time * wSwayY + phase * 0.8) * (bounds.height * 0.022);

    const kiteX = Math.max(
      bounds.marginX,
      Math.min(bounds.width - bounds.marginX, bounds.width * slot.kiteNx + windSwayX)
    );
    const kiteY = Math.max(
      bounds.height * 0.08,
      Math.min(maxSkyKiteY, bounds.height * slot.kiteNy + windSwayY)
    );

    const midX = (handX + kiteX) * 0.5;
    const midY = (handY + kiteY) * 0.5;
    const bowX =
      midX +
      Math.sin(time * wSwayY + phase) * (bounds.width * 0.026) -
      bounds.width * 0.045;
    const bowY = midY + bounds.height * 0.048 - tugAmount * (bounds.height * 0.012);

    const stringPoints = sampleQuadraticCurve(
      { x: handX, y: handY },
      { x: bowX, y: bowY },
      { x: kiteX, y: kiteY + bounds.height * 0.008 },
      28
    );

    const kiteVelX = Math.cos(time * wSwayX + phase);
    const kiteTilt = kiteVelX * 0.16;

    const tailPoints: Point2D[] = [];
    const tailStep = bounds.height * 0.0085;
    for (let s = 1; s <= 9; s++) {
      const flutter =
        Math.sin(time * wTail - s * 0.72 + phase) * (bounds.width * (0.004 + s * 0.0016));
      tailPoints.push({
        x: kiteX - kiteTilt * s * 10 + flutter - s * (bounds.width * 0.004),
        y: kiteY + bounds.height * 0.012 + s * tailStep,
      });
    }

    rigs.push({
      id: i,
      charX,
      charY,
      handX,
      handY,
      kiteX,
      kiteY,
      kiteTilt,
      facing: slot.facing,
      tugAmount,
      outfitIndex: i % CHARACTER_OUTFITS.length,
      kiteStyleIndex: i % KITE_PALETTES.length,
      stringPoints,
      tailPoints,
    });
  }

  return rigs;
}

/**
 * Evaluates smooth sub-pixel paired skating position with sinusoidal/cubic-like curve cadence.
 */
function evalSkaterXY(
  pairIndex: number,
  memberIndex: number,
  t: number,
  bounds: SceneBounds,
  durationSeconds: ExportDuration,
  seamlessLoop: boolean
): Point2D {
  const groundH = bounds.groundBottomY - bounds.groundTopY;
  const centerX = bounds.width * 0.5;
  const laneOffsets = [-0.12, 0.14, -0.02, 0.06];
  const centerY =
    bounds.groundTopY + groundH * (0.50 + laneOffsets[pairIndex % laneOffsets.length]);

  const radiusX = (bounds.width - bounds.marginX * 2) * 0.36;
  const radiusY = groundH * 0.24;

  const pairPhase = pairIndex * Math.PI + (pairIndex >= 2 ? 1.15 : 0.25);
  const dir = pairIndex % 2 === 0 ? 1 : -1;

  const wMain = loopOmega(0.42, durationSeconds, seamlessLoop);
  const wOrbit = loopOmega(0.62, durationSeconds, seamlessLoop);

  const baseX = centerX + Math.sin(t * wMain * dir + pairPhase) * radiusX;
  const baseY = centerY + Math.sin(t * wMain * 2 * dir + pairPhase) * radiusY * 0.78;

  const orbitAngle = t * wOrbit + pairIndex * 1.2 + memberIndex * Math.PI;
  const pairSpacingX = bounds.width * 0.085;
  const pairSpacingY = groundH * 0.045;

  const x = baseX + Math.cos(orbitAngle) * pairSpacingX;
  const y = baseY + Math.sin(orbitAngle) * pairSpacingY;

  return {
    x: Math.max(bounds.marginX + 24, Math.min(bounds.width - bounds.marginX - 24, x)),
    y: Math.max(bounds.groundTopY + 32, Math.min(bounds.groundBottomY - 24, y)),
  };
}

/**
 * Computes fluid 60 FPS sub-pixel skater poses including smooth turning lean angle.
 */
export function sampleSkaterPoses(
  count: number,
  time: number,
  bounds: SceneBounds,
  durationSeconds: ExportDuration = 15,
  seamlessLoop: boolean = false
): SkaterPose[] {
  const clampedCount = Math.max(1, Math.min(8, Math.round(count)));
  const poses: SkaterPose[] = [];
  const dt = 0.04;
  const wStride = loopOmega(3.6, durationSeconds, seamlessLoop);

  for (let i = 0; i < clampedCount; i++) {
    const pairIndex = Math.floor(i / 2);
    const memberIndex = i % 2;

    const prev = evalSkaterXY(pairIndex, memberIndex, time - dt, bounds, durationSeconds, seamlessLoop);
    const curr = evalSkaterXY(pairIndex, memberIndex, time, bounds, durationSeconds, seamlessLoop);
    const next = evalSkaterXY(pairIndex, memberIndex, time + dt, bounds, durationSeconds, seamlessLoop);

    const vx = (next.x - prev.x) / (2 * dt);
    const vy = (next.y - prev.y) / (2 * dt);
    // Lateral acceleration gives natural centrifugal lean into turns!
    const ax = (next.x - 2 * curr.x + prev.x) / (dt * dt);
    const rawLean = Math.max(-1, Math.min(1, vx * 0.0028 + ax * 0.0018));

    poses.push({
      id: i,
      pairIndex,
      memberIndex,
      x: curr.x,
      y: curr.y,
      vx,
      vy,
      lean: rawLean,
      facing: vx >= 0 ? 1 : -1,
      stridePhase: time * wStride + i * 1.15,
      outfitIndex: i % CHARACTER_OUTFITS.length,
    });
  }

  return poses;
}

/**
 * Rainy Street theme: characters strolling serenely along the wet reflective street
 * carrying colorful pixel umbrellas. Wraps cleanly for seamless video loops.
 */
export function sampleRainWalkers(
  count: number,
  time: number,
  bounds: SceneBounds,
  durationSeconds: ExportDuration = 15,
  seamlessLoop: boolean = false
): RainWalkerPose[] {
  const clampedCount = Math.max(1, Math.min(6, Math.round(count)));
  const poses: RainWalkerPose[] = [];
  const groundH = bounds.groundBottomY - bounds.groundTopY;
  const spanW = bounds.width + 180;
  const wWalk = loopOmega(4.4, durationSeconds, seamlessLoop);

  const lanes = [0.44, 0.64, 0.32, 0.75, 0.54, 0.24];

  for (let i = 0; i < clampedCount; i++) {
    const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const laneY = bounds.groundTopY + groundH * lanes[i % lanes.length];
    const startNorm = (i * 0.31 + 0.14) % 1;

    // In seamless mode, each walker traverses exact integer 1x street span over durationSeconds
    const cyclesPerDuration = seamlessLoop ? 1 : 0.72 + (i % 3) * 0.14;
    const speedNorm = cyclesPerDuration / durationSeconds;
    const progress = (((startNorm + dir * time * speedNorm) % 1) + 1) % 1;
    const x = -90 + progress * spanW;
    const vx = dir * speedNorm * spanW;

    const umb = UMBRELLA_PALETTES[i % UMBRELLA_PALETTES.length];
    poses.push({
      id: i,
      x,
      y: laneY,
      vx,
      facing: dir,
      walkPhase: time * wWalk + i * 1.6,
      outfitIndex: i % CHARACTER_OUTFITS.length,
      umbrellaColor: umb.color,
      umbrellaShade: umb.shade,
      umbrellaHighlight: umb.highlight,
    });
  }

  return poses;
}

/**
 * Sunset Campfire theme: cozy characters seated around the glowing pixel campfire
 * gently swaying & warming their hands.
 */
export function sampleCampfireCharacters(
  count: number,
  time: number,
  bounds: SceneBounds,
  durationSeconds: ExportDuration = 15,
  seamlessLoop: boolean = false
): CamperPose[] {
  const clampedCount = Math.max(1, Math.min(6, Math.round(count)));
  const groundH = bounds.groundBottomY - bounds.groundTopY;
  const fireX = bounds.width * 0.5;
  const fireY = bounds.groundTopY + groundH * 0.54;
  const wSway = loopOmega(1.8, durationSeconds, seamlessLoop);

  const seatOffsets: Array<{ dx: number; dy: number; facing: 1 | -1; seated: boolean }> = [
    { dx: -0.17, dy: 0.04, facing: 1, seated: true },
    { dx: 0.18, dy: 0.05, facing: -1, seated: true },
    { dx: -0.27, dy: -0.05, facing: 1, seated: false },
    { dx: 0.28, dy: -0.04, facing: -1, seated: false },
    { dx: -0.10, dy: 0.16, facing: 1, seated: true },
    { dx: 0.12, dy: 0.16, facing: -1, seated: true },
  ];

  const poses: CamperPose[] = [];
  for (let i = 0; i < clampedCount; i++) {
    const slot = seatOffsets[i % seatOffsets.length];
    poses.push({
      id: i,
      x: fireX + slot.dx * bounds.width,
      y: fireY + slot.dy * groundH,
      facing: slot.facing,
      seated: slot.seated,
      outfitIndex: i % CHARACTER_OUTFITS.length,
      swayPhase: time * wSway + i * 1.4,
    });
  }

  return poses;
}

/**
 * Cozy Night theme: characters relaxing on the warm terrace or taking a slow midnight stroll.
 */
export function sampleCozyNightActors(
  count: number,
  time: number,
  bounds: SceneBounds,
  durationSeconds: ExportDuration = 15,
  seamlessLoop: boolean = false
): CozyNightActorPose[] {
  const clampedCount = Math.max(1, Math.min(6, Math.round(count)));
  const groundH = bounds.groundBottomY - bounds.groundTopY;
  const wWalk = loopOmega(3.2, durationSeconds, seamlessLoop);
  const wDrift = loopOmega(0.45, durationSeconds, seamlessLoop);

  const slots: Array<{ nx: number; ny: number; walking: boolean; facing: 1 | -1 }> = [
    { nx: 0.28, ny: 0.56, walking: false, facing: 1 },
    { nx: 0.52, ny: 0.68, walking: true, facing: 1 },
    { nx: 0.74, ny: 0.53, walking: false, facing: -1 },
    { nx: 0.36, ny: 0.76, walking: true, facing: -1 },
    { nx: 0.64, ny: 0.60, walking: false, facing: -1 },
    { nx: 0.20, ny: 0.66, walking: false, facing: 1 },
  ];

  const poses: CozyNightActorPose[] = [];
  for (let i = 0; i < clampedCount; i++) {
    const slot = slots[i % slots.length];
    let x = bounds.width * slot.nx;
    const y = bounds.groundTopY + groundH * slot.ny;
    let vx = 0;
    let facing = slot.facing;

    if (slot.walking) {
      const amp = bounds.width * 0.16;
      const angle = time * wDrift + i * 2.1;
      x = bounds.width * 0.5 + Math.sin(angle) * amp;
      vx = Math.cos(angle) * amp * wDrift;
      facing = vx >= 0 ? 1 : -1;
    }

    poses.push({
      id: i,
      x,
      y,
      vx,
      facing,
      walking: slot.walking,
      walkPhase: time * wWalk + i * 1.3,
      outfitIndex: i % CHARACTER_OUTFITS.length,
    });
  }

  return poses;
}

/**
 * Deterministic Mulberry32 PRNG.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Creates normalized (0..1) weather particles that evaluate deterministically at any time t
 * so seamless video loops wrap with 100% precision.
 */
export function createWeatherParticles(
  count: number,
  seed: number = 9042
): WeatherParticle[] {
  const rng = createSeededRng(seed);
  const items: WeatherParticle[] = [];
  for (let i = 0; i < count; i++) {
    const depth = rng();
    items.push({
      id: i,
      x: rng(),
      y: rng(),
      speedX: -0.03 - depth * 0.04,
      speedY: 0.05 + depth * 0.08,
      size: depth > 0.78 ? 2 : 1,
      depth,
      phase: rng() * Math.PI * 2,
    });
  }
  return items;
}

/**
 * Evaluates a particle's wrapped (x, y) in [0, 1) cleanly at time t.
 * When seamlessLoop is true, quantized velocities ensure exact loop closure at t = durationSeconds.
 */
export function evaluateParticlePosition(
  p: WeatherParticle,
  time: number,
  mode: 'snow' | 'rain' | 'embers',
  durationSeconds: ExportDuration,
  seamlessLoop: boolean
): { x: number; y: number } {
  let vx = p.speedX;
  let vy = p.speedY;
  let swayAmp = 0.014;
  let swayFreq = 1.4;

  if (mode === 'rain') {
    vx = -0.14 - p.depth * 0.08;
    vy = 0.55 + p.depth * 0.35;
    swayAmp = 0;
  } else if (mode === 'embers') {
    vx = (p.depth - 0.5) * 0.04;
    vy = -(0.04 + p.depth * 0.06);
    swayAmp = 0.025;
    swayFreq = 1.9;
  }

  if (seamlessLoop) {
    // Quantize linear displacement so particle wraps an exact integer number of screen heights/widths
    const quantize = (v: number): number => {
      if (Math.abs(v) < 1e-4) return 0;
      const sign = v >= 0 ? 1 : -1;
      const cycles = Math.max(1, Math.round(Math.abs(v) * durationSeconds));
      return (sign * cycles) / durationSeconds;
    };
    vx = mode === 'embers' ? 0 : quantize(vx);
    vy = quantize(vy);
    swayFreq = loopOmega(swayFreq, durationSeconds, true);
  }

  const sway = swayAmp > 0 ? Math.sin(time * swayFreq + p.phase) * swayAmp : 0;
  const x = (((p.x + vx * time + sway) % 1) + 1) % 1;
  const y = (((p.y + vy * time) % 1) + 1) % 1;
  return { x, y };
}

export interface VideoFormatSelection {
  mimeType: string;
  extension: 'mp4' | 'webm';
  label: string;
}

export function selectBestVideoMimeType(
  isTypeSupported: (mime: string) => boolean,
  hasAudio: boolean = false
): VideoFormatSelection {
  const candidates: VideoFormatSelection[] = hasAudio
    ? [
        { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4', label: 'MP4 (H.264 + AAC)' },
        { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4' },
        { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm', label: 'WebM (VP9 + Opus)' },
        { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm', label: 'WebM (VP8 + Opus)' },
        { mimeType: 'video/webm;codecs=vp9', extension: 'webm', label: 'WebM (VP9)' },
        { mimeType: 'video/webm', extension: 'webm', label: 'WebM' },
      ]
    : [
        { mimeType: 'video/mp4;codecs=avc1.42E01E', extension: 'mp4', label: 'MP4 (H.264)' },
        { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4' },
        { mimeType: 'video/webm;codecs=vp9', extension: 'webm', label: 'WebM (VP9)' },
        { mimeType: 'video/webm;codecs=vp8', extension: 'webm', label: 'WebM (VP8)' },
        { mimeType: 'video/webm', extension: 'webm', label: 'WebM' },
      ];

  for (const candidate of candidates) {
    if (isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }

  return { mimeType: '', extension: 'webm', label: 'WebM' };
}
