import { evaluateOilRigCamera } from '../diorama/oilRig';
import {
  OilRigSceneLayer,
  renderOilRigStaticBackdrop,
} from '../diorama/oilRigRenderer';
import { OIL_RIG_CAMERA_OPTIONS } from '../diorama/types';
import type { ThemePlugin, ThemeRuntimeInstance } from './types';

export {
  detectOilRigAudioEvents,
  evaluateOilRigCamera,
  evaluateOilRigState,
  OIL_RIG_BREAKTHROUGH_POINT,
  sampleUnderwaterActors,
  type OilRigAudioTrigger,
  type OilRigCameraTransform,
  type OilRigContinuousAudio,
} from '../diorama/oilRig';

interface OilRigRuntime extends ThemeRuntimeInstance {
  layer: OilRigSceneLayer;
}

export const offshoreOilRigTheme: ThemePlugin = {
  id: 'offshore-oil-rig',
  label: 'Offshore Oil Rig',
  subtitle: 'Pengeboran laut dalam · Penampang vertikal',
  category: 'Edukasi',
  keywords: [
    'offshore',
    'oil',
    'rig',
    'minyak',
    'pengeboran',
    'laut',
    'reservoir',
    'flare',
    'rov',
    'edukasi',
    'energi',
  ],
  defaultWeather: 'none',
  defaultPalette: {
    skyTop: '#0D1524',
    groundBottom: '#072238',
    accentColor: '#F5A63B',
  },
  defaultCharacterCount: 3,
  minCharacters: 1,
  maxCharacters: 4,
  defaultFrostedText: '',
  isStoryLoop: true,
  cameraModes: OIL_RIG_CAMERA_OPTIONS,
  defaultCameraMode: 'full-cycle',
  bgmPrompt:
    'Deep atmospheric modern industrial maritime ambient loop, warm low-pass analog synth pads, subtle hypnotic rhythmic sub pulse, distant ocean twilight offshore oil platform mood, calm cinematic documentary soundtrack, 80 BPM, seamless loop, instrumental only',
  audio: {
    harmony: {
      // Deep modern industrial-maritime ambient Em9 -> Cmaj7 -> Am9 -> Bsus4
      chords: [
        [40, 47, 54, 55, 59],
        [36, 48, 52, 55, 59],
        [45, 52, 55, 59, 60],
        [47, 54, 57, 59, 64],
      ],
      melodyScale: [52, 55, 59, 62, 64, 67, 71],
      stepMs: 750,
      filterCutoff: 840,
      padType: 'triangle',
      pluckType: 'sine',
      padGain: 0.155,
      pluckGain: 0.085,
      pluckDuration: 0.68,
      harmonicGain: 0.12,
      shouldPluck: () => true,
      selectMelodyIndex: (beatInBar, chordIdx, _step, scaleLen) =>
        beatInBar === 0 ? 0 : (chordIdx + beatInBar) % scaleLen,
    },
    ambientBed: {
      filterType: 'lowpass',
      frequency: 240,
      q: 0.9,
      lfoFrequency: 0.12,
      lfoGain: 95,
      gain: 0.44,
    },
    enableMachineryDrone: true,
    tickAmbientSfx: (sfx) => {
      const drillLevel = sfx.continuous.drillLevel ?? 0;
      const pumpLevel = sfx.continuous.pumpLevel ?? 0;

      // Phase 1-2 / Scene 2: rhythmic mechanical rock-grinding rotary drill pulse texture
      if (drillLevel > 0.15) {
        sfx.playFilteredBurst(
          sfx.now,
          0.14,
          'bandpass',
          240 + Math.random() * 90,
          2.1,
          0.11 * drillLevel
        );
      }
      // Phase 3 / Scene 3-4: smooth rhythmic hydraulic oil pump chug-whoosh
      if (pumpLevel > 0.15) {
        sfx.playFilteredBurst(
          sfx.now,
          0.22,
          'lowpass',
          320 + Math.random() * 60,
          1.4,
          0.14 * pumpLevel
        );
      }
      // Subtle underwater rising air bubble blips
      if (Math.random() < 0.25) {
        const osc = sfx.ctx.createOscillator();
        const g = sfx.ctx.createGain();
        const base = 320 + Math.random() * 240;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base, sfx.now);
        osc.frequency.exponentialRampToValueAtTime(base * 1.6, sfx.now + 0.06);
        g.gain.setValueAtTime(0.0001, sfx.now);
        g.gain.linearRampToValueAtTime(0.024, sfx.now + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.075);
        osc.connect(g);
        g.connect(sfx.sfxBus);
        osc.start(sfx.now);
        osc.stop(sfx.now + 0.08);
      }
    },
    handleAudioEvent: (event, sfx) => {
      if (event.kind !== 'reservoir_breach') return;

      // 1. Deep muffled underwater bedrock breakthrough thump
      const sub = sfx.ctx.createOscillator();
      const g = sfx.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(98, sfx.now);
      sub.frequency.exponentialRampToValueAtTime(32, sfx.now + 0.42);
      g.gain.setValueAtTime(0.0001, sfx.now);
      g.gain.linearRampToValueAtTime(0.42 * event.intensity, sfx.now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, sfx.now + 0.48);
      sub.connect(g);
      g.connect(sfx.sfxBus);
      sub.start(sfx.now);
      sub.stop(sfx.now + 0.5);

      // 2. Pressurized underwater gas bubble rush
      sfx.playFilteredBurst(sfx.now + 0.04, 0.52, 'bandpass', 420, 1.3, 0.24);
      for (let b = 0; b < 5; b++) {
        const t = sfx.now + 0.06 + b * 0.075;
        const osc = sfx.ctx.createOscillator();
        const bg = sfx.ctx.createGain();
        const f0 = 260 + b * 65 + Math.random() * 60;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f0, t);
        osc.frequency.exponentialRampToValueAtTime(f0 * 1.7, t + 0.065);
        bg.gain.setValueAtTime(0.0001, t);
        bg.gain.linearRampToValueAtTime(0.045, t + 0.01);
        bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
        osc.connect(bg);
        bg.connect(sfx.sfxBus);
        osc.start(t);
        osc.stop(t + 0.08);
      }
    },
  },
  createRuntimeState(): OilRigRuntime {
    const layer = new OilRigSceneLayer();
    return {
      layer,
      resetClock() {
        layer.resetClock();
      },
    };
  },
  getCameraTransform(config, simTime, width, height) {
    const progress = ((simTime / config.exportDuration) % 1 + 1) % 1;
    const cam = evaluateOilRigCamera(
      config.oilRigCameraMode,
      progress,
      width,
      height
    );
    return { zoom: cam.zoom, tx: cam.tx, ty: cam.ty };
  },
  renderBackdrop(ctx, config, bounds, helpers) {
    renderOilRigStaticBackdrop(
      ctx,
      config,
      bounds.width,
      bounds.height,
      helpers.compositeFrostedText
    );
  },
  renderDynamic(ctx, config, bounds, frame, helpers, runtimeRaw) {
    const runtime = runtimeRaw as OilRigRuntime;
    const { width, height } = bounds;
    const { simTime, onAudioTrigger, onContinuousAudio } = frame;

    const rig = runtime.layer.renderDynamic(
      ctx,
      width,
      height,
      config,
      simTime,
      {
        drawSoftGlow: helpers.drawSoftGlow,
        smokeCanvas: helpers.smokeCanvas,
        drawTwinklingStars: (alpha) =>
          helpers.drawTwinklingStars(
            ctx,
            { ...bounds, horizonY: Math.round(height * 0.35) },
            simTime,
            config.exportDuration,
            config.seamlessLoop,
            alpha
          ),
        drawWeatherLayer: () =>
          helpers.drawWeatherLayer(ctx, bounds, config, simTime),
      },
      onAudioTrigger,
      onContinuousAudio
    );

    return {
      oilRigPhase: rig.phase,
      oilRigProgress: rig.progress,
    };
  },
};
