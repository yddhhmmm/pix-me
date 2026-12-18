import {
  detectOilRigAudioEvents,
  evaluateOilRigState,
  sampleUnderwaterActors,
  type OilRigAudioTrigger,
  type OilRigContinuousAudio,
} from './oilRig';
import {
  drawHiBitDrillBit,
  drawHiBitFish,
  drawHiBitFlareFlame,
  drawHiBitOilRig,
  drawHiBitRov,
  drawHiBitWellheadBop,
  OIL_RIG_ANCHORS,
  OIL_RIG_SPRITE_H,
  OIL_RIG_SPRITE_W,
} from './oilRigSprites';
import { createSeededRng, loopOmega } from './simulation';
import type { DioramaConfig, OilRigPhase } from './types';

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function mixHex(hexA: string, hexB: string, t: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const c = Math.max(0, Math.min(1, t));
  return `rgb(${Math.round(a.r + (b.r - a.r) * c)}, ${Math.round(
    a.g + (b.g - a.g) * c
  )}, ${Math.round(a.b + (b.b - a.b) * c)})`;
}

function hexAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

export interface OilRigBackdropHelpers {
  drawSoftGlow: (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    color: string,
    alpha: number
  ) => void;
  smokeCanvas: HTMLCanvasElement;
  compositeFrostedText: (
    ctx: CanvasRenderingContext2D,
    config: DioramaConfig,
    width: number,
    height: number
  ) => void;
}

/**
 * Renders the cached static HD-2D 3-Zone Vertical Cross-Section backdrop for "Offshore Oil Rig":
 * - 0%..35%  : Industrial twilight/night sky + distant ocean horizon haze
 * - 35%..75% : Deep pelagic ocean gradient + soft caustic light rays descending from surface
 * - 75%..100%: Stratified seabed geology (silt, sandstone, compressed shale, basalt caprock)
 *              and a gleaming dark-amber subsea crude oil reservoir pocket at the bottom!
 */
export function renderOilRigStaticBackdrop(
  ctx: CanvasRenderingContext2D,
  config: DioramaConfig,
  width: number,
  height: number,
  compositeFrostedText: OilRigBackdropHelpers['compositeFrostedText']
): void {
  const waterlineY = Math.round(height * 0.35);
  const seabedY = Math.round(height * 0.75);
  const accent = config.palette.accentColor;
  const scale = config.pixelScale;

  // =========================================================================
  // ZONE 1 (0%..35%): Smooth Industrial Twilight / Night Sky
  // =========================================================================
  const skyGrad = ctx.createLinearGradient(0, 0, 0, waterlineY + 12);
  skyGrad.addColorStop(0, config.palette.skyTop);
  skyGrad.addColorStop(0.55, mixHex(config.palette.skyTop, '#1B283D', 0.6));
  skyGrad.addColorStop(0.86, mixHex(config.palette.skyTop, '#354357', 0.72));
  skyGrad.addColorStop(1, mixHex('#434752', accent, 0.28));
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, waterlineY + 12);

  // Subtle industrial sunset/dusk horizon glow band behind the offshore platform
  const duskGlow = ctx.createRadialGradient(
    width * 0.56,
    waterlineY - 8,
    24,
    width * 0.56,
    waterlineY - 8,
    width * 0.58
  );
  duskGlow.addColorStop(0, hexAlpha(accent, 0.24));
  duskGlow.addColorStop(0.45, hexAlpha('#6D524B', 0.14));
  duskGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = duskGlow;
  ctx.fillRect(0, 0, width, waterlineY + 10);

  // Soft distant cloud ribbons high in dusk sky
  ctx.save();
  ctx.fillStyle = 'rgba(205, 220, 238, 0.05)';
  ctx.beginPath();
  ctx.ellipse(width * 0.24, waterlineY * 0.42, width * 0.24, 18, -0.04, 0, Math.PI * 2);
  ctx.ellipse(width * 0.76, waterlineY * 0.32, width * 0.22, 15, 0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // =========================================================================
  // ZONE 2 (35%..75%): Deep Pelagic Ocean Cross-Section
  // =========================================================================
  const seaGrad = ctx.createLinearGradient(0, waterlineY, 0, seabedY + 20);
  seaGrad.addColorStop(0, mixHex(config.palette.groundBottom, '#154F73', 0.52));
  seaGrad.addColorStop(0.18, mixHex(config.palette.groundBottom, '#0E3B59', 0.4));
  seaGrad.addColorStop(0.62, config.palette.groundBottom);
  seaGrad.addColorStop(1, mixHex(config.palette.groundBottom, '#030C16', 0.74));
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, waterlineY, width, seabedY - waterlineY + 24);

  // Subtle diagonal underwater light shafts filtering from surface waves
  ctx.save();
  const rays = [
    { x0: width * 0.12, w0: 80, x1: width * 0.26, w1: 150, a: 0.065 },
    { x0: width * 0.36, w0: 95, x1: width * 0.54, w1: 175, a: 0.055 },
    { x0: width * 0.64, w0: 85, x1: width * 0.84, w1: 150, a: 0.06 },
  ];
  for (const r of rays) {
    const rGrad = ctx.createLinearGradient(r.x0, waterlineY, r.x1, seabedY);
    rGrad.addColorStop(0, `rgba(128, 212, 245, ${r.a})`);
    rGrad.addColorStop(0.65, `rgba(74, 165, 209, ${r.a * 0.32})`);
    rGrad.addColorStop(1, 'rgba(30, 90, 130, 0)');
    ctx.fillStyle = rGrad;
    ctx.beginPath();
    ctx.moveTo(r.x0, waterlineY);
    ctx.lineTo(r.x0 + r.w0, waterlineY);
    ctx.lineTo(r.x1 + r.w1, seabedY);
    ctx.lineTo(r.x1, seabedY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Optional subtle frosted text in deep ocean water behind riser if user enters custom text
  compositeFrostedText(ctx, config, width, height);

  // =========================================================================
  // ZONE 3 (75%..100%): Stratified Seabed Sediment & Rock Cross-Section + Oil Reservoir
  // =========================================================================
  const strataH = height - seabedY;
  const strata = [
    {
      yFrac: 0.0,
      amp: 8,
      freq: 0.0085,
      phase: 0.6,
      topCol: '#3E4242',
      botCol: '#2E3133',
      speckCol: '#595E5B',
    },
    {
      yFrac: 0.20,
      amp: 10,
      freq: 0.007,
      phase: 2.1,
      topCol: '#4A3E32',
      botCol: '#382E26',
      speckCol: '#695847',
    },
    {
      yFrac: 0.42,
      amp: 9,
      freq: 0.0095,
      phase: 4.0,
      topCol: '#2F2E36',
      botCol: '#222129',
      speckCol: '#45434F',
    },
    {
      yFrac: 0.63,
      amp: 7,
      freq: 0.006,
      phase: 1.4,
      topCol: '#1C1B22',
      botCol: '#101016',
      speckCol: '#2F2D3A',
    },
  ];

  for (let i = 0; i < strata.length; i++) {
    const s = strata[i];
    const startY = seabedY + strataH * s.yFrac;
    const grad = ctx.createLinearGradient(0, startY - 10, 0, height);
    grad.addColorStop(0, s.topCol);
    grad.addColorStop(0.45, s.botCol);
    grad.addColorStop(1, '#0E0E13');
    ctx.fillStyle = grad;

    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width; x += 18) {
      const wave =
        Math.sin(x * s.freq + s.phase) * s.amp +
        Math.cos(x * s.freq * 2.1 - s.phase) * (s.amp * 0.4);
      ctx.lineTo(x, startY + wave);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();

    // Subtle crisp strata dividing seam line
    ctx.strokeStyle = i === 0 ? 'rgba(130, 178, 196, 0.25)' : 'rgba(0, 0, 0, 0.34)';
    ctx.lineWidth = i === 0 ? 3 : 2;
    ctx.beginPath();
    for (let x = 0; x <= width; x += 18) {
      const wave =
        Math.sin(x * s.freq + s.phase) * s.amp +
        Math.cos(x * s.freq * 2.1 - s.phase) * (s.amp * 0.4);
      if (x === 0) ctx.moveTo(x, startY + wave);
      else ctx.lineTo(x, startY + wave);
    }
    ctx.stroke();
  }

  // Crisp Hi-Bit geological pebble/mineral speckles baked into strata
  const rockRng = createSeededRng(90814);
  const pxSz = Math.max(3, scale);
  for (let i = 0; i < 150; i++) {
    const rx = rockRng() * width;
    const ry = seabedY + 12 + rockRng() * (strataH - 22);
    const relY = (ry - seabedY) / strataH;
    const col =
      relY < 0.2
        ? '#5C615D'
        : relY < 0.42
          ? '#6E5B48'
          : relY < 0.63
            ? '#474552'
            : '#2F2E3B';
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.55;
    const rw = rockRng() > 0.5 ? pxSz * 2 : pxSz;
    ctx.fillRect(Math.round(rx), Math.round(ry), rw, pxSz);
  }
  ctx.globalAlpha = 1;

  // Subsea Crude Oil Reservoir Pocket at the bottom (89%..98.5% height)
  const resCenterX = width * 0.5;
  const resCenterY = seabedY + strataH * 0.80;
  const resRx = width * 0.37;
  const resRy = strataH * 0.165;

  // Dark bedrock cavern rim around oil pocket
  ctx.save();
  ctx.fillStyle = '#09090D';
  ctx.beginPath();
  ctx.ellipse(resCenterX, resCenterY, resRx + 10, resRy + 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rich gleaming obsidian-amber crude oil fill
  const oilGrad = ctx.createLinearGradient(
    resCenterX,
    resCenterY - resRy,
    resCenterX,
    resCenterY + resRy
  );
  oilGrad.addColorStop(0, '#3C2714');
  oilGrad.addColorStop(0.24, '#1B1410');
  oilGrad.addColorStop(0.65, '#0A090B');
  oilGrad.addColorStop(1, '#040406');
  ctx.fillStyle = oilGrad;
  ctx.beginPath();
  ctx.ellipse(resCenterX, resCenterY, resRx, resRy, 0, 0, Math.PI * 2);
  ctx.fill();

  // Warm hydrocarbon sheen along top ceiling of reservoir cavern
  const sheenGrad = ctx.createRadialGradient(
    resCenterX,
    resCenterY - resRy * 0.45,
    12,
    resCenterX,
    resCenterY - resRy * 0.2,
    resRx * 0.85
  );
  sheenGrad.addColorStop(0, hexAlpha(accent, 0.32));
  sheenGrad.addColorStop(0.55, hexAlpha('#8F541C', 0.14));
  sheenGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sheenGrad;
  ctx.beginPath();
  ctx.ellipse(resCenterX, resCenterY, resRx - 2, resRy - 2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp rocky overhang teeth & porous amber-saturated micro-cavities around reservoir rim
  ctx.fillStyle = '#18171F';
  for (let i = -5; i <= 5; i++) {
    const ox = resCenterX + i * (resRx * 0.16);
    const dy = Math.sqrt(Math.max(0, 1 - Math.pow((ox - resCenterX) / resRx, 2))) * resRy;
    ctx.fillRect(Math.round(ox - pxSz), Math.round(resCenterY - dy - pxSz), pxSz * 2.5, pxSz * 1.4);
  }
  // Porous dark-amber hydrocarbon rock pores embedded in the caprock & lower bedrock rim
  const poreRng = createSeededRng(44109);
  for (let p = 0; p < 46; p++) {
    const ang = poreRng() * Math.PI * 2;
    const radFrac = 0.96 + poreRng() * 0.34;
    const pxPos = resCenterX + Math.cos(ang) * resRx * radFrac;
    const pyPos = resCenterY + Math.sin(ang) * resRy * (radFrac + 0.12);
    if (pyPos < seabedY + strataH * 0.44 || pyPos > height - 4) continue;
    ctx.fillStyle = p % 3 === 0 ? '#6E3E16' : p % 3 === 1 ? '#29170B' : '#9E5C1E';
    ctx.globalAlpha = 0.55 + poreRng() * 0.35;
    ctx.fillRect(
      Math.round(pxPos),
      Math.round(pyPos),
      pxSz * (p % 4 === 0 ? 2 : 1),
      pxSz
    );
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/**
 * Stateful Offscreen Sprite Helper + Dynamic Frame Renderer for "Offshore Oil Rig".
 */
export class OilRigSceneLayer {
  private rigCanvas: HTMLCanvasElement;
  private rigCtx: CanvasRenderingContext2D;
  private subCanvas: HTMLCanvasElement;
  private subCtx: CanvasRenderingContext2D;
  private lastProgress: number = -1;

  constructor() {
    this.rigCanvas = document.createElement('canvas');
    this.rigCanvas.width = OIL_RIG_SPRITE_W;
    this.rigCanvas.height = OIL_RIG_SPRITE_H;
    const rCtx = this.rigCanvas.getContext('2d');
    if (!rCtx) throw new Error('Could not init oil rig offscreen canvas');
    rCtx.imageSmoothingEnabled = false;
    this.rigCtx = rCtx;

    this.subCanvas = document.createElement('canvas');
    this.subCanvas.width = 48;
    this.subCanvas.height = 48;
    const sCtx = this.subCanvas.getContext('2d');
    if (!sCtx) throw new Error('Could not init oil rig prop offscreen canvas');
    sCtx.imageSmoothingEnabled = false;
    this.subCtx = sCtx;
  }

  public resetClock(): void {
    this.lastProgress = -1;
  }

  public renderDynamic(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    config: DioramaConfig,
    simTime: number,
    helpers: {
      drawSoftGlow: OilRigBackdropHelpers['drawSoftGlow'];
      smokeCanvas: HTMLCanvasElement;
      drawTwinklingStars: (alpha: number) => void;
      drawWeatherLayer: () => void;
    },
    onAudioTrigger?: (event: OilRigAudioTrigger) => void,
    onContinuousAudio?: (state: OilRigContinuousAudio) => void
  ): { phase: OilRigPhase; progress: number } {
    const duration = config.exportDuration;
    const progress = ((simTime / duration) % 1 + 1) % 1;
    const cameraMode = config.oilRigCameraMode;
    const state = evaluateOilRigState(progress, duration, cameraMode);

    // Emit frame-accurate breakthrough audio event (only in full-cycle mode)
    if (this.lastProgress >= 0 && onAudioTrigger && !config.isPaused) {
      const events = detectOilRigAudioEvents(this.lastProgress, progress, cameraMode);
      for (const evt of events) {
        onAudioTrigger(evt);
      }
    }
    this.lastProgress = progress;

    // Report continuous drill & pump audio levels cleanly
    if (onContinuousAudio) {
      onContinuousAudio({
        drillLevel: state.drillAudioLevel,
        pumpLevel: state.pumpAudioLevel,
        phase: state.phase,
      });
    }

    const waterlineY = Math.round(height * 0.35);
    const seabedY = Math.round(height * 0.75);
    const strataH = height - seabedY;
    const reservoirTopY = seabedY + strataH * 0.65;
    const reservoirDeepY = seabedY + strataH * 0.80;
    const pipeX = width * 0.5;
    const scale = config.pixelScale;
    const accent = config.palette.accentColor;

    // Responsive Hi-Bit rig sprite scale so the platform commands top 0..35% cleanly on both 9:16 and 1:1
    const rigScale = Math.max(
      2.6,
      Math.min(height === width ? 3.2 : 4.2, Math.round((width * 0.56) / OIL_RIG_SPRITE_W * 10) / 10)
    );
    const rigOriginX = pipeX - OIL_RIG_ANCHORS.riserOriginX * rigScale;
    const rigOriginY = waterlineY - OIL_RIG_ANCHORS.waterlineY * rigScale;

    ctx.save();
    // Apply micro camera screen-shake during Phase 2 reservoir breakthrough!
    if (Math.abs(state.cameraShakeX) > 0.05 || Math.abs(state.cameraShakeY) > 0.05) {
      ctx.translate(state.cameraShakeX, state.cameraShakeY);
    }

    // 1. Subtle Twinkling Night Stars in Upper Industrial Sky
    helpers.drawTwinklingStars(0.55);

    // 2. Reservoir Shimmer, Breached Pore Seepage & Oil Level Ripple in Bottom Pocket
    const wShimmer = loopOmega(2.4, duration, config.seamlessLoop);
    const resCenterY = seabedY + strataH * 0.80;
    const resRx = width * 0.34;
    const resRy = strataH * 0.14;
    ctx.save();
    const pxSz = Math.max(3, scale);
    for (let i = 0; i < 10; i++) {
      const shimmerU = ((i / 10 + Math.sin(simTime * wShimmer * 0.5 + i) * 0.05) % 1 + 1) % 1;
      const sx = pipeX - resRx * 0.78 + shimmerU * resRx * 1.56;
      const sy = resCenterY - resRy * 0.38 + (i % 3) * (resRy * 0.28);
      const pulse = 0.28 + 0.5 * (0.5 + 0.5 * Math.sin(simTime * wShimmer + i * 1.3));
      ctx.globalAlpha = pulse * (0.55 + state.oilFlowRate * 0.45);
      ctx.fillStyle = i % 2 === 0 ? accent : '#C8782B';
      ctx.fillRect(Math.round(sx), Math.round(sy), pxSz * 4, Math.max(2, Math.round(pxSz * 0.65)));
    }
    // Luminous hydrocarbon seepage filaments feeding inward through breached dark-amber rock pores!
    if (state.oilFlowRate > 0.15) {
      const seepRate = config.seamlessLoop
        ? Math.max(1, Math.round(1.5 * duration)) / duration
        : 1.5;
      for (let s = 0; s < 10; s++) {
        const u = ((simTime * seepRate + s * 0.13) % 1 + 1) % 1;
        const side = s % 2 === 0 ? -1 : 1;
        const startX = pipeX + side * (55 + (s % 4) * 34);
        const startY = resCenterY + ((s % 3) - 1) * (resRy * 0.48);
        const curX = startX + (pipeX - startX) * u;
        const curY = startY + (reservoirDeepY - 8 - startY) * u;
        ctx.globalAlpha = Math.sin(u * Math.PI) * 0.72 * state.oilFlowRate;
        ctx.fillStyle = s % 2 === 0 ? '#F2A33C' : '#9E541A';
        ctx.fillRect(Math.round(curX), Math.round(curY), pxSz, Math.max(2, Math.round(pxSz * 0.8)));
      }
      helpers.drawSoftGlow(ctx, pipeX, reservoirDeepY - 6, 48, accent, 0.24 * state.oilFlowRate);
    }
    ctx.restore();

    // 3. Underwater Marine Life & Mini ROV Submarine cruising in Mid-Ocean (35%..75%)
    const underwaterActors = sampleUnderwaterActors(
      config.themeCharacterCount,
      simTime,
      width,
      waterlineY + 34,
      seabedY - 46,
      duration,
      config.seamlessLoop
    );
    const actorScale = Math.max(2.6, scale * 0.88);
    for (const actor of underwaterActors) {
      if (actor.kind === 'rov') {
        // Soft warm underwater ROV headlight cone cutting through the dark ocean!
        ctx.save();
        const beamLen = 115 * actor.scale;
        const beamStartX = actor.x + actor.facing * 7 * actorScale;
        const beamEndX = beamStartX + actor.facing * beamLen;
        const beamGrad = ctx.createLinearGradient(beamStartX, actor.y, beamEndX, actor.y);
        beamGrad.addColorStop(0, 'rgba(255, 238, 165, 0.34)');
        beamGrad.addColorStop(0.6, 'rgba(190, 232, 255, 0.12)');
        beamGrad.addColorStop(1, 'rgba(160, 220, 255, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(beamStartX, actor.y - 4);
        ctx.lineTo(beamEndX, actor.y - 34);
        ctx.lineTo(beamEndX, actor.y + 38);
        ctx.lineTo(beamStartX, actor.y + 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Crisp Hi-Bit ROV sprite
        this.subCtx.clearRect(0, 0, 48, 48);
        drawHiBitRov(this.subCtx, 24, 24, actor.facing, actor.swimPhase);
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        const s = actorScale * actor.scale;
        ctx.drawImage(this.subCanvas, 0, 0, 48, 48, actor.x - 24 * s, actor.y - 24 * s, 48 * s, 48 * s);
        ctx.restore();

        // Tiny thruster bubble trail behind ROV
        ctx.save();
        ctx.fillStyle = 'rgba(182, 232, 255, 0.55)';
        for (let b = 1; b <= 3; b++) {
          const bx = actor.x - actor.facing * (12 * s + b * 11);
          const by = actor.y - b * 4 + Math.sin(actor.swimPhase + b) * 3;
          ctx.fillRect(Math.round(bx), Math.round(by), pxSz * 0.75, pxSz * 0.75);
        }
        ctx.restore();
      } else {
        // Crisp Hi-Bit deep-sea fish silhouette
        this.subCtx.clearRect(0, 0, 48, 48);
        drawHiBitFish(this.subCtx, 24, 24, actor.facing, actor.swimPhase);
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        const s = actorScale * actor.scale;
        ctx.drawImage(this.subCanvas, 0, 0, 48, 48, actor.x - 24 * s, actor.y - 24 * s, 48 * s, 48 * s);
        ctx.restore();
      }
    }

    // 4. Vertical Borehole Cutaway & Subsea Marine Riser Pipe (descending from rig into seabed)
    const pipeVibX = state.pipeVibrationX;
    const drillX = pipeX + pipeVibX;
    const bitTipY = seabedY + (reservoirDeepY - seabedY) * state.drillDepth;
    const pipeHalfW = Math.max(8, Math.round(scale * 2.5));
    const innerHalfW = Math.max(4, Math.round(pipeHalfW * 0.56));

    // 4a. Carved Dark Borehole Shaft through Seabed Strata
    const boreholeDepthY = Math.max(seabedY + 8, bitTipY - 4);
    const boreholeAlpha = 1 - state.sedimentHeal * 0.92;
    if (boreholeAlpha > 0.04) {
      ctx.save();
      ctx.globalAlpha = boreholeAlpha;
      // Dark rocky wall margin of carved borehole
      ctx.fillStyle = '#0D0E12';
      ctx.fillRect(
        Math.round(pipeX - pipeHalfW - 4),
        seabedY - 2,
        Math.round((pipeHalfW + 4) * 2),
        Math.round(boreholeDepthY - seabedY + 6)
      );
      // Inner shaft dark slate lining
      ctx.fillStyle = '#181A22';
      ctx.fillRect(
        Math.round(pipeX - pipeHalfW),
        seabedY,
        Math.round(pipeHalfW * 2),
        Math.round(boreholeDepthY - seabedY + 2)
      );
      ctx.restore();
    }

    // 4b. Main Vertical Steel Marine Riser & Drill String (Rig Deck -> Seabed -> Drill Bit)
    const riserTopY = waterlineY - Math.round(16 * rigScale);
    const riserBottomY = Math.max(seabedY + 6, bitTipY - 9 * Math.max(2.5, scale * 0.85));

    ctx.save();
    // Outer metallic riser casing walls
    ctx.fillStyle = '#141E28';
    ctx.fillRect(
      Math.round(drillX - pipeHalfW),
      riserTopY,
      pipeHalfW * 2,
      Math.round(riserBottomY - riserTopY)
    );
    // Left steel rim highlight & right steel rim shade
    ctx.fillStyle = '#4B6782';
    ctx.fillRect(
      Math.round(drillX - pipeHalfW + 1),
      riserTopY,
      Math.max(2, Math.round(pipeHalfW * 0.3)),
      Math.round(riserBottomY - riserTopY)
    );
    ctx.fillStyle = '#293B4D';
    ctx.fillRect(
      Math.round(drillX + pipeHalfW - Math.max(2, Math.round(pipeHalfW * 0.3)) - 1),
      riserTopY,
      Math.max(2, Math.round(pipeHalfW * 0.3)),
      Math.round(riserBottomY - riserTopY)
    );

    // Cutaway translucent inner pipe channel
    ctx.fillStyle = '#0C1724';
    ctx.fillRect(
      Math.round(drillX - innerHalfW),
      riserTopY,
      innerHalfW * 2,
      Math.round(riserBottomY - riserTopY)
    );

    // Subtle horizontal flanged pipe joints spaced cleanly down the underwater riser
    const jointStep = Math.max(36, Math.round((seabedY - waterlineY) / 7));
    for (let jy = waterlineY + 26; jy < seabedY - 24; jy += jointStep) {
      ctx.fillStyle = '#192633';
      ctx.fillRect(Math.round(drillX - pipeHalfW - 3), jy, (pipeHalfW + 3) * 2, 7);
      ctx.fillStyle = '#5B7894';
      ctx.fillRect(Math.round(drillX - pipeHalfW - 2), jy + 1, (pipeHalfW + 2) * 2, 2);
    }

    // 4c. PHASE 3: Luminous Dark-Amber Crude Oil Pulse Segments Pumping UPWARD Inside Pipe!
    if (state.oilFlowRate > 0.02) {
      const flowTop = riserTopY + 12;
      const flowBottom = Math.max(seabedY + 24, bitTipY - 12);
      const flowSpan = Math.max(40, flowBottom - flowTop);
      const segPeriod = 44;
      const segHeight = 20;
      const scrollPx = (state.oilScrollPhase * segPeriod) % segPeriod;

      ctx.save();
      ctx.beginPath();
      ctx.rect(Math.round(drillX - innerHalfW), flowTop, innerHalfW * 2, flowSpan);
      ctx.clip();

      // Continuous dark crude oil column tint inside channel
      ctx.fillStyle = hexAlpha('#2B180B', 0.85 * state.oilFlowRate);
      ctx.fillRect(Math.round(drillX - innerHalfW), flowTop, innerHalfW * 2, flowSpan);

      // Rising dark-amber glowing crude pulse slugs moving upward from reservoir to rig!
      for (let y = flowBottom + segPeriod - scrollPx; y > flowTop - segPeriod; y -= segPeriod) {
        ctx.globalAlpha = Math.min(1, state.oilFlowRate * 1.15);
        // Dark obsidian crude body
        ctx.fillStyle = '#1A0E06';
        ctx.fillRect(Math.round(drillX - innerHalfW), Math.round(y), innerHalfW * 2, segHeight);
        // Luminous amber/gold pressure band at top & center of each upward pulse!
        ctx.fillStyle = '#D97C26';
        ctx.fillRect(
          Math.round(drillX - innerHalfW + 1),
          Math.round(y + 2),
          Math.max(2, innerHalfW * 2 - 2),
          Math.round(segHeight * 0.55)
        );
        ctx.fillStyle = '#FFD37A';
        ctx.fillRect(
          Math.round(drillX - Math.max(1, Math.floor(innerHalfW * 0.45))),
          Math.round(y + 2),
          Math.max(2, Math.floor(innerHalfW * 0.9)),
          5
        );
      }
      ctx.restore();

      // Soft warm amber glow radiating subtly from the active pumping column
      helpers.drawSoftGlow(
        ctx,
        drillX,
        seabedY - (seabedY - waterlineY) * 0.45,
        54,
        accent,
        0.16 * state.oilFlowRate
      );
    }
    ctx.restore();

    // 4d. Crisp Hi-Bit Subsea BOP Wellhead Stack on Seabed
    const bopScale = Math.max(2.6, scale * 0.92);
    this.subCtx.clearRect(0, 0, 48, 48);
    drawHiBitWellheadBop(this.subCtx, 24, 42, state.oilFlowRate > 0.25);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      this.subCanvas,
      0,
      0,
      48,
      48,
      pipeX - 24 * bopScale,
      seabedY - 40 * bopScale,
      48 * bopScale,
      48 * bopScale
    );
    ctx.restore();

    // 4e. Spinning Hi-Bit Tri-Cone Drill Bit at Bottom Tip of Drill String
    const bitScale = Math.max(2.4, scale * 0.85);
    this.subCtx.clearRect(0, 0, 48, 48);
    drawHiBitDrillBit(this.subCtx, 24, 34, state.bitAngle * 2.5);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      this.subCanvas,
      0,
      0,
      48,
      48,
      drillX - 24 * bitScale,
      bitTipY - 34 * bitScale,
      48 * bitScale,
      48 * bitScale
    );
    ctx.restore();

    // 5. Phase 1-2 / Scene 2 Pixel Rock Chips & Mud Plume Spraying from Spinning Drill Bit
    if (state.debrisIntensity > 0.02) {
      const debrisRate = config.seamlessLoop
        ? Math.max(1, Math.round(2.6 * duration)) / duration
        : 2.6;
      ctx.save();
      for (let i = 0; i < 14; i++) {
        const localT = ((simTime * debrisRate + i * 0.23) % 1 + 1) % 1;
        const side = i % 2 === 0 ? -1 : 1;
        const spread = 14 + (i % 4) * 14;
        const dx = drillX + side * (6 + spread * localT);
        const dy = bitTipY - 4 - localT * 36 + localT * localT * 30;
        const sz = Math.max(3, Math.round(scale * (i % 3 === 0 ? 1.15 : 0.8)));
        ctx.globalAlpha = (1 - localT) * state.debrisIntensity * 0.92;
        ctx.fillStyle =
          i % 3 === 0 ? '#7D6A54' : i % 3 === 1 ? '#57555F' : '#A68D6F';
        ctx.fillRect(Math.round(dx), Math.round(dy), sz, sz);
      }
      ctx.restore();
    }

    // 6. Phase 2 / Scene 2-3 Pressurized Gas Bubble Eruption + Steady Rising Ocean Bubbles
    const wBub = loopOmega(2.2, duration, config.seamlessLoop);
    ctx.save();
    // Steady gentle underwater air bubbles rising around riser pipe (always alive)
    for (let b = 0; b < 18; b++) {
      const rate = config.seamlessLoop
        ? (1 + (b % 2)) / duration
        : 0.09 + (b % 3) * 0.03;
      const u = ((b * 0.173 + simTime * rate) % 1 + 1) % 1;
      const side = b % 2 === 0 ? -1 : 1;
      const bx =
        pipeX +
        side * (18 + (b % 5) * 38) +
        Math.sin(simTime * wBub + b * 1.7) * 9;
      const by = seabedY - 12 - u * (seabedY - waterlineY - 22);
      const bSz = b % 3 === 0 ? Math.max(4, scale * 1.1) : Math.max(2, scale * 0.7);
      ctx.globalAlpha = Math.sin(u * Math.PI) * 0.58;
      ctx.fillStyle = '#B8E8FF';
      ctx.fillRect(Math.round(bx), Math.round(by), Math.round(bSz), Math.round(bSz));
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(Math.round(bx), Math.round(by), Math.max(1, Math.round(bSz * 0.45)), Math.max(1, Math.round(bSz * 0.45)));
    }

    // Pressurized gas bubble stream rising from reservoir fracture / drill point
    if (state.gasBurstIntensity > 0.02) {
      const gasRate = config.seamlessLoop
        ? Math.max(1, Math.round(1.6 * duration)) / duration
        : 1.6;
      for (let g = 0; g < 20; g++) {
        const localT =
          cameraMode === 'full-cycle'
            ? ((state.phaseProgress * 2.1 + g * 0.09) % 1 + 1) % 1
            : ((simTime * gasRate + g * 0.11) % 1 + 1) % 1;
        const spreadX = Math.sin(g * 2.4) * (14 + localT * 56);
        const gx = pipeX + spreadX;
        const gy = reservoirTopY - localT * (reservoirTopY - waterlineY - 60);
        const gSz = Math.max(3, Math.round(scale * (0.8 + (g % 3) * 0.35)));
        ctx.globalAlpha = (1 - localT * 0.75) * state.gasBurstIntensity * 0.82;
        ctx.fillStyle = g % 3 === 0 ? '#FFE1A3' : '#C8F0FF';
        ctx.fillRect(Math.round(gx), Math.round(gy), gSz, gSz);
      }
      helpers.drawSoftGlow(ctx, pipeX, reservoirTopY, 68, accent, 0.28 * state.gasBurstIntensity);
    }
    ctx.restore();

    // 7. Crisp Hi-Bit Offshore Oil Rig Structure Seated on Ocean Surface
    const wBeacon = loopOmega(3.2, duration, config.seamlessLoop);
    const beaconLit = Math.sin(simTime * wBeacon) > -0.1;
    const wInd = loopOmega(3.2 * Math.round(state.indicatorRate), duration, config.seamlessLoop);
    const indicatorLit = Math.sin(simTime * wInd) > 0;

    this.rigCtx.clearRect(0, 0, OIL_RIG_SPRITE_W, OIL_RIG_SPRITE_H);
    drawHiBitOilRig(this.rigCtx, accent, beaconLit, indicatorLit);

    // Draw animated pixel flare flame onto rig offscreen canvas right at flare nozzle!
    drawHiBitFlareFlame(
      this.rigCtx,
      OIL_RIG_ANCHORS.flareTipX,
      OIL_RIG_ANCHORS.flareTipY,
      state.flareScale,
      simTime
    );

    // World coordinates for soft HD-2D light halos on rig
    const derrickTipWorldX = rigOriginX + OIL_RIG_ANCHORS.derrickTipX * rigScale;
    const derrickTipWorldY = rigOriginY + OIL_RIG_ANCHORS.derrickTipY * rigScale;
    const flareTipWorldX = rigOriginX + OIL_RIG_ANCHORS.flareTipX * rigScale;
    const flareTipWorldY = rigOriginY + OIL_RIG_ANCHORS.flareTipY * rigScale;

    // Warm flare glow halo behind & around flame (expands dramatically during Phase 3 pumping!)
    const flareFlicker = 0.88 + 0.12 * Math.sin(simTime * 16);
    helpers.drawSoftGlow(
      ctx,
      flareTipWorldX + 8,
      flareTipWorldY - 12 * state.flareScale,
      78 * state.flareScale * flareFlicker,
      '#FF8633',
      Math.min(0.68, 0.36 * state.flareScale)
    );
    helpers.drawSoftGlow(
      ctx,
      flareTipWorldX + 6,
      flareTipWorldY - 8 * state.flareScale,
      36 * state.flareScale,
      '#FFE08A',
      0.34
    );

    // Rising thin smoke trail drifting softly from flare stack tip
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    for (let s = 0; s < 7; s++) {
      const rate = config.seamlessLoop ? 2 / duration : 0.24;
      const u = ((simTime * rate + s / 7) % 1 + 1) % 1;
      const sx = flareTipWorldX + 12 + u * 84 + Math.sin(u * 5 + s) * 8;
      const sy = flareTipWorldY - 18 * state.flareScale - u * 115;
      const sr = (10 + u * 26) * (0.85 + state.flareScale * 0.15);
      ctx.globalAlpha = Math.sin(u * Math.PI) * (0.16 + state.oilFlowRate * 0.12);
      ctx.drawImage(helpers.smokeCanvas, sx - sr, sy - sr, sr * 2, sr * 2);
    }
    ctx.restore();

    // Warm ambient work-light pool across main platform deck
    for (const wl of OIL_RIG_ANCHORS.workLightPositions) {
      const wx = rigOriginX + wl.x * rigScale;
      const wy = rigOriginY + wl.y * rigScale;
      helpers.drawSoftGlow(ctx, wx, wy, 40, accent, 0.2);
    }

    // Blit crisp Hi-Bit Offshore Rig sprite
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      this.rigCanvas,
      0,
      0,
      OIL_RIG_SPRITE_W,
      OIL_RIG_SPRITE_H,
      rigOriginX,
      rigOriginY,
      OIL_RIG_SPRITE_W * rigScale,
      OIL_RIG_SPRITE_H * rigScale
    );
    ctx.restore();

    // Blinking red aviation warning beacon glow halo at derrick pinnacle
    if (beaconLit) {
      helpers.drawSoftGlow(ctx, derrickTipWorldX, derrickTipWorldY, 34, '#FF3D3D', 0.45);
      helpers.drawSoftGlow(ctx, derrickTipWorldX, derrickTipWorldY, 12, '#FFAAAA', 0.65);
    }

    // 8. Gently Animated Multi-Layer Ocean Surface Waves + Shimmering Light Reflections
    const wWave = loopOmega(2.0, duration, config.seamlessLoop);
    ctx.save();
    // Back crest line
    ctx.fillStyle = hexAlpha('#1B5B82', 0.55);
    ctx.beginPath();
    ctx.moveTo(0, waterlineY + 18);
    for (let x = 0; x <= width; x += 16) {
      const wy =
        waterlineY -
        2 +
        Math.sin(x * 0.016 + simTime * wWave) * 4.5 +
        Math.cos(x * 0.032 - simTime * wWave * 0.5) * 2;
      ctx.lineTo(x, wy);
    }
    ctx.lineTo(width, waterlineY + 18);
    ctx.closePath();
    ctx.fill();

    // Crisp translucent surface meniscus highlight
    ctx.strokeStyle = 'rgba(165, 224, 248, 0.45)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let x = 0; x <= width; x += 16) {
      const wy =
        waterlineY +
        1 +
        Math.sin(x * 0.019 - simTime * wWave) * 3.8 +
        Math.cos(x * 0.038 + simTime * wWave) * 1.8;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();

    // Shimmering warm yellow worklight & amber flare reflections rippling on the sea surface!
    const reflectSources = [
      { x: pipeX - 30 * rigScale, color: accent, widthScale: 1.0, alpha: 0.42 },
      { x: pipeX - 10 * rigScale, color: '#FFE084', widthScale: 1.1, alpha: 0.48 },
      { x: pipeX + 12 * rigScale, color: '#FFE084', widthScale: 1.0, alpha: 0.44 },
      {
        x: flareTipWorldX - 4,
        color: '#FF8A38',
        widthScale: 1.15 * state.flareScale,
        alpha: Math.min(0.65, 0.38 * state.flareScale),
      },
    ];
    for (const src of reflectSources) {
      for (let row = 0; row < 6; row++) {
        const ry = waterlineY + 5 + row * 7;
        const wobble = Math.sin(simTime * wWave * 1.5 + row * 1.4 + src.x * 0.02) * (6 + row * 2);
        const rw = Math.max(8, (32 - row * 4) * src.widthScale);
        ctx.globalAlpha = src.alpha * (1 - row / 6.5);
        ctx.fillStyle = src.color;
        ctx.fillRect(Math.round(src.x - rw / 2 + wobble), Math.round(ry), Math.round(rw), 3);
      }
    }
    if (beaconLit) {
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = '#FF5555';
      ctx.fillRect(Math.round(pipeX - 14 + Math.sin(simTime * wWave) * 4), waterlineY + 8, 28, 3);
    }
    ctx.restore();

    // 9. Optional User-Selected Weather Overlay (Salju / Hujan / Bara)
    helpers.drawWeatherLayer();

    ctx.restore();
    return { phase: state.phase, progress };
  }
}
