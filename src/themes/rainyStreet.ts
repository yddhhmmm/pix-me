import { loopOmega, sampleRainWalkers } from '../diorama/simulation';
import { drawHiBitStreetLamp } from '../diorama/sprites';
import { CHARACTER_OUTFITS } from '../diorama/types';
import type { ThemePlugin } from './types';

export const rainyStreetTheme: ThemePlugin = {
  id: 'rainy-street',
  label: 'Rainy Street',
  subtitle: 'Jalan aspal basah · Lampu hangat & payung',
  category: 'Ambient',
  keywords: ['rain', 'hujan', 'jalan', 'aspal', 'lampu', 'payung', 'kota', 'malam'],
  defaultWeather: 'rain',
  defaultPalette: {
    skyTop: '#0B1326',
    groundBottom: '#162030',
    accentColor: '#F6BA54',
  },
  defaultCharacterCount: 3,
  minCharacters: 1,
  maxCharacters: 6,
  defaultFrostedText: '',
  bgmPrompt:
    'Melancholic rainy night lo-fi jazzhop loop, warm vintage Rhodes electric piano seventh chords, gentle tape warmth, soft muted sub bass, cozy late night wet asphalt streetlamp mood, 76 BPM, seamless loop, no vocals',
  audio: {
    harmony: {
      // Warm melancholic Rhodes Dm9 -> G13 -> Cmaj9 -> A7sus4
      chords: [
        [50, 57, 60, 64, 69],
        [43, 53, 59, 64, 69],
        [48, 55, 59, 62, 67],
        [45, 52, 55, 62, 67],
      ],
      melodyScale: [62, 64, 67, 69, 72, 74],
      stepMs: 880,
      filterCutoff: 960,
      padType: 'triangle',
      pluckType: 'sine',
      padGain: 0.13,
      pluckGain: 0.09,
      pluckDuration: 1.25,
      harmonicGain: 0.12,
      shouldPluck: (beatInBar) =>
        beatInBar === 0 || beatInBar === 2 || (beatInBar === 3 && Math.random() > 0.45),
      selectMelodyIndex: (_beatInBar, chordIdx, step, scaleLen) =>
        (step * 3 + chordIdx * 2 + (Math.random() > 0.6 ? 1 : 0)) % scaleLen,
    },
    ambientBed: {
      filterType: 'lowpass',
      frequency: 1450,
      q: 0.5,
      lfoFrequency: 0.08,
      lfoGain: 120,
      gain: 0.38,
    },
    tickAmbientSfx: (sfx) => {
      // Delicate water droplets falling into puddles
      if (Math.random() < 0.42) {
        const osc = sfx.ctx.createOscillator();
        const g = sfx.ctx.createGain();
        const base = 780 + Math.random() * 520;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base, sfx.now);
        osc.frequency.exponentialRampToValueAtTime(base * 1.55, sfx.now + 0.055);
        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(0.032, sfx.now + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.075);
        osc.connect(g);
        g.connect(sfx.sfxBus);
        osc.start(sfx.now);
        osc.stop(sfx.now + 0.08);
      }
    },
  },
  renderBackdrop(ctx, config, bounds, helpers) {
    const { width, height, horizonY, groundTopY, groundBottomY } = bounds;
    const scale = config.pixelScale;
    const accent = config.palette.accentColor;

    // Deep rainy night-blue sky
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 40);
    skyGrad.addColorStop(0, config.palette.skyTop);
    skyGrad.addColorStop(0.6, helpers.mixHex(config.palette.skyTop, '#1A2D4F', 0.6));
    skyGrad.addColorStop(1, helpers.mixHex(config.palette.skyTop, accent, 0.14));
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, horizonY + 40);

    // Layered rainy city silhouettes & lit windows
    for (const b of helpers.buildings) {
      const bx = b.nx * width;
      const bw = b.nw * width;
      const bh = b.nh * height;
      const by = horizonY + 18 - bh;
      ctx.fillStyle =
        b.depth === 0
          ? helpers.mixHex(config.palette.skyTop, '#15233D', 0.85)
          : helpers.mixHex(config.palette.skyTop, '#0F182B', 0.9);
      ctx.fillRect(bx, by, bw, bh + 12);

      for (const win of b.windows) {
        if (!win.lit) continue;
        const wx = bx + win.rx * bw - 4;
        const wy = by + win.ry * bh - 5;
        ctx.fillStyle = win.warm
          ? helpers.hexAlpha(accent, b.depth === 0 ? 0.35 : 0.72)
          : 'rgba(175, 212, 245, 0.38)';
        ctx.fillRect(Math.round(wx), Math.round(wy), 8, 10);
      }
    }

    // Wet reflective asphalt street surface
    const asphaltGrad = ctx.createLinearGradient(0, horizonY + 14, 0, height);
    asphaltGrad.addColorStop(
      0,
      helpers.mixHex(config.palette.groundBottom, '#0A0E17', 0.55)
    );
    asphaltGrad.addColorStop(0.35, config.palette.groundBottom);
    asphaltGrad.addColorStop(
      1,
      helpers.mixHex(config.palette.groundBottom, '#0B101A', 0.45)
    );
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

    helpers.compositeFrostedText(ctx, config, width, height);

    // Vintage Hi-Bit Streetlamps + warm soft volumetric halos
    const lampScale = Math.max(3, Math.min(5, scale));
    const lampXs = [0.19, 0.81];
    for (let i = 0; i < lampXs.length; i++) {
      const lx = width * lampXs[i];
      const ly = curbY + 4;
      const facing: 1 | -1 = i === 0 ? 1 : -1;

      helpers.propCtx.clearRect(0, 0, 96, 96);
      const head = drawHiBitStreetLamp(helpers.propCtx, 48, 88, facing, accent);
      helpers.stampProp(ctx, lx, ly, lampScale, 48, 88);

      const headHdX = lx + (head.lampHeadX - 48) * lampScale;
      const headHdY = ly + (head.lampHeadY - 88) * lampScale;
      const halo = ctx.createRadialGradient(headHdX, headHdY, 6, headHdX, headHdY, 210);
      halo.addColorStop(0, helpers.hexAlpha(accent, 0.44));
      halo.addColorStop(0.45, helpers.hexAlpha(accent, 0.13));
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(headHdX, headHdY, 210, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  renderDynamic(ctx, config, bounds, frame, helpers) {
    const { width, height, groundTopY, groundBottomY } = bounds;
    const scale = config.pixelScale;
    const accent = config.palette.accentColor;
    const { simTime } = frame;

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
        const rw = (38 + frac * 68) * (0.88 + 0.12 * Math.sin(simTime * wRipple + r));
        const shift = Math.sin(simTime * wRipple + r * 0.8 + i * 2) * (4 + frac * 8);
        ctx.fillStyle = helpers.hexAlpha(accent, (1 - frac) * 0.23);
        ctx.beginPath();
        ctx.ellipse(reflX + shift, ry, rw * 0.5, 5 + frac * 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Umbrella walkers with wet-pavement reflections
    const walkers = sampleRainWalkers(
      config.themeCharacterCount,
      simTime,
      bounds,
      config.exportDuration,
      config.seamlessLoop
    );
    walkers.sort((a, b) => a.y - b.y);
    for (const w of walkers) {
      helpers.drawActorWithShadowAndReflection(
        ctx,
        w.x,
        w.y,
        scale,
        {
          pose: 'umbrella',
          facing: w.facing,
          palette: CHARACTER_OUTFITS[w.outfitIndex],
          time: simTime,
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

    helpers.drawWeatherLayer(ctx, bounds, config, simTime);
  },
};
