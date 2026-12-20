import {
  computeKiteRigs,
  getPixelGridDimensions,
  sampleSkaterPoses,
} from '../diorama/simulation';
import {
  drawCornerFrostCrystals,
  drawHiBitCabin,
  drawHiBitKite,
  drawHiBitPine,
} from '../diorama/sprites';
import {
  CHARACTER_OUTFITS,
  KITE_PALETTES,
  type SkateTrailPoint,
} from '../diorama/types';
import type { ThemePlugin, ThemeRuntimeInstance } from './types';

interface WinterIceRuntime extends ThemeRuntimeInstance {
  skateTrails: SkateTrailPoint[];
  lastSkaterPositions: Map<number, { x: number; y: number }>;
}

export const winterIceTheme: ThemePlugin = {
  id: 'winter-ice',
  label: 'Winter Ice',
  subtitle: 'Danau es malam · Layangan & Ice Skating',
  category: 'Ambient',
  keywords: ['winter', 'es', 'salju', 'danau', 'layangan', 'skating', 'malam', 'dingin'],
  defaultWeather: 'snow',
  defaultPalette: {
    skyTop: '#0F1520',
    groundBottom: '#1A4B6C',
    accentColor: '#A8DCFA',
  },
  defaultCharacterCount: 4,
  minCharacters: 1,
  maxCharacters: 8,
  defaultFrostedText: 'MALAM BEKU\nDANAU ES',
  preservesFrostedTextOnSelect: true,
  supportsWinterSubScenes: true,
  bgmPrompt:
    'Cozy winter midnight lo-fi ambient loop, shimmering celesta bells, warm muffled felt piano chords, soft icy pad textures, slow 72 BPM, nostalgic snowy frozen lake atmosphere, seamless loop, instrumental only',
  audio: {
    harmony: {
      // Shimmering Cm9 -> Abmaj7 -> Fm9 -> Gsus4
      chords: [
        [48, 55, 62, 63, 67],
        [44, 51, 55, 60, 67],
        [41, 48, 55, 60, 63],
        [43, 50, 55, 60, 62],
      ],
      melodyScale: [72, 74, 75, 79, 82, 84],
      stepMs: 950,
      filterCutoff: 1250,
      padType: 'sine',
      pluckType: 'sine',
      padGain: 0.14,
      pluckGain: 0.085,
      pluckDuration: 1.5,
      harmonicGain: 0.22,
      shouldPluck: (beatInBar) =>
        beatInBar === 0 || beatInBar === 2 || (beatInBar === 3 && Math.random() > 0.45),
      selectMelodyIndex: (_beatInBar, chordIdx, step, scaleLen) =>
        (step * 3 + chordIdx * 2 + (Math.random() > 0.6 ? 1 : 0)) % scaleLen,
    },
    ambientBed: {
      filterType: 'bandpass',
      frequency: 420,
      q: 1.4,
      lfoFrequency: 0.14,
      lfoGain: 140,
      gain: 0.24,
    },
    tickAmbientSfx: (sfx) => {
      // Subtle soft ice-skate blade glide swoosh when skaters carve across ice
      if (sfx.winterScene === 'skating' && Math.random() < 0.34) {
        sfx.playFilteredBurst(
          sfx.now,
          0.26,
          'bandpass',
          2100 + Math.random() * 600,
          3.2,
          0.09
        );
      }
    },
  },
  createRuntimeState(): WinterIceRuntime {
    const runtime: WinterIceRuntime = {
      skateTrails: [],
      lastSkaterPositions: new Map(),
      resetClock() {
        runtime.skateTrails = [];
        runtime.lastSkaterPositions.clear();
      },
      clearTrails() {
        runtime.skateTrails = [];
        runtime.lastSkaterPositions.clear();
      },
    };
    return runtime;
  },
  renderBackdrop(ctx, config, bounds, helpers) {
    const { width, height, horizonY, groundTopY, groundBottomY } = bounds;
    const scale = config.pixelScale;
    const propScale = Math.max(3, scale);
    const accent = config.palette.accentColor;

    // Smooth HD-2D Night Sky
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 30);
    skyGrad.addColorStop(0, config.palette.skyTop);
    skyGrad.addColorStop(0.65, helpers.mixHex(config.palette.skyTop, '#182436', 0.55));
    skyGrad.addColorStop(
      1,
      helpers.mixHex(config.palette.skyTop, config.palette.groundBottom, 0.45)
    );
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, horizonY + 30);

    // Moon halo + crisp crescent moon
    helpers.drawCrescentMoon(ctx, bounds, '#F8F1D5');

    // Smooth distant winter mountains
    helpers.drawMountainRidge(
      ctx,
      width,
      horizonY,
      26,
      48,
      22,
      0.006,
      1.1,
      helpers.mixHex(config.palette.skyTop, '#1B2A3E', 0.7)
    );
    helpers.drawMountainRidge(
      ctx,
      width,
      horizonY,
      12,
      32,
      16,
      0.009,
      3.0,
      helpers.mixHex(config.palette.skyTop, '#1E3349', 0.85)
    );

    // Smooth HD-2D Frosted Ice Lake Surface
    const iceDark = helpers.mixHex(config.palette.groundBottom, '#06131E', 0.58);
    const iceGlow = helpers.mixHex(config.palette.groundBottom, accent, 0.22);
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
      sheenGrad.addColorStop(0.5, helpers.hexAlpha(accent, 0.09));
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
    helpers.compositeFrostedText(ctx, config, width, height);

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
      helpers.propCtx.clearRect(0, 0, 96, 96);
      drawHiBitPine(helpers.propCtx, 48, 86, 18 + (i % 3) * 5, true);
      helpers.stampProp(ctx, pxX, pyY, propScale);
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

      helpers.propCtx.clearRect(0, 0, 96, 96);
      drawHiBitCabin(helpers.propCtx, 48, 86, '#FFBE4F');
      helpers.stampProp(ctx, cx, cy, propScale);
    }

    // Bake crisp Hi-Bit corner frost crystals directly into cached backdrop
    const grid = getPixelGridDimensions(4, config.aspectRatio);
    if (
      helpers.frostOverlayCanvas.width !== grid.width ||
      helpers.frostOverlayCanvas.height !== grid.height
    ) {
      helpers.frostOverlayCanvas.width = grid.width;
      helpers.frostOverlayCanvas.height = grid.height;
    }
    helpers.frostOverlayCtx.clearRect(0, 0, grid.width, grid.height);
    drawCornerFrostCrystals(
      helpers.frostOverlayCtx,
      grid.width,
      grid.height,
      0,
      accent
    );
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      helpers.frostOverlayCanvas,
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
  },
  renderDynamic(ctx, config, bounds, frame, helpers, runtimeRaw) {
    const runtime = runtimeRaw as WinterIceRuntime;
    const { width, horizonY } = bounds;
    const scale = config.pixelScale;
    const { simTime, effectiveDt, transition } = frame;

    helpers.drawTwinklingStars(
      ctx,
      bounds,
      simTime,
      config.exportDuration,
      config.seamlessLoop,
      1
    );

    // Rippling warm cabin window reflections on far frozen lake edge
    ctx.save();
    for (let i = 0; i < 2; i++) {
      const nx = i === 0 ? 0.24 : 0.76;
      const cx = width * nx;
      const curve = Math.sin(nx * Math.PI) * 32;
      const cy = horizonY + 34 - curve;
      for (let r = 0; r < 6; r++) {
        const ripple = Math.sin(simTime * 2.4 + r * 0.9 + i) * 4;
        ctx.fillStyle = `rgba(255, 188, 78, ${(0.28 - r * 0.04).toFixed(3)})`;
        ctx.fillRect(cx - 24 + ripple, cy + 16 + r * 8, 24 - r * 1.5, 3);
      }
    }
    ctx.restore();

    const skaters =
      transition.skatingWeight > 0.01
        ? sampleSkaterPoses(
            config.skatingCharacterCount,
            simTime,
            bounds,
            config.exportDuration,
            config.seamlessLoop
          )
        : [];
    const kiteRigs =
      transition.kiteWeight > 0.01
        ? computeKiteRigs(
            config.kiteCharacterCount,
            simTime,
            bounds,
            config.exportDuration,
            config.seamlessLoop
          )
        : [];

    for (let i = runtime.skateTrails.length - 1; i >= 0; i--) {
      runtime.skateTrails[i].age += effectiveDt;
      if (runtime.skateTrails[i].age >= runtime.skateTrails[i].maxAge) {
        runtime.skateTrails.splice(i, 1);
      }
    }

    if (transition.skatingWeight > 0.15 && effectiveDt > 0) {
      for (const skater of skaters) {
        const prev = runtime.lastSkaterPositions.get(skater.id);
        if (prev) {
          const dist = Math.hypot(skater.x - prev.x, skater.y - prev.y);
          if (dist >= 4 && dist < 120) {
            runtime.skateTrails.push({
              x1: prev.x - scale,
              y1: prev.y,
              x2: skater.x - scale,
              y2: skater.y,
              age: 0,
              maxAge: 7.0,
            });
            runtime.skateTrails.push({
              x1: prev.x + scale,
              y1: prev.y + scale * 0.6,
              x2: skater.x + scale,
              y2: skater.y + scale * 0.6,
              age: 0,
              maxAge: 5.5,
            });
          }
        }
        runtime.lastSkaterPositions.set(skater.id, { x: skater.x, y: skater.y });
      }
      if (runtime.skateTrails.length > 720) {
        runtime.skateTrails.splice(0, runtime.skateTrails.length - 720);
      }
    } else if (transition.skatingWeight <= 0.01) {
      runtime.lastSkaterPositions.clear();
    }

    // Batched 4-bucket ice scratch rendering
    if (runtime.skateTrails.length > 0) {
      const buckets: Array<{ alpha: number; color: string; segs: SkateTrailPoint[] }> = [
        { alpha: 0.72, color: '#ECF9FF', segs: [] },
        { alpha: 0.48, color: '#CBE9FB', segs: [] },
        { alpha: 0.26, color: '#9FD3F0', segs: [] },
        { alpha: 0.11, color: '#82BDDE', segs: [] },
      ];
      for (const seg of runtime.skateTrails) {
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
        helpers.drawActorWithShadowAndReflection(
          ctx,
          ent.rig.charX,
          ent.rig.charY,
          scale,
          {
            pose: 'kite',
            facing: ent.rig.facing,
            palette: CHARACTER_OUTFITS[ent.rig.outfitIndex],
            time: simTime,
            tugAmount: ent.rig.tugAmount,
            wearBeanie: true,
            scarfVisible: true,
          },
          ent.alpha,
          { showReflection: true, reflectionOpacity: 0.25 }
        );
      } else {
        helpers.drawActorWithShadowAndReflection(
          ctx,
          ent.pose.x,
          ent.pose.y,
          scale,
          {
            pose: 'skating',
            facing: ent.pose.facing,
            palette: CHARACTER_OUTFITS[ent.pose.outfitIndex],
            time: simTime,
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

        helpers.propCtx.clearRect(0, 0, 96, 96);
        drawHiBitKite(helpers.propCtx, 48, 48, kPalette);
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.translate(rig.kiteX, rig.kiteY);
        ctx.rotate(rig.kiteTilt);
        ctx.drawImage(
          helpers.propCanvas,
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

    helpers.drawWeatherLayer(ctx, bounds, config, simTime);
  },
};
