import { loopOmega, sampleCozyNightActors } from '../diorama/simulation';
import { CHARACTER_OUTFITS } from '../diorama/types';
import type { ThemePlugin } from './types';

export const cozyNightTheme: ThemePlugin = {
  id: 'cozy-night',
  label: 'Cozy Night',
  subtitle: 'Siluet kota hangat · Uap & kunang-kunang',
  category: 'Ambient',
  keywords: ['cozy', 'night', 'malam', 'kota', 'kunang', 'uap', 'lampu', 'teras', 'hangat'],
  defaultWeather: 'embers',
  defaultPalette: {
    skyTop: '#13111E',
    groundBottom: '#211A29',
    accentColor: '#F8D46A',
  },
  defaultCharacterCount: 3,
  minCharacters: 1,
  maxCharacters: 6,
  defaultFrostedText: '',
  bgmPrompt:
    'Dreamy cozy midnight city rooftop ambient lo-fi loop, soft muffled Rhodes chords, delicate kalimba plucks, warm low-pass synth pad, peaceful firefly night atmosphere, 70 BPM, seamless loop, instrumental',
  audio: {
    harmony: {
      // Peaceful lo-fi Fmaj9 -> Dm9 -> Bbmaj7 -> C9
      chords: [
        [41, 48, 52, 55, 60],
        [50, 57, 60, 64, 69],
        [46, 53, 57, 62, 65],
        [48, 55, 58, 62, 64],
      ],
      melodyScale: [65, 67, 69, 72, 74, 77],
      stepMs: 1020,
      filterCutoff: 900,
      padType: 'sine',
      pluckType: 'sine',
      padGain: 0.145,
      pluckGain: 0.08,
      pluckDuration: 0.95,
      harmonicGain: 0.12,
      shouldPluck: (beatInBar) =>
        beatInBar === 0 || beatInBar === 2 || (beatInBar === 3 && Math.random() > 0.45),
      selectMelodyIndex: (_beatInBar, chordIdx, step, scaleLen) =>
        (step * 3 + chordIdx * 2 + (Math.random() > 0.6 ? 1 : 0)) % scaleLen,
    },
    ambientBed: {
      filterType: 'lowpass',
      frequency: 300,
      q: 0.7,
      lfoFrequency: 0.1,
      lfoGain: 45,
      gain: 0.14,
    },
    tickAmbientSfx: (sfx) => {
      // Gentle evening crickets
      if (Math.random() < 0.26) {
        for (let p = 0; p < 3; p++) {
          const t = sfx.now + p * 0.055;
          const osc = sfx.ctx.createOscillator();
          const g = sfx.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(3850 + Math.random() * 120, t);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.014, t + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);
          osc.connect(g);
          g.connect(sfx.sfxBus);
          osc.start(t);
          osc.stop(t + 0.048);
        }
      }
      // Occasional delicate wind chime
      if (Math.random() < 0.09) {
        const chimeNotes = [1046.5, 1174.7, 1318.5, 1568.0, 1760.0];
        const f = chimeNotes[Math.floor(Math.random() * chimeNotes.length)];
        const osc = sfx.ctx.createOscillator();
        const g = sfx.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, sfx.now);
        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(0.026, sfx.now + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 1.4);
        osc.connect(g);
        g.connect(sfx.sfxBus);
        osc.start(sfx.now);
        osc.stop(sfx.now + 1.45);
      }
    },
  },
  renderBackdrop(ctx, config, bounds, helpers) {
    const { width, height, horizonY, groundTopY, groundBottomY } = bounds;
    const accent = config.palette.accentColor;

    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 40);
    skyGrad.addColorStop(0, config.palette.skyTop);
    skyGrad.addColorStop(0.65, helpers.mixHex(config.palette.skyTop, '#241B2D', 0.65));
    skyGrad.addColorStop(1, helpers.mixHex(config.palette.skyTop, accent, 0.16));
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, horizonY + 40);

    helpers.drawCrescentMoon(ctx, bounds, '#FAEBC8');

    // Warm Townhouse Silhouettes & Softly Glowing Apartment Windows
    for (const b of helpers.buildings) {
      const bx = b.nx * width;
      const bw = b.nw * width;
      const bh = b.nh * height;
      const by = horizonY + 26 - bh;
      ctx.fillStyle =
        b.depth === 0
          ? helpers.mixHex(config.palette.skyTop, '#1E1727', 0.85)
          : helpers.mixHex(config.palette.skyTop, '#15101D', 0.92);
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
          wg.addColorStop(0, helpers.hexAlpha(accent, 0.25));
          wg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = wg;
          ctx.beginPath();
          ctx.arc(wx + 5, wy + 6, 36, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = helpers.hexAlpha(
          win.warm ? accent : '#FFE9B8',
          b.depth === 0 ? 0.42 : 0.88
        );
        ctx.fillRect(Math.round(wx), Math.round(wy), 10, 12);
      }
    }

    // Warm Courtyard / Rooftop Terrace Foreground
    const terraceGrad = ctx.createLinearGradient(0, horizonY + 22, 0, height);
    terraceGrad.addColorStop(
      0,
      helpers.mixHex(config.palette.groundBottom, '#120D18', 0.4)
    );
    terraceGrad.addColorStop(0.5, config.palette.groundBottom);
    terraceGrad.addColorStop(
      1,
      helpers.mixHex(config.palette.groundBottom, '#0C0912', 0.55)
    );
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

    helpers.compositeFrostedText(ctx, config, width, height);

    // Hanging fairy light wire
    ctx.strokeStyle = 'rgba(25, 20, 32, 0.78)';
    ctx.lineWidth = 2;
    const wireY = horizonY - 26;
    ctx.beginPath();
    ctx.moveTo(0, wireY);
    ctx.quadraticCurveTo(width * 0.5, wireY + 76, width, wireY + 6);
    ctx.stroke();
  },
  renderDynamic(ctx, config, bounds, frame, helpers) {
    const { width, height, horizonY } = bounds;
    const scale = config.pixelScale;
    const accent = config.palette.accentColor;
    const { simTime } = frame;

    helpers.drawTwinklingStars(
      ctx,
      bounds,
      simTime,
      config.exportDuration,
      config.seamlessLoop,
      0.85
    );

    // Rising gentle steam wisps from rooftop chimneys
    const wSteam = loopOmega(1.1, config.exportDuration, config.seamlessLoop);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    for (const b of helpers.buildings) {
      if (!b.hasChimney) continue;
      const chX = b.nx * width + b.nw * width * 0.72;
      const chY = horizonY + 26 - b.nh * height - 14;
      for (let s = 0; s < 4; s++) {
        const cycle = (((simTime * 0.16 + s / 4 + b.nx) % 1) + 1) % 1;
        const sx =
          chX + Math.sin(simTime * wSteam + s * 1.5 + b.nx * 5) * (8 + cycle * 20);
        const sy = chY - 6 - cycle * 120;
        const sr = 16 + cycle * 36;
        ctx.globalAlpha = Math.sin(cycle * Math.PI) * 0.24;
        ctx.drawImage(helpers.smokeCanvas, sx - sr, sy - sr, sr * 2, sr * 2);
      }
    }
    ctx.restore();

    // Softly pulsing warm fairy string bulbs
    const wireY = horizonY - 26;
    const bulbs = 11;
    const wBulb = loopOmega(2.1, config.exportDuration, config.seamlessLoop);
    helpers.ensureGlowSprite(accent);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    for (let i = 1; i < bulbs; i++) {
      const t = i / bulbs;
      const bx = width * t;
      const by =
        wireY * (1 - t) * (1 - t) +
        2 * (1 - t) * t * (wireY + 76) +
        t * t * (wireY + 6);
      const pulse = 0.78 + 0.22 * Math.sin(simTime * wBulb + i * 0.9);
      const r = 34;
      ctx.globalAlpha = 0.42 * pulse;
      ctx.drawImage(helpers.glowCanvas, bx - r, by + 4 - r, r * 2, r * 2);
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
      simTime,
      bounds,
      config.exportDuration,
      config.seamlessLoop
    );
    actors.sort((a, b) => a.y - b.y);
    for (const actor of actors) {
      helpers.drawActorWithShadowAndReflection(
        ctx,
        actor.x,
        actor.y,
        scale,
        {
          pose: actor.walking ? 'walk' : 'idle',
          facing: actor.facing,
          palette: CHARACTER_OUTFITS[actor.outfitIndex],
          time: simTime,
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

    helpers.drawWeatherLayer(ctx, bounds, config, simTime);
  },
};
