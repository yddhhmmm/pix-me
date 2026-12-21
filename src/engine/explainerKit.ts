// =============================================================================
// 2D ENGINEERING EXPLAINER ENGINE KIT (Reusable across mechanical Edukasi themes)
// =============================================================================

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

// =============================================================================
// 1. CONTINUOUS 2.5D VIRTUAL CAMERA RIG (Camera2D)
// =============================================================================

export interface CameraKeyframe {
  /** Normalized timeline progress 0..1 */
  t: number;
  /** World-space focus center X */
  x: number;
  /** World-space focus center Y */
  y: number;
  /** Camera zoom factor (1.0 = wide, >1.0 = push-in macro) */
  zoom: number;
}

export interface CameraPose {
  x: number;
  y: number;
  zoom: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

/**
 * Continuous 2.5D Virtual Camera Rig supporting smooth `easeInOutCubic` interpolation
 * across a single uninterrupted timeline (wide -> macro push-in -> vertical pan -> pull-back)
 * plus exact `worldToScreen` projection so high-res HUD callouts stay locked to zoomed pixel art.
 */
export class Camera2D {
  private readonly keyframes: readonly CameraKeyframe[];

  constructor(keyframes: CameraKeyframe[]) {
    if (keyframes.length === 0) {
      this.keyframes = [{ t: 0, x: 0, y: 0, zoom: 1 }];
    } else {
      this.keyframes = [...keyframes].sort((a, b) => a.t - b.t);
    }
  }

  public evaluate(progressRaw: number): CameraPose {
    const t = ((progressRaw % 1) + 1) % 1;
    const kf = this.keyframes;
    if (kf.length === 1 || t <= kf[0].t) {
      return { x: kf[0].x, y: kf[0].y, zoom: kf[0].zoom };
    }
    const last = kf[kf.length - 1];
    if (t >= last.t) {
      return { x: last.x, y: last.y, zoom: last.zoom };
    }

    for (let i = 0; i < kf.length - 1; i++) {
      const a = kf[i];
      const b = kf[i + 1];
      if (t >= a.t && t <= b.t) {
        const span = Math.max(1e-6, b.t - a.t);
        const e = easeInOutCubic((t - a.t) / span);
        return {
          x: lerp(a.x, b.x, e),
          y: lerp(a.y, b.y, e),
          zoom: lerp(a.zoom, b.zoom, e),
        };
      }
    }

    return { x: last.x, y: last.y, zoom: last.zoom };
  }

  /**
   * Applies camera transform to a canvas context whose center is `(canvasW/2, canvasH/2)`
   * and where `worldUnitScale` maps 1 world unit to pixels at `zoom = 1`.
   */
  public applyTransform(
    ctx: CanvasRenderingContext2D,
    pose: CameraPose,
    canvasW: number,
    canvasH: number,
    worldUnitScale = 1
  ): void {
    ctx.translate(canvasW * 0.5, canvasH * 0.5);
    ctx.scale(pose.zoom * worldUnitScale, pose.zoom * worldUnitScale);
    ctx.translate(-pose.x, -pose.y);
  }

  /**
   * Projects a world-space point `(wx, wy)` directly into full-resolution HD screen coordinates
   * (`hdW x hdH`), matching the upscaled pixel-art layer (`pixelW x pixelH`) accurately at any zoom/pan.
   */
  public worldToScreen(
    wx: number,
    wy: number,
    pose: CameraPose,
    hdW: number,
    hdH: number,
    worldUnitScale = 1,
    pixelW: number = hdW,
    pixelH: number = hdH
  ): ScreenPoint {
    const px = (wx - pose.x) * pose.zoom * worldUnitScale + pixelW * 0.5;
    const py = (wy - pose.y) * pose.zoom * worldUnitScale + pixelH * 0.5;
    return {
      x: px * (hdW / pixelW),
      y: py * (hdH / pixelH),
    };
  }
}

// =============================================================================
// 2. TIME-DILATION CONTROLLER (TimeDilation)
// =============================================================================

export type TimeBadgeTone = 'normal' | 'slow' | 'accel';

export interface TimeDilationSnapshot {
  timeScale: number; // e.g. 1.0 -> 1/128 -> ... -> 1.0
  speedRatio: number; // 0..1 normalized for speedometer needle
  phase: number; // strictly non-decreasing accumulated mechanical phase (radians)
  rpm: number;
  snipsPerSec: number;
  badgeText: string;
  badgeTone: TimeBadgeTone;
}

/**
 * Physical Time-Dilation Controller:
 * - Tracks dynamic time scale (1.0 Real Speed down to 1/128 or 1/256 slow-mo, then x2 ramp).
 * - Accumulates mechanical phase monotonically (`phase += dt * baseSpeed * timeScale`) so shafts,
 *   pins, and blades slow down and accelerate smoothly without ever jumping backwards.
 * - Also provides `buildSeamlessPhaseTable` for deterministic zero-seam 0%===100% loop playback.
 */
export class TimeDilation {
  private phase: number = 0;
  private timeScale: number = 1.0;

  constructor(initialPhase = 0, initialTimeScale = 1.0) {
    this.phase = initialPhase;
    this.timeScale = Math.max(0, initialTimeScale);
  }

  public getPhase(): number {
    return this.phase;
  }

  public getTimeScale(): number {
    return this.timeScale;
  }

  public reset(phase = 0, timeScale = 1.0): void {
    this.phase = phase;
    this.timeScale = Math.max(0, timeScale);
  }

  /**
   * Advances accumulated phase physically (`phase += dt * baseSpeed * timeScale`).
   * Guaranteed monotonic when `dt >= 0` and `baseSpeed >= 0`.
   */
  public step(dtSeconds: number, timeScale: number, baseSpeedRadPerSec: number): number {
    const safeDt = Math.max(0, dtSeconds);
    const safeScale = Math.max(0, timeScale);
    this.timeScale = safeScale;
    this.phase += safeDt * Math.max(0, baseSpeedRadPerSec) * safeScale;
    return this.phase;
  }

  /**
   * Precomputes a monotonic cumulative phase table over `progress ∈ [0, 1]` whose derivative
   * matches `sampleTimeScale(p)` exactly and whose total span is an exact integer multiple
   * of `2 * Math.PI`, guaranteeing both physical time-dilation and 100% seamless loop closure!
   */
  public static buildSeamlessPhaseTable(
    sampleTimeScale: (progress: number) => number,
    totalCycles: number,
    steps = 1024
  ): Float64Array {
    const table = new Float64Array(steps + 1);
    let accum = 0;
    table[0] = 0;
    for (let i = 1; i <= steps; i++) {
      const pMid = (i - 0.5) / steps;
      const w = Math.max(1e-5, sampleTimeScale(pMid));
      accum += w / steps;
      table[i] = accum;
    }
    const targetRad = Math.max(1, Math.round(totalCycles)) * Math.PI * 2;
    const norm = accum > 0 ? targetRad / accum : 0;
    for (let i = 0; i <= steps; i++) {
      table[i] *= norm;
    }
    return table;
  }

  /**
   * Samples a precomputed seamless cumulative phase table linearly at normalized progress 0..1.
   */
  public static samplePhaseTable(table: Float64Array, progressRaw: number): number {
    const p = ((progressRaw % 1) + 1) % 1;
    const maxIdx = table.length - 1;
    const f = p * maxIdx;
    const idx = Math.min(maxIdx - 1, Math.floor(f));
    const frac = f - idx;
    return table[idx] + (table[idx + 1] - table[idx]) * frac;
  }

  /**
   * Maps `timeScale` logarithmically to a responsive 0..1 speedometer needle position so both
   * 128x slow-mo and stepped x2 accelerations visibly sweep the analog dial!
   */
  public static computeNeedleRatio(timeScale: number, minScale = 1 / 128): number {
    if (timeScale <= minScale) return 0.06;
    if (timeScale >= 1) return 1.0;
    const logMin = Math.log2(minScale);
    const logVal = Math.log2(Math.max(minScale, timeScale));
    const t = (logVal - logMin) / (0 - logMin); // 0..1 across x2 doublings
    return 0.06 + clamp01(t) * 0.94;
  }
}

// =============================================================================
// 3. LAYERED X-RAY CROSSFADE HELPER
// =============================================================================

export interface XRayLayerWeights {
  internalAlpha: number;
  casingSolidAlpha: number;
  xrayOutlineAlpha: number;
  xrayGlassTintAlpha: number;
}

export function computeXRayLayerWeights(casingAlphaRaw: number): XRayLayerWeights {
  const c = clamp01(casingAlphaRaw);
  const xrayStrength = clamp01((1 - c) / 0.88);
  return {
    internalAlpha: clamp01(0.18 + xrayStrength * 0.82),
    casingSolidAlpha: c,
    xrayOutlineAlpha: xrayStrength * 0.85,
    xrayGlassTintAlpha: xrayStrength * 0.16,
  };
}

/**
 * Renders a 2-layer engineering cutaway object:
 * 1) Internal mechanical components (battery, motor, pin, yoke, blades).
 * 2) Outer solid casing faded dynamically via `casingAlpha` (1.0 solid -> 0.12 translucent X-Ray glass)
 *    with an optional crisp technical X-Ray silhouette outline when transparent.
 */
export function renderLayeredXRayObject(
  ctx: CanvasRenderingContext2D,
  casingAlpha: number,
  drawInternal: (ctx: CanvasRenderingContext2D, weights: XRayLayerWeights) => void,
  drawOuterCasing: (ctx: CanvasRenderingContext2D, weights: XRayLayerWeights) => void,
  drawXRayOutline?: (ctx: CanvasRenderingContext2D, weights: XRayLayerWeights) => void
): void {
  const weights = computeXRayLayerWeights(casingAlpha);

  // Layer 1: Internal Mechanism (always crisp when casing fades toward X-Ray)
  if (weights.casingSolidAlpha < 0.995) {
    ctx.save();
    drawInternal(ctx, weights);
    ctx.restore();
  }

  // Layer 2: Outer Solid Casing (fades cleanly from 1.0 -> 0.12)
  if (weights.casingSolidAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = weights.casingSolidAlpha;
    drawOuterCasing(ctx, weights);
    ctx.restore();
  }

  // Layer 3: Crisp translucent X-Ray glass outline so casing silhouette stays legible
  if (drawXRayOutline && weights.xrayOutlineAlpha > 0.02) {
    ctx.save();
    drawXRayOutline(ctx, weights);
    ctx.restore();
  }
}

// =============================================================================
// 4. HIGH-RES TELEMETRY HUD OVERLAY (drawTelemetryHUD)
// =============================================================================

export interface TelemetryHUDState {
  badgeText: string; // e.g. 'REAL SPEED', '128x SLOWER', 'x2 FASTER!'
  badgeTone: TimeBadgeTone;
  speedRatio: number; // 0..1 needle position
  rpm: number; // e.g. 7200 -> 0056 -> ... -> 7200
  snipsPerSec: number; // e.g. 240 -> 002 -> ... -> 240
  counterUnit?: 'RPM' | 'SNIPS/S';
  /** Optional gauge mode: 'speed' (default mechanical) or 'heat' (green-yellow up to threshold -> red danger zone) */
  dialMode?: 'speed' | 'heat';
  /** Optional label under dial pivot (default 'SPEED') */
  dialLabel?: string;
  /** Optional 0..1 threshold tick marker on heat gauge (e.g. 43°C cutoff) */
  dialThresholdRatio?: number;
  /** Optional formatted primary counter string (overrides padded RPM number, e.g. '37.0') */
  primaryValueText?: string;
  /** Optional primary unit text (overrides 'RPM', e.g. '°C') */
  primaryUnitText?: string;
  /** Optional secondary readout line (overrides 'XXX SNIPS/S', e.g. 'REAL: 37.0°C') */
  secondaryReadoutText?: string;
  /** Optional thematic border color override for the step title banner */
  bannerBorderColor?: string;
  stepNumber: number; // 1..5
  stepTotal?: number; // default 5
  stepTitle: string; // concise 1-line heading
  stepSubtitle?: string; // concise 2nd line
  accentColor?: string;
  pulseFlash?: number; // 0..1 subtle accent flash on x2 speed jumps
}

function getToneColors(tone: TimeBadgeTone, accentColor: string): {
  bg: string;
  border: string;
  text: string;
  dot: string;
} {
  if (tone === 'slow') {
    return {
      bg: 'rgba(8, 34, 52, 0.88)',
      border: '#38BDF8',
      text: '#E0F2FE',
      dot: '#38BDF8',
    };
  }
  if (tone === 'accel') {
    return {
      bg: 'rgba(56, 26, 8, 0.92)',
      border: '#FB923C',
      text: '#FFEDD5',
      dot: '#F97316',
    };
  }
  return {
    bg: 'rgba(13, 24, 34, 0.86)',
    border: accentColor,
    text: '#F1F5F9',
    dot: '#34D399',
  };
}

/**
 * Draws the High-Resolution Engineering Telemetry HUD in the upper safe zone of the canvas:
 * - Left: Dynamic time-scale badge (`REAL SPEED`, `128x SLOWER`, `x2 FASTER!`)
 * - Center: Retro-pixel minimalist analog speedometer / thermal gauge with responsive needle
 * - Right: Monospace digital RPM & SNIPS/S counter (or custom unit readout such as `°C`)
 * - Below bar: Compact 1-2 line Step Title banner with numbered step badge (1-5)
 */
export function drawTelemetryHUD(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  hud: TelemetryHUDState
): void {
  const isSquare = width === height;
  const accent = hud.accentColor ?? '#F59E0B';
  const tone = getToneColors(hud.badgeTone, accent);
  const flash = clamp01(hud.pulseFlash ?? 0);
  const isHeatDial = hud.dialMode === 'heat';
  const thresholdRatio = clamp01(hud.dialThresholdRatio ?? 0.42);
  const ratio = clamp01(hud.speedRatio);
  const overHeatThreshold = isHeatDial && ratio >= thresholdRatio;

  const marginX = isSquare ? 34 : 38;
  const topY = isSquare ? 24 : 38;
  const barW = width - marginX * 2;
  const barH = isSquare ? 88 : 102;

  ctx.save();
  ctx.imageSmoothingEnabled = true;

  // Main upper telemetry glass bar
  ctx.fillStyle = 'rgba(9, 14, 22, 0.84)';
  ctx.beginPath();
  ctx.roundRect(marginX, topY, barW, barH, 14);
  ctx.fill();

  ctx.strokeStyle =
    flash > 0.05
      ? `rgba(251, 146, 60, ${(0.55 + flash * 0.45).toFixed(2)})`
      : overHeatThreshold
        ? 'rgba(239, 68, 68, 0.62)'
        : 'rgba(148, 179, 206, 0.28)';
  ctx.lineWidth = flash > 0.05 || overHeatThreshold ? 2.5 : 1.75;
  ctx.beginPath();
  ctx.roundRect(marginX, topY, barW, barH, 14);
  ctx.stroke();

  // Subtle corner pixel ticks on HUD frame
  ctx.fillStyle = overHeatThreshold ? '#EF4444' : tone.border;
  ctx.fillRect(marginX + 10, topY, 24, 3);
  ctx.fillRect(marginX + barW - 34, topY, 24, 3);

  // --- LEFT SECTION: Dynamic Time-Scale Badge ---
  const leftPad = marginX + (isSquare ? 18 : 22);
  const badgeW = isSquare ? 270 : 292;
  const badgeH = isSquare ? 48 : 54;
  const badgeY = topY + (barH - badgeH) * 0.5;

  ctx.fillStyle = tone.bg;
  ctx.beginPath();
  ctx.roundRect(leftPad, badgeY, badgeW, badgeH, 10);
  ctx.fill();

  ctx.strokeStyle = tone.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(leftPad, badgeY, badgeW, badgeH, 10);
  ctx.stroke();

  // Status indicator pixel square
  const dotSz = isSquare ? 10 : 11;
  ctx.fillStyle = tone.dot;
  ctx.fillRect(leftPad + 16, Math.round(badgeY + (badgeH - dotSz) * 0.5), dotSz, dotSz);

  ctx.fillStyle = tone.text;
  ctx.font = `700 ${isSquare ? 22 : 25}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(hud.badgeText, leftPad + 36, badgeY + badgeH * 0.5 + 1);

  // --- CENTER SECTION: Retro-Pixel Minimalist Analog Speedometer / Perceived Heat Dial ---
  const dialCx = width * 0.5;
  const dialCy = topY + barH * 0.67;
  const dialR = isSquare ? 35 : 41;

  if (isHeatDial) {
    // Segmented thermal zone backing arc: green-yellow normal (<43°C) -> fiery red danger zone (>43°C)
    const greenEnd = Math.PI + thresholdRatio * 0.62 * Math.PI;
    const yellowEnd = Math.PI + thresholdRatio * Math.PI;
    ctx.lineWidth = isSquare ? 7 : 8;
    ctx.lineCap = 'butt';

    ctx.strokeStyle = 'rgba(52, 211, 153, 0.30)';
    ctx.beginPath();
    ctx.arc(dialCx, dialCy, dialR, Math.PI, greenEnd, false);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(250, 204, 21, 0.34)';
    ctx.beginPath();
    ctx.arc(dialCx, dialCy, dialR, greenEnd, yellowEnd, false);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(239, 68, 68, 0.34)';
    ctx.beginPath();
    ctx.arc(dialCx, dialCy, dialR, yellowEnd, Math.PI * 2, false);
    ctx.stroke();

    // Active filled heat arc
    const activeEnd = Math.PI + ratio * Math.PI;
    ctx.strokeStyle =
      ratio < thresholdRatio * 0.62
        ? '#34D399'
        : ratio < thresholdRatio
          ? '#FACC15'
          : '#EF4444';
    ctx.beginPath();
    ctx.arc(dialCx, dialCy, dialR, Math.PI, activeEnd, false);
    ctx.stroke();

    // Crisp threshold marker notch (e.g. 43°C thermal gate line)
    const thAngle = Math.PI + thresholdRatio * Math.PI;
    ctx.strokeStyle = '#FEF08A';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(dialCx + Math.cos(thAngle) * (dialR - 11), dialCy + Math.sin(thAngle) * (dialR - 11));
    ctx.lineTo(dialCx + Math.cos(thAngle) * (dialR + 5), dialCy + Math.sin(thAngle) * (dialR + 5));
    ctx.stroke();
  } else {
    // Dial backing arc (standard mechanical speedometer)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
    ctx.lineWidth = isSquare ? 7 : 8;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.arc(dialCx, dialCy, dialR, Math.PI, Math.PI * 2, false);
    ctx.stroke();

    // Active colored speed arc
    const activeEnd = Math.PI + ratio * Math.PI;
    ctx.strokeStyle =
      hud.badgeTone === 'slow'
        ? '#38BDF8'
        : hud.badgeTone === 'accel'
          ? '#FB923C'
          : '#34D399';
    ctx.lineWidth = isSquare ? 7 : 8;
    ctx.beginPath();
    ctx.arc(dialCx, dialCy, dialR, Math.PI, activeEnd, false);
    ctx.stroke();
  }

  // Stepped retro-pixel tick marks around gauge
  const ticks = 9;
  for (let i = 0; i < ticks; i++) {
    const a = Math.PI + (i / (ticks - 1)) * Math.PI;
    const inner = dialR - (i % 2 === 0 ? 10 : 6);
    const outer = dialR + 2;
    ctx.strokeStyle = i / (ticks - 1) <= ratio ? '#F8FAFC' : 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = i % 2 === 0 ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.moveTo(dialCx + Math.cos(a) * inner, dialCy + Math.sin(a) * inner);
    ctx.lineTo(dialCx + Math.cos(a) * outer, dialCy + Math.sin(a) * outer);
    ctx.stroke();
  }

  // Responsive analog needle
  const needleAngle = Math.PI + ratio * Math.PI;
  const needleLen = dialR - 5;
  ctx.strokeStyle = overHeatThreshold ? '#FCA5A5' : '#FFFFFF';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(dialCx, dialCy);
  ctx.lineTo(
    dialCx + Math.cos(needleAngle) * needleLen,
    dialCy + Math.sin(needleAngle) * needleLen
  );
  ctx.stroke();

  // Crisp pixel center hub
  ctx.fillStyle = overHeatThreshold ? '#EF4444' : tone.border;
  ctx.fillRect(Math.round(dialCx - 5), Math.round(dialCy - 5), 10, 10);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(Math.round(dialCx - 2), Math.round(dialCy - 2), 4, 4);

  // Small label below dial pivot
  ctx.fillStyle = overHeatThreshold ? '#FCA5A5' : 'rgba(186, 204, 222, 0.78)';
  ctx.font = `600 ${isSquare ? 11 : 12}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(hud.dialLabel ?? 'SPEED', dialCx, dialCy + 7);

  // --- RIGHT SECTION: Digital Monospace Counter (RPM/SNIPS or Custom Unit e.g. °C) ---
  const rightEdge = marginX + barW - (isSquare ? 22 : 26);
  const primaryText =
    hud.primaryValueText ?? Math.round(Math.max(0, hud.rpm)).toString().padStart(4, '0');
  const unitText = hud.primaryUnitText ?? 'RPM';
  const secondaryText =
    hud.secondaryReadoutText ??
    `${Math.round(Math.max(0, hud.snipsPerSec)).toString().padStart(3, '0')} SNIPS/S`;

  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = overHeatThreshold
    ? '#FCA5A5'
    : hud.badgeTone === 'accel'
      ? '#FDBA74'
      : '#F8FAFC';
  ctx.font = `700 ${isSquare ? 34 : 40}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const unitOffset = unitText.length <= 2 ? (isSquare ? 36 : 42) : isSquare ? 56 : 64;
  ctx.fillText(primaryText, rightEdge - unitOffset, topY + barH * 0.39);

  ctx.fillStyle = overHeatThreshold ? '#F97316' : tone.border;
  ctx.font = `700 ${isSquare ? 18 : 22}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(unitText, rightEdge, topY + barH * 0.41);

  // Secondary readout underneath
  ctx.fillStyle = overHeatThreshold ? 'rgba(253, 186, 116, 0.92)' : 'rgba(186, 210, 232, 0.82)';
  ctx.font = `600 ${isSquare ? 15 : 17}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(secondaryText, rightEdge, topY + barH * 0.75);

  // --- STEP TITLE BANNER (Directly beneath Telemetry Bar) ---
  const bannerY = topY + barH + (isSquare ? 10 : 14);
  const bannerH = hud.stepSubtitle ? (isSquare ? 68 : 78) : isSquare ? 48 : 54;
  const bannerBorder = hud.bannerBorderColor ?? tone.border;

  ctx.fillStyle = 'rgba(10, 15, 24, 0.84)';
  ctx.beginPath();
  ctx.roundRect(marginX, bannerY, barW, bannerH, 12);
  ctx.fill();

  ctx.strokeStyle = bannerBorder;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(marginX, bannerY, barW, bannerH, 12);
  ctx.stroke();

  // Thematic left accent rail
  ctx.fillStyle = bannerBorder;
  ctx.fillRect(marginX, bannerY + 10, 6, bannerH - 20);

  // Numbered Step Box (1..5)
  const numBoxSz = isSquare ? 40 : 46;
  const numX = marginX + 20;
  const numY = bannerY + (bannerH - numBoxSz) * 0.5;
  ctx.fillStyle = hud.bannerBorderColor ? 'rgba(68, 16, 12, 0.92)' : tone.bg;
  ctx.beginPath();
  ctx.roundRect(numX, numY, numBoxSz, numBoxSz, 8);
  ctx.fill();
  ctx.strokeStyle = bannerBorder;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(numX, numY, numBoxSz, numBoxSz, 8);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${isSquare ? 22 : 25}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${hud.stepNumber}`, numX + numBoxSz * 0.5, numY + numBoxSz * 0.5 + 1);

  // Step title & optional concise subtitle
  const textX = numX + numBoxSz + 16;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F8FAFC';
  ctx.font = `700 ${isSquare ? 20 : 23}px Inter, system-ui, -apple-system, sans-serif`;
  ctx.fillText(
    hud.stepTitle,
    textX,
    hud.stepSubtitle ? bannerY + bannerH * 0.35 : bannerY + bannerH * 0.5 + 1
  );

  if (hud.stepSubtitle) {
    ctx.fillStyle = 'rgba(226, 232, 240, 0.86)';
    ctx.font = `500 ${isSquare ? 15 : 17}px Inter, system-ui, -apple-system, sans-serif`;
    ctx.fillText(hud.stepSubtitle, textX, bannerY + bannerH * 0.72);
  }

  // Right step counter (e.g. STEP 2/5)
  const totalSteps = hud.stepTotal ?? 5;
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(186, 204, 224, 0.82)';
  ctx.font = `600 ${isSquare ? 15 : 17}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(`STEP ${hud.stepNumber}/${totalSteps}`, marginX + barW - 18, bannerY + bannerH * 0.5);

  ctx.restore();
}

// =============================================================================
// 5. ENGINEERING CALLOUT, MEASUREMENT & SOUND PULSE HELPERS (HIGH-RES LAYER)
// =============================================================================

export interface CalloutOptions {
  alpha?: number;
  accentColor?: string;
  align?: 'left' | 'right';
  pulseTime?: number;
}

/**
 * Draws a crisp technical engineering callout with a softly pulsing anchor dot,
 * bent elbow leader line, and high-contrast label box in HD screen coordinates.
 */
export function drawCallout(
  ctx: CanvasRenderingContext2D,
  screenX: number,
  screenY: number,
  labelX: number,
  labelY: number,
  title: string,
  subtitle?: string,
  options: CalloutOptions = {}
): void {
  const alpha = clamp01(options.alpha ?? 1);
  if (alpha <= 0.01) return;

  const accent = options.accentColor ?? '#38BDF8';
  const align = options.align ?? (labelX >= screenX ? 'left' : 'right');
  const pulse = 0.5 + 0.5 * Math.sin((options.pulseTime ?? 0) * 6);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = true;

  // Measure crisp label box
  ctx.font = '700 20px ui-monospace, SFMono-Regular, Menlo, monospace';
  const titleW = ctx.measureText(title).width;
  ctx.font = '600 15px ui-monospace, SFMono-Regular, Menlo, monospace';
  const subW = subtitle ? ctx.measureText(subtitle).width : 0;
  const padX = 14;
  const boxW = Math.max(titleW, subW) + padX * 2;
  const boxH = subtitle ? 54 : 36;
  const canvasW = ctx.canvas?.width ?? 1080;
  const rawBoxLeft = align === 'left' ? labelX : labelX - boxW;
  const boxLeft = Math.max(20, Math.min(canvasW - boxW - 20, rawBoxLeft));
  const boxTop = labelY - boxH * 0.5;
  const lineEndX = align === 'left' ? boxLeft : boxLeft + boxW;

  // Compute crisp elbow knee point
  const elbowX = screenX + (lineEndX - screenX) * 0.45;
  const elbowY = labelY;

  // Dark contrast outline under leader line so it pops on any background
  ctx.strokeStyle = 'rgba(5, 10, 18, 0.85)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(screenX, screenY);
  ctx.lineTo(elbowX, elbowY);
  ctx.lineTo(lineEndX, labelY);
  ctx.stroke();

  // Sharp accent leader line
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(screenX, screenY);
  ctx.lineTo(elbowX, elbowY);
  ctx.lineTo(lineEndX, labelY);
  ctx.stroke();

  // Softly pulsing anchor reticle at component attachment point
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(screenX, screenY, 8 + pulse * 4, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#0A1220';
  ctx.beginPath();
  ctx.arc(screenX, screenY, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(screenX, screenY, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Label box
  ctx.fillStyle = 'rgba(9, 15, 25, 0.90)';
  ctx.beginPath();
  ctx.roundRect(boxLeft, boxTop, boxW, boxH, 8);
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(boxLeft, boxTop, boxW, boxH, 8);
  ctx.stroke();

  // Accent bar on attachment edge
  ctx.fillStyle = accent;
  ctx.fillRect(
    align === 'left' ? boxLeft : boxLeft + boxW - 5,
    boxTop + 6,
    5,
    boxH - 12
  );

  // Title & optional subtitle
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 20px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(title, boxLeft + padX, subtitle ? boxTop + 19 : labelY + 1);

  if (subtitle) {
    ctx.fillStyle = accent;
    ctx.font = '600 15px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(subtitle, boxLeft + padX, boxTop + 40);
  }

  ctx.restore();
}

export interface MeasureOptions {
  alpha?: number;
  color?: string;
  labelOffsetX?: number;
  labelOffsetY?: number;
}

/**
 * Draws a crisp engineering dimension measurement line with dashed shaft, end ticks,
 * sharp arrowheads, and centered dimension badge (e.g. `1.7 MM`, `2 MM`, `4 MM`, `6 MM`).
 */
export function drawMeasure(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  label: string,
  options: MeasureOptions = {}
): void {
  const alpha = clamp01(options.alpha ?? 1);
  if (alpha <= 0.01) return;

  const color = options.color ?? '#FACC15';
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return;

  const ux = dx / dist;
  const uy = dy / dist;
  const nx = -uy;
  const ny = ux;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = true;

  // Endpoint extension ticks
  const tickLen = 10;
  ctx.strokeStyle = 'rgba(5, 10, 18, 0.85)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x1 - nx * tickLen, y1 - ny * tickLen);
  ctx.lineTo(x1 + nx * tickLen, y1 + ny * tickLen);
  ctx.moveTo(x2 - nx * tickLen, y2 - ny * tickLen);
  ctx.lineTo(x2 + nx * tickLen, y2 + ny * tickLen);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(x1 - nx * tickLen, y1 - ny * tickLen);
  ctx.lineTo(x1 + nx * tickLen, y1 + ny * tickLen);
  ctx.moveTo(x2 - nx * tickLen, y2 - ny * tickLen);
  ctx.lineTo(x2 + nx * tickLen, y2 + ny * tickLen);
  ctx.stroke();

  // Dashed measurement shaft
  ctx.save();
  ctx.setLineDash([7, 5]);
  ctx.strokeStyle = 'rgba(5, 10, 18, 0.85)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();

  // Double arrowheads
  const arrowLen = Math.min(11, dist * 0.3);
  const arrowHalf = 5.5;
  const drawArrow = (tipX: number, tipY: number, dirX: number, dirY: number) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - dirX * arrowLen + nx * arrowHalf, tipY - dirY * arrowLen + ny * arrowHalf);
    ctx.lineTo(tipX - dirX * arrowLen - nx * arrowHalf, tipY - dirY * arrowLen - ny * arrowHalf);
    ctx.closePath();
    ctx.fill();
  };
  drawArrow(x1, y1, -ux, -uy);
  drawArrow(x2, y2, ux, uy);

  // Centered dimension badge (clamped safely inside viewport bounds)
  const canvasW = ctx.canvas?.width ?? 1080;
  ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  const tw = ctx.measureText(label).width;
  const pw = tw + 18;
  const ph = 30;
  const rawMx = (x1 + x2) * 0.5 + (options.labelOffsetX ?? 0);
  const mx = Math.max(20 + pw * 0.5, Math.min(canvasW - 20 - pw * 0.5, rawMx));
  const my = (y1 + y2) * 0.5 + (options.labelOffsetY ?? 0);

  ctx.fillStyle = 'rgba(10, 14, 22, 0.92)';
  ctx.beginPath();
  ctx.roundRect(mx - pw * 0.5, my - ph * 0.5, pw, ph, 6);
  ctx.fill();

  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(mx - pw * 0.5, my - ph * 0.5, pw, ph, 6);
  ctx.stroke();

  ctx.fillStyle = '#FEF9C3';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, mx, my + 1);

  ctx.restore();
}

export interface SoundPulseOptions {
  maxRadius?: number;
  color?: string;
  ringCount?: number;
}

/**
 * Draws expanding concentric acoustic/shockwave rings with an optional crisp kinetic label
 * (e.g. `SNIP!`) synced to mechanical cuts or rapid blade oscillation.
 */
export function drawSoundPulse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  progress: number,
  label?: string,
  options: SoundPulseOptions = {}
): void {
  if (progress <= 0 || progress >= 1) return;

  const maxR = options.maxRadius ?? 135;
  const color = options.color ?? '#FDE047';
  const rings = options.ringCount ?? 3;

  ctx.save();
  ctx.imageSmoothingEnabled = true;

  for (let i = 0; i < rings; i++) {
    const p = clamp01(progress * 1.18 - i * 0.16);
    if (p <= 0 || p >= 1) continue;
    const r = 14 + easeOutCubic(p) * maxR;
    const alpha = (1 - p) * (i === 0 ? 0.92 : 0.62);

    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.max(1.5, (1 - p) * (i === 0 ? 5.5 : 3.2));
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Optional kinetic pop label (e.g. "SNIP!")
  if (label) {
    const popScale = progress < 0.18 ? 0.6 + (progress / 0.18) * 0.52 : 1.12 - (progress - 0.18) * 0.22;
    const popAlpha = progress < 0.72 ? 1 : clamp01((1 - progress) / 0.28);
    const liftY = -28 - easeOutCubic(progress) * 44;

    ctx.save();
    ctx.globalAlpha = popAlpha;
    ctx.translate(x, y + liftY);
    ctx.scale(popScale, popScale);

    ctx.font = '900 28px ui-monospace, SFMono-Regular, Menlo, monospace';
    const tw = ctx.measureText(label).width;
    const bw = tw + 26;
    const bh = 40;

    // Angled comic-tech energy tag
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, 8);
    ctx.fill();

    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, 8);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 1);
    ctx.restore();
  }

  ctx.restore();
}
