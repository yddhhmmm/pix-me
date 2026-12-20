import {
  detectLumberjackAudioEvents,
  evaluateLumberjackState,
} from '../diorama/lumberjack';
import {
  createSeededRng,
  evaluateParticlePosition,
  loopOmega,
} from '../diorama/simulation';
import {
  drawHiBitPine,
  drawLargeTargetPine,
  drawLogPile,
  drawLumberjackCabin,
  drawLumberjackCharacter,
  drawTreeStump,
} from '../diorama/sprites';
import type { ThemePlugin, ThemeRuntimeInstance } from './types';

export {
  detectLumberjackAudioEvents,
  evaluateLumberjackState,
  LUMBERJACK_CHOP_IMPACTS,
  LUMBERJACK_TREE_FALL_IMPACT,
  type LumberjackAudioTrigger,
} from '../diorama/lumberjack';

interface LumberjackRuntime extends ThemeRuntimeInstance {
  lastProgress: number;
}

export const lumberjackTheme: ThemePlugin = {
  id: 'lumberjack-forest',
  label: 'Lumberjack Forest',
  subtitle: 'Hutan pinus hangat · Cerita penebang kayu',
  category: 'Edukasi',
  keywords: ['lumberjack', 'penebang', 'kayu', 'hutan', 'pinus', 'kabin', 'pohon', 'cerita', 'edukasi'],
  defaultWeather: 'none',
  defaultPalette: {
    skyTop: '#36283E',
    groundBottom: '#2B3324',
    accentColor: '#F6B965',
  },
  defaultCharacterCount: 1,
  minCharacters: 1,
  maxCharacters: 1,
  fixedStoryCharacterLabel: '1 (Cerita)',
  defaultFrostedText: '',
  isStoryLoop: true,
  bgmPrompt:
    'Relaxed cozy woodland folk lo-fi loop, gentle fingerstyle acoustic guitar, warm wooden marimba and soft flute pad, golden morning pine forest cabin atmosphere, peaceful rustic charm, 78 BPM, seamless loop, instrumental',
  audio: {
    harmony: {
      // Relaxed woodland folk Dmaj9 -> Bm7 -> Gmaj7 -> A6
      chords: [
        [50, 57, 61, 64, 66],
        [47, 54, 57, 62, 66],
        [43, 50, 54, 59, 62],
        [45, 52, 57, 61, 66],
      ],
      melodyScale: [62, 64, 66, 69, 71, 74, 76],
      stepMs: 780,
      filterCutoff: 1200,
      padType: 'triangle',
      pluckType: 'triangle',
      padGain: 0.105,
      pluckGain: 0.115,
      pluckDuration: 0.95,
      harmonicGain: 0.12,
      shouldPluck: (beatInBar) => beatInBar !== 3 || Math.random() > 0.35,
      selectMelodyIndex: (_beatInBar, chordIdx, step, scaleLen) =>
        (step * 3 + chordIdx * 2 + (Math.random() > 0.6 ? 1 : 0)) % scaleLen,
    },
    ambientBed: {
      filterType: 'bandpass',
      frequency: 520,
      q: 0.95,
      lfoFrequency: 0.18,
      lfoGain: 130,
      gain: 0.22,
    },
    tickAmbientSfx: (sfx) => {
      // Occasional gentle distant woodland bird chirp
      if (Math.random() < 0.14) {
        const osc = sfx.ctx.createOscillator();
        const g = sfx.ctx.createGain();
        const startF = 1650 + Math.random() * 350;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(startF, sfx.now);
        osc.frequency.exponentialRampToValueAtTime(startF * 1.32, sfx.now + 0.065);
        osc.frequency.exponentialRampToValueAtTime(startF * 1.08, sfx.now + 0.14);
        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(0.022, sfx.now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.16);
        osc.connect(g);
        g.connect(sfx.sfxBus);
        osc.start(sfx.now);
        osc.stop(sfx.now + 0.17);
      }
    },
    handleAudioEvent: (event, sfx) => {
      const amp = Math.max(0.4, Math.min(1.2, event.intensity));

      if (event.kind === 'axe_hit') {
        // 1. Punchy woody body knock ("duk")
        const osc = sfx.ctx.createOscillator();
        const g = sfx.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220 + Math.random() * 25, sfx.now);
        osc.frequency.exponentialRampToValueAtTime(84, sfx.now + 0.09);
        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(0.36 * amp, sfx.now + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.11);
        osc.connect(g);
        g.connect(sfx.sfxBus);
        osc.start(sfx.now);
        osc.stop(sfx.now + 0.12);

        // 2. Crisp resonant wood-chip bite ("tak")
        sfx.playFilteredBurst(
          sfx.now,
          0.055,
          'bandpass',
          760 + Math.random() * 140,
          2.6,
          0.34 * amp
        );
        sfx.playFilteredBurst(sfx.now + 0.012, 0.04, 'bandpass', 1650, 1.8, 0.16 * amp);
        return;
      }

      if (event.kind === 'tree_fall') {
        // 1. Timber crackle/whoosh ("brrrk")
        sfx.playFilteredBurst(sfx.now, 0.28, 'bandpass', 480, 1.1, 0.32 * amp);
        sfx.playFilteredBurst(sfx.now + 0.03, 0.36, 'lowpass', 780, 0.7, 0.28 * amp);

        // 2. Deep cushioned forest floor impact ("thud")
        const sub = sfx.ctx.createOscillator();
        const subGain = sfx.ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(118, sfx.now + 0.01);
        sub.frequency.exponentialRampToValueAtTime(36, sfx.now + 0.34);
        subGain.gain.setValueAtTime(0.0001, sfx.now);
        subGain.gain.linearRampToValueAtTime(0.48 * amp, sfx.now + 0.015);
        subGain.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.42);
        sub.connect(subGain);
        subGain.connect(sfx.sfxBus);
        sub.start(sfx.now);
        sub.stop(sfx.now + 0.45);
      }
    },
  },
  createRuntimeState(): LumberjackRuntime {
    const runtime: LumberjackRuntime = {
      lastProgress: -1,
      resetClock() {
        runtime.lastProgress = -1;
      },
    };
    return runtime;
  },
  renderBackdrop(ctx, config, bounds, helpers) {
    const { width, height, horizonY, groundTopY, groundBottomY } = bounds;
    const scale = config.pixelScale;
    const propScale = Math.max(3, scale);
    const accent = config.palette.accentColor;

    // 1. Soft Golden-Amber Morning/Afternoon Forest Sky
    const forestSky = ctx.createLinearGradient(0, 0, 0, horizonY + 35);
    forestSky.addColorStop(0, config.palette.skyTop);
    forestSky.addColorStop(0.42, helpers.mixHex(config.palette.skyTop, '#8E5A5E', 0.48));
    forestSky.addColorStop(0.78, helpers.mixHex('#D88B5A', accent, 0.52));
    forestSky.addColorStop(1, helpers.mixHex('#F6CF8C', accent, 0.58));
    ctx.fillStyle = forestSky;
    ctx.fillRect(0, 0, width, horizonY + 35);

    // Soft warm low sun glow on left-upper canopy horizon
    const sunX = width * 0.24;
    const sunY = horizonY * 0.54;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 16, sunX, sunY, width * 0.62);
    sunGlow.addColorStop(0, helpers.hexAlpha('#FFF1C6', 0.52));
    sunGlow.addColorStop(0.35, helpers.hexAlpha(accent, 0.28));
    sunGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, width, horizonY + 120);

    // Distant hazy woodland mountain silhouettes
    helpers.drawMountainRidge(
      ctx,
      width,
      horizonY + 10,
      86,
      58,
      24,
      0.0044,
      0.7,
      helpers.mixHex(config.palette.skyTop, '#534556', 0.5)
    );
    helpers.drawMountainRidge(
      ctx,
      width,
      horizonY + 16,
      34,
      40,
      18,
      0.0068,
      2.3,
      helpers.mixHex(config.palette.groundBottom, '#26342A', 0.58)
    );

    // Subtle misty forest backdrop band behind treeline
    const mistGrad = ctx.createLinearGradient(0, horizonY - 40, 0, horizonY + 60);
    mistGrad.addColorStop(0, 'rgba(255, 226, 172, 0)');
    mistGrad.addColorStop(0.55, helpers.hexAlpha(accent, 0.22));
    mistGrad.addColorStop(1, 'rgba(255, 226, 172, 0)');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, horizonY - 40, width, 100);

    // 2. Warm Mossy Forest Clearing Floor
    const groundGrad = ctx.createLinearGradient(0, horizonY + 10, 0, height);
    groundGrad.addColorStop(
      0,
      helpers.mixHex(config.palette.groundBottom, '#3B4A2F', 0.45)
    );
    groundGrad.addColorStop(0.45, config.palette.groundBottom);
    groundGrad.addColorStop(
      1,
      helpers.mixHex(config.palette.groundBottom, '#171E14', 0.58)
    );
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, horizonY + 10, width, height - horizonY);

    // Warm sunlit clearing center patch & winding dirt footpath
    const pathY = groundTopY + (groundBottomY - groundTopY) * 0.56;
    const clearingGlow = ctx.createRadialGradient(
      width * 0.54,
      pathY,
      20,
      width * 0.54,
      pathY,
      width * 0.46
    );
    clearingGlow.addColorStop(0, helpers.hexAlpha('#C49C5C', 0.22));
    clearingGlow.addColorStop(0.55, helpers.hexAlpha('#6E7C44', 0.12));
    clearingGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = clearingGlow;
    ctx.fillRect(0, horizonY + 10, width, height - horizonY);

    // Soft packed dirt trail from cabin porch (left) to target pine (right)
    ctx.save();
    ctx.fillStyle = helpers.hexAlpha('#6E5238', 0.46);
    ctx.beginPath();
    ctx.ellipse(width * 0.5, pathY + 10, width * 0.31, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = helpers.hexAlpha('#8A6A49', 0.34);
    ctx.beginPath();
    ctx.ellipse(width * 0.5, pathY + 8, width * 0.25, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Subtle crisp Hi-Bit grass tufts & wildflowers
    const grassRng = createSeededRng(7712);
    ctx.save();
    for (let i = 0; i < 42; i++) {
      const gx = width * (0.06 + grassRng() * 0.88);
      const gy = groundTopY + grassRng() * (groundBottomY - groundTopY);
      if (Math.abs(gy - pathY) < 42 && gx > width * 0.2 && gx < width * 0.8) continue;
      ctx.fillStyle = grassRng() > 0.45 ? '#4C6438' : '#384D2C';
      ctx.fillRect(Math.round(gx), Math.round(gy), scale, scale * 2);
      ctx.fillRect(
        Math.round(gx + scale),
        Math.round(gy + scale * 0.5),
        scale,
        scale * 1.5
      );
      if (grassRng() > 0.78) {
        ctx.fillStyle = accent;
        ctx.fillRect(Math.round(gx), Math.round(gy - scale), scale, scale);
      }
    }
    ctx.restore();

    // 3. Background Hi-Bit Pine Forest Treeline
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
      helpers.propCtx.clearRect(0, 0, 96, 96);
      drawHiBitPine(helpers.propCtx, 48, 86, p.h, false, '#1A2D24', '#2C4936');
      helpers.stampProp(ctx, width * p.nx, horizonY + p.dy, propScale);
    }

    // 4. Cozy Lumberjack Wooden Cabin on the left side of the clearing
    const cabinX = width * 0.19;
    const cabinY = pathY - 14;
    const cabinGlow = ctx.createRadialGradient(
      cabinX - 18,
      cabinY - 26,
      10,
      cabinX,
      cabinY,
      195
    );
    cabinGlow.addColorStop(0, helpers.hexAlpha(accent, 0.34));
    cabinGlow.addColorStop(0.55, helpers.hexAlpha(accent, 0.1));
    cabinGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cabinGlow;
    ctx.beginPath();
    ctx.arc(cabinX, cabinY - 12, 195, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(10, 14, 10, 0.38)';
    ctx.beginPath();
    ctx.ellipse(cabinX + 10, cabinY + 6, 92, 22, 0.08, 0, Math.PI * 2);
    ctx.fill();

    helpers.propCtx.clearRect(0, 0, 96, 96);
    drawLumberjackCabin(helpers.propCtx, 48, 86, accent);
    helpers.stampProp(ctx, cabinX, cabinY, Math.max(4.1, scale * 1.05));

    // 5. Soft Diagonal Volumetric God Rays
    ctx.save();
    const rayAngles = [
      { xTop: width * 0.05, wTop: 90, xBot: width * 0.36, wBot: 170, alpha: 0.1 },
      { xTop: width * 0.24, wTop: 110, xBot: width * 0.64, wBot: 220, alpha: 0.11 },
      { xTop: width * 0.48, wTop: 75, xBot: width * 0.88, wBot: 160, alpha: 0.08 },
    ];
    for (const ray of rayAngles) {
      const rGrad = ctx.createLinearGradient(ray.xTop, 0, ray.xBot, height * 0.88);
      rGrad.addColorStop(0, helpers.hexAlpha('#FFF0C4', ray.alpha));
      rGrad.addColorStop(0.65, helpers.hexAlpha(accent, ray.alpha * 0.55));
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

    helpers.compositeFrostedText(ctx, config, width, height);
  },
  renderDynamic(ctx, config, bounds, frame, helpers, runtimeRaw) {
    const runtime = runtimeRaw as LumberjackRuntime;
    const { width, height, groundTopY, groundBottomY } = bounds;
    const scale = config.pixelScale;
    const accent = config.palette.accentColor;
    const { simTime, onAudioTrigger } = frame;

    const progress = (((simTime / config.exportDuration) % 1) + 1) % 1;
    const state = evaluateLumberjackState(progress, config.exportDuration, bounds);

    if (runtime.lastProgress >= 0 && !config.isPaused && onAudioTrigger) {
      const events = detectLumberjackAudioEvents(runtime.lastProgress, progress);
      for (const evt of events) {
        onAudioTrigger(evt);
      }
    }
    runtime.lastProgress = progress;

    ctx.save();
    if (Math.abs(state.cameraShakeX) > 0.1 || Math.abs(state.cameraShakeY) > 0.1) {
      ctx.translate(state.cameraShakeX, state.cameraShakeY);
    }

    // 1. Cozy Cabin Chimney Smoke Wisps
    const pathY = groundTopY + (groundBottomY - groundTopY) * 0.56;
    const cabinScale = Math.max(4.1, scale * 1.05);
    const chimneyX = width * 0.19 - 12 * cabinScale;
    const chimneyY = pathY - 14 - 40 * cabinScale;
    const wSmoke = loopOmega(1.15, config.exportDuration, config.seamlessLoop);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    for (let s = 0; s < 5; s++) {
      const cycle = (((simTime * 0.19 + s / 5) % 1) + 1) % 1;
      const sx =
        chimneyX +
        Math.sin(simTime * wSmoke + s * 1.4) * (10 + cycle * 28) +
        cycle * 24;
      const sy = chimneyY - 6 - cycle * 145;
      const sr = 16 + cycle * 36;
      ctx.globalAlpha = Math.sin(cycle * Math.PI) * 0.25;
      ctx.drawImage(helpers.smokeCanvas, sx - sr, sy - sr, sr * 2, sr * 2);
    }
    ctx.restore();

    // 2. Cabin Porch Firewood Pile
    helpers.propCtx.clearRect(0, 0, 96, 96);
    drawLogPile(helpers.propCtx, 48, 86, state.cabinLogsAdded ? 3 : 2);
    helpers.stampProp(ctx, state.woodpileX, state.charY - 6, scale);

    // 3. Target Pine Tree Stump
    if (state.stumpVisible) {
      ctx.save();
      ctx.fillStyle = 'rgba(12, 16, 10, 0.34)';
      ctx.beginPath();
      ctx.ellipse(state.treeBaseX + 6, state.treeBaseY + 2, 26, 8, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      helpers.propCtx.clearRect(0, 0, 96, 96);
      drawTreeStump(helpers.propCtx, 48, 86);
      helpers.stampProp(ctx, state.treeBaseX, state.treeBaseY, Math.max(3.5, scale));
    }

    // 4. Cut Felled Log Stack
    if (state.felledLogsVisible && state.felledLogsAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = state.felledLogsAlpha;
      helpers.propCtx.clearRect(0, 0, 96, 96);
      drawLogPile(helpers.propCtx, 48, 86, 2);
      helpers.stampProp(
        ctx,
        state.treeBaseX + 36,
        state.treeBaseY + 8,
        Math.max(3.5, scale)
      );
      ctx.restore();
    }

    // 5. Majestic Target Hi-Bit Pine Tree
    if (state.treeOpacity > 0.01) {
      const treeScale = Math.max(4.3, scale * 1.15);
      const notchLevel =
        state.phase === 'chop'
          ? Math.min(5, state.chopIndex + (state.chopImpact > 0.1 ? 1 : 0))
          : state.phase === 'tree_fall'
            ? 5
            : 0;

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

      if (state.regrowGlow > 0.01) {
        helpers.drawSoftGlow(
          ctx,
          state.treeBaseX,
          state.treeBaseY - 40 * state.treeScaleY,
          85,
          accent,
          state.regrowGlow * 0.36
        );
      }

      helpers.treeCtx.clearRect(0, 0, 96, 96);
      helpers.treeCtx.imageSmoothingEnabled = false;
      drawLargeTargetPine(helpers.treeCtx, 48, 86, notchLevel);

      ctx.save();
      ctx.globalAlpha = state.treeOpacity;
      ctx.imageSmoothingEnabled = false;
      ctx.translate(state.treeBaseX + state.treeShakeX, state.treeBaseY);
      ctx.rotate(state.treeFallAngle);
      ctx.scale(1, state.treeScaleY);
      ctx.drawImage(
        helpers.treeCanvas,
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
        const seedAngle =
          -2.6 + (i / 8) * 1.9 + Math.sin(state.chopIndex * 3.1 + i) * 0.25;
        const speed = 44 + (i % 3) * 28;
        const pxX = originX + Math.cos(seedAngle) * speed * burstT;
        const pxY = originY + Math.sin(seedAngle) * speed * burstT + 95 * burstT * burstT;
        const sz = Math.max(3, Math.round(scale * (i % 2 === 0 ? 1.15 : 0.85)));
        ctx.globalAlpha = state.chopImpact;
        ctx.fillStyle = i % 3 === 0 ? '#F2D6A2' : i % 3 === 1 ? '#B87E4E' : '#4C8456';
        ctx.fillRect(Math.round(pxX), Math.round(pxY), sz, sz);
      }
      for (let n = 0; n < 7; n++) {
        const nx = state.treeBaseX + (n - 3) * 24 + Math.sin(burstT * 8 + n) * 10;
        const ny = state.treeBaseY - 125 - (n % 3) * 26 + burstT * 110;
        ctx.globalAlpha = state.chopImpact * 0.9;
        ctx.fillStyle = n % 2 === 0 ? '#5F9658' : '#356644';
        ctx.fillRect(
          Math.round(nx),
          Math.round(ny),
          Math.max(3, scale),
          Math.max(2, Math.round(scale * 0.7))
        );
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
        ctx.drawImage(helpers.smokeCanvas, dx - dr, dy - dr, dr * 2, dr * 2);
      }
      ctx.restore();
    }

    // 8. Hi-Bit Lumberjack Character
    const sw = 56;
    const sh = 56;
    const ox = 28;
    const oy = 46;

    helpers.spriteCtx.clearRect(0, 0, sw, sh);
    helpers.spriteCtx.imageSmoothingEnabled = false;
    drawLumberjackCharacter(helpers.spriteCtx, ox, oy, {
      pose: state.pose,
      facing: state.facing,
      time: simTime,
      walkPhase: state.walkPhase,
      axeSwingAngle: state.axeSwingAngle,
      carryLogs: state.carryLogs,
    });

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

    helpers.drawSoftGlow(ctx, state.charX, state.charY - 12 * scale, 22 * scale, accent, 0.2);

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      helpers.spriteCanvas,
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

    // 9. Gentle Drifting Golden Sunlit Forest Dust Motes
    const wMote = loopOmega(1.4, config.exportDuration, config.seamlessLoop);
    helpers.ensureGlowSprite(accent);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    for (let m = 0; m < 14; m++) {
      const p = helpers.weatherParticles[m];
      const pos = evaluateParticlePosition(
        p,
        simTime * 0.45,
        'embers',
        config.exportDuration,
        config.seamlessLoop
      );
      const mx = pos.x * width;
      const my = height * (0.14 + pos.y * 0.72);
      const pulse = 0.35 + 0.65 * Math.sin(simTime * wMote + p.phase);
      const mr = 8 + p.depth * 8;
      ctx.globalAlpha = 0.24 * pulse;
      ctx.drawImage(helpers.glowCanvas, mx - mr, my - mr, mr * 2, mr * 2);
      ctx.globalAlpha = 0.55 * pulse;
      ctx.fillStyle = '#FFF5CC';
      ctx.fillRect(
        Math.round(mx),
        Math.round(my),
        Math.max(2, Math.round(scale * 0.65)),
        Math.max(2, Math.round(scale * 0.65))
      );
    }
    ctx.restore();

    helpers.drawWeatherLayer(ctx, bounds, config, simTime);
    ctx.restore();

    return {
      lumberjackPhase: state.phase,
      lumberjackProgress: progress,
    };
  },
};
