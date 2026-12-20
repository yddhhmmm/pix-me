import { loopOmega, sampleCampfireCharacters } from '../diorama/simulation';
import {
  drawHiBitCampfire,
  drawHiBitPine,
  drawHiBitTent,
} from '../diorama/sprites';
import { CHARACTER_OUTFITS } from '../diorama/types';
import type { ThemePlugin } from './types';

export const sunsetCampfireTheme: ThemePlugin = {
  id: 'sunset-campfire',
  label: 'Sunset Campfire',
  subtitle: 'Langit senja hangat · Api unggun & bara',
  category: 'Ambient',
  keywords: ['sunset', 'senja', 'campfire', 'api unggun', 'kemah', 'tenda', 'bara'],
  defaultWeather: 'embers',
  defaultPalette: {
    skyTop: '#291A42',
    groundBottom: '#231A26',
    accentColor: '#FF8A3D',
  },
  defaultCharacterCount: 3,
  minCharacters: 1,
  maxCharacters: 6,
  defaultFrostedText: '',
  emberSpread: 'centered',
  bgmPrompt:
    'Warm golden sunset campfire chillhop loop, fingerpicked nylon acoustic guitar arpeggios, mellow analog pad swells, soft earthy warmth, relaxing twilight forest camping vibe, 74 BPM, seamless loop, instrumental',
  audio: {
    harmony: {
      // Warm acoustic sunset Em7 -> Cadd9 -> G -> Dsus4
      chords: [
        [40, 47, 50, 55, 59],
        [48, 55, 60, 62, 67],
        [43, 50, 55, 59, 62],
        [50, 57, 62, 67, 69],
      ],
      melodyScale: [64, 67, 69, 71, 74, 76],
      stepMs: 820,
      filterCutoff: 1120,
      padType: 'sine',
      pluckType: 'triangle',
      padGain: 0.11,
      pluckGain: 0.105,
      pluckDuration: 0.95,
      harmonicGain: 0.12,
      shouldPluck: (beatInBar) => beatInBar !== 3 || Math.random() > 0.35,
      selectMelodyIndex: (_beatInBar, chordIdx, step, scaleLen) =>
        (step * 3 + chordIdx * 2 + (Math.random() > 0.6 ? 1 : 0)) % scaleLen,
    },
    ambientBed: {
      filterType: 'lowpass',
      frequency: 170,
      q: 0.8,
      lfoFrequency: 0.35,
      lfoGain: 35,
      gain: 0.42,
    },
    tickAmbientSfx: (sfx) => {
      // Cozy random campfire wood crackles & ember pops
      if (Math.random() < 0.68) {
        sfx.playFilteredBurst(
          sfx.now + Math.random() * 0.14,
          0.028 + Math.random() * 0.02,
          'highpass',
          2200 + Math.random() * 1400,
          1.4,
          0.12 + Math.random() * 0.09
        );
      }
      if (Math.random() < 0.28) {
        sfx.playFilteredBurst(
          sfx.now + 0.18,
          0.02,
          'bandpass',
          3400 + Math.random() * 900,
          2.5,
          0.11
        );
      }
    },
  },
  renderBackdrop(ctx, config, bounds, helpers) {
    const { width, height, horizonY, groundTopY, groundBottomY } = bounds;
    const scale = config.pixelScale;
    const propScale = Math.max(3, scale);
    const accent = config.palette.accentColor;

    // Warm purple-to-apricot sunset sky gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 30);
    skyGrad.addColorStop(0, config.palette.skyTop);
    skyGrad.addColorStop(0.45, helpers.mixHex(config.palette.skyTop, '#8E3E63', 0.65));
    skyGrad.addColorStop(0.82, helpers.mixHex('#D86B4C', accent, 0.45));
    skyGrad.addColorStop(1, helpers.mixHex('#F6AE65', accent, 0.35));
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
    sunGlow.addColorStop(0.45, helpers.hexAlpha(accent, 0.22));
    sunGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, width, horizonY + 100);

    // Distant warm-plum sunset ridge
    helpers.drawMountainRidge(
      ctx,
      width,
      horizonY,
      22,
      58,
      18,
      0.0055,
      0.5,
      helpers.mixHex(config.palette.skyTop, '#381F3D', 0.7)
    );

    // Twilight meadow clearing
    const groundGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    groundGrad.addColorStop(
      0,
      helpers.mixHex(config.palette.groundBottom, '#2A1D2D', 0.5)
    );
    groundGrad.addColorStop(0.5, config.palette.groundBottom);
    groundGrad.addColorStop(
      1,
      helpers.mixHex(config.palette.groundBottom, '#0F0B14', 0.6)
    );
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, horizonY, width, height - horizonY);

    helpers.compositeFrostedText(ctx, config, width, height);

    // Pine forest silhouettes framing clearing
    const pineXs = [0.07, 0.15, 0.24, 0.77, 0.87, 0.94];
    for (let i = 0; i < pineXs.length; i++) {
      const pxX = width * pineXs[i];
      const pyY = horizonY + 34 + (i % 2) * 14;
      helpers.propCtx.clearRect(0, 0, 96, 96);
      drawHiBitPine(
        helpers.propCtx,
        48,
        88,
        22 + (i % 3) * 5,
        false,
        '#1B1424',
        '#2C1F33'
      );
      helpers.stampProp(ctx, pxX, pyY, propScale, 48, 88);
    }

    // Cozy lit camping tent
    const tentX = width * 0.24;
    const tentY = groundTopY + (groundBottomY - groundTopY) * 0.26;
    helpers.propCtx.clearRect(0, 0, 96, 96);
    drawHiBitTent(helpers.propCtx, 48, 86, accent);
    helpers.stampProp(ctx, tentX, tentY, propScale);
  },
  renderDynamic(ctx, config, bounds, frame, helpers) {
    const { width, height, groundTopY, groundBottomY } = bounds;
    const scale = config.pixelScale;
    const accent = config.palette.accentColor;
    const { simTime } = frame;

    helpers.drawTwinklingStars(
      ctx,
      bounds,
      simTime,
      config.exportDuration,
      config.seamlessLoop,
      0.45
    );

    // Flickering warm campfire ground light pool
    const fireX = width * 0.5;
    const fireY = groundTopY + (groundBottomY - groundTopY) * 0.56;
    const wFlicker = loopOmega(7.5, config.exportDuration, config.seamlessLoop);
    const flicker = 0.88 + 0.12 * Math.sin(simTime * wFlicker);

    ctx.save();
    const firePool = ctx.createRadialGradient(
      fireX,
      fireY,
      12,
      fireX,
      fireY,
      width * 0.44 * flicker
    );
    firePool.addColorStop(0, helpers.hexAlpha(accent, 0.42));
    firePool.addColorStop(0.45, helpers.hexAlpha(accent, 0.16));
    firePool.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = firePool;
    ctx.beginPath();
    ctx.ellipse(
      fireX,
      fireY,
      width * 0.44 * flicker,
      width * 0.22 * flicker,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.restore();

    // Gentle rising smoke wisps above campfire
    const wSmoke = loopOmega(1.2, config.exportDuration, config.seamlessLoop);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    for (let s = 0; s < 7; s++) {
      const cycle = (((simTime * 0.2 + s / 7) % 1) + 1) % 1;
      const sx = fireX + Math.sin(simTime * wSmoke + s * 1.4) * (12 + cycle * 32);
      const sy = fireY - 38 - cycle * (height * 0.22);
      const sr = 22 + cycle * 44;
      ctx.globalAlpha = Math.sin(cycle * Math.PI) * 0.24;
      ctx.drawImage(helpers.smokeCanvas, sx - sr, sy - sr, sr * 2, sr * 2);
    }
    ctx.restore();

    // Depth-sorted Campers + Crackling Hi-Bit Campfire
    const campers = sampleCampfireCharacters(
      config.themeCharacterCount,
      simTime,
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
        helpers.propCtx.clearRect(0, 0, 96, 96);
        drawHiBitCampfire(helpers.propCtx, 48, 86, simTime, accent);
        helpers.stampProp(ctx, fireX, fireY, scale);
      } else {
        helpers.drawActorWithShadowAndReflection(
          ctx,
          item.pose.x,
          item.pose.y,
          scale,
          {
            pose: item.pose.seated ? 'seated' : 'idle',
            facing: item.pose.facing,
            palette: CHARACTER_OUTFITS[item.pose.outfitIndex],
            time: simTime,
            wearBeanie: true,
            scarfVisible: true,
          },
          1,
          { showReflection: false, warmRimColor: accent }
        );
      }
    }

    helpers.drawWeatherLayer(ctx, bounds, config, simTime);
  },
};
