import {
  detectLumberjackAudioEvents,
  evaluateLumberjackState,
  type LumberjackAudioTrigger,
} from './lumberjack';
import {
  evaluateOilRigCamera,
  type OilRigAudioTrigger,
  type OilRigContinuousAudio,
} from './oilRig';
import {
  OilRigSceneLayer,
  renderOilRigStaticBackdrop,
} from './oilRigRenderer';

export type DioramaAudioTrigger = LumberjackAudioTrigger | OilRigAudioTrigger;
import {
  computeKiteRigs,
  computeSceneTransitionState,
  createSeededRng,
  createWeatherParticles,
  evaluateParticlePosition,
  getCanvasDimensions,
  getPixelGridDimensions,
  getSceneBounds,
  loopOmega,
  sampleCampfireCharacters,
  sampleCozyNightActors,
  sampleRainWalkers,
  sampleSkaterPoses,
} from './simulation';
import {
  drawCornerFrostCrystals,
  drawHiBitCabin,
  drawHiBitCampfire,
  drawHiBitCharacter,
  drawHiBitKite,
  drawHiBitPine,
  drawHiBitStreetLamp,
  drawHiBitTent,
  drawLargeTargetPine,
  drawLogPile,
  drawLumberjackCabin,
  drawLumberjackCharacter,
  drawTreeStump,
  type HiBitCharacterOptions,
} from './sprites';
import {
  CHARACTER_OUTFITS,
  KITE_PALETTES,
  type AspectRatio,
  type DioramaConfig,
  type ExportDuration,
  type PixelScale,
  type SceneBounds,
  type SceneTransitionState,
  type SkateTrailPoint,
  type WeatherParticle,
} from './types';

interface StarSpec {
  nx: number;
  ny: number;
  phase: number;
  speed: number;
  radius: number;
  warm: boolean;
}

interface BuildingSpec {
  nx: number;
  nw: number;
  nh: number;
  depth: number;
  windows: Array<{ rx: number; ry: number; lit: boolean; warm: boolean }>;
  hasChimney: boolean;
}

interface SkaterLastPos {
  x: number;
  y: number;
}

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
  const clamped = Math.max(0, Math.min(1, t));
  const r = Math.round(a.r + (b.r - a.r) * clamped);
  const g = Math.round(a.g + (b.g - a.g) * clamped);
  const bl = Math.round(a.b + (b.b - a.b) * clamped);
  return `rgb(${r}, ${g}, ${bl})`;
}

function hexAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

/**
 * High-Performance Hybrid HD-2D Pixel Loop Renderer:
 * - Caches static HD-2D backdrops, buildings, pines, cabins, streetlamps, and tent per theme/palette/scale.
 * - Composites smooth 60 FPS sub-pixel Hi-Bit sprites (27px tall, 3-level shading, sel-out),
 *   batched skate trails, rippling ~25% reflections, glowing embers/fireflies, and frosted-glass text.
 */
export class DioramaRenderer {
  private backdropCanvas: HTMLCanvasElement;
  private backdropCtx: CanvasRenderingContext2D;
  private cachedBackdropKey: string = '';

  private frostOverlayCanvas: HTMLCanvasElement;
  private frostOverlayCtx: CanvasRenderingContext2D;

  private spriteCanvas: HTMLCanvasElement;
  private spriteCtx: CanvasRenderingContext2D;

  private propCanvas: HTMLCanvasElement;
  private propCtx: CanvasRenderingContext2D;

  private frostedTextCanvas: HTMLCanvasElement;
  private frostedTextCtx: CanvasRenderingContext2D;
  private cachedFrostedKey: string = '';

  private glowCanvas: HTMLCanvasElement;
  private glowCtx: CanvasRenderingContext2D;
  private cachedGlowColor: string = '';

  private smokeCanvas: HTMLCanvasElement;
  private smokeCtx: CanvasRenderingContext2D;

  private stars: StarSpec[] = [];
  private buildings: BuildingSpec[] = [];
  private weatherParticles: WeatherParticle[] = [];
  private skateTrails: SkateTrailPoint[] = [];
  private lastSkaterPositions: Map<number, SkaterLastPos> = new Map();

  private simTime: number = 0;
  private transitionTime: number = 0;
  private lastLumberjackProgress: number = -1;

  private treeCanvas: HTMLCanvasElement;
  private treeCtx: CanvasRenderingContext2D;
  private oilRigLayer: OilRigSceneLayer;

  constructor() {
    this.backdropCanvas = this.createOffscreen(1080, 1920);
    this.backdropCtx = this.getCtx(this.backdropCanvas, true);

    this.frostOverlayCanvas = this.createOffscreen(270, 480);
    this.frostOverlayCtx = this.getCtx(this.frostOverlayCanvas, false);

    this.spriteCanvas = this.createOffscreen(56, 56);
    this.spriteCtx = this.getCtx(this.spriteCanvas, false);

    this.propCanvas = this.createOffscreen(96, 96);
    this.propCtx = this.getCtx(this.propCanvas, false);

    this.treeCanvas = this.createOffscreen(96, 96);
    this.treeCtx = this.getCtx(this.treeCanvas, false);
    this.oilRigLayer = new OilRigSceneLayer();

    // Lightweight half-res frosted text buffer (fast blur, silky smooth upscale into cached backdrop)
    this.frostedTextCanvas = this.createOffscreen(540, 960);
    this.frostedTextCtx = this.getCtx(this.frostedTextCanvas, true);

    // Pre-baked 64x64 smooth Gaussian-like radial glow & mist sprites (zero hard circular edges, fast blit)
    this.glowCanvas = this.createOffscreen(64, 64);
    this.glowCtx = this.getCtx(this.glowCanvas, true);

    this.smokeCanvas = this.createOffscreen(64, 64);
    this.smokeCtx = this.getCtx(this.smokeCanvas, true);
    this.bakeSmokeSprite();

    this.initDeterministicProps();
  }

  private bakeSmokeSprite(): void {
    const g = this.smokeCtx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(235, 224, 220, 0.85)');
    g.addColorStop(0.45, 'rgba(225, 214, 212, 0.34)');
    g.addColorStop(0.8, 'rgba(220, 210, 210, 0.08)');
    g.addColorStop(1, 'rgba(220, 210, 210, 0)');
    this.smokeCtx.clearRect(0, 0, 64, 64);
    this.smokeCtx.fillStyle = g;
    this.smokeCtx.fillRect(0, 0, 64, 64);
  }

  private ensureGlowSprite(color: string): void {
    if (this.cachedGlowColor === color) return;
    this.cachedGlowColor = color;
    const g = this.glowCtx.createRadialGradient(32, 32, 1, 32, 32, 32);
    g.addColorStop(0, hexAlpha(color, 1));
    g.addColorStop(0.25, hexAlpha(color, 0.55));
    g.addColorStop(0.58, hexAlpha(color, 0.16));
    g.addColorStop(1, hexAlpha(color, 0));
    this.glowCtx.clearRect(0, 0, 64, 64);
    this.glowCtx.fillStyle = g;
    this.glowCtx.fillRect(0, 0, 64, 64);
  }

  private drawSoftGlow(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    color: string,
    alpha: number
  ): void {
    if (alpha <= 0.005 || radius <= 0.5) return;
    this.ensureGlowSprite(color);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = alpha;
    ctx.drawImage(this.glowCanvas, x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  private createOffscreen(w: number, h: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  private getCtx(
    canvas: HTMLCanvasElement,
    smooth: boolean
  ): CanvasRenderingContext2D {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not acquire 2D canvas context');
    ctx.imageSmoothingEnabled = smooth;
    return ctx;
  }

  private initDeterministicProps(): void {
    const rng = createSeededRng(20261218);

    this.stars = [];
    for (let i = 0; i < 55; i++) {
      this.stars.push({
        nx: 0.03 + rng() * 0.94,
        ny: 0.03 + rng() * 0.34,
        phase: rng() * Math.PI * 2,
        speed: 1.1 + rng() * 2.4,
        radius: rng() > 0.78 ? 2.4 : 1.5,
        warm: rng() > 0.82,
      });
    }

    this.buildings = [];
    for (let depth = 0; depth <= 1; depth++) {
      let cursor = -0.02;
      while (cursor < 1.02) {
        const nw = 0.1 + rng() * 0.11;
        const nh = depth === 0 ? 0.14 + rng() * 0.13 : 0.09 + rng() * 0.11;
        const cols = Math.max(2, Math.floor(nw * 26));
        const rows = Math.max(2, Math.floor(nh * 24));
        const windows: BuildingSpec['windows'] = [];
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const lit = rng() > (depth === 0 ? 0.58 : 0.42);
            windows.push({
              rx: (c + 0.5) / cols,
              ry: (r + 0.5) / rows,
              lit,
              warm: rng() > 0.2,
            });
          }
        }
        this.buildings.push({
          nx: cursor,
          nw,
          nh,
          depth,
          windows,
          hasChimney: depth === 1 && rng() > 0.45,
        });
        cursor += nw - 0.006;
      }
    }

    this.weatherParticles = createWeatherParticles(84, 9042);
  }

  public resetTransitionClock(): void {
    this.transitionTime = 0;
  }

  public resetLoopClock(): void {
    this.simTime = 0;
    this.transitionTime = 0;
    this.lastLumberjackProgress = -1;
    this.clearTrails();
  }

  public clearTrails(): void {
    this.skateTrails = [];
    this.lastSkaterPositions.clear();
    this.lastLumberjackProgress = -1;
    this.oilRigLayer.resetClock();
  }

  private stampProp(
    ctx: CanvasRenderingContext2D,
    hdX: number,
    hdY: number,
    scale: number,
    anchorX: number = 48,
    anchorY: number = 86
  ): void {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      this.propCanvas,
      0,
      0,
      96,
      96,
      hdX - anchorX * scale,
      hdY - anchorY * scale,
      96 * scale,
      96 * scale
    );
    ctx.restore();
  }

  /**
   * Builds and caches the static HD-2D background + horizon props for the active theme.
   * Only rebuilds when theme, aspect ratio, pixelScale, or custom palette changes!
   */
  private ensureStaticBackdrop(
    config: DioramaConfig,
    bounds: SceneBounds
  ): void {
    const key = `${config.theme}:${config.aspectRatio}:${config.pixelScale}:${config.palette.skyTop}:${config.palette.groundBottom}:${config.palette.accentColor}:${config.frostedText}:${config.frostedTextOpacity.toFixed(2)}`;
    if (key === this.cachedBackdropKey) return;
    this.cachedBackdropKey = key;

    const { width, height, horizonY, groundTopY, groundBottomY } = bounds;
    if (
      this.backdropCanvas.width !== width ||
      this.backdropCanvas.height !== height
    ) {
      this.backdropCanvas.width = width;
      this.backdropCanvas.height = height;
    }

    const ctx = this.backdropCtx;
    ctx.imageSmoothingEnabled = true;
    ctx.clearRect(0, 0, width, height);

    const scale = config.pixelScale;
    const propScale = Math.max(3, scale);
    const accent = config.palette.accentColor;

    if (config.theme === 'offshore-oil-rig') {
      renderOilRigStaticBackdrop(ctx, config, width, height, (target, cfg, w, h) =>
        this.compositeFrostedTextOnto(target, cfg, w, h)
      );
      return;
    }

    if (config.theme === 'winter-ice') {
      // Smooth HD-2D Night Sky (no coarse checkerboard dithering!)
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 30);
      skyGrad.addColorStop(0, config.palette.skyTop);
      skyGrad.addColorStop(0.65, mixHex(config.palette.skyTop, '#182436', 0.55));
      skyGrad.addColorStop(1, mixHex(config.palette.skyTop, config.palette.groundBottom, 0.45));
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, horizonY + 30);

      // Moon halo + crisp crescent moon
      this.drawCrescentMoon(ctx, bounds, '#F8F1D5');

      // Smooth distant winter mountains
      this.drawMountainRidge(ctx, width, horizonY, 26, 48, 22, 0.006, 1.1, mixHex(config.palette.skyTop, '#1B2A3E', 0.7));
      this.drawMountainRidge(ctx, width, horizonY, 12, 32, 16, 0.009, 3.0, mixHex(config.palette.skyTop, '#1E3349', 0.85));

      // Smooth HD-2D Frosted Ice Lake Surface
      const iceDark = mixHex(config.palette.groundBottom, '#06131E', 0.58);
      const iceGlow = mixHex(config.palette.groundBottom, accent, 0.22);
      const lakeGrad = ctx.createRadialGradient(
        width * 0.5,
        groundTopY + (groundBottomY - groundTopY) * 0.46,
        width * 0.06,
        width * 0.5,
        groundTopY + (groundBottomY - groundTopY) * 0.5,
        Math.max(width, height) * 0.65
      );
      lakeGrad.addColorStop(0, iceGlow);
      lakeGrad.addColorStop(0.55, config.palette.groundBottom);
      lakeGrad.addColorStop(1, iceDark);
      ctx.fillStyle = lakeGrad;
      ctx.fillRect(0, horizonY, width, height - horizonY);

      // Subtle soft diagonal frosted-glass sheen bands
      for (let i = 0; i < 3; i++) {
        const sy = groundTopY + (groundBottomY - groundTopY) * (0.18 + i * 0.28);
        const sheenGrad = ctx.createLinearGradient(0, sy + 140, width, sy - 140);
        sheenGrad.addColorStop(0, 'rgba(200, 236, 255, 0)');
        sheenGrad.addColorStop(0.5, hexAlpha(accent, 0.09));
        sheenGrad.addColorStop(1, 'rgba(200, 236, 255, 0)');
        ctx.fillStyle = sheenGrad;
        ctx.beginPath();
        ctx.moveTo(0, sy + 120);
        ctx.lineTo(width, sy - 160);
        ctx.lineTo(width, sy - 85);
        ctx.lineTo(0, sy + 195);
        ctx.closePath();
        ctx.fill();
      }

      // Delicate hairline ice fractures
      ctx.strokeStyle = 'rgba(215, 240, 255, 0.12)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(width * 0.16, height * 0.56);
      ctx.lineTo(width * 0.26, height * 0.59);
      ctx.lineTo(width * 0.34, height * 0.575);
      ctx.moveTo(width * 0.70, height * 0.75);
      ctx.lineTo(width * 0.81, height * 0.785);
      ctx.lineTo(width * 0.88, height * 0.82);
      ctx.stroke();

      // Bake smooth frosted-glass custom text behind the frozen ice surface
      this.compositeFrostedTextOnto(ctx, config, width, height);

      // Curved snow-banked far shoreline
      const shoreGrad = ctx.createLinearGradient(0, horizonY - 12, 0, horizonY + 56);
      shoreGrad.addColorStop(0, '#DCECF7');
      shoreGrad.addColorStop(0.65, '#A7CBE0');
      shoreGrad.addColorStop(1, '#58829E');
      ctx.fillStyle = shoreGrad;
      ctx.beginPath();
      ctx.moveTo(0, horizonY - 6);
      ctx.lineTo(width, horizonY - 6);
      ctx.lineTo(width, horizonY + 50);
      for (let x = width; x >= 0; x -= 24) {
        const curve = Math.sin((x / width) * Math.PI) * 32 + Math.sin(x * 0.025) * 4;
        ctx.lineTo(x, horizonY + 46 - curve);
      }
      ctx.closePath();
      ctx.fill();

      // Hi-Bit Pines along far lakeshore
      const pinePositions = [0.06, 0.13, 0.35, 0.43, 0.53, 0.62, 0.88, 0.94];
      for (let i = 0; i < pinePositions.length; i++) {
        const pxX = width * pinePositions[i];
        const curve = Math.sin(pinePositions[i] * Math.PI) * 32;
        const pyY = horizonY + 26 - curve;
        this.propCtx.clearRect(0, 0, 96, 96);
        drawHiBitPine(this.propCtx, 48, 86, 18 + (i % 3) * 5, true);
        this.stampProp(ctx, pxX, pyY, propScale);
      }

      // 2 Cozy Hi-Bit Cabins with warm window halos
      for (const nx of [0.24, 0.76]) {
        const cx = width * nx;
        const curve = Math.sin(nx * Math.PI) * 32;
        const cy = horizonY + 34 - curve;

        const glow = ctx.createRadialGradient(cx - 10, cy - 18, 4, cx - 10, cy - 18, 95);
        glow.addColorStop(0, 'rgba(255, 190, 82, 0.34)');
        glow.addColorStop(1, 'rgba(255, 190, 82, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx - 10, cy - 18, 95, 0, Math.PI * 2);
        ctx.fill();

        this.propCtx.clearRect(0, 0, 96, 96);
        drawHiBitCabin(this.propCtx, 48, 86, '#FFBE4F');
        this.stampProp(ctx, cx, cy, propScale);
      }

      // Bake crisp Hi-Bit corner frost crystals directly into cached backdrop
      const grid = getPixelGridDimensions(4, config.aspectRatio);
      if (
        this.frostOverlayCanvas.width !== grid.width ||
        this.frostOverlayCanvas.height !== grid.height
      ) {
        this.frostOverlayCanvas.width = grid.width;
        this.frostOverlayCanvas.height = grid.height;
      }
      this.frostOverlayCtx.clearRect(0, 0, grid.width, grid.height);
      drawCornerFrostCrystals(
        this.frostOverlayCtx,
        grid.width,
        grid.height,
        0,
        accent
      );
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        this.frostOverlayCanvas,
        0,
        0,
        grid.width,
        grid.height,
        0,
        0,
        width,
        height
      );
      ctx.restore();
      return;
    }

    if (config.theme === 'rainy-street') {
      // Deep rainy night-blue sky
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 40);
      skyGrad.addColorStop(0, config.palette.skyTop);
      skyGrad.addColorStop(0.6, mixHex(config.palette.skyTop, '#1A2D4F', 0.6));
      skyGrad.addColorStop(1, mixHex(config.palette.skyTop, accent, 0.14));
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, horizonY + 40);

      // Layered rainy city silhouettes & lit windows
      for (const b of this.buildings) {
        const bx = b.nx * width;
        const bw = b.nw * width;
        const bh = b.nh * height;
        const by = horizonY + 18 - bh;
        ctx.fillStyle =
          b.depth === 0
            ? mixHex(config.palette.skyTop, '#15233D', 0.85)
            : mixHex(config.palette.skyTop, '#0F182B', 0.9);
        ctx.fillRect(bx, by, bw, bh + 12);

        for (const win of b.windows) {
          if (!win.lit) continue;
          const wx = bx + win.rx * bw - 4;
          const wy = by + win.ry * bh - 5;
          ctx.fillStyle = win.warm
            ? hexAlpha(accent, b.depth === 0 ? 0.35 : 0.72)
            : 'rgba(175, 212, 245, 0.38)';
          ctx.fillRect(Math.round(wx), Math.round(wy), 8, 10);
        }
      }

      // Wet reflective asphalt street surface
      const asphaltGrad = ctx.createLinearGradient(0, horizonY + 14, 0, height);
      asphaltGrad.addColorStop(0, mixHex(config.palette.groundBottom, '#0A0E17', 0.55));
      asphaltGrad.addColorStop(0.35, config.palette.groundBottom);
      asphaltGrad.addColorStop(1, mixHex(config.palette.groundBottom, '#0B101A', 0.45));
      ctx.fillStyle = asphaltGrad;
      ctx.fillRect(0, horizonY + 14, width, height - horizonY);

      // Sidewalk curb & dashed road stripes
      const curbY = groundTopY + (groundBottomY - groundTopY) * 0.14;
      ctx.fillStyle = 'rgba(130, 165, 200, 0.14)';
      ctx.fillRect(0, curbY, width, 5);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.fillRect(0, curbY + 5, width, 4);

      const roadMidY = groundTopY + (groundBottomY - groundTopY) * 0.62;
      ctx.fillStyle = 'rgba(210, 224, 240, 0.14)';
      for (let x = 32; x < width; x += 130) {
        ctx.fillRect(x, roadMidY, 68, 8);
      }

      this.compositeFrostedTextOnto(ctx, config, width, height);

      // Vintage Hi-Bit Streetlamps + warm soft volumetric halos
      const lampScale = Math.max(3, Math.min(5, scale));
      const lampXs = [0.19, 0.81];
      for (let i = 0; i < lampXs.length; i++) {
        const lx = width * lampXs[i];
        const ly = curbY + 4;
        const facing: 1 | -1 = i === 0 ? 1 : -1;

        this.propCtx.clearRect(0, 0, 96, 96);
        const head = drawHiBitStreetLamp(this.propCtx, 48, 88, facing, accent);
        this.stampProp(ctx, lx, ly, lampScale, 48, 88);

        const headHdX = lx + (head.lampHeadX - 48) * lampScale;
        const headHdY = ly + (head.lampHeadY - 88) * lampScale;
        const halo = ctx.createRadialGradient(headHdX, headHdY, 6, headHdX, headHdY, 210);
        halo.addColorStop(0, hexAlpha(accent, 0.44));
        halo.addColorStop(0.45, hexAlpha(accent, 0.13));
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(headHdX, headHdY, 210, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (config.theme === 'sunset-campfire') {
      // Warm purple-to-apricot sunset sky gradient
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 30);
      skyGrad.addColorStop(0, config.palette.skyTop);
      skyGrad.addColorStop(0.45, mixHex(config.palette.skyTop, '#8E3E63', 0.65));
      skyGrad.addColorStop(0.82, mixHex('#D86B4C', accent, 0.45));
      skyGrad.addColorStop(1, mixHex('#F6AE65', accent, 0.35));
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, horizonY + 30);

      // Soft warm horizon setting sun glow
      const sunGlow = ctx.createRadialGradient(
        width * 0.5,
        horizonY + 10,
        10,
        width * 0.5,
        horizonY + 10,
        width * 0.52
      );
      sunGlow.addColorStop(0, 'rgba(255, 212, 134, 0.55)');
      sunGlow.addColorStop(0.45, hexAlpha(accent, 0.22));
      sunGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, width, horizonY + 100);

      // Distant warm-plum sunset ridge
      this.drawMountainRidge(ctx, width, horizonY, 22, 58, 18, 0.0055, 0.5, mixHex(config.palette.skyTop, '#381F3D', 0.7));

      // Twilight meadow clearing
      const groundGrad = ctx.createLinearGradient(0, horizonY, 0, height);
      groundGrad.addColorStop(0, mixHex(config.palette.groundBottom, '#2A1D2D', 0.5));
      groundGrad.addColorStop(0.5, config.palette.groundBottom);
      groundGrad.addColorStop(1, mixHex(config.palette.groundBottom, '#0F0B14', 0.6));
      ctx.fillStyle = groundGrad;
      ctx.fillRect(0, horizonY, width, height - horizonY);

      this.compositeFrostedTextOnto(ctx, config, width, height);

      // Pine forest silhouettes framing clearing
      const pineXs = [0.07, 0.15, 0.24, 0.77, 0.87, 0.94];
      for (let i = 0; i < pineXs.length; i++) {
        const pxX = width * pineXs[i];
        const pyY = horizonY + 34 + (i % 2) * 14;
        this.propCtx.clearRect(0, 0, 96, 96);
        drawHiBitPine(this.propCtx, 48, 88, 22 + (i % 3) * 5, false, '#1B1424', '#2C1F33');
        this.stampProp(ctx, pxX, pyY, propScale, 48, 88);
      }

      // Cozy lit camping tent
      const tentX = width * 0.24;
      const tentY = groundTopY + (groundBottomY - groundTopY) * 0.26;
      this.propCtx.clearRect(0, 0, 96, 96);
      drawHiBitTent(this.propCtx, 48, 86, accent);
      this.stampProp(ctx, tentX, tentY, propScale);
      return;
    }

    // Cozy Night theme backdrop
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 40);
    skyGrad.addColorStop(0, config.palette.skyTop);
    skyGrad.addColorStop(0.65, mixHex(config.palette.skyTop, '#241B2D', 0.65));
    skyGrad.addColorStop(1, mixHex(config.palette.skyTop, accent, 0.16));
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, horizonY + 40);

    this.drawCrescentMoon(ctx, bounds, '#FAEBC8');

    // Warm Townhouse Silhouettes & Softly Glowing Apartment Windows
    for (const b of this.buildings) {
      const bx = b.nx * width;
      const bw = b.nw * width;
      const bh = b.nh * height;
      const by = horizonY + 26 - bh;
      ctx.fillStyle =
        b.depth === 0
          ? mixHex(config.palette.skyTop, '#1E1727', 0.85)
          : mixHex(config.palette.skyTop, '#15101D', 0.92);
      ctx.fillRect(bx, by, bw, bh + 16);

      if (b.hasChimney) {
        const chX = bx + bw * 0.72;
        const chY = by - 14;
        ctx.fillStyle = '#140F1B';
        ctx.fillRect(chX - 7, chY, 14, 18);
      }

      for (const win of b.windows) {
        if (!win.lit) continue;
        const wx = bx + win.rx * bw - 5;
        const wy = by + win.ry * bh - 6;
        if (b.depth === 1) {
          const wg = ctx.createRadialGradient(wx + 5, wy + 6, 2, wx + 5, wy + 6, 36);
          wg.addColorStop(0, hexAlpha(accent, 0.25));
          wg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = wg;
          ctx.beginPath();
          ctx.arc(wx + 5, wy + 6, 36, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = hexAlpha(win.warm ? accent : '#FFE9B8', b.depth === 0 ? 0.42 : 0.88);
        ctx.fillRect(Math.round(wx), Math.round(wy), 10, 12);
      }
    }

    // Warm Courtyard / Rooftop Terrace Foreground
    const terraceGrad = ctx.createLinearGradient(0, horizonY + 22, 0, height);
    terraceGrad.addColorStop(0, mixHex(config.palette.groundBottom, '#120D18', 0.4));
    terraceGrad.addColorStop(0.5, config.palette.groundBottom);
    terraceGrad.addColorStop(1, mixHex(config.palette.groundBottom, '#0C0912', 0.55));
    ctx.fillStyle = terraceGrad;
    ctx.fillRect(0, horizonY + 22, width, height - horizonY);

    ctx.fillStyle = 'rgba(255, 224, 175, 0.1)';
    ctx.fillRect(0, horizonY + 34, width, 4);
    ctx.strokeStyle = 'rgba(255, 232, 200, 0.05)';
    ctx.lineWidth = 2;
    for (let y = groundTopY + 20; y < groundBottomY; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    this.compositeFrostedTextOnto(ctx, config, width, height);

    // Hanging fairy light wire
    ctx.strokeStyle = 'rgba(25, 20, 32, 0.78)';
    ctx.lineWidth = 2;
    const wireY = horizonY - 26;
    ctx.beginPath();
    ctx.moveTo(0, wireY);
    ctx.quadraticCurveTo(width * 0.5, wireY + 76, width, wireY + 6);
    ctx.stroke();

    if (config.theme !== 'lumberjack-forest') {
      return;
    }

    // =========================================================================
    // THEME #5: LUMBERJACK FOREST (Warm Golden Morning/Afternoon Pine Clearing)
    // =========================================================================
    ctx.clearRect(0, 0, width, height);

    // 1. Soft Golden-Amber Morning/Afternoon Forest Sky
    const forestSky = ctx.createLinearGradient(0, 0, 0, horizonY + 35);
    forestSky.addColorStop(0, config.palette.skyTop);
    forestSky.addColorStop(0.42, mixHex(config.palette.skyTop, '#8E5A5E', 0.48));
    forestSky.addColorStop(0.78, mixHex('#D88B5A', accent, 0.52));
    forestSky.addColorStop(1, mixHex('#F6CF8C', accent, 0.58));
    ctx.fillStyle = forestSky;
    ctx.fillRect(0, 0, width, horizonY + 35);

    // Soft warm low sun glow on left-upper canopy horizon
    const sunX = width * 0.24;
    const sunY = horizonY * 0.54;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 16, sunX, sunY, width * 0.62);
    sunGlow.addColorStop(0, hexAlpha('#FFF1C6', 0.52));
    sunGlow.addColorStop(0.35, hexAlpha(accent, 0.28));
    sunGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, width, horizonY + 120);

    // Distant hazy woodland mountain silhouettes
    this.drawMountainRidge(
      ctx,
      width,
      horizonY + 10,
      86,
      58,
      24,
      0.0044,
      0.7,
      mixHex(config.palette.skyTop, '#534556', 0.5)
    );
    this.drawMountainRidge(
      ctx,
      width,
      horizonY + 16,
      34,
      40,
      18,
      0.0068,
      2.3,
      mixHex(config.palette.groundBottom, '#26342A', 0.58)
    );

    // Subtle misty forest backdrop band behind treeline
    const mistGrad = ctx.createLinearGradient(0, horizonY - 40, 0, horizonY + 60);
    mistGrad.addColorStop(0, 'rgba(255, 226, 172, 0)');
    mistGrad.addColorStop(0.55, hexAlpha(accent, 0.22));
    mistGrad.addColorStop(1, 'rgba(255, 226, 172, 0)');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, horizonY - 40, width, 100);

    // 2. Warm Mossy Forest Clearing Floor
    const groundGrad = ctx.createLinearGradient(0, horizonY + 10, 0, height);
    groundGrad.addColorStop(0, mixHex(config.palette.groundBottom, '#3B4A2F', 0.45));
    groundGrad.addColorStop(0.45, config.palette.groundBottom);
    groundGrad.addColorStop(1, mixHex(config.palette.groundBottom, '#171E14', 0.58));
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, horizonY + 10, width, height - horizonY);

    // Warm sunlit clearing center patch & winding dirt footpath between cabin and target tree
    const pathY = groundTopY + (groundBottomY - groundTopY) * 0.56;
    const clearingGlow = ctx.createRadialGradient(
      width * 0.54,
      pathY,
      20,
      width * 0.54,
      pathY,
      width * 0.46
    );
    clearingGlow.addColorStop(0, hexAlpha('#C49C5C', 0.22));
    clearingGlow.addColorStop(0.55, hexAlpha('#6E7C44', 0.12));
    clearingGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = clearingGlow;
    ctx.fillRect(0, horizonY + 10, width, height - horizonY);

    // Soft packed dirt trail from cabin porch (left) to target pine (right)
    ctx.save();
    ctx.fillStyle = hexAlpha('#6E5238', 0.46);
    ctx.beginPath();
    ctx.ellipse(width * 0.5, pathY + 10, width * 0.31, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hexAlpha('#8A6A49', 0.34);
    ctx.beginPath();
    ctx.ellipse(width * 0.5, pathY + 8, width * 0.25, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Subtle crisp Hi-Bit grass tufts & wildflowers dotted around clearing
    const grassRng = createSeededRng(7712);
    ctx.save();
    for (let i = 0; i < 42; i++) {
      const gx = width * (0.06 + grassRng() * 0.88);
      const gy = groundTopY + grassRng() * (groundBottomY - groundTopY);
      if (Math.abs(gy - pathY) < 42 && gx > width * 0.2 && gx < width * 0.8) continue;
      ctx.fillStyle = grassRng() > 0.45 ? '#4C6438' : '#384D2C';
      ctx.fillRect(Math.round(gx), Math.round(gy), scale, scale * 2);
      ctx.fillRect(Math.round(gx + scale), Math.round(gy + scale * 0.5), scale, scale * 1.5);
      if (grassRng() > 0.78) {
        ctx.fillStyle = accent;
        ctx.fillRect(Math.round(gx), Math.round(gy - scale), scale, scale);
      }
    }
    ctx.restore();

    // 3. Background Hi-Bit Pine Forest Treeline framing the clearing
    const bgPines: Array<{ nx: number; dy: number; h: number }> = [
      { nx: 0.06, dy: 20, h: 28 },
      { nx: 0.14, dy: 12, h: 24 },
      { nx: 0.34, dy: 10, h: 22 },
      { nx: 0.44, dy: 14, h: 25 },
      { nx: 0.54, dy: 12, h: 26 },
      { nx: 0.64, dy: 10, h: 22 },
      { nx: 0.86, dy: 18, h: 29 },
      { nx: 0.94, dy: 24, h: 31 },
    ];
    for (const p of bgPines) {
      this.propCtx.clearRect(0, 0, 96, 96);
      drawHiBitPine(this.propCtx, 48, 86, p.h, false, '#1A2D24', '#2C4936');
      this.stampProp(ctx, width * p.nx, horizonY + p.dy, propScale);
    }

    // 4. Cozy Lumberjack Wooden Cabin on the left side of the clearing!
    const cabinX = width * 0.19;
    const cabinY = pathY - 14;
    // Soft warm hearth glow spilling onto porch & grass
    const cabinGlow = ctx.createRadialGradient(
      cabinX - 18,
      cabinY - 26,
      10,
      cabinX,
      cabinY,
      195
    );
    cabinGlow.addColorStop(0, hexAlpha(accent, 0.34));
    cabinGlow.addColorStop(0.55, hexAlpha(accent, 0.1));
    cabinGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cabinGlow;
    ctx.beginPath();
    ctx.arc(cabinX, cabinY - 12, 195, 0, Math.PI * 2);
    ctx.fill();

    // Cabin ground shadow
    ctx.fillStyle = 'rgba(10, 14, 10, 0.38)';
    ctx.beginPath();
    ctx.ellipse(cabinX + 10, cabinY + 6, 92, 22, 0.08, 0, Math.PI * 2);
    ctx.fill();

    this.propCtx.clearRect(0, 0, 96, 96);
    drawLumberjackCabin(this.propCtx, 48, 86, accent);
    this.stampProp(ctx, cabinX, cabinY, Math.max(4.1, scale * 1.05));

    // 5. Soft Diagonal Volumetric God Rays filtering through the forest canopy!
    ctx.save();
    const rayAngles = [
      { xTop: width * 0.05, wTop: 90, xBot: width * 0.36, wBot: 170, alpha: 0.1 },
      { xTop: width * 0.24, wTop: 110, xBot: width * 0.64, wBot: 220, alpha: 0.11 },
      { xTop: width * 0.48, wTop: 75, xBot: width * 0.88, wBot: 160, alpha: 0.08 },
    ];
    for (const ray of rayAngles) {
      const rGrad = ctx.createLinearGradient(ray.xTop, 0, ray.xBot, height * 0.88);
      rGrad.addColorStop(0, hexAlpha('#FFF0C4', ray.alpha));
      rGrad.addColorStop(0.65, hexAlpha(accent, ray.alpha * 0.55));
      rGrad.addColorStop(1, 'rgba(255, 240, 196, 0)');
      ctx.fillStyle = rGrad;
      ctx.beginPath();
      ctx.moveTo(ray.xTop, 0);
      ctx.lineTo(ray.xTop + ray.wTop, 0);
      ctx.lineTo(ray.xBot + ray.wBot, height * 0.9);
      ctx.lineTo(ray.xBot, height * 0.9);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    this.compositeFrostedTextOnto(ctx, config, width, height);
  }

  private drawMountainRidge(
    ctx: CanvasRenderingContext2D,
    width: number,
    horizonY: number,
    baseOffset: number,
    amp1: number,
    amp2: number,
    freq: number,
    phase: number,
    color: string
  ): void {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 25);
    for (let x = 0; x <= width; x += 14) {
      const y =
        horizonY -
        baseOffset -
        Math.abs(Math.sin(x * freq + phase) * amp1 + Math.cos(x * freq * 2.1) * amp2);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(width, horizonY + 25);
    ctx.closePath();
    ctx.fill();
  }

  private drawCrescentMoon(
    ctx: CanvasRenderingContext2D,
    bounds: SceneBounds,
    moonTint: string
  ): void {
    const mx = bounds.width * 0.19;
    const my = bounds.height * (bounds.height === bounds.width ? 0.15 : 0.115);

    ctx.save();
    const halo = ctx.createRadialGradient(mx, my, 8, mx, my, 120);
    halo.addColorStop(0, hexAlpha(moonTint, 0.22));
    halo.addColorStop(0.5, hexAlpha(moonTint, 0.07));
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(mx, my, 120, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = moonTint;
    ctx.beginPath();
    ctx.arc(mx, my, 22, 0.35 * Math.PI, 1.65 * Math.PI, false);
    ctx.bezierCurveTo(mx - 4, my - 12, mx - 4, my + 12, mx + 10, my + 19);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawTwinklingStars(
    ctx: CanvasRenderingContext2D,
    bounds: SceneBounds,
    time: number,
    duration: ExportDuration,
    seamless: boolean,
    starAlpha: number = 1
  ): void {
    const wStar = loopOmega(1.6, duration, seamless);
    ctx.save();
    for (const s of this.stars) {
      const sx = s.nx * bounds.width;
      const sy = s.ny * bounds.height;
      if (sy > bounds.horizonY - 24) continue;
      const tw = 0.45 + 0.55 * Math.sin(time * wStar + s.phase);
      ctx.globalAlpha = starAlpha * (0.28 + tw * 0.65);
      ctx.fillStyle = s.warm ? '#FFE8B0' : '#E5F2FF';
      ctx.fillRect(sx - s.radius, sy - s.radius, s.radius * 2, s.radius * 2);
      if (s.radius > 2 && tw > 0.75) {
        ctx.globalAlpha = starAlpha * 0.35;
        ctx.fillRect(sx - 6, sy - 0.7, 12, 1.4);
        ctx.fillRect(sx - 0.7, sy - 6, 1.4, 12);
      }
    }
    ctx.restore();
  }

  /**
   * Renders smooth HD-2D Frosted-Glass custom text onto a lightweight half-res buffer
   * and composites it once into the cached backdrop canvas (zero per-frame blur overhead!).
   */
  private compositeFrostedTextOnto(
    targetCtx: CanvasRenderingContext2D,
    config: DioramaConfig,
    width: number,
    height: number
  ): void {
    const trimmed = config.frostedText.trim();
    if (!trimmed) return;

    const halfW = Math.round(width / 2);
    const halfH = Math.round(height / 2);
    const key = `${halfW}x${halfH}:${config.aspectRatio}:${config.palette.accentColor}:${trimmed}`;

    if (key !== this.cachedFrostedKey) {
      this.cachedFrostedKey = key;
      if (
        this.frostedTextCanvas.width !== halfW ||
        this.frostedTextCanvas.height !== halfH
      ) {
        this.frostedTextCanvas.width = halfW;
        this.frostedTextCanvas.height = halfH;
      }

      const ctx = this.frostedTextCtx;
      ctx.clearRect(0, 0, halfW, halfH);

      const lines = trimmed
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0)
        .slice(0, 4);

      if (lines.length > 0) {
        const bounds = getSceneBounds(halfW, halfH, config.aspectRatio);
        const longest = Math.max(...lines.map((l) => l.length));
        const maxFont = Math.round(halfW * 0.115);
        const fitFont = Math.floor((halfW * 0.8) / Math.max(4, longest * 0.62));
        const fontSize = Math.max(18, Math.min(maxFont, fitFont));
        const lineHeight = Math.round(fontSize * 1.24);

        const centerY = Math.round(
          bounds.groundTopY + (bounds.groundBottomY - bounds.groundTopY) * 0.42
        );
        const startY = centerY - ((lines.length - 1) * lineHeight) / 2;

        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${fontSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;

        ctx.filter = 'blur(4.5px)';
        ctx.fillStyle = 'rgba(4, 12, 22, 0.8)';
        for (let i = 0; i < lines.length; i++) {
          ctx.fillText(lines[i], halfW * 0.5 + 2, startY + i * lineHeight + 3);
        }

        ctx.filter = 'blur(2.8px)';
        ctx.fillStyle = mixHex('#DCF2FF', config.palette.accentColor, 0.35);
        for (let i = 0; i < lines.length; i++) {
          ctx.fillText(lines[i], halfW * 0.5, startY + i * lineHeight);
        }

        ctx.filter = 'blur(1px)';
        ctx.fillStyle = 'rgba(235, 248, 255, 0.55)';
        for (let i = 0; i < lines.length; i++) {
          ctx.fillText(lines[i], halfW * 0.5, startY + i * lineHeight);
        }
        ctx.restore();
      }
    }

    targetCtx.save();
    targetCtx.globalAlpha = config.frostedTextOpacity;
    targetCtx.imageSmoothingEnabled = true;
    targetCtx.drawImage(this.frostedTextCanvas, 0, 0, halfW, halfH, 0, 0, width, height);
    targetCtx.restore();
  }

  /**
   * Draws a Hi-Bit character with soft HD contact shadow, smoothly rippling ~25% reflection,
   * and razor-sharp nearest-neighbor pixel art positioned at fluid 60 FPS sub-pixel coordinates!
   */
  private drawActorWithShadowAndReflection(
    ctx: CanvasRenderingContext2D,
    hdX: number,
    hdY: number,
    scale: PixelScale,
    opts: HiBitCharacterOptions,
    alpha: number,
    options: {
      leanAngle?: number;
      showReflection?: boolean;
      reflectionOpacity?: number;
      warmRimColor?: string;
    } = {}
  ): void {
    if (alpha <= 0.01) return;

    const sw = 56;
    const sh = 56;
    const ox = 28;
    const oy = 46;

    this.spriteCtx.clearRect(0, 0, sw, sh);
    this.spriteCtx.imageSmoothingEnabled = false;
    drawHiBitCharacter(this.spriteCtx, ox, oy, opts);

    // 1. Soft angled directional ground shadow
    ctx.save();
    ctx.globalAlpha = alpha * 0.32;
    ctx.fillStyle = '#050D17';
    ctx.beginPath();
    ctx.ellipse(
      hdX + 3.2 * scale,
      hdY + 1.2 * scale,
      10.5 * scale,
      3.0 * scale,
      0.16,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.restore();

    // 2. Smoothly Rippling Inverted Reflection (~25% opacity, 8 crisp ripple strips)
    if (options.showReflection) {
      const baseOpacity = options.reflectionOpacity ?? 0.25;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      const stripCount = 8;
      const srcTop = 10;
      const srcSpan = oy - srcTop;
      const destTotalH = srcSpan * scale * 0.82;
      const destStripH = destTotalH / stripCount;
      const srcStripH = srcSpan / stripCount;

      for (let i = 0; i < stripCount; i++) {
        const frac = i / stripCount;
        const srcY = oy - (i + 1) * srcStripH;
        const destY = hdY + 2 + i * destStripH;
        const ripple =
          Math.sin(opts.time * 2.8 + i * 0.9 + hdX * 0.014) *
          (1.2 + frac * 4.2);

        ctx.globalAlpha = alpha * baseOpacity * Math.pow(1 - frac, 1.15);
        ctx.drawImage(
          this.spriteCanvas,
          0,
          srcY,
          sw,
          srcStripH,
          hdX - ox * scale + ripple,
          destY,
          sw * scale,
          destStripH + 1
        );
      }
      ctx.restore();
    }

    // 3. Optional subtle warm ambient rim aura (silky radial falloff, zero hard circle edge)
    if (options.warmRimColor) {
      this.drawSoftGlow(
        ctx,
        hdX,
        hdY - 12 * scale,
        22 * scale,
        options.warmRimColor,
        alpha * 0.22
      );
    }

    // 4. Crisp Hi-Bit Pixel Character Sprite (with smooth turning lean when skating)
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = false;
    ctx.translate(hdX, hdY);
    if (options.leanAngle && Math.abs(options.leanAngle) > 0.002) {
      ctx.rotate(options.leanAngle);
    }
    ctx.drawImage(
      this.spriteCanvas,
      0,
      0,
      sw,
      sh,
      -ox * scale,
      -oy * scale,
      sw * scale,
      sh * scale
    );
    ctx.restore();
  }

  private drawWeatherLayer(
    ctx: CanvasRenderingContext2D,
    bounds: SceneBounds,
    config: DioramaConfig,
    time: number
  ): void {
    if (config.weather === 'none') return;

    const accent = config.palette.accentColor;
    const scale = config.pixelScale;

    if (config.weather === 'snow') {
      ctx.save();
      const tintSoft = mixHex('#D4ECFA', accent, 0.35);
      for (const p of this.weatherParticles) {
        const pos = evaluateParticlePosition(
          p,
          time,
          'snow',
          config.exportDuration,
          config.seamlessLoop
        );
        const x = pos.x * bounds.width;
        const y = pos.y * bounds.height;
        const sz = Math.max(2, Math.round((0.8 + p.depth * 1.1) * scale));
        ctx.globalAlpha = 0.25 + p.depth * 0.65;
        ctx.fillStyle = p.depth > 0.65 ? '#F4FAFF' : tintSoft;
        ctx.fillRect(Math.round(x), Math.round(y), sz, sz);
      }
      ctx.restore();
      return;
    }

    if (config.weather === 'rain') {
      ctx.save();
      ctx.lineCap = 'round';
      const rainTint = mixHex('#B9D7F0', accent, 0.22);
      ctx.strokeStyle = hexAlpha(rainTint, 0.34);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (const p of this.weatherParticles) {
        const pos = evaluateParticlePosition(
          p,
          time,
          'rain',
          config.exportDuration,
          config.seamlessLoop
        );
        const x = pos.x * bounds.width;
        const y = pos.y * bounds.height;
        const len = 20 + p.depth * 24;
        ctx.moveTo(x, y);
        ctx.lineTo(x - len * 0.22, y + len);
      }
      ctx.stroke();

      // Ground splash rings
      ctx.strokeStyle = hexAlpha(mixHex('#C6E2FA', accent, 0.3), 0.36);
      ctx.lineWidth = 1.4;
      for (const p of this.weatherParticles) {
        const pos = evaluateParticlePosition(
          p,
          time,
          'rain',
          config.exportDuration,
          config.seamlessLoop
        );
        if (pos.y > 0.91) {
          const splashT = (pos.y - 0.91) / 0.09;
          const x = pos.x * bounds.width;
          const sy =
            bounds.groundTopY +
            (((p.id * 97) % 100) / 100) * (bounds.groundBottomY - bounds.groundTopY);
          const rx = (5 + splashT * 18) * (0.7 + p.depth * 0.45);
          ctx.beginPath();
          ctx.ellipse(x, sy, rx, rx * 0.34, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
      return;
    }

    // Embers / Glowing Fireflies (silky radial glow sprite + crisp Hi-Bit pixel core)
    const isCampfire = config.theme === 'sunset-campfire';
    const wPulse = loopOmega(2.6, config.exportDuration, config.seamlessLoop);
    this.ensureGlowSprite(accent);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    const count = Math.min(44, this.weatherParticles.length);
    for (let i = 0; i < count; i++) {
      const p = this.weatherParticles[i];
      const pos = evaluateParticlePosition(
        p,
        time,
        'embers',
        config.exportDuration,
        config.seamlessLoop
      );
      const x = isCampfire
        ? bounds.width * (0.24 + pos.x * 0.52)
        : pos.x * bounds.width;
      const y = isCampfire
        ? bounds.height * (0.14 + pos.y * 0.70)
        : bounds.height * (0.16 + pos.y * 0.76);

      const pulse = 0.45 + 0.55 * Math.sin(time * wPulse + p.phase);
      const glowR = (isCampfire ? 16 : 22) + p.depth * 14;

      ctx.globalAlpha = (isCampfire ? 0.42 : 0.36) * pulse;
      ctx.drawImage(this.glowCanvas, x - glowR, y - glowR, glowR * 2, glowR * 2);

      const coreSz = Math.max(2, Math.round(scale * (p.depth > 0.65 ? 1.0 : 0.75)));
      ctx.globalAlpha = 0.68 + 0.32 * pulse;
      ctx.fillStyle = isCampfire ? '#FFF2BE' : '#FFF9DC';
      ctx.fillRect(Math.round(x - coreSz / 2), Math.round(y - coreSz / 2), coreSz, coreSz);
    }
    ctx.restore();
  }

  private renderWinterIceDynamic(
    ctx: CanvasRenderingContext2D,
    bounds: SceneBounds,
    config: DioramaConfig,
    effectiveDt: number,
    transition: SceneTransitionState
  ): void {
    const { width, height, horizonY } = bounds;
    const scale = config.pixelScale;

    this.drawTwinklingStars(ctx, bounds, this.simTime, config.exportDuration, config.seamlessLoop, 1);

    // Rippling warm cabin window reflections on far frozen lake edge
    ctx.save();
    for (let i = 0; i < 2; i++) {
      const nx = i === 0 ? 0.24 : 0.76;
      const cx = width * nx;
      const curve = Math.sin(nx * Math.PI) * 32;
      const cy = horizonY + 34 - curve;
      for (let r = 0; r < 6; r++) {
        const ripple = Math.sin(this.simTime * 2.4 + r * 0.9 + i) * 4;
        ctx.fillStyle = `rgba(255, 188, 78, ${(0.28 - r * 0.04).toFixed(3)})`;
        ctx.fillRect(cx - 24 + ripple, cy + 16 + r * 8, 24 - r * 1.5, 3);
      }
    }
    ctx.restore();

    // Frosted text & corner crystals are already baked into cached backdrop for instant 60 FPS!

    // Active characters & batched thin white ice blade trails
    const skaters =
      transition.skatingWeight > 0.01
        ? sampleSkaterPoses(
            config.skatingCharacterCount,
            this.simTime,
            bounds,
            config.exportDuration,
            config.seamlessLoop
          )
        : [];
    const kiteRigs =
      transition.kiteWeight > 0.01
        ? computeKiteRigs(
            config.kiteCharacterCount,
            this.simTime,
            bounds,
            config.exportDuration,
            config.seamlessLoop
          )
        : [];

    for (let i = this.skateTrails.length - 1; i >= 0; i--) {
      this.skateTrails[i].age += effectiveDt;
      if (this.skateTrails[i].age >= this.skateTrails[i].maxAge) {
        this.skateTrails.splice(i, 1);
      }
    }

    if (transition.skatingWeight > 0.15 && effectiveDt > 0) {
      for (const skater of skaters) {
        const prev = this.lastSkaterPositions.get(skater.id);
        if (prev) {
          const dist = Math.hypot(skater.x - prev.x, skater.y - prev.y);
          if (dist >= 4 && dist < 120) {
            this.skateTrails.push({
              x1: prev.x - scale,
              y1: prev.y,
              x2: skater.x - scale,
              y2: skater.y,
              age: 0,
              maxAge: 7.0,
            });
            this.skateTrails.push({
              x1: prev.x + scale,
              y1: prev.y + scale * 0.6,
              x2: skater.x + scale,
              y2: skater.y + scale * 0.6,
              age: 0,
              maxAge: 5.5,
            });
          }
        }
        this.lastSkaterPositions.set(skater.id, { x: skater.x, y: skater.y });
      }
      if (this.skateTrails.length > 720) {
        this.skateTrails.splice(0, this.skateTrails.length - 720);
      }
    } else if (transition.skatingWeight <= 0.01) {
      this.lastSkaterPositions.clear();
    }

    // Batched 4-bucket ice scratch rendering (4 stroke calls total!)
    if (this.skateTrails.length > 0) {
      const buckets: Array<{ alpha: number; color: string; segs: SkateTrailPoint[] }> = [
        { alpha: 0.72, color: '#ECF9FF', segs: [] },
        { alpha: 0.48, color: '#CBE9FB', segs: [] },
        { alpha: 0.26, color: '#9FD3F0', segs: [] },
        { alpha: 0.11, color: '#82BDDE', segs: [] },
      ];
      for (const seg of this.skateTrails) {
        const life = 1 - seg.age / seg.maxAge;
        const bIdx = life > 0.7 ? 0 : life > 0.45 ? 1 : life > 0.22 ? 2 : 3;
        buckets[bIdx].segs.push(seg);
      }

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(1.5, scale * 0.55);
      const weightMult = Math.max(0.25, transition.skatingWeight);
      for (const b of buckets) {
        if (b.segs.length === 0) continue;
        ctx.globalAlpha = b.alpha * weightMult;
        ctx.strokeStyle = b.color;
        ctx.beginPath();
        for (const s of b.segs) {
          ctx.moveTo(s.x1, s.y1);
          ctx.lineTo(s.x2, s.y2);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // Y-Sorted Characters
    type WinterEntity =
      | { kind: 'kite'; y: number; rig: (typeof kiteRigs)[number]; alpha: number }
      | { kind: 'skater'; y: number; pose: (typeof skaters)[number]; alpha: number };

    const entities: WinterEntity[] = [];
    for (const rig of kiteRigs) {
      entities.push({ kind: 'kite', y: rig.charY, rig, alpha: transition.kiteWeight });
    }
    for (const pose of skaters) {
      entities.push({ kind: 'skater', y: pose.y, pose, alpha: transition.skatingWeight });
    }
    entities.sort((a, b) => a.y - b.y);

    for (const ent of entities) {
      if (ent.kind === 'kite') {
        this.drawActorWithShadowAndReflection(
          ctx,
          ent.rig.charX,
          ent.rig.charY,
          scale,
          {
            pose: 'kite',
            facing: ent.rig.facing,
            palette: CHARACTER_OUTFITS[ent.rig.outfitIndex],
            time: this.simTime,
            tugAmount: ent.rig.tugAmount,
            wearBeanie: true,
            scarfVisible: true,
          },
          ent.alpha,
          { showReflection: true, reflectionOpacity: 0.25 }
        );
      } else {
        this.drawActorWithShadowAndReflection(
          ctx,
          ent.pose.x,
          ent.pose.y,
          scale,
          {
            pose: 'skating',
            facing: ent.pose.facing,
            palette: CHARACTER_OUTFITS[ent.pose.outfitIndex],
            time: this.simTime,
            stridePhase: ent.pose.stridePhase,
            vx: ent.pose.vx,
            vy: ent.pose.vy,
            wearBeanie: true,
            scarfVisible: true,
          },
          ent.alpha,
          {
            leanAngle: ent.pose.lean * 0.14,
            showReflection: true,
            reflectionOpacity: 0.26,
          }
        );
      }
    }

    // Dynamic Kite Strings + Colorful Hi-Bit Kites
    if (kiteRigs.length > 0) {
      ctx.save();
      for (const rig of kiteRigs) {
        const kPalette = KITE_PALETTES[rig.kiteStyleIndex];
        ctx.globalAlpha = transition.kiteWeight * 0.78;
        ctx.strokeStyle = '#DCEEFB';
        ctx.lineWidth = Math.max(1.8, scale * 0.5);
        ctx.beginPath();
        for (let i = 0; i < rig.stringPoints.length; i++) {
          const pt = rig.stringPoints[i];
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();

        ctx.globalAlpha = transition.kiteWeight;
        ctx.strokeStyle = kPalette.tail;
        ctx.lineWidth = Math.max(2, scale * 0.75);
        ctx.beginPath();
        ctx.moveTo(rig.kiteX, rig.kiteY + 7 * scale);
        for (const tp of rig.tailPoints) {
          ctx.lineTo(tp.x, tp.y);
        }
        ctx.stroke();

        for (let b = 1; b < rig.tailPoints.length; b += 2) {
          const bp = rig.tailPoints[b];
          ctx.fillStyle = kPalette.bow;
          ctx.fillRect(
            Math.round(bp.x - scale * 1.5),
            Math.round(bp.y - scale * 0.5),
            scale * 3,
            scale
          );
        }

        this.propCtx.clearRect(0, 0, 96, 96);
        drawHiBitKite(this.propCtx, 48, 48, kPalette);
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.translate(rig.kiteX, rig.kiteY);
        ctx.rotate(rig.kiteTilt);
        ctx.drawImage(
          this.propCanvas,
          0,
          0,
          96,
          96,
          -48 * scale,
          -48 * scale,
          96 * scale,
          96 * scale
        );
        ctx.restore();
      }
      ctx.restore();
    }

    this.drawWeatherLayer(ctx, bounds, config, this.simTime);
  }

  private renderRainyStreetDynamic(
    ctx: CanvasRenderingContext2D,
    bounds: SceneBounds,
    config: DioramaConfig
  ): void {
    const { width, height, groundTopY, groundBottomY } = bounds;
    const scale = config.pixelScale;
    const accent = config.palette.accentColor;

    // Shimmering vertical streetlamp reflections on wet asphalt
    const curbY = groundTopY + (groundBottomY - groundTopY) * 0.14;
    const lampScale = Math.max(3, Math.min(5, scale));
    const wRipple = loopOmega(2.4, config.exportDuration, config.seamlessLoop);
    ctx.save();
    for (let i = 0; i < 2; i++) {
      const lx = width * (i === 0 ? 0.19 : 0.81);
      const facing = i === 0 ? 1 : -1;
      const reflX = lx + facing * 6 * lampScale;
      for (let r = 0; r < 16; r++) {
        const frac = r / 16;
        const ry = curbY + 18 + r * ((height - curbY - 30) / 16);
        const rw = (38 + frac * 68) * (0.88 + 0.12 * Math.sin(this.simTime * wRipple + r));
        const shift = Math.sin(this.simTime * wRipple + r * 0.8 + i * 2) * (4 + frac * 8);
        ctx.fillStyle = hexAlpha(accent, (1 - frac) * 0.23);
        ctx.beginPath();
        ctx.ellipse(reflX + shift, ry, rw * 0.5, 5 + frac * 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Umbrella walkers with wet-pavement reflections
    const walkers = sampleRainWalkers(
      config.themeCharacterCount,
      this.simTime,
      bounds,
      config.exportDuration,
      config.seamlessLoop
    );
    walkers.sort((a, b) => a.y - b.y);
    for (const w of walkers) {
      this.drawActorWithShadowAndReflection(
        ctx,
        w.x,
        w.y,
        scale,
        {
          pose: 'umbrella',
          facing: w.facing,
          palette: CHARACTER_OUTFITS[w.outfitIndex],
          time: this.simTime,
          stridePhase: w.walkPhase,
          vx: w.vx,
          vy: 0,
          wearBeanie: false,
          scarfVisible: true,
          umbrella: {
            color: w.umbrellaColor,
            shade: w.umbrellaShade,
            highlight: w.umbrellaHighlight,
          },
        },
        1,
        {
          showReflection: true,
          reflectionOpacity: 0.24,
          warmRimColor: accent,
        }
      );
    }

    this.drawWeatherLayer(ctx, bounds, config, this.simTime);
  }

  private renderSunsetCampfireDynamic(
    ctx: CanvasRenderingContext2D,
    bounds: SceneBounds,
    config: DioramaConfig
  ): void {
    const { width, height, groundTopY, groundBottomY } = bounds;
    const scale = config.pixelScale;
    const accent = config.palette.accentColor;

    this.drawTwinklingStars(ctx, bounds, this.simTime, config.exportDuration, config.seamlessLoop, 0.45);

    // Flickering warm campfire ground light pool
    const fireX = width * 0.5;
    const fireY = groundTopY + (groundBottomY - groundTopY) * 0.56;
    const wFlicker = loopOmega(7.5, config.exportDuration, config.seamlessLoop);
    const flicker = 0.88 + 0.12 * Math.sin(this.simTime * wFlicker);

    ctx.save();
    const firePool = ctx.createRadialGradient(
      fireX,
      fireY,
      12,
      fireX,
      fireY,
      width * 0.44 * flicker
    );
    firePool.addColorStop(0, hexAlpha(accent, 0.42));
    firePool.addColorStop(0.45, hexAlpha(accent, 0.16));
    firePool.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = firePool;
    ctx.beginPath();
    ctx.ellipse(fireX, fireY, width * 0.44 * flicker, width * 0.22 * flicker, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Gentle rising smoke wisps above campfire (silky mist sprite)
    const wSmoke = loopOmega(1.2, config.exportDuration, config.seamlessLoop);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    for (let s = 0; s < 7; s++) {
      const cycle = (((this.simTime * 0.2 + s / 7) % 1) + 1) % 1;
      const sx = fireX + Math.sin(this.simTime * wSmoke + s * 1.4) * (12 + cycle * 32);
      const sy = fireY - 38 - cycle * (height * 0.22);
      const sr = 22 + cycle * 44;
      ctx.globalAlpha = Math.sin(cycle * Math.PI) * 0.24;
      ctx.drawImage(this.smokeCanvas, sx - sr, sy - sr, sr * 2, sr * 2);
    }
    ctx.restore();

    // Depth-sorted Campers + Crackling Hi-Bit Campfire
    const campers = sampleCampfireCharacters(
      config.themeCharacterCount,
      this.simTime,
      bounds,
      config.exportDuration,
      config.seamlessLoop
    );
    type CampItem =
      | { kind: 'fire'; y: number }
      | { kind: 'camper'; y: number; pose: (typeof campers)[number] };
    const items: CampItem[] = [{ kind: 'fire', y: fireY }];
    for (const pose of campers) {
      items.push({ kind: 'camper', y: pose.y, pose });
    }
    items.sort((a, b) => a.y - b.y);

    for (const item of items) {
      if (item.kind === 'fire') {
        this.propCtx.clearRect(0, 0, 96, 96);
        drawHiBitCampfire(this.propCtx, 48, 86, this.simTime, accent);
        this.stampProp(ctx, fireX, fireY, scale);
      } else {
        this.drawActorWithShadowAndReflection(
          ctx,
          item.pose.x,
          item.pose.y,
          scale,
          {
            pose: item.pose.seated ? 'seated' : 'idle',
            facing: item.pose.facing,
            palette: CHARACTER_OUTFITS[item.pose.outfitIndex],
            time: this.simTime,
            wearBeanie: true,
            scarfVisible: true,
          },
          1,
          { showReflection: false, warmRimColor: accent }
        );
      }
    }

    this.drawWeatherLayer(ctx, bounds, config, this.simTime);
  }

  private renderCozyNightDynamic(
    ctx: CanvasRenderingContext2D,
    bounds: SceneBounds,
    config: DioramaConfig
  ): void {
    const { width, height, horizonY } = bounds;
    const scale = config.pixelScale;
    const accent = config.palette.accentColor;

    this.drawTwinklingStars(ctx, bounds, this.simTime, config.exportDuration, config.seamlessLoop, 0.85);

    // Rising gentle steam wisps from rooftop chimneys (silky mist sprite)
    const wSteam = loopOmega(1.1, config.exportDuration, config.seamlessLoop);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    for (const b of this.buildings) {
      if (!b.hasChimney) continue;
      const chX = b.nx * width + b.nw * width * 0.72;
      const chY = horizonY + 26 - b.nh * height - 14;
      for (let s = 0; s < 4; s++) {
        const cycle = (((this.simTime * 0.16 + s / 4 + b.nx) % 1) + 1) % 1;
        const sx = chX + Math.sin(this.simTime * wSteam + s * 1.5 + b.nx * 5) * (8 + cycle * 20);
        const sy = chY - 6 - cycle * 120;
        const sr = 16 + cycle * 36;
        ctx.globalAlpha = Math.sin(cycle * Math.PI) * 0.24;
        ctx.drawImage(this.smokeCanvas, sx - sr, sy - sr, sr * 2, sr * 2);
      }
    }
    ctx.restore();

    // Softly pulsing warm fairy string bulbs (silky radial bloom)
    const wireY = horizonY - 26;
    const bulbs = 11;
    const wBulb = loopOmega(2.1, config.exportDuration, config.seamlessLoop);
    this.ensureGlowSprite(accent);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    for (let i = 1; i < bulbs; i++) {
      const t = i / bulbs;
      const bx = width * t;
      const by = wireY * (1 - t) * (1 - t) + 2 * (1 - t) * t * (wireY + 76) + t * t * (wireY + 6);
      const pulse = 0.78 + 0.22 * Math.sin(this.simTime * wBulb + i * 0.9);
      const r = 34;
      ctx.globalAlpha = 0.42 * pulse;
      ctx.drawImage(this.glowCanvas, bx - r, by + 4 - r, r * 2, r * 2);
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = '#FFF5D1';
      ctx.beginPath();
      ctx.arc(bx, by + 4, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Cozy Night actors relaxing / strolling calmly
    const actors = sampleCozyNightActors(
      config.themeCharacterCount,
      this.simTime,
      bounds,
      config.exportDuration,
      config.seamlessLoop
    );
    actors.sort((a, b) => a.y - b.y);
    for (const actor of actors) {
      this.drawActorWithShadowAndReflection(
        ctx,
        actor.x,
        actor.y,
        scale,
        {
          pose: actor.walking ? 'walk' : 'idle',
          facing: actor.facing,
          palette: CHARACTER_OUTFITS[actor.outfitIndex],
          time: this.simTime,
          stridePhase: actor.walkPhase,
          vx: actor.vx,
          vy: 0,
          wearBeanie: actor.id % 2 === 0,
          scarfVisible: true,
        },
        1,
        { showReflection: false, warmRimColor: accent }
      );
    }

    this.drawWeatherLayer(ctx, bounds, config, this.simTime);
  }

  private renderLumberjackDynamic(
    ctx: CanvasRenderingContext2D,
    bounds: SceneBounds,
    config: DioramaConfig,
    onAudioTrigger?: (event: LumberjackAudioTrigger) => void
  ): { phase: ReturnType<typeof evaluateLumberjackState>['phase']; progress: number } {
    const { width, height, groundTopY, groundBottomY } = bounds;
    const scale = config.pixelScale;
    const accent = config.palette.accentColor;

    // Synchronize full 6-phase story cleanly to exportDuration (10s / 15s / 30s)
    const progress = (((this.simTime / config.exportDuration) % 1) + 1) % 1;
    const state = evaluateLumberjackState(progress, config.exportDuration, bounds);

    // Emit frame-accurate audio events on axe hits & tree crash impact
    if (this.lastLumberjackProgress >= 0 && !config.isPaused && onAudioTrigger) {
      const events = detectLumberjackAudioEvents(this.lastLumberjackProgress, progress);
      for (const evt of events) {
        onAudioTrigger(evt);
      }
    }
    this.lastLumberjackProgress = progress;

    // Apply subtle micro screen-shake during tree crash impact
    ctx.save();
    if (Math.abs(state.cameraShakeX) > 0.1 || Math.abs(state.cameraShakeY) > 0.1) {
      ctx.translate(state.cameraShakeX, state.cameraShakeY);
    }

    // 1. Cozy Cabin Chimney Smoke Wisps (left cabin)
    const pathY = groundTopY + (groundBottomY - groundTopY) * 0.56;
    const cabinScale = Math.max(4.1, scale * 1.05);
    const chimneyX = width * 0.19 - 12 * cabinScale;
    const chimneyY = pathY - 14 - 40 * cabinScale;
    const wSmoke = loopOmega(1.15, config.exportDuration, config.seamlessLoop);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    for (let s = 0; s < 5; s++) {
      const cycle = (((this.simTime * 0.19 + s / 5) % 1) + 1) % 1;
      const sx = chimneyX + Math.sin(this.simTime * wSmoke + s * 1.4) * (10 + cycle * 28) + cycle * 24;
      const sy = chimneyY - 6 - cycle * 145;
      const sr = 16 + cycle * 36;
      ctx.globalAlpha = Math.sin(cycle * Math.PI) * 0.25;
      ctx.drawImage(this.smokeCanvas, sx - sr, sy - sr, sr * 2, sr * 2);
    }
    ctx.restore();

    // 2. Cabin Porch Firewood Pile (grows neatly when Lumberjack drops off logs!)
    this.propCtx.clearRect(0, 0, 96, 96);
    drawLogPile(this.propCtx, 48, 86, state.cabinLogsAdded ? 3 : 2);
    this.stampProp(ctx, state.woodpileX, state.charY - 6, scale);

    // 3. Target Pine Tree Stump (visible once felled or regrowing)
    if (state.stumpVisible) {
      ctx.save();
      ctx.fillStyle = 'rgba(12, 16, 10, 0.34)';
      ctx.beginPath();
      ctx.ellipse(state.treeBaseX + 6, state.treeBaseY + 2, 26, 8, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      this.propCtx.clearRect(0, 0, 96, 96);
      drawTreeStump(this.propCtx, 48, 86);
      this.stampProp(ctx, state.treeBaseX, state.treeBaseY, Math.max(3.5, scale));
    }

    // 4. Cut Felled Log Stack (appears right after tree collapses, until Lumberjack hoists them)
    if (state.felledLogsVisible && state.felledLogsAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = state.felledLogsAlpha;
      this.propCtx.clearRect(0, 0, 96, 96);
      drawLogPile(this.propCtx, 48, 86, 2);
      this.stampProp(ctx, state.treeBaseX + 36, state.treeBaseY + 8, Math.max(3.5, scale));
      ctx.restore();
    }

    // 5. Majestic Target Hi-Bit Pine Tree (Standing + Chopping Shake / Falling Pivot / Smooth Regrow!)
    if (state.treeOpacity > 0.01) {
      const treeScale = Math.max(4.3, scale * 1.15);
      const notchLevel =
        state.phase === 'chop'
          ? Math.min(5, state.chopIndex + (state.chopImpact > 0.1 ? 1 : 0))
          : state.phase === 'tree_fall'
            ? 5
            : 0;

      // Ground tree shadow
      ctx.save();
      ctx.globalAlpha = state.treeOpacity * 0.36;
      ctx.fillStyle = '#0D140E';
      ctx.beginPath();
      ctx.ellipse(
        state.treeBaseX + 18 + Math.sin(state.treeFallAngle) * 70,
        state.treeBaseY + 4,
        64 * (0.5 + state.treeScaleY * 0.5),
        17,
        0.1,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();

      // Soft magical warm-golden nature glow during Phase 6 smooth regrow
      if (state.regrowGlow > 0.01) {
        this.drawSoftGlow(
          ctx,
          state.treeBaseX,
          state.treeBaseY - 40 * state.treeScaleY,
          85,
          accent,
          state.regrowGlow * 0.36
        );
      }

      this.treeCtx.clearRect(0, 0, 96, 96);
      this.treeCtx.imageSmoothingEnabled = false;
      drawLargeTargetPine(this.treeCtx, 48, 86, notchLevel);

      ctx.save();
      ctx.globalAlpha = state.treeOpacity;
      ctx.imageSmoothingEnabled = false;
      ctx.translate(state.treeBaseX + state.treeShakeX, state.treeBaseY);
      if (state.treeFallAngle > 0.001) {
        ctx.rotate(state.treeFallAngle);
      }
      if (state.treeScaleY !== 1) {
        ctx.scale(0.65 + state.treeScaleY * 0.35, state.treeScaleY);
      }
      ctx.drawImage(
        this.treeCanvas,
        0,
        0,
        96,
        96,
        -48 * treeScale,
        -86 * treeScale,
        96 * treeScale,
        96 * treeScale
      );
      ctx.restore();
    }

    // 6. Flying Wood Chips & Falling Pine Needles on Every Axe Hit (Phase 2)
    if (state.chopImpact > 0.01) {
      const burstT = 1 - state.chopImpact;
      const originX = state.treeBaseX - 18;
      const originY = state.treeBaseY - 28;
      ctx.save();
      for (let i = 0; i < 9; i++) {
        const seedAngle = -2.6 + (i / 8) * 1.9 + Math.sin(state.chopIndex * 3.1 + i) * 0.25;
        const speed = 44 + (i % 3) * 28;
        const pxX = originX + Math.cos(seedAngle) * speed * burstT;
        const pxY = originY + Math.sin(seedAngle) * speed * burstT + 95 * burstT * burstT;
        const sz = Math.max(3, Math.round(scale * (i % 2 === 0 ? 1.15 : 0.85)));
        ctx.globalAlpha = state.chopImpact;
        ctx.fillStyle = i % 3 === 0 ? '#F2D6A2' : i % 3 === 1 ? '#B87E4E' : '#4C8456';
        ctx.fillRect(Math.round(pxX), Math.round(pxY), sz, sz);
      }
      // Falling green pine needles drifting down from canopy!
      for (let n = 0; n < 7; n++) {
        const nx = state.treeBaseX + (n - 3) * 24 + Math.sin(burstT * 8 + n) * 10;
        const ny = state.treeBaseY - 125 - (n % 3) * 26 + burstT * 110;
        ctx.globalAlpha = state.chopImpact * 0.9;
        ctx.fillStyle = n % 2 === 0 ? '#5F9658' : '#356644';
        ctx.fillRect(Math.round(nx), Math.round(ny), Math.max(3, scale), Math.max(2, Math.round(scale * 0.7)));
      }
      ctx.restore();
    }

    // 7. Rising Pixel Dust Puff Cloud on Tree Fall Impact (Phase 3)
    if (state.dustBurst > 0.01) {
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      for (let d = 0; d < 6; d++) {
        const dx = state.treeBaseX + 20 + d * 26;
        const dy = state.treeBaseY + 2 - state.dustBurst * (18 + (d % 3) * 14);
        const dr = 18 + state.dustBurst * 26;
        ctx.globalAlpha = state.dustBurst * 0.34;
        ctx.drawImage(this.smokeCanvas, dx - dr, dy - dr, dr * 2, dr * 2);
      }
      ctx.restore();
    }

    // 8. Hi-Bit Lumberjack Character with soft contact shadow & golden woodland sunlight rim
    const sw = 56;
    const sh = 56;
    const ox = 28;
    const oy = 46;

    this.spriteCtx.clearRect(0, 0, sw, sh);
    this.spriteCtx.imageSmoothingEnabled = false;
    drawLumberjackCharacter(this.spriteCtx, ox, oy, {
      pose: state.pose,
      facing: state.facing,
      time: this.simTime,
      walkPhase: state.walkPhase,
      axeSwingAngle: state.axeSwingAngle,
      carryLogs: state.carryLogs,
    });

    // Directional ground shadow
    ctx.save();
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = '#0D130B';
    ctx.beginPath();
    ctx.ellipse(
      state.charX + 3 * scale,
      state.charY + 1.5 * scale,
      10.5 * scale,
      3.2 * scale,
      0.14,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.restore();

    // Soft warm sunlit rim glow
    this.drawSoftGlow(ctx, state.charX, state.charY - 12 * scale, 22 * scale, accent, 0.2);

    // Crisp Hi-Bit Lumberjack sprite blit
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      this.spriteCanvas,
      0,
      0,
      sw,
      sh,
      state.charX - ox * scale,
      state.charY - oy * scale,
      sw * scale,
      sh * scale
    );
    ctx.restore();

    // 9. Gentle Drifting Golden Sunlit Forest Dust Motes (even when weather is 'none')
    const wMote = loopOmega(1.4, config.exportDuration, config.seamlessLoop);
    this.ensureGlowSprite(accent);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    for (let m = 0; m < 14; m++) {
      const p = this.weatherParticles[m];
      const pos = evaluateParticlePosition(
        p,
        this.simTime * 0.45,
        'embers',
        config.exportDuration,
        config.seamlessLoop
      );
      const mx = pos.x * width;
      const my = height * (0.14 + pos.y * 0.72);
      const pulse = 0.35 + 0.65 * Math.sin(this.simTime * wMote + p.phase);
      const mr = 8 + p.depth * 8;
      ctx.globalAlpha = 0.24 * pulse;
      ctx.drawImage(this.glowCanvas, mx - mr, my - mr, mr * 2, mr * 2);
      ctx.globalAlpha = 0.55 * pulse;
      ctx.fillStyle = '#FFF5CC';
      ctx.fillRect(Math.round(mx), Math.round(my), Math.max(2, Math.round(scale * 0.65)), Math.max(2, Math.round(scale * 0.65)));
    }
    ctx.restore();

    // Optional user-selected weather overlay (Salju / Hujan / Bara)
    this.drawWeatherLayer(ctx, bounds, config, this.simTime);

    ctx.restore();
    return { phase: state.phase, progress };
  }

  public renderFrame(
    targetCtx: CanvasRenderingContext2D,
    config: DioramaConfig,
    dtSeconds: number,
    onAudioTrigger?: (event: DioramaAudioTrigger) => void,
    onOilRigAudioState?: (state: OilRigContinuousAudio) => void
  ): SceneTransitionState {
    const { width, height } = getCanvasDimensions(config.aspectRatio);
    const bounds = getSceneBounds(width, height, config.aspectRatio);

    const clampedDt = Math.min(0.05, Math.max(0, dtSeconds));
    const effectiveDt = config.isPaused ? 0 : clampedDt * config.speed;

    this.simTime += effectiveDt;
    if (!config.isPaused) {
      this.transitionTime += clampedDt;
    }

    const transition = computeSceneTransitionState(
      config.sceneMode,
      this.transitionTime,
      8,
      1.1,
      config.seamlessLoop,
      config.exportDuration
    );

    // 1. Fast cached static backdrop blit (with unified smooth camera zoom for Offshore Oil Rig!)
    this.ensureStaticBackdrop(config, bounds);
    targetCtx.save();

    if (config.theme === 'offshore-oil-rig') {
      const progress = ((this.simTime / config.exportDuration) % 1 + 1) % 1;
      const cam = evaluateOilRigCamera(
        config.oilRigCameraMode,
        progress,
        width,
        height
      );
      targetCtx.translate(cam.tx, cam.ty);
      targetCtx.scale(cam.zoom, cam.zoom);
    }

    targetCtx.imageSmoothingEnabled = true;
    targetCtx.drawImage(this.backdropCanvas, 0, 0);

    // 2. Dynamic HD-2D & Hi-Bit animated layers
    switch (config.theme) {
      case 'winter-ice':
        this.renderWinterIceDynamic(targetCtx, bounds, config, effectiveDt, transition);
        break;
      case 'rainy-street':
        this.renderRainyStreetDynamic(targetCtx, bounds, config);
        break;
      case 'sunset-campfire':
        this.renderSunsetCampfireDynamic(targetCtx, bounds, config);
        break;
      case 'cozy-night':
        this.renderCozyNightDynamic(targetCtx, bounds, config);
        break;
      case 'lumberjack-forest': {
        const lj = this.renderLumberjackDynamic(targetCtx, bounds, config, onAudioTrigger);
        transition.lumberjackPhase = lj.phase;
        transition.lumberjackProgress = lj.progress;
        break;
      }
      case 'offshore-oil-rig': {
        const rig = this.oilRigLayer.renderDynamic(
          targetCtx,
          width,
          height,
          config,
          this.simTime,
          {
            drawSoftGlow: (c, x, y, r, col, a) => this.drawSoftGlow(c, x, y, r, col, a),
            smokeCanvas: this.smokeCanvas,
            drawTwinklingStars: (alpha) =>
              this.drawTwinklingStars(
                targetCtx,
                { ...bounds, horizonY: Math.round(height * 0.35) },
                this.simTime,
                config.exportDuration,
                config.seamlessLoop,
                alpha
              ),
            drawWeatherLayer: () =>
              this.drawWeatherLayer(targetCtx, bounds, config, this.simTime),
          },
          onAudioTrigger,
          onOilRigAudioState
        );
        transition.oilRigPhase = rig.phase;
        transition.oilRigProgress = rig.progress;
        break;
      }
    }

    targetCtx.restore();
    return transition;
  }
}
