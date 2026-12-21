import {
  computeSceneTransitionState,
  createSeededRng,
  createWeatherParticles,
  evaluateParticlePosition,
  getCanvasDimensions,
  getSceneBounds,
  loopOmega,
} from './simulation';
import { drawHiBitCharacter, type HiBitCharacterOptions } from './sprites';
import type {
  DioramaConfig,
  ExportDuration,
  PixelScale,
  SceneBounds,
  SceneTransitionState,
  ThemeId,
  WeatherParticle,
} from './types';
import { getThemePlugin } from '../themes/registry';
import type {
  SharedBuildingSpec,
  ThemeAudioEvent,
  ThemeContinuousAudioPatch,
  ThemeRenderHelpers,
  ThemeRuntimeInstance,
} from '../themes/types';

export type { ThemeAudioEvent, ThemeContinuousAudioPatch };

interface StarSpec {
  nx: number;
  ny: number;
  phase: number;
  speed: number;
  radius: number;
  warm: boolean;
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
 * Plugin-Driven Hybrid HD-2D Pixel Loop Renderer:
 * - Zero hardcoded theme branches; looks up every theme dynamically from `src/themes/registry.ts`.
 * - Caches static HD-2D backdrops per theme/palette/scale/text for crisp 60 FPS compositing.
 * - Provides shared offscreen buffers, soft radial glow/smoke stamps, Hi-Bit actor reflections,
 *   frosted-glass text compositing, and seamless weather particles to every theme plugin.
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

  private treeCanvas: HTMLCanvasElement;
  private treeCtx: CanvasRenderingContext2D;

  private frostedTextCanvas: HTMLCanvasElement;
  private frostedTextCtx: CanvasRenderingContext2D;
  private cachedFrostedKey: string = '';

  private glowCanvas: HTMLCanvasElement;
  private glowCtx: CanvasRenderingContext2D;
  private cachedGlowColor: string = '';

  private smokeCanvas: HTMLCanvasElement;
  private smokeCtx: CanvasRenderingContext2D;

  private stars: StarSpec[] = [];
  private buildings: SharedBuildingSpec[] = [];
  private weatherParticles: WeatherParticle[] = [];
  private themeRuntimes: Map<ThemeId, ThemeRuntimeInstance> = new Map();

  private simTime: number = 0;
  private transitionTime: number = 0;
  private helpers: ThemeRenderHelpers;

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

    // Lightweight half-res frosted text buffer (fast blur, silky smooth upscale into cached backdrop)
    this.frostedTextCanvas = this.createOffscreen(540, 960);
    this.frostedTextCtx = this.getCtx(this.frostedTextCanvas, true);

    // Pre-baked 64x64 smooth Gaussian-like radial glow & mist sprites
    this.glowCanvas = this.createOffscreen(64, 64);
    this.glowCtx = this.getCtx(this.glowCanvas, true);

    this.smokeCanvas = this.createOffscreen(64, 64);
    this.smokeCtx = this.getCtx(this.smokeCanvas, true);
    this.bakeSmokeSprite();

    this.initDeterministicProps();

    this.helpers = {
      mixHex,
      hexAlpha,
      propCanvas: this.propCanvas,
      propCtx: this.propCtx,
      spriteCanvas: this.spriteCanvas,
      spriteCtx: this.spriteCtx,
      treeCanvas: this.treeCanvas,
      treeCtx: this.treeCtx,
      frostOverlayCanvas: this.frostOverlayCanvas,
      frostOverlayCtx: this.frostOverlayCtx,
      smokeCanvas: this.smokeCanvas,
      glowCanvas: this.glowCanvas,
      buildings: this.buildings,
      weatherParticles: this.weatherParticles,
      ensureGlowSprite: (color) => this.ensureGlowSprite(color),
      drawSoftGlow: (ctx, x, y, radius, color, alpha) =>
        this.drawSoftGlow(ctx, x, y, radius, color, alpha),
      stampProp: (ctx, hdX, hdY, scale, anchorX, anchorY) =>
        this.stampProp(ctx, hdX, hdY, scale, anchorX, anchorY),
      drawMountainRidge: (ctx, width, horizonY, baseOffset, amp1, amp2, freq, phase, color) =>
        this.drawMountainRidge(ctx, width, horizonY, baseOffset, amp1, amp2, freq, phase, color),
      drawCrescentMoon: (ctx, bounds, moonTint) =>
        this.drawCrescentMoon(ctx, bounds, moonTint),
      drawTwinklingStars: (ctx, bounds, time, duration, seamless, starAlpha) =>
        this.drawTwinklingStars(ctx, bounds, time, duration, seamless, starAlpha),
      compositeFrostedText: (ctx, cfg, width, height) =>
        this.compositeFrostedTextOnto(ctx, cfg, width, height),
      drawActorWithShadowAndReflection: (ctx, hdX, hdY, scale, opts, alpha, options) =>
        this.drawActorWithShadowAndReflection(ctx, hdX, hdY, scale, opts, alpha, options),
      drawWeatherLayer: (ctx, bounds, cfg, time) =>
        this.drawWeatherLayer(ctx, bounds, cfg, time),
    };
  }

  private getThemeRuntime(themeId: ThemeId): ThemeRuntimeInstance | undefined {
    const existing = this.themeRuntimes.get(themeId);
    if (existing) return existing;
    const plugin = getThemePlugin(themeId);
    if (!plugin.createRuntimeState) return undefined;
    const created = plugin.createRuntimeState();
    this.themeRuntimes.set(themeId, created);
    return created;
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
        const windows: SharedBuildingSpec['windows'] = [];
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
    this.clearTrails();
  }

  public clearTrails(): void {
    for (const runtime of this.themeRuntimes.values()) {
      runtime.clearTrails?.();
      runtime.resetClock?.();
    }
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
   * Builds and caches the static HD-2D backdrop by delegating to the active ThemePlugin.
   * Only rebuilds when theme, aspect ratio, pixelScale, palette, or frosted text changes.
   */
  private ensureStaticBackdrop(
    config: DioramaConfig,
    bounds: SceneBounds
  ): void {
    const key = `${config.theme}:${config.aspectRatio}:${config.pixelScale}:${config.palette.skyTop}:${config.palette.groundBottom}:${config.palette.accentColor}:${config.frostedText}:${config.frostedTextOpacity.toFixed(2)}`;
    if (key === this.cachedBackdropKey) return;
    this.cachedBackdropKey = key;

    const { width, height } = bounds;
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

    const plugin = getThemePlugin(config.theme);
    plugin.renderBackdrop(ctx, config, bounds, this.helpers);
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

    // 3. Optional subtle warm ambient rim aura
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

    // 4. Crisp Hi-Bit Pixel Character Sprite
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
    const centeredEmbers = getThemePlugin(config.theme).emberSpread === 'centered';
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
      const x = centeredEmbers
        ? bounds.width * (0.24 + pos.x * 0.52)
        : pos.x * bounds.width;
      const y = centeredEmbers
        ? bounds.height * (0.14 + pos.y * 0.7)
        : bounds.height * (0.16 + pos.y * 0.76);

      const pulse = 0.45 + 0.55 * Math.sin(time * wPulse + p.phase);
      const glowR = (centeredEmbers ? 16 : 22) + p.depth * 14;

      ctx.globalAlpha = (centeredEmbers ? 0.42 : 0.36) * pulse;
      ctx.drawImage(this.glowCanvas, x - glowR, y - glowR, glowR * 2, glowR * 2);

      const coreSz = Math.max(2, Math.round(scale * (p.depth > 0.65 ? 1.0 : 0.75)));
      ctx.globalAlpha = 0.68 + 0.32 * pulse;
      ctx.fillStyle = centeredEmbers ? '#FFF2BE' : '#FFF9DC';
      ctx.fillRect(Math.round(x - coreSz / 2), Math.round(y - coreSz / 2), coreSz, coreSz);
    }
    ctx.restore();
  }

  public renderFrame(
    targetCtx: CanvasRenderingContext2D,
    config: DioramaConfig,
    dtSeconds: number,
    onAudioTrigger?: (event: ThemeAudioEvent) => void,
    onContinuousAudio?: (patch: ThemeContinuousAudioPatch) => void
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

    const plugin = getThemePlugin(config.theme);

    // 1. Fast cached static backdrop blit (with optional plugin-defined smooth camera zoom)
    this.ensureStaticBackdrop(config, bounds);
    targetCtx.save();

    const cam = plugin.getCameraTransform?.(config, this.simTime, width, height);
    if (cam) {
      targetCtx.translate(cam.tx, cam.ty);
      targetCtx.scale(cam.zoom, cam.zoom);
    }

    targetCtx.imageSmoothingEnabled = true;
    targetCtx.drawImage(this.backdropCanvas, 0, 0);

    // 2. Dynamic HD-2D & Hi-Bit animated layers dispatched dynamically to the theme plugin
    const runtime = this.getThemeRuntime(config.theme);
    const frameCtx = {
      simTime: this.simTime,
      effectiveDt,
      transition,
      onAudioTrigger,
      onContinuousAudio,
    };
    const output = plugin.renderDynamic(
      targetCtx,
      config,
      bounds,
      frameCtx,
      this.helpers,
      runtime
    );

    if (output) {
      if (output.lumberjackPhase !== undefined) {
        transition.lumberjackPhase = output.lumberjackPhase;
      }
      if (output.lumberjackProgress !== undefined) {
        transition.lumberjackProgress = output.lumberjackProgress;
      }
      if (output.oilRigPhase !== undefined) {
        transition.oilRigPhase = output.oilRigPhase;
      }
      if (output.oilRigProgress !== undefined) {
        transition.oilRigProgress = output.oilRigProgress;
      }
    }

    targetCtx.restore();

    // 3. Optional Full-Resolution HUD & Technical Callout Overlay (always post pixel-art upscale)
    if (plugin.renderOverlay) {
      targetCtx.save();
      targetCtx.imageSmoothingEnabled = true;
      plugin.renderOverlay(
        targetCtx,
        config,
        bounds,
        frameCtx,
        this.helpers,
        runtime
      );
      targetCtx.restore();
    }

    return transition;
  }
}
