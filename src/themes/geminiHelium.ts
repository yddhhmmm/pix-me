import { createSeededRng } from '../diorama/simulation';
import type {
  DioramaConfig,
  ExportDuration,
  ThemeId,
} from '../diorama/types';
import type {
  ThemeAudioEvent,
  ThemePlugin,
  ThemeRenderHelpers,
  ThemeRuntimeInstance,
} from './types';

// =============================================================================
// TYPES & DETERMINISTIC SEAMLESS-LOOP CONSTANTS
// =============================================================================

export interface HeliumElectronPose {
  index: 0 | 1;
  angle: number; // radians along elliptical orbit
  x: number; // relative offset from star center (px)
  y: number; // relative offset from star center (px)
  z: number; // normalized depth (-1 behind star .. +1 in front of star)
  inFront: boolean;
  color: string;
  trail: Array<{ x: number; y: number; z: number; alpha: number }>;
}

export interface HeliumRisingParticle {
  x0: number; // normalized 0..1
  y0: number; // normalized 0..1
  speedCycles: number; // exact integer cycles per loop (1, 2, or 3) for 100% seamless wrap
  swayAmp: number; // normalized horizontal drift
  swayPhase: number;
  size: number; // pixel size (2..5)
  kind: 'dot' | 'bubble' | 'sparkle';
  color: string;
  alpha: number;
}

export interface GeminiHeliumState {
  progress: number; // 0..1
  theta: number; // 2 * Math.PI * progress
  levitationY: number; // normalized gentle helium float offset
  starBreath: number; // 0..1 luminous pulse
  auroraMix: number; // 0..1 cyan -> electric blue -> pastel violet cycle
  auroraBreath: number; // 0..1 halo expansion
  newModelDotPulse: number; // 0.35..1.0 green indicator glow
  shimmerPos: number; // -0.35..1.35 diagonal sweep position across title & star
  shimmerActive: boolean;
  floorPulsePhases: [number, number]; // two staggered 0..1 expanding concentric rings
  gridScroll: number; // 0..1 exact integer wrap for mirror floor depth lines
  orbitAngles: [number, number];
}

// Synchronized audio event points (normalized 0..1 per loop)
export const HELIUM_SHIMMER_TRIGGER_POINTS = [0.22, 0.72] as const;
export const HELIUM_FLOOR_PULSE_TRIGGER_POINTS = [0.02, 0.52] as const;

// Tilt angles for the 2 intersecting Helium (Atomic Number 2) orbital planes
const ORBIT_TILTS: readonly [number, number] = [0.50, -0.50]; // ~±28.6 degrees

// Lightweight per-frame telemetry shared strictly inside this plugin for airy ambient resonance
const heliumAudioTelemetry = {
  auroraBreath: 0.5,
  shimmerActive: false,
};

// =============================================================================
// PURE MATHEMATICAL SEAMLESS-LOOP SIMULATION (TESTABLE WITHOUT DOM)
// =============================================================================

export function evaluateGeminiHeliumState(
  progressRaw: number,
  duration: ExportDuration = 15
): GeminiHeliumState {
  const progress = ((progressRaw % 1) + 1) % 1;
  const theta = progress * Math.PI * 2;
  const durMult = duration === 30 ? 2 : 1;

  // Weightless helium levitation (exact integer harmonics -> 0% === 100%)
  const levitationY =
    Math.sin(theta * 2 * durMult) * 0.0115 +
    Math.sin(theta * 4 * durMult + Math.PI * 0.25) * 0.0022;

  const starBreath = 0.5 + 0.5 * Math.sin(theta * 2 * durMult - Math.PI * 0.5);
  const auroraMix = 0.5 + 0.5 * Math.sin(theta * 1 * durMult);
  const auroraBreath = 0.5 + 0.5 * Math.sin(theta * 2 * durMult);
  const newModelDotPulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(theta * 4 * durMult));

  // Two clean periodic diagonal shimmer sweeps per loop (centered near 0.22 and 0.72, idle at 0% so thumbnail is super clean)
  const shimmerCycle = ((progress * 2 * durMult) % 1 + 1) % 1;
  // Active window 0.34..0.64 inside each half-cycle (so progress ~0.17..0.32 and ~0.67..0.82)
  const shimmerWindowStart = 0.34;
  const shimmerWindowEnd = 0.64;
  let shimmerPos = -0.45;
  let shimmerActive = false;
  if (shimmerCycle >= shimmerWindowStart && shimmerCycle <= shimmerWindowEnd) {
    const f = (shimmerCycle - shimmerWindowStart) / (shimmerWindowEnd - shimmerWindowStart);
    shimmerPos = -0.35 + f * 1.7;
    shimmerActive = true;
  }

  // Two staggered concentric floor pulse rings radiating continuously with exact wrap
  const pulseCycles = 2 * durMult;
  const pA = ((progress * pulseCycles) % 1 + 1) % 1;
  const pB = (((progress * pulseCycles + 0.5) % 1) + 1) % 1;

  // Mirror floor depth-line gentle scroll (exact integer wrap)
  const gridScroll = ((progress * 4 * durMult) % 1 + 1) % 1;

  // Two electrons orbiting smoothly at integer revolutions (starts clearly separated at t=0 for crisp thumbnail!)
  const orbitRev1 = 2 * durMult;
  const orbitRev2 = 2 * durMult;
  const orbitAngle0 = 0.48 + theta * orbitRev1;
  const orbitAngle1 = 3.55 - theta * orbitRev2;

  return {
    progress,
    theta,
    levitationY,
    starBreath,
    auroraMix,
    auroraBreath,
    newModelDotPulse,
    shimmerPos,
    shimmerActive,
    floorPulsePhases: [pA, pB],
    gridScroll,
    orbitAngles: [orbitAngle0, orbitAngle1],
  };
}

/**
 * Evaluates 3D-projected ellipse position & depth-sorting flag for an orbiting Helium electron
 * plus its short tapered luminous stardust trail.
 */
export function evaluateHeliumElectrons(
  state: GeminiHeliumState,
  rx: number,
  ry: number
): [HeliumElectronPose, HeliumElectronPose] {
  const colors: [string, string] = ['#7DD3FC', '#C4B5FD'];

  const sampleOrbitPoint = (orbitIdx: 0 | 1, angle: number) => {
    const tilt = ORBIT_TILTS[orbitIdx];
    const lx = Math.cos(angle) * rx;
    const ly = Math.sin(angle) * ry;
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    const x = lx * cosT - ly * sinT;
    const y = lx * sinT + ly * cosT;
    // sin(angle) > 0 corresponds to the lower/front arc crossing IN FRONT of the Gemini star
    const z = Math.sin(angle);
    return { x, y, z };
  };

  const makeElectron = (index: 0 | 1): HeliumElectronPose => {
    const angle = state.orbitAngles[index];
    const dir = index === 0 ? 1 : -1;
    const head = sampleOrbitPoint(index, angle);
    const trail: HeliumElectronPose['trail'] = [];
    const trailSteps = 8;
    for (let s = 1; s <= trailSteps; s++) {
      const a = angle - dir * s * 0.085;
      const pt = sampleOrbitPoint(index, a);
      trail.push({
        x: pt.x,
        y: pt.y,
        z: pt.z,
        alpha: (1 - s / (trailSteps + 1)) * 0.72,
      });
    }
    return {
      index,
      angle,
      x: head.x,
      y: head.y,
      z: head.z,
      inFront: head.z >= 0,
      color: colors[index],
      trail,
    };
  };

  return [makeElectron(0), makeElectron(1)];
}

/**
 * Generates deterministic upward-floating Helium micro-particles, pixel bubbles, and stardust.
 */
export function createHeliumParticles(count = 48): HeliumRisingParticle[] {
  const rng = createSeededRng(20260202);
  const palette = ['#E0F2FE', '#38BDF8', '#60A5FA', '#A78BFA', '#FFFFFF'];
  const list: HeliumRisingParticle[] = [];
  for (let i = 0; i < count; i++) {
    const roll = rng();
    const kind: HeliumRisingParticle['kind'] =
      roll < 0.24 ? 'bubble' : roll < 0.52 ? 'sparkle' : 'dot';
    list.push({
      x0: 0.04 + rng() * 0.92,
      y0: rng(),
      speedCycles: 1 + Math.floor(rng() * 2), // exact integer 1 or 2 -> 100% seamless loop wrap!
      swayAmp: 0.005 + rng() * 0.012,
      swayPhase: rng() * Math.PI * 2,
      size: kind === 'bubble' ? (rng() > 0.5 ? 5 : 4) : rng() > 0.65 ? 3 : 2,
      kind,
      color: palette[Math.floor(rng() * palette.length)],
      alpha: 0.28 + rng() * 0.56,
    });
  }
  return list;
}

/**
 * Evaluates seamless upward-drifting particle position at normalized progress (0..1).
 */
export function sampleHeliumParticlePos(
  p: HeliumRisingParticle,
  progress: number
): { nx: number; ny: number; alpha: number } {
  const prog = ((progress % 1) + 1) % 1;
  // Floats steadily UPWARD with exact integer wrap so y(0) === y(1)
  const rawY = p.y0 - prog * p.speedCycles;
  const ny = ((rawY % 1) + 1) % 1;
  const nx = p.x0 + Math.sin(prog * Math.PI * 2 * p.speedCycles + p.swayPhase) * p.swayAmp;
  // Soft fade at very top and very bottom mirror edges
  const edgeFade = Math.min(1, ny * 6) * Math.min(1, (1 - ny) * 5);
  return {
    nx,
    ny,
    alpha: p.alpha * edgeFade,
  };
}

/**
 * Detects frame-accurate synchronized crystalline shimmer chimes and floor energy pulse SFX.
 */
export function detectHeliumAudioEvents(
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

  for (const pt of HELIUM_SHIMMER_TRIGGER_POINTS) {
    if (crossed(pt)) {
      events.push({ kind: 'shimmer_chime', intensity: 0.9 });
    }
  }

  for (const pt of HELIUM_FLOOR_PULSE_TRIGGER_POINTS) {
    if (crossed(pt)) {
      events.push({ kind: 'floor_pulse', intensity: 0.85 });
    }
  }

  return events;
}

// =============================================================================
// HI-BIT PIXEL ART PAINTERS (Sharp nearest-neighbor, zero checkerboard dither)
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
 * Paints the iconic 4-pointed Gemini Star onto a crisp Hi-Bit offscreen pixel canvas (64x64 logical px)
 * using an authentic superellipse concave astroid silhouette (|x|^p + |y|^p <= R^p with p = 0.56)
 * and luminous tiered pixel shading (warm white core -> bright cyan -> electric blue -> pastel violet edge).
 */
function paintHiBitGeminiStar(ctx: CanvasRenderingContext2D, accentHex: string): void {
  const size = 64;
  ctx.clearRect(0, 0, size, size);
  const cx = 31.5;
  const cy = 31.5;
  const R = 28.5;
  const p = 0.54;
  const rPow = Math.pow(R, p);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.abs(x - cx);
      const dy = Math.abs(y - cy);
      const val = Math.pow(dx, p) + Math.pow(dy, p);
      if (val > rPow + 0.12) continue;

      const norm = val / rPow; // 0 at center -> 1 at outer edge
      // Directional bevel highlight (upper-left brighter cyan/white, lower-right violet/electric blue)
      const dirBias = ((x - cx) + (y - cy)) / (R * 1.6);

      let color: string;
      if (norm > 0.92) {
        // Crisp luminous outer rim (violet on lower-right, cyan-blue on upper-left)
        color = dirBias > 0.08 ? '#8B7CF6' : dirBias < -0.1 ? '#7DD3FC' : '#60A5FA';
      } else if (norm > 0.74) {
        color = dirBias > 0.14 ? '#A78BFA' : dirBias < -0.1 ? accentHex : '#60A5FA';
      } else if (norm > 0.48) {
        color = dirBias > 0.16 ? '#93C5FD' : '#7DD3FC';
      } else if (norm > 0.24) {
        color = '#E0F7FF';
      } else {
        // Warm luminous white core
        color = '#FFFDF5';
      }

      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Tapered concave diamond specular core glint (follows the 4-pointed Gemini silhouette cleanly)
  ctx.fillStyle = '#FFFFFF';
  for (let d = 0; d <= 11; d++) {
    const halfW = d < 3 ? 2 : d < 6 ? 1 : 0;
    ctx.fillRect(31 - halfW, 31 - d, halfW * 2 + 2, 1);
    ctx.fillRect(31 - halfW, 32 + d, halfW * 2 + 2, 1);
    ctx.fillRect(31 - d, 31 - halfW, 1, halfW * 2 + 2);
    ctx.fillRect(32 + d, 31 - halfW, 1, halfW * 2 + 2);
  }
}

/**
 * Draws either the BACK half (sin(a) < 0) or FRONT half (sin(a) >= 0) of a tilted pixel-art elliptical orbit
 * using crisp integer pixel steps (Hi-Bit aesthetic, zero fuzzy vector blur).
 */
function drawPixelOrbitArc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  tiltRad: number,
  frontHalf: boolean,
  pxStep: number,
  color: string,
  highlightColor: string
): void {
  const cosT = Math.cos(tiltRad);
  const sinT = Math.sin(tiltRad);
  const startA = frontHalf ? 0 : Math.PI;
  const endA = frontHalf ? Math.PI : Math.PI * 2;
  const samples = 136;

  for (let i = 0; i <= samples; i++) {
    const a = startA + (i / samples) * (endA - startA);
    const lx = Math.cos(a) * rx;
    const ly = Math.sin(a) * ry;
    const x = cx + lx * cosT - ly * sinT;
    const y = cy + lx * sinT + ly * cosT;
    const depthAlpha = frontHalf
      ? 0.55 + Math.sin(a) * 0.40
      : 0.20 + (1 - Math.abs(Math.sin(a))) * 0.22;

    const sx = Math.round(x / pxStep) * pxStep;
    const sy = Math.round(y / pxStep) * pxStep;
    ctx.globalAlpha = depthAlpha;
    ctx.fillStyle = frontHalf && Math.sin(a) > 0.6 ? highlightColor : color;
    ctx.fillRect(sx, sy, pxStep, pxStep);
  }
  ctx.globalAlpha = 1;
}

/**
 * Draws a single glowing Hi-Bit pixel electron + short tapered luminous pixel trail.
 */
function drawPixelElectron(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  el: HeliumElectronPose,
  pxStep: number,
  helpers: ThemeRenderHelpers
): void {
  // Short glowing pixel trail behind electron
  for (let i = el.trail.length - 1; i >= 0; i--) {
    const t = el.trail[i];
    const tx = Math.round((cx + t.x) / pxStep) * pxStep;
    const ty = Math.round((cy + t.y) / pxStep) * pxStep;
    const sz = i < 3 ? Math.max(pxStep + 1, Math.round(pxStep * 1.6)) : pxStep;
    if (i < 2) {
      helpers.drawSoftGlow(ctx, cx + t.x, cy + t.y, el.inFront ? 18 : 11, el.color, t.alpha * 0.45);
    }
    ctx.globalAlpha = Math.min(1, t.alpha * (el.inFront ? 1.05 : 0.60));
    ctx.fillStyle = i === 0 ? '#E0F7FF' : el.color;
    ctx.fillRect(tx - Math.floor(sz / 2), ty - Math.floor(sz / 2), sz, sz);
  }
  ctx.globalAlpha = 1;

  const ex = cx + el.x;
  const ey = cy + el.y;
  const glowR = el.inFront ? 44 : 26;
  helpers.drawSoftGlow(ctx, ex, ey, glowR, el.color, el.inFront ? 0.80 : 0.42);

  // Crisp Hi-Bit pixel diamond electron core
  const s = Math.max(3, Math.round(pxStep * (el.inFront ? 1.3 : 0.95)));
  const rx = Math.round(ex);
  const ry = Math.round(ey);
  ctx.globalAlpha = el.inFront ? 1 : 0.72;
  px(ctx, rx - s * 1.5, ry - s * 0.5, s * 3, s, el.color);
  px(ctx, rx - s * 0.5, ry - s * 1.5, s, s * 3, el.color);
  px(ctx, rx - s, ry - s, s * 2, s * 2, '#E0F7FF');
  px(ctx, rx - Math.floor(s * 0.5), ry - Math.floor(s * 0.5), s, s, '#FFFFFF');
  ctx.globalAlpha = 1;
}

/**
 * Draws the minimalist translucent periodic table badge ("02 / He") near the upper-right of the orbit.
 */
function drawPeriodicHeliumBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  isSquare: boolean,
  breath: number
): void {
  const w = isSquare ? 88 : 96;
  const h = isSquare ? 88 : 96;
  const left = Math.round(x - w * 0.5);
  const top = Math.round(y - h * 0.5);

  ctx.save();
  // Translucent dark frosted panel
  ctx.fillStyle = 'rgba(12, 22, 48, 0.52)';
  ctx.fillRect(left, top, w, h);

  // Crisp pixel corner accents & hairline cyan/indigo border
  ctx.strokeStyle = `rgba(125, 211, 252, ${(0.34 + breath * 0.18).toFixed(3)})`;
  ctx.lineWidth = 2;
  ctx.strokeRect(left + 1, top + 1, w - 2, h - 2);

  // Corner Hi-Bit bracket pixels
  const bLen = 8;
  px(ctx, left, top, bLen, 2, '#7DD3FC');
  px(ctx, left, top, 2, bLen, '#7DD3FC');
  px(ctx, left + w - bLen, top, bLen, 2, '#A78BFA');
  px(ctx, left + w - 2, top, 2, bLen, '#A78BFA');
  px(ctx, left, top + h - 2, bLen, 2, '#60A5FA');
  px(ctx, left, top + h - bLen, 2, bLen, '#60A5FA');
  px(ctx, left + w - bLen, top + h - 2, bLen, 2, '#7DD3FC');
  px(ctx, left + w - 2, top + h - bLen, 2, bLen, '#7DD3FC');

  // Top-left atomic number "02"
  ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
  ctx.font = `600 ${isSquare ? 15 : 16}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('02', left + 10, top + 9);

  // Tiny subtle slash/dot divider in upper-right
  px(ctx, left + w - 16, top + 14, 6, 2, 'rgba(167, 139, 250, 0.65)');

  // Element symbol "He" centered crisply
  const heGrad = ctx.createLinearGradient(left, top + 24, left + w, top + h - 10);
  heGrad.addColorStop(0, '#FFFFFF');
  heGrad.addColorStop(0.55, '#BAE6FD');
  heGrad.addColorStop(1, '#C4B5FD');
  ctx.fillStyle = heGrad;
  ctx.font = `700 ${isSquare ? 34 : 38}px Inter, system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('He', x, top + h * 0.58);

  // Subtle bottom hairline
  px(ctx, left + 14, top + h - 10, w - 28, 2, 'rgba(56, 189, 248, 0.35)');
  ctx.restore();
}

/**
 * Draws the sleek top capsule badge: glowing pulsing green dot + "NEW MODEL".
 */
function drawNewModelBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  isSquare: boolean,
  dotPulse: number,
  helpers: ThemeRenderHelpers
): void {
  const w = isSquare ? 198 : 220;
  const h = isSquare ? 40 : 44;
  const r = h * 0.5;
  const left = cx - w * 0.5;
  const top = cy - h * 0.5;

  ctx.save();
  // Dark glass capsule pill
  ctx.fillStyle = 'rgba(12, 20, 42, 0.72)';
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, r);
  ctx.fill();

  ctx.strokeStyle = 'rgba(148, 197, 255, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, r);
  ctx.stroke();

  // Pulsing emerald green status dot
  const dotX = left + (isSquare ? 26 : 30);
  helpers.drawSoftGlow(ctx, dotX, cy, 16, '#34D399', 0.55 * dotPulse);
  ctx.fillStyle = '#34D399';
  ctx.beginPath();
  ctx.arc(dotX, cy, isSquare ? 5 : 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#D1FAE5';
  ctx.beginPath();
  ctx.arc(dotX - 1, cy - 1, 2, 0, Math.PI * 2);
  ctx.fill();

  // Clean wide-tracked "NEW MODEL" typography
  ctx.fillStyle = '#E2E8F0';
  ctx.font = `600 ${isSquare ? 15 : 17}px Inter, system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = 'N E W   M O D E L';
  ctx.fillText(label, cx + 10, cy + 1);
  ctx.restore();
}

/**
 * Pre-renders "GEMINI HELIUM" onto the dedicated offscreen titleCanvas with cyan-blue-white gradient
 * and diagonal shimmer sweep clipped strictly to glyphs so both the main title and mirror floor
 * reflection are ready even on Frame 0!
 */
function paintTitleCanvas(
  cx: number,
  width: number,
  isSquare: boolean,
  shimmerPos: number,
  shimmerActive: boolean,
  runtime: GeminiHeliumRuntime
): void {
  const titleFontSize = isSquare ? 68 : 76;
  const titleText = 'GEMINI HELIUM';

  const tw = width;
  const th = 140;
  if (runtime.titleCanvas.width !== tw || runtime.titleCanvas.height !== th) {
    runtime.titleCanvas.width = tw;
    runtime.titleCanvas.height = th;
  }
  const tctx = runtime.titleCtx;
  tctx.clearRect(0, 0, tw, th);

  tctx.save();
  tctx.font = `700 ${titleFontSize}px Inter, system-ui, -apple-system, sans-serif`;
  tctx.textAlign = 'center';
  tctx.textBaseline = 'middle';

  // Base cyan -> electric blue -> luminous white gradient
  const grad = tctx.createLinearGradient(cx - 300, 20, cx + 300, th - 20);
  grad.addColorStop(0, '#BAE6FD');
  grad.addColorStop(0.28, '#FFFFFF');
  grad.addColorStop(0.55, '#7DD3FC');
  grad.addColorStop(0.80, '#93C5FD');
  grad.addColorStop(1, '#DDD6FE');
  tctx.fillStyle = grad;
  tctx.fillText(titleText, cx, th * 0.5);

  // Diagonal luminous shimmer sweep clipped strictly to letter shapes via source-atop!
  if (shimmerActive) {
    tctx.globalCompositeOperation = 'source-atop';
    const sweepCenter = cx - 340 + shimmerPos * 680;
    const sweepGrad = tctx.createLinearGradient(
      sweepCenter - 90,
      0,
      sweepCenter + 90,
      th
    );
    sweepGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    sweepGrad.addColorStop(0.42, 'rgba(224, 242, 254, 0.45)');
    sweepGrad.addColorStop(0.50, 'rgba(255, 255, 255, 0.96)');
    sweepGrad.addColorStop(0.58, 'rgba(224, 242, 254, 0.45)');
    sweepGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    tctx.fillStyle = sweepGrad;
    tctx.fillRect(0, 0, tw, th);
    tctx.globalCompositeOperation = 'source-over';
  }
  tctx.restore();
}

/**
 * Stamps the pre-rendered "GEMINI HELIUM" title + minimalist "GOOGLE AI STUDIO" subtitle
 * cleanly inside the 58%-70% vertical safe zone.
 */
function drawBrandingTypography(
  ctx: CanvasRenderingContext2D,
  cx: number,
  titleY: number,
  subtitleY: number,
  isSquare: boolean,
  runtime: GeminiHeliumRuntime
): void {
  const subFontSize = isSquare ? 21 : 23;
  const subText = 'G O O G L E   A I   S T U D I O';
  const th = runtime.titleCanvas.height;

  // Subtle soft glow behind title text + stamp crisp text canvas
  ctx.save();
  ctx.shadowColor = 'rgba(56, 189, 248, 0.34)';
  ctx.shadowBlur = 22;
  ctx.drawImage(runtime.titleCanvas, 0, Math.round(titleY - th * 0.5));
  ctx.restore();

  // Minimalist thin subtitle "GOOGLE AI STUDIO"
  ctx.save();
  ctx.fillStyle = 'rgba(186, 212, 242, 0.78)';
  ctx.font = `500 ${subFontSize}px Inter, system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(subText, cx, subtitleY);
  ctx.restore();
}

// =============================================================================
// RUNTIME BUFFERS
// =============================================================================

interface GeminiHeliumRuntime extends ThemeRuntimeInstance {
  starCanvas: HTMLCanvasElement;
  starCtx: CanvasRenderingContext2D;
  cachedAccent: string;
  titleCanvas: HTMLCanvasElement;
  titleCtx: CanvasRenderingContext2D;
  bgStars: Array<{ nx: number; ny: number; phase: number; size: number; color: string }>;
  particles: HeliumRisingParticle[];
  pausedCanvas: HTMLCanvasElement;
  pausedCtx: CanvasRenderingContext2D;
  pausedKey: string;
  lastProgress: number;
}

function createGeminiHeliumRuntime(): GeminiHeliumRuntime {
  const starCanvas = document.createElement('canvas');
  starCanvas.width = 64;
  starCanvas.height = 64;
  const starCtx = starCanvas.getContext('2d')!;
  starCtx.imageSmoothingEnabled = false;
  paintHiBitGeminiStar(starCtx, '#38BDF8');

  const titleCanvas = document.createElement('canvas');
  titleCanvas.width = 1080;
  titleCanvas.height = 140;
  const titleCtx = titleCanvas.getContext('2d')!;

  const pausedCanvas = document.createElement('canvas');
  pausedCanvas.width = 1080;
  pausedCanvas.height = 1920;
  const pausedCtx = pausedCanvas.getContext('2d')!;

  const rng = createSeededRng(20260402);
  const bgStars: GeminiHeliumRuntime['bgStars'] = [];
  const starColors = ['#E0F2FE', '#93C5FD', '#C4B5FD', '#FFFFFF'];
  for (let i = 0; i < 42; i++) {
    bgStars.push({
      nx: 0.03 + rng() * 0.94,
      ny: 0.03 + rng() * 0.66,
      phase: rng() * Math.PI * 2,
      size: rng() > 0.75 ? 3 : 2,
      color: starColors[Math.floor(rng() * starColors.length)],
    });
  }

  return {
    starCanvas,
    starCtx,
    cachedAccent: '#38BDF8',
    titleCanvas,
    titleCtx,
    bgStars,
    particles: createHeliumParticles(48),
    pausedCanvas,
    pausedCtx,
    pausedKey: '',
    lastProgress: -1,
    resetClock() {
      this.lastProgress = -1;
      this.pausedKey = '';
      heliumAudioTelemetry.auroraBreath = 0.5;
      heliumAudioTelemetry.shimmerActive = false;
    },
  };
}

// =============================================================================
// MAIN RENDERER (SINGLE CONTINUOUS TECH SHOWCASE)
// =============================================================================

function renderGeminiHeliumScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: DioramaConfig,
  state: GeminiHeliumState,
  helpers: ThemeRenderHelpers,
  runtime: GeminiHeliumRuntime
): void {
  const isSquare = width === height;
  const cx = width * 0.5;
  const accent = config.palette.accentColor;

  if (runtime.cachedAccent !== accent) {
    paintHiBitGeminiStar(runtime.starCtx, accent);
    runtime.cachedAccent = accent;
  }

  // Layout anchors (9:16 safe zone: badge ~18%, star ~40%, title ~61.5%, subtitle ~66.2%, mirror floor 72%..100%)
  const horizonY = Math.round(height * (isSquare ? 0.75 : 0.72));
  const badgeY = Math.round(height * (isSquare ? 0.115 : 0.175));
  const starBaseY = Math.round(height * (isSquare ? 0.37 : 0.395));
  const starY = starBaseY + state.levitationY * height;
  const titleY = Math.round(height * (isSquare ? 0.625 : 0.615));
  const subtitleY = Math.round(height * (isSquare ? 0.685 : 0.662));

  // Pixel step snapped cleanly to user pixelScale (2..6px)
  const pxStep = Math.max(2, Math.min(5, Math.round(config.pixelScale * 0.85)));

  // Pre-render title buffer first so mirror floor reflection is crisp even on Frame 0!
  paintTitleCanvas(cx, width, isSquare, state.shimmerPos, state.shimmerActive, runtime);

  // ---------------------------------------------------------------------------
  // 1. SMOOTH HD-2D DARK DIGITAL SPACE SKY + BREATHING AURORA PLASMA HALO
  // ---------------------------------------------------------------------------
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 20);
  skyGrad.addColorStop(0, config.palette.skyTop);
  skyGrad.addColorStop(0.55, helpers.mixHex(config.palette.skyTop, config.palette.groundBottom, 0.58));
  skyGrad.addColorStop(1, config.palette.groundBottom);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, horizonY + 10);

  // Soft central indigo-blue ambient aura behind focal axis
  const indigoAura = ctx.createRadialGradient(
    cx,
    starBaseY,
    width * 0.04,
    cx,
    starBaseY,
    width * 0.72
  );
  indigoAura.addColorStop(0, 'rgba(37, 68, 148, 0.42)');
  indigoAura.addColorStop(0.5, 'rgba(24, 38, 92, 0.18)');
  indigoAura.addColorStop(1, 'rgba(6, 9, 19, 0)');
  ctx.fillStyle = indigoAura;
  ctx.fillRect(0, 0, width, horizonY);

  // Breathing plasma aurora halo cycling smoothly through cyan (#38BDF8), electric blue (#60A5FA), pastel violet (#A78BFA)
  const auroraRadius = width * (isSquare ? 0.36 : 0.46) * (0.94 + state.auroraBreath * 0.12);
  const cyanWeight = 0.5 + 0.5 * Math.cos(state.theta);
  const violetWeight = 0.5 + 0.5 * Math.sin(state.theta);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  // Primary electric blue core plasma
  const haloBlue = ctx.createRadialGradient(cx, starY, 12, cx, starY, auroraRadius);
  haloBlue.addColorStop(0, 'rgba(96, 165, 250, 0.38)');
  haloBlue.addColorStop(0.45, 'rgba(56, 189, 248, 0.16)');
  haloBlue.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = haloBlue;
  ctx.beginPath();
  ctx.arc(cx, starY, auroraRadius, 0, Math.PI * 2);
  ctx.fill();

  // Orbiting cyan aurora lobe (upper-left <-> right gentle drift)
  const cyanX = cx + Math.cos(state.theta) * width * 0.08;
  const cyanY = starY + Math.sin(state.theta) * height * 0.025;
  const haloCyan = ctx.createRadialGradient(cyanX, cyanY, 8, cyanX, cyanY, auroraRadius * 0.85);
  haloCyan.addColorStop(0, helpers.hexAlpha(accent, 0.24 + cyanWeight * 0.14));
  haloCyan.addColorStop(0.55, helpers.hexAlpha('#38BDF8', 0.08));
  haloCyan.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = haloCyan;
  ctx.beginPath();
  ctx.arc(cyanX, cyanY, auroraRadius * 0.85, 0, Math.PI * 2);
  ctx.fill();

  // Complementary pastel violet aurora lobe (#A78BFA)
  const vioX = cx - Math.cos(state.theta) * width * 0.09;
  const vioY = starY - Math.sin(state.theta) * height * 0.025;
  const haloVio = ctx.createRadialGradient(vioX, vioY, 8, vioX, vioY, auroraRadius * 0.88);
  haloVio.addColorStop(0, `rgba(167, 139, 250, ${(0.20 + violetWeight * 0.16).toFixed(3)})`);
  haloVio.addColorStop(0.55, 'rgba(167, 139, 250, 0.06)');
  haloVio.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = haloVio;
  ctx.beginPath();
  ctx.arc(vioX, vioY, auroraRadius * 0.88, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Subtle distant crisp pixel micro-stars twinkling gently
  for (let i = 0; i < runtime.bgStars.length; i++) {
    const st = runtime.bgStars[i];
    const twinkle = 0.22 + 0.58 * (0.5 + 0.5 * Math.sin(state.theta * 2 + st.phase));
    ctx.globalAlpha = twinkle;
    px(ctx, st.nx * width, st.ny * height, st.size, st.size, st.color);
  }
  ctx.globalAlpha = 1;

  // ---------------------------------------------------------------------------
  // 2. DARK MIRROR FLOOR (~72%-100%): PERSPECTIVE PIXEL GRID, CONCENTRIC PULSES & REFLECTION
  // ---------------------------------------------------------------------------
  const floorH = height - horizonY;
  const floorGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  floorGrad.addColorStop(0, '#0C142B');
  floorGrad.addColorStop(0.18, '#080E20');
  floorGrad.addColorStop(0.62, '#050914');
  floorGrad.addColorStop(1, '#03050C');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, horizonY, width, floorH);

  // Crisp glossy horizon reflection line
  const horizGlow = ctx.createLinearGradient(0, horizonY, width, horizonY);
  horizGlow.addColorStop(0, 'rgba(56, 189, 248, 0.04)');
  horizGlow.addColorStop(0.32, 'rgba(96, 165, 250, 0.34)');
  horizGlow.addColorStop(0.5, 'rgba(186, 230, 253, 0.62)');
  horizGlow.addColorStop(0.68, 'rgba(167, 139, 250, 0.34)');
  horizGlow.addColorStop(1, 'rgba(167, 139, 250, 0.04)');
  ctx.fillStyle = horizGlow;
  ctx.fillRect(0, horizonY, width, 2);

  // Perspective Pixel Grid fading smoothly toward the horizon
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, horizonY + 1, width, floorH);
  ctx.clip();

  // Horizontal perspective depth lines (exponential perspective spacing + exact integer seamless wrap!)
  const numRows = 10;
  for (let r = 0; r < numRows; r++) {
    const u = (r + state.gridScroll) / numRows; // 0..1
    const persp = u * u * u * 0.72 + u * u * 0.28; // denser near horizon, wider toward viewer
    const gy = Math.round(horizonY + persp * floorH);
    const alpha = Math.min(0.30, persp * 0.42);
    ctx.fillStyle = `rgba(96, 165, 250, ${alpha.toFixed(3)})`;
    ctx.fillRect(0, gy, width, Math.max(1, Math.round(pxStep * 0.5)));
  }

  // Radial perspective vanishing lines fanning downward from horizon
  const numCols = 14;
  for (let c = -numCols / 2; c <= numCols / 2; c++) {
    const bottomX = cx + c * (width * 0.22);
    const lineGrad = ctx.createLinearGradient(cx, horizonY, bottomX, height);
    lineGrad.addColorStop(0, 'rgba(56, 189, 248, 0.02)');
    lineGrad.addColorStop(0.4, 'rgba(96, 165, 250, 0.16)');
    lineGrad.addColorStop(1, 'rgba(167, 139, 250, 0.26)');
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = Math.max(1.5, pxStep * 0.45);
    ctx.beginPath();
    ctx.moveTo(cx + c * 28, horizonY);
    ctx.lineTo(bottomX, height);
    ctx.stroke();
  }

  // Concentric Energy Pulse Rings radiating cleanly inside the mirror floor plane (never clipped at horizon!)
  const pulseCenterY = horizonY + floorH * 0.44;
  for (const pPhase of state.floorPulsePhases) {
    const easeP = 1 - Math.pow(1 - pPhase, 2);
    const rx = width * (0.06 + easeP * 0.44);
    const ry = floorH * (0.04 + easeP * 0.34);
    const ringAlpha = Math.sin(pPhase * Math.PI) * 0.66;
    if (ringAlpha <= 0.01) continue;

    // Soft bloom under ring
    ctx.save();
    ctx.strokeStyle = helpers.hexAlpha(accent, ringAlpha * 0.46);
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.ellipse(cx, pulseCenterY, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp Hi-Bit stepped pixel ring edge
    const steps = 104;
    ctx.globalAlpha = ringAlpha;
    for (let s = 0; s < steps; s++) {
      const a = (s / steps) * Math.PI * 2;
      const ex = Math.round((cx + Math.cos(a) * rx) / pxStep) * pxStep;
      const ey = Math.round((pulseCenterY + Math.sin(a) * ry) / pxStep) * pxStep;
      ctx.fillStyle = s % 3 === 0 ? '#E0F7FF' : accent;
      ctx.fillRect(ex, ey, pxStep, Math.max(2, Math.round(pxStep * 0.7)));
    }
    ctx.restore();
  }

  // Soft Inverted Mirror Reflection of Star Halo + Pixel Star + Title on Dark Glass Floor!
  const starDrawSize = Math.round(width * (isSquare ? 0.25 : 0.31));
  const reflectCenterY = horizonY + (horizonY - starY) * 0.36;

  // Reflected aurora sheen pool on floor
  const floorAura = ctx.createRadialGradient(cx, horizonY + floorH * 0.22, 10, cx, horizonY + floorH * 0.22, width * 0.44);
  floorAura.addColorStop(0, helpers.hexAlpha(accent, 0.22 + state.starBreath * 0.06));
  floorAura.addColorStop(0.5, 'rgba(167, 139, 250, 0.09)');
  floorAura.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = floorAura;
  ctx.fillRect(0, horizonY, width, floorH);

  // Subtle inverted reflection of the Gemini star
  ctx.save();
  ctx.translate(cx, reflectCenterY);
  ctx.scale(1, -0.58);
  ctx.globalAlpha = 0.20;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    runtime.starCanvas,
    Math.round(-starDrawSize * 0.5),
    Math.round(-starDrawSize * 0.5),
    starDrawSize,
    starDrawSize
  );
  ctx.restore();

  // Subtle inverted reflection of "GEMINI HELIUM" just below horizon
  const titleReflectY = horizonY + (horizonY - titleY) * 0.52;
  ctx.save();
  ctx.translate(cx, titleReflectY);
  ctx.scale(1, -0.52);
  ctx.globalAlpha = 0.16;
  ctx.drawImage(runtime.titleCanvas, Math.round(-width * 0.5), -70);
  ctx.restore();

  // Dark glass reflection depth fade mask
  const reflFade = ctx.createLinearGradient(0, horizonY, 0, height);
  reflFade.addColorStop(0, 'rgba(5, 9, 20, 0)');
  reflFade.addColorStop(0.45, 'rgba(5, 9, 20, 0.52)');
  reflFade.addColorStop(1, 'rgba(3, 5, 12, 0.92)');
  ctx.fillStyle = reflFade;
  ctx.fillRect(0, horizonY, width, floorH);

  ctx.restore();

  // ---------------------------------------------------------------------------
  // 3. RISING HELIUM ATMOSPHERE PARTICLES (LIGHTWEIGHT UPWARD DRIFT)
  // ---------------------------------------------------------------------------
  for (let i = 0; i < runtime.particles.length; i++) {
    const pt = runtime.particles[i];
    const pos = sampleHeliumParticlePos(pt, state.progress);
    const pxX = Math.round((pos.nx * width) / pxStep) * pxStep;
    const pxY = Math.round((pos.ny * height) / pxStep) * pxStep;

    ctx.globalAlpha = pos.alpha;
    if (pt.kind === 'bubble') {
      // Hollow tiny pixel helium bubble with specular glint
      const sz = pt.size * Math.max(1, Math.round(pxStep * 0.45));
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = Math.max(1.5, pxStep * 0.4);
      ctx.strokeRect(pxX, pxY, sz, sz);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(pxX + 1, pxY + 1, Math.max(1, Math.floor(sz * 0.35)), Math.max(1, Math.floor(sz * 0.35)));
    } else if (pt.kind === 'sparkle') {
      // Crisp mini 4-pixel cross stardust
      const s = Math.max(2, Math.round(pxStep * 0.65));
      ctx.fillStyle = pt.color;
      ctx.fillRect(pxX - s, pxY, s * 3, s);
      ctx.fillRect(pxX, pxY - s, s, s * 3);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(pxX, pxY, s, s);
    } else {
      ctx.fillStyle = pt.color;
      ctx.fillRect(pxX, pxY, pt.size, pt.size);
    }
  }
  ctx.globalAlpha = 1;

  // ---------------------------------------------------------------------------
  // 4. HERO CENTERPIECE (~25%-56%): DEPTH-SORTED ORBITS, GEMINI PIXEL STAR & 02/He BADGE
  // ---------------------------------------------------------------------------
  const orbitRx = Math.round(width * (isSquare ? 0.255 : 0.32));
  const orbitRy = Math.round(orbitRx * 0.36);
  const electrons = evaluateHeliumElectrons(state, orbitRx, orbitRy);

  // 4a. BACK halves of both intersecting Helium elliptical orbits
  drawPixelOrbitArc(ctx, cx, starY, orbitRx, orbitRy, ORBIT_TILTS[0], false, pxStep, '#38BDF8', '#BAE6FD');
  drawPixelOrbitArc(ctx, cx, starY, orbitRx, orbitRy, ORBIT_TILTS[1], false, pxStep, '#A78BFA', '#E9D5FF');

  // 4b. Electrons currently passing BEHIND the star (z < 0)
  for (const el of electrons) {
    if (!el.inFront) {
      drawPixelElectron(ctx, cx, starY, el, pxStep, helpers);
    }
  }

  // 4c. Iconic 4-Pointed Hi-Bit Pixel Art Gemini Star with Soft HD-2D Luminous Bloom
  const starScaleBreath = 1 + state.starBreath * 0.032;
  const drawW = Math.round(starDrawSize * starScaleBreath);

  helpers.drawSoftGlow(ctx, cx, starY, drawW * 0.92, '#A78BFA', 0.32 + state.starBreath * 0.14);
  helpers.drawSoftGlow(ctx, cx, starY, drawW * 0.64, accent, 0.50 + state.starBreath * 0.16);
  helpers.drawSoftGlow(ctx, cx, starY, drawW * 0.30, '#FFFFFF', 0.45 + (state.shimmerActive ? 0.24 : 0));

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    runtime.starCanvas,
    Math.round(cx - drawW * 0.5),
    Math.round(starY - drawW * 0.5),
    drawW,
    drawW
  );
  ctx.restore();

  // Crisp subtle pixel sparkle flash at star core when shimmer passes center
  if (state.shimmerActive) {
    const centerDist = Math.abs(state.shimmerPos - 0.5);
    const flash = Math.max(0, 1 - centerDist * 3.2);
    if (flash > 0.05) {
      helpers.drawSoftGlow(ctx, cx, starY, drawW * 0.55 * flash, '#FFFDF5', 0.55 * flash);
    }
  }

  // 4d. FRONT halves of both intersecting Helium elliptical orbits
  drawPixelOrbitArc(ctx, cx, starY, orbitRx, orbitRy, ORBIT_TILTS[0], true, pxStep, '#38BDF8', '#E0F7FF');
  drawPixelOrbitArc(ctx, cx, starY, orbitRx, orbitRy, ORBIT_TILTS[1], true, pxStep, '#A78BFA', '#F3E8FF');

  // 4e. Electrons currently passing IN FRONT of the star (z >= 0)
  for (const el of electrons) {
    if (el.inFront) {
      drawPixelElectron(ctx, cx, starY, el, pxStep, helpers);
    }
  }

  // 4f. Minimalist Translucent Periodic Element Badge ("02 / He") near upper-right of orbit (completely clear of orbit arc!)
  const heBadgeX = Math.round(cx + orbitRx * (isSquare ? 1.15 : 1.09));
  const heBadgeY = Math.round(starBaseY - orbitRx * (isSquare ? 0.60 : 0.74) + state.levitationY * height * 0.5);
  drawPeriodicHeliumBadge(ctx, heBadgeX, heBadgeY, isSquare, state.starBreath);

  // ---------------------------------------------------------------------------
  // 5. BRANDING & IDENTITY TYPOGRAPHY (SAFE ZONE, ZERO BENCHMARK STATS!)
  // ---------------------------------------------------------------------------
  drawNewModelBadge(ctx, cx, badgeY, isSquare, state.newModelDotPulse, helpers);

  drawBrandingTypography(ctx, cx, titleY, subtitleY, isSquare, runtime);

  // Subtle edge vignette to focus eye cleanly onto the futuristic centerpiece
  const vig = ctx.createRadialGradient(cx, starBaseY * 1.12, width * 0.28, cx, height * 0.5, Math.hypot(width, height) * 0.72);
  vig.addColorStop(0, 'rgba(3, 5, 14, 0)');
  vig.addColorStop(1, 'rgba(3, 5, 14, 0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);
}

// =============================================================================
// THEME PLUGIN EXPORT (SINGLE CONTINUOUS SCENE — NO MULTI-CAMERA DROPDOWN)
// =============================================================================

export const geminiHeliumTheme: ThemePlugin = {
  id: 'gemini-helium' as ThemeId,
  label: 'Gemini Helium — Reveal',
  subtitle: 'Tech showcase futuristik · Bintang Gemini, orbit 02/He & lantai cermin',
  category: 'Edukasi',
  keywords: [
    'gemini',
    'helium',
    'he',
    '02',
    'google',
    'ai studio',
    'reveal',
    'new model',
    'tech',
    'futuristik',
    'orbit',
    'atom',
    'bintang',
    'edukasi',
  ],
  defaultWeather: 'none',
  defaultPalette: {
    skyTop: '#060913',
    groundBottom: '#111936',
    accentColor: '#38BDF8',
  },
  defaultCharacterCount: 2,
  minCharacters: 1,
  maxCharacters: 2,
  fixedStoryCharacterLabel: 'Gemini Star + 2 Elektron He',
  defaultFrostedText: '',
  isStoryLoop: true,
  // Intentionally NO cameraModes — 1 single continuous scene ready for instant Render & Download
  bgmPrompt:
    'Clean futuristic tech reveal ambient instrumental, airy ethereal synth pads, delicate crystalline arpeggios, light weightless atmosphere, subtle pulsing bass, polished modern minimal mix, seamless loop, 96 BPM, no vocals',
  audio: {
    harmony: {
      // Airy weightless futuristic Lydian/add9 progression: Dmaj9 -> Bm9 -> Gmaj7#11 -> A6add9
      chords: [
        [50, 57, 61, 64, 66],
        [47, 54, 57, 61, 66],
        [43, 50, 54, 59, 61],
        [45, 52, 57, 61, 64],
      ],
      melodyScale: [69, 73, 74, 76, 78, 81, 85, 86],
      stepMs: 740,
      filterCutoff: 2150,
      padType: 'sine',
      pluckType: 'sine',
      padGain: 0.125,
      pluckGain: 0.072,
      pluckDuration: 1.35,
      harmonicGain: 0.24,
      shouldPluck: (beatInBar) => beatInBar === 0 || beatInBar === 2 || Math.random() > 0.45,
      selectMelodyIndex: (beatInBar, chordIdx, step, scaleLen) =>
        (step * 2 + chordIdx * 2 + beatInBar) % scaleLen,
    },
    ambientBed: {
      // Light airy weightless digital resonance hum
      filterType: 'bandpass',
      frequency: 640,
      q: 1.8,
      lfoFrequency: 0.14,
      lfoGain: 180,
      gain: 0.11,
    },
    tickAmbientSfx: (sfx) => {
      // Subtle airy harmonic resonance hum floating softly behind the scene
      if (Math.random() < 0.42) {
        const osc = sfx.ctx.createOscillator();
        const g = sfx.ctx.createGain();
        osc.type = 'sine';
        const baseFreq = 293.66 * (Math.random() > 0.5 ? 1 : 1.5); // D4 or A4 harmonic
        osc.frequency.setValueAtTime(baseFreq, sfx.now);
        const peak = 0.016 * (0.65 + heliumAudioTelemetry.auroraBreath * 0.35);
        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(peak, sfx.now + 0.16);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.52);
        osc.connect(g);
        g.connect(sfx.sfxBus);
        osc.start(sfx.now);
        osc.stop(sfx.now + 0.55);
      }
    },
    handleAudioEvent: (event, sfx) => {
      if (event.kind === 'shimmer_chime') {
        // Delicate crystalline light-sweep chime as shimmer crosses "GEMINI HELIUM" & star
        const notes = [1174.66, 1479.98, 1760.0, 2349.32]; // D6, F#6, A6, D7
        for (let i = 0; i < notes.length; i++) {
          const t = sfx.now + i * 0.055;
          const osc = sfx.ctx.createOscillator();
          const g = sfx.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(notes[i], t);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.038 * event.intensity, t + 0.014);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);
          osc.connect(g);
          g.connect(sfx.sfxBus);
          osc.start(t);
          osc.stop(t + 0.55);
        }
        return;
      }

      if (event.kind === 'floor_pulse') {
        // Soft resonant low-mid energy pulse synced to concentric mirror floor ring
        const osc = sfx.ctx.createOscillator();
        const g = sfx.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(146.83, sfx.now); // D3
        osc.frequency.exponentialRampToValueAtTime(73.42, sfx.now + 0.36); // D2
        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(0.085 * event.intensity, sfx.now + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.42);
        osc.connect(g);
        g.connect(sfx.sfxBus);
        osc.start(sfx.now);
        osc.stop(sfx.now + 0.45);
      }
    },
  },
  createRuntimeState: createGeminiHeliumRuntime,
  renderBackdrop(ctx, config, bounds) {
    const { width, height } = bounds;
    ctx.fillStyle = config.palette.skyTop;
    ctx.fillRect(0, 0, width, height);
  },
  renderDynamic(ctx, config, bounds, frame, helpers, runtimeBase) {
    const runtime = (runtimeBase as GeminiHeliumRuntime | undefined) ?? createGeminiHeliumRuntime();
    const { width, height } = bounds;
    const progress = ((frame.simTime / config.exportDuration) % 1 + 1) % 1;

    // Fast paused-frame cache when paused with unchanged parameters
    const frameKey = `${width}x${height}|${config.pixelScale}|${config.palette.skyTop}|${config.palette.groundBottom}|${config.palette.accentColor}|${config.weather}|${config.frostedText}|${config.frostedTextOpacity}|${progress.toFixed(5)}`;
    if (frame.effectiveDt === 0 && runtime.pausedKey === frameKey) {
      ctx.drawImage(runtime.pausedCanvas, 0, 0);
      return;
    }

    // Frame-accurate synchronized crystalline shimmer & floor pulse SFX triggers
    if (frame.effectiveDt > 0) {
      const audioEvents = detectHeliumAudioEvents(runtime.lastProgress, progress);
      for (const evt of audioEvents) {
        frame.onAudioTrigger?.(evt);
      }
    }
    runtime.lastProgress = progress;

    const state = evaluateGeminiHeliumState(progress, config.exportDuration);
    heliumAudioTelemetry.auroraBreath = state.auroraBreath;
    heliumAudioTelemetry.shimmerActive = state.shimmerActive;

    let drawTarget = ctx;
    if (frame.effectiveDt === 0) {
      if (runtime.pausedCanvas.width !== width || runtime.pausedCanvas.height !== height) {
        runtime.pausedCanvas.width = width;
        runtime.pausedCanvas.height = height;
      }
      runtime.pausedCtx.clearRect(0, 0, width, height);
      drawTarget = runtime.pausedCtx;
    }

    renderGeminiHeliumScene(drawTarget, width, height, config, state, helpers, runtime);

    if (config.weather !== 'none') {
      helpers.drawWeatherLayer(drawTarget, bounds, config, frame.simTime);
    }
    if (config.frostedText.trim().length > 0) {
      helpers.compositeFrostedText(drawTarget, config, width, height);
    }

    if (frame.effectiveDt === 0) {
      runtime.pausedKey = frameKey;
      ctx.drawImage(runtime.pausedCanvas, 0, 0);
    }
  },
};
