import type { LumberjackAudioTrigger } from './lumberjack';
import type { OilRigAudioTrigger, OilRigContinuousAudio } from './oilRig';
import type { ActiveScene, AudioConfig, ThemeId } from './types';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface ThemeHarmony {
  chords: number[][]; // 4-bar cozy chord progression (MIDI notes)
  melodyScale: number[]; // warm pentatonic melody notes
  stepMs: number;
  filterCutoff: number;
  padType: OscillatorType;
  pluckType: OscillatorType;
  padGain: number;
  pluckGain: number;
}

const THEME_HARMONIES: Record<ThemeId, ThemeHarmony> = {
  'winter-ice': {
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
  },
  'rainy-street': {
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
  },
  'sunset-campfire': {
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
  },
  'cozy-night': {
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
  },
  'lumberjack-forest': {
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
  },
  'offshore-oil-rig': {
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
  },
};

/**
 * Complete Web Audio API Studio Engine:
 * - Procedural warm lo-fi / cozy pentatonic ambient synthesizer per theme
 * - Theme-synchronized ambient SFX beds + frame-accurate one-shot SFX (axe chop & tree fall)
 * - Custom BGM file (MP3/WAV) seamless loop player (auto-overrides built-in music, preserves SFX)
 * - Dual bus routing: Preview speakers (with instant Mute/Unmute) + MediaStreamAudioDestinationNode
 *   so ALL audio (music + custom BGM + SFX) is automatically muxed into exported video!
 */
export class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private masterMix: GainNode | null = null;
  private previewGain: GainNode | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;

  private musicBus: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private sfxBus: GainNode | null = null;
  private customBgmBus: GainNode | null = null;

  private pinkNoiseBuffer: AudioBuffer | null = null;
  private ambientNoiseSource: AudioBufferSourceNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private windLfo: OscillatorNode | null = null;
  private windLfoGain: GainNode | null = null;

  // Dedicated Offshore Oil Rig underwater muffled machinery / drill / pump bus
  private rigDroneOsc: OscillatorNode | null = null;
  private rigDroneGain: GainNode | null = null;
  private drillOsc: OscillatorNode | null = null;
  private drillGain: GainNode | null = null;
  private pumpOsc: OscillatorNode | null = null;
  private pumpGain: GainNode | null = null;
  private oilRigDrillLevel: number = 0;
  private oilRigPumpLevel: number = 0;

  private customBgmBuffer: AudioBuffer | null = null;
  private customBgmSource: AudioBufferSourceNode | null = null;

  private musicTimerId: number = 0;
  private sfxTimerId: number = 0;
  private musicStep: number = 0;

  private currentTheme: ThemeId = 'winter-ice';
  private currentWinterScene: ActiveScene = 'kite';
  private isPaused: boolean = false;
  private config: AudioConfig = {
    musicEnabled: true,
    musicVolume: 0.4,
    sfxEnabled: true,
    sfxVolume: 0.6,
    customBgmVolume: 0.55,
    customBgmName: null,
    isMuted: false,
  };

  private createPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;
    }
    // Tiny crossfade at loop seam so 3s noise buffer loops without clicks
    const fade = 1024;
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[i] = data[i] * t + data[length - fade + i] * (1 - t);
    }
    return buffer;
  }

  public initIfNeeded(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Master mix + gentle limiter/compressor so layers stay plush and never clip
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.008;
    compressor.release.value = 0.18;

    const masterMix = ctx.createGain();
    masterMix.gain.value = 0.95;

    const previewGain = ctx.createGain();
    previewGain.gain.value = this.config.isMuted ? 0 : 1;

    const mediaDest = ctx.createMediaStreamDestination();

    masterMix.connect(compressor);
    compressor.connect(previewGain);
    previewGain.connect(ctx.destination);
    compressor.connect(mediaDest);

    // Music Bus with warm low-pass filter & subtle ambient stereo echo tail
    const musicBus = ctx.createGain();
    const musicFilter = ctx.createBiquadFilter();
    musicFilter.type = 'lowpass';
    musicFilter.frequency.value = THEME_HARMONIES[this.currentTheme].filterCutoff;
    musicFilter.Q.value = 0.7;

    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.32;
    const delayFb = ctx.createGain();
    delayFb.gain.value = 0.24;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.2;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1100;

    musicFilter.connect(musicBus);
    musicFilter.connect(delay);
    delay.connect(delayFilter);
    delayFilter.connect(delayFb);
    delayFb.connect(delay);
    delayFilter.connect(delayWet);
    delayWet.connect(musicBus);
    musicBus.connect(masterMix);

    // SFX Bus
    const sfxBus = ctx.createGain();
    sfxBus.connect(masterMix);

    // Custom BGM Bus
    const customBgmBus = ctx.createGain();
    customBgmBus.connect(masterMix);

    // Continuous Ambient Pink Noise Bed (shaped dynamically per theme)
    this.pinkNoiseBuffer = this.createPinkNoiseBuffer(ctx);
    const ambSrc = ctx.createBufferSource();
    ambSrc.buffer = this.pinkNoiseBuffer;
    ambSrc.loop = true;

    const ambFilter = ctx.createBiquadFilter();
    ambFilter.type = 'bandpass';
    ambFilter.frequency.value = 420;
    ambFilter.Q.value = 0.9;

    const ambGain = ctx.createGain();
    ambGain.gain.value = 0.08;

    const windLfo = ctx.createOscillator();
    windLfo.type = 'sine';
    windLfo.frequency.value = 0.16;
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.value = 120;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(ambFilter.frequency);

    ambSrc.connect(ambFilter);
    ambFilter.connect(ambGain);
    ambGain.connect(sfxBus);

    ambSrc.start();
    windLfo.start();

    // Dedicated Offshore Oil Rig low-passed subsea machinery + rotary drill + hydraulic pump oscillators
    const rigSubFilter = ctx.createBiquadFilter();
    rigSubFilter.type = 'lowpass';
    rigSubFilter.frequency.value = 185;
    rigSubFilter.Q.value = 1.1;
    rigSubFilter.connect(sfxBus);

    const rigDroneOsc = ctx.createOscillator();
    rigDroneOsc.type = 'sine';
    rigDroneOsc.frequency.value = 56;
    const rigDroneGain = ctx.createGain();
    rigDroneGain.gain.value = 0;
    rigDroneOsc.connect(rigDroneGain);
    rigDroneGain.connect(rigSubFilter);

    const drillOsc = ctx.createOscillator();
    drillOsc.type = 'sawtooth';
    drillOsc.frequency.value = 82;
    const drillFilter = ctx.createBiquadFilter();
    drillFilter.type = 'bandpass';
    drillFilter.frequency.value = 210;
    drillFilter.Q.value = 2.2;
    const drillGain = ctx.createGain();
    drillGain.gain.value = 0;
    drillOsc.connect(drillFilter);
    drillFilter.connect(drillGain);
    drillGain.connect(sfxBus);

    const pumpOsc = ctx.createOscillator();
    pumpOsc.type = 'triangle';
    pumpOsc.frequency.value = 64;
    const pumpGain = ctx.createGain();
    pumpGain.gain.value = 0;
    pumpOsc.connect(pumpGain);
    pumpGain.connect(rigSubFilter);

    rigDroneOsc.start();
    drillOsc.start();
    pumpOsc.start();

    this.masterMix = masterMix;
    this.previewGain = previewGain;
    this.mediaDest = mediaDest;
    this.musicBus = musicBus;
    this.musicFilter = musicFilter;
    this.sfxBus = sfxBus;
    this.customBgmBus = customBgmBus;
    this.ambientNoiseSource = ambSrc;
    this.ambientFilter = ambFilter;
    this.ambientGain = ambGain;
    this.windLfo = windLfo;
    this.windLfoGain = windLfoGain;
    this.rigDroneOsc = rigDroneOsc;
    this.rigDroneGain = rigDroneGain;
    this.drillOsc = drillOsc;
    this.drillGain = drillGain;
    this.pumpOsc = pumpOsc;
    this.pumpGain = pumpGain;

    this.applyAllGains();
    this.configureAmbientBedForTheme(this.currentTheme);
    this.startSchedulers();

    return ctx;
  }

  public async resume(): Promise<void> {
    const ctx = this.initIfNeeded();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Autoplay restriction until direct user gesture; ignored silently
      }
    }
    this.applyAllGains();
  }

  public getRecordingAudioStream(): MediaStream | null {
    this.initIfNeeded();
    return this.mediaDest ? this.mediaDest.stream : null;
  }

  public updateState(
    theme: ThemeId,
    winterScene: ActiveScene,
    audioConfig: AudioConfig,
    isPaused: boolean
  ): void {
    const themeChanged = this.currentTheme !== theme;
    this.currentTheme = theme;
    this.currentWinterScene = winterScene;
    this.config = { ...audioConfig };
    this.isPaused = isPaused;

    if (!this.ctx) return;

    if (themeChanged) {
      this.musicStep = 0;
      this.configureAmbientBedForTheme(theme);
      if (this.musicFilter) {
        this.musicFilter.frequency.setTargetAtTime(
          THEME_HARMONIES[theme].filterCutoff,
          this.ctx.currentTime,
          0.25
        );
      }
    }
    this.applyAllGains();
  }

  private applyAllGains(): void {
    if (!this.ctx || !this.previewGain || !this.musicBus || !this.sfxBus || !this.customBgmBus) {
      return;
    }
    const now = this.ctx.currentTime;
    const activeFactor = this.isPaused ? 0 : 1;
    const hasCustomBgm = Boolean(this.customBgmBuffer);

    this.previewGain.gain.setTargetAtTime(this.config.isMuted ? 0 : 1, now, 0.04);

    // Built-in music automatically yields when a custom BGM is uploaded so they never clash!
    const musicTarget =
      activeFactor * (this.config.musicEnabled && !hasCustomBgm ? this.config.musicVolume : 0);
    this.musicBus.gain.setTargetAtTime(musicTarget, now, 0.08);

    const sfxTarget = activeFactor * (this.config.sfxEnabled ? this.config.sfxVolume : 0);
    this.sfxBus.gain.setTargetAtTime(sfxTarget, now, 0.08);

    const customTarget = activeFactor * (hasCustomBgm ? this.config.customBgmVolume : 0);
    this.customBgmBus.gain.setTargetAtTime(customTarget, now, 0.08);

    // Silence or engage Offshore Oil Rig subsea hum/drill/pump cleanly
    const isRig = this.currentTheme === 'offshore-oil-rig' && !this.isPaused;
    if (this.rigDroneGain) {
      this.rigDroneGain.gain.setTargetAtTime(isRig ? 0.14 : 0, now, 0.18);
    }
    if (this.drillGain) {
      this.drillGain.gain.setTargetAtTime(
        isRig ? this.oilRigDrillLevel * 0.14 : 0,
        now,
        0.09
      );
    }
    if (this.pumpGain) {
      this.pumpGain.gain.setTargetAtTime(
        isRig ? this.oilRigPumpLevel * 0.17 : 0,
        now,
        0.11
      );
    }
  }

  private configureAmbientBedForTheme(theme: ThemeId): void {
    if (!this.ctx || !this.ambientFilter || !this.ambientGain || !this.windLfo || !this.windLfoGain) {
      return;
    }
    const now = this.ctx.currentTime;
    switch (theme) {
      case 'winter-ice':
        this.ambientFilter.type = 'bandpass';
        this.ambientFilter.frequency.setTargetAtTime(420, now, 0.3);
        this.ambientFilter.Q.setTargetAtTime(1.4, now, 0.3);
        this.windLfo.frequency.setTargetAtTime(0.14, now, 0.3);
        this.windLfoGain.gain.setTargetAtTime(140, now, 0.3);
        this.ambientGain.gain.setTargetAtTime(0.24, now, 0.3);
        break;
      case 'rainy-street':
        this.ambientFilter.type = 'lowpass';
        this.ambientFilter.frequency.setTargetAtTime(1450, now, 0.3);
        this.ambientFilter.Q.setTargetAtTime(0.5, now, 0.3);
        this.windLfo.frequency.setTargetAtTime(0.08, now, 0.3);
        this.windLfoGain.gain.setTargetAtTime(120, now, 0.3);
        this.ambientGain.gain.setTargetAtTime(0.38, now, 0.3);
        break;
      case 'sunset-campfire':
        // Warm low fire rumble underneath procedural crackles
        this.ambientFilter.type = 'lowpass';
        this.ambientFilter.frequency.setTargetAtTime(170, now, 0.3);
        this.ambientFilter.Q.setTargetAtTime(0.8, now, 0.3);
        this.windLfo.frequency.setTargetAtTime(0.35, now, 0.3);
        this.windLfoGain.gain.setTargetAtTime(35, now, 0.3);
        this.ambientGain.gain.setTargetAtTime(0.42, now, 0.3);
        break;
      case 'cozy-night':
        this.ambientFilter.type = 'lowpass';
        this.ambientFilter.frequency.setTargetAtTime(300, now, 0.3);
        this.ambientFilter.Q.setTargetAtTime(0.7, now, 0.3);
        this.windLfo.frequency.setTargetAtTime(0.1, now, 0.3);
        this.windLfoGain.gain.setTargetAtTime(45, now, 0.3);
        this.ambientGain.gain.setTargetAtTime(0.14, now, 0.3);
        break;
      case 'lumberjack-forest':
        // Gentle golden pine breeze
        this.ambientFilter.type = 'bandpass';
        this.ambientFilter.frequency.setTargetAtTime(520, now, 0.3);
        this.ambientFilter.Q.setTargetAtTime(0.95, now, 0.3);
        this.windLfo.frequency.setTargetAtTime(0.18, now, 0.3);
        this.windLfoGain.gain.setTargetAtTime(130, now, 0.3);
        this.ambientGain.gain.setTargetAtTime(0.22, now, 0.3);
        break;
      case 'offshore-oil-rig':
        // Soft ocean swell + muffled underwater low-pass rumble
        this.ambientFilter.type = 'lowpass';
        this.ambientFilter.frequency.setTargetAtTime(240, now, 0.3);
        this.ambientFilter.Q.setTargetAtTime(0.9, now, 0.3);
        this.windLfo.frequency.setTargetAtTime(0.12, now, 0.3);
        this.windLfoGain.gain.setTargetAtTime(95, now, 0.3);
        this.ambientGain.gain.setTargetAtTime(0.44, now, 0.3);
        break;
    }
  }

  private startSchedulers(): void {
    if (this.musicTimerId) window.clearInterval(this.musicTimerId);
    if (this.sfxTimerId) window.clearInterval(this.sfxTimerId);

    this.musicTimerId = window.setInterval(() => {
      this.tickMusic();
    }, 820);

    this.sfxTimerId = window.setInterval(() => {
      this.tickAmbientSfxDetails();
    }, 340);
  }

  private tickMusic(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.musicFilter ||
      this.isPaused ||
      !this.config.musicEnabled ||
      this.customBgmBuffer
    ) {
      return;
    }

    const harmony = THEME_HARMONIES[this.currentTheme];
    const now = this.ctx.currentTime + 0.04;
    const step = this.musicStep++;
    const chordIdx = Math.floor(step / 4) % harmony.chords.length;
    const beatInBar = step % 4;
    const chord = harmony.chords[chordIdx];

    // Trigger lush warm chord pad on beat 0 of every 4-step bar
    if (beatInBar === 0) {
      for (let i = 0; i < chord.length; i++) {
        this.playWarmPadNote(
          midiToFreq(chord[i]),
          now + i * 0.035,
          3.4,
          harmony.padType,
          harmony.padGain / chord.length
        );
      }
    }

    // Trigger cozy pentatonic pluck / bell / Rhodes accent / maritime pulse on selected beats
    const shouldPluck =
      this.currentTheme === 'offshore-oil-rig'
        ? true
        : this.currentTheme === 'lumberjack-forest' || this.currentTheme === 'sunset-campfire'
          ? beatInBar !== 3 || Math.random() > 0.35
          : beatInBar === 0 || beatInBar === 2 || (beatInBar === 3 && Math.random() > 0.45);

    if (shouldPluck) {
      const scale = harmony.melodyScale;
      const noteIdx =
        this.currentTheme === 'offshore-oil-rig'
          ? (beatInBar === 0 ? 0 : (chordIdx + beatInBar) % scale.length)
          : (step * 3 + chordIdx * 2 + (Math.random() > 0.6 ? 1 : 0)) % scale.length;
      const freq = midiToFreq(scale[noteIdx]);
      const dur =
        this.currentTheme === 'winter-ice'
          ? 1.5
          : this.currentTheme === 'rainy-street'
            ? 1.25
            : this.currentTheme === 'offshore-oil-rig'
              ? 0.68
              : 0.95;
      this.playCozyPluck(freq, now + 0.02, dur, harmony.pluckType, harmony.pluckGain);
    }
  }

  private playWarmPadNote(
    freq: number,
    startTime: number,
    duration: number,
    type: OscillatorType,
    peakGain: number
  ): void {
    if (!this.ctx || !this.musicFilter) return;
    const osc = this.ctx.createOscillator();
    const oscDetune = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    oscDetune.type = 'sine';
    oscDetune.frequency.setValueAtTime(freq * 1.003, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.75);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    oscDetune.connect(gain);
    gain.connect(this.musicFilter);

    osc.start(startTime);
    oscDetune.start(startTime);
    osc.stop(startTime + duration + 0.05);
    oscDetune.stop(startTime + duration + 0.05);
  }

  private playCozyPluck(
    freq: number,
    startTime: number,
    duration: number,
    type: OscillatorType,
    peakGain: number
  ): void {
    if (!this.ctx || !this.musicFilter) return;
    const osc = this.ctx.createOscillator();
    const harm = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const harmGain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    harm.type = 'sine';
    harm.frequency.setValueAtTime(freq * 2, startTime);
    harmGain.gain.value = this.currentTheme === 'winter-ice' ? 0.22 : 0.12;

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    harm.connect(harmGain);
    harmGain.connect(gain);
    gain.connect(this.musicFilter);

    osc.start(startTime);
    harm.start(startTime);
    osc.stop(startTime + duration + 0.05);
    harm.stop(startTime + duration + 0.05);
  }

  private tickAmbientSfxDetails(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.sfxBus ||
      !this.pinkNoiseBuffer ||
      this.isPaused ||
      !this.config.sfxEnabled
    ) {
      return;
    }

    const now = this.ctx.currentTime + 0.02;

    if (this.currentTheme === 'winter-ice') {
      // Subtle soft ice-skate blade glide swoosh when skaters carve across ice
      if (this.currentWinterScene === 'skating' && Math.random() < 0.34) {
        this.playFilteredBurst(now, 0.26, 'bandpass', 2100 + Math.random() * 600, 3.2, 0.09);
      }
    } else if (this.currentTheme === 'rainy-street') {
      // Delicate water droplets falling into puddles
      if (Math.random() < 0.42) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        const base = 780 + Math.random() * 520;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base, now);
        osc.frequency.exponentialRampToValueAtTime(base * 1.55, now + 0.055);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.032, now + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
        osc.connect(g);
        g.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + 0.08);
      }
    } else if (this.currentTheme === 'sunset-campfire') {
      // Cozy random campfire wood crackles & ember pops!
      if (Math.random() < 0.68) {
        this.playFilteredBurst(
          now + Math.random() * 0.14,
          0.028 + Math.random() * 0.02,
          'highpass',
          2200 + Math.random() * 1400,
          1.4,
          0.12 + Math.random() * 0.09
        );
      }
      if (Math.random() < 0.28) {
        this.playFilteredBurst(
          now + 0.18,
          0.02,
          'bandpass',
          3400 + Math.random() * 900,
          2.5,
          0.11
        );
      }
    } else if (this.currentTheme === 'cozy-night') {
      // Gentle evening crickets
      if (Math.random() < 0.26) {
        for (let p = 0; p < 3; p++) {
          const t = now + p * 0.055;
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(3850 + Math.random() * 120, t);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.014, t + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);
          osc.connect(g);
          g.connect(this.sfxBus);
          osc.start(t);
          osc.stop(t + 0.048);
        }
      }
      // Occasional delicate wind chime
      if (Math.random() < 0.09) {
        const chimeNotes = [1046.5, 1174.7, 1318.5, 1568.0, 1760.0];
        const f = chimeNotes[Math.floor(Math.random() * chimeNotes.length)];
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.026, now + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
        osc.connect(g);
        g.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + 1.45);
      }
    } else if (this.currentTheme === 'lumberjack-forest') {
      // Occasional gentle distant woodland bird chirp
      if (Math.random() < 0.14) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        const startF = 1650 + Math.random() * 350;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(startF, now);
        osc.frequency.exponentialRampToValueAtTime(startF * 1.32, now + 0.065);
        osc.frequency.exponentialRampToValueAtTime(startF * 1.08, now + 0.14);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.022, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
        osc.connect(g);
        g.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + 0.17);
      }
    } else if (this.currentTheme === 'offshore-oil-rig') {
      // Phase 1-2: rhythmic mechanical rock-grinding rotary drill pulse texture
      if (this.oilRigDrillLevel > 0.15) {
        this.playFilteredBurst(
          now,
          0.14,
          'bandpass',
          240 + Math.random() * 90,
          2.1,
          0.11 * this.oilRigDrillLevel
        );
      }
      // Phase 3: smooth rhythmic hydraulic oil pump chug-whoosh
      if (this.oilRigPumpLevel > 0.15) {
        this.playFilteredBurst(
          now,
          0.22,
          'lowpass',
          320 + Math.random() * 60,
          1.4,
          0.14 * this.oilRigPumpLevel
        );
      }
      // Subtle underwater rising air bubble blips
      if (Math.random() < 0.25) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        const base = 320 + Math.random() * 240;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base, now);
        osc.frequency.exponentialRampToValueAtTime(base * 1.6, now + 0.06);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.024, now + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
        osc.connect(g);
        g.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + 0.08);
      }
    }
  }

  private playFilteredBurst(
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    peakGain: number
  ): void {
    if (!this.ctx || !this.sfxBus || !this.pinkNoiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, startTime);
    filter.Q.setValueAtTime(q, startTime);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.01, duration * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxBus);

    const offset = Math.random() * Math.max(0.1, this.pinkNoiseBuffer.duration - duration - 0.1);
    src.start(startTime, offset, duration + 0.02);
  }

  /**
   * Frame-accurate synchronized Lumberjack SFX:
   * - 'axe_hit': crisp woody "duk/tak" right as blade strikes pine trunk
   * - 'tree_fall': heavy cushioned "brrrk/thud" right as pine hits the forest floor
   */
  public triggerLumberjackEvent(event: LumberjackAudioTrigger): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.sfxBus ||
      !this.config.sfxEnabled ||
      this.isPaused
    ) {
      return;
    }

    const now = this.ctx.currentTime + 0.005;
    const amp = Math.max(0.4, Math.min(1.2, event.intensity));

    if (event.kind === 'axe_hit') {
      // 1. Punchy woody body knock ("duk")
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220 + Math.random() * 25, now);
      osc.frequency.exponentialRampToValueAtTime(84, now + 0.09);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.36 * amp, now + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 0.12);

      // 2. Crisp resonant wood-chip bite ("tak")
      this.playFilteredBurst(now, 0.055, 'bandpass', 760 + Math.random() * 140, 2.6, 0.34 * amp);
      this.playFilteredBurst(now + 0.012, 0.04, 'bandpass', 1650, 1.8, 0.16 * amp);
      return;
    }

    if (event.kind === 'tree_fall') {
      // 1. Timber crackle/whoosh ("brrrk")
      this.playFilteredBurst(now, 0.28, 'bandpass', 480, 1.1, 0.32 * amp);
      this.playFilteredBurst(now + 0.03, 0.36, 'lowpass', 780, 0.7, 0.28 * amp);

      // 2. Deep cushioned forest floor impact ("thud")
      const sub = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(118, now + 0.01);
      sub.frequency.exponentialRampToValueAtTime(36, now + 0.34);
      subGain.gain.setValueAtTime(0.0001, now);
      subGain.gain.linearRampToValueAtTime(0.48 * amp, now + 0.015);
      subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      sub.connect(subGain);
      subGain.connect(this.sfxBus);
      sub.start(now);
      sub.stop(now + 0.45);
    }
  }

  /**
   * Smoothly updates continuous subsea mechanical drill & hydraulic pump SFX levels
   * directly from the Offshore Oil Rig state machine.
   */
  public updateOilRigContinuousAudio(state: OilRigContinuousAudio): void {
    this.oilRigDrillLevel = state.drillLevel;
    this.oilRigPumpLevel = state.pumpLevel;
    if (!this.ctx || this.currentTheme !== 'offshore-oil-rig') return;

    const now = this.ctx.currentTime;
    const active = !this.isPaused && this.config.sfxEnabled;
    if (this.drillGain) {
      this.drillGain.gain.setTargetAtTime(
        active ? state.drillLevel * 0.14 : 0,
        now,
        0.08
      );
    }
    if (this.pumpGain) {
      this.pumpGain.gain.setTargetAtTime(
        active ? state.pumpLevel * 0.17 : 0,
        now,
        0.1
      );
    }
  }

  /**
   * Frame-accurate Offshore Oil Rig Phase 2 breakthrough SFX:
   * deep muffled subsea pressure thump + cascading gas bubble eruption.
   */
  public triggerOilRigEvent(event: OilRigAudioTrigger): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.sfxBus ||
      !this.config.sfxEnabled ||
      this.isPaused
    ) {
      return;
    }
    if (event.kind === 'reservoir_breach') {
      const now = this.ctx.currentTime + 0.005;
      // 1. Deep muffled underwater bedrock breakthrough thump
      const sub = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(98, now);
      sub.frequency.exponentialRampToValueAtTime(32, now + 0.42);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.42 * event.intensity, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
      sub.connect(g);
      g.connect(this.sfxBus);
      sub.start(now);
      sub.stop(now + 0.5);

      // 2. Pressurized underwater gas bubble rush
      this.playFilteredBurst(now + 0.04, 0.52, 'bandpass', 420, 1.3, 0.24);
      for (let b = 0; b < 5; b++) {
        const t = now + 0.06 + b * 0.075;
        const osc = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        const f0 = 260 + b * 65 + Math.random() * 60;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f0, t);
        osc.frequency.exponentialRampToValueAtTime(f0 * 1.7, t + 0.065);
        bg.gain.setValueAtTime(0.0001, t);
        bg.gain.linearRampToValueAtTime(0.045, t + 0.01);
        bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
        osc.connect(bg);
        bg.connect(this.sfxBus);
        osc.start(t);
        osc.stop(t + 0.08);
      }
    }
  }

  public async loadCustomBgm(file: File): Promise<string> {
    const ctx = this.initIfNeeded();
    if (!ctx) {
      throw new Error('Browser tidak mendukung Web Audio API.');
    }
    await this.resume();

    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    this.stopCustomBgmSource();

    this.customBgmBuffer = decoded;
    this.startCustomBgmSource();
    this.applyAllGains();
    return file.name;
  }

  private startCustomBgmSource(): void {
    if (!this.ctx || !this.customBgmBuffer || !this.customBgmBus) return;
    this.stopCustomBgmSource();
    const src = this.ctx.createBufferSource();
    src.buffer = this.customBgmBuffer;
    src.loop = true;
    src.connect(this.customBgmBus);
    src.start(0);
    this.customBgmSource = src;
  }

  private stopCustomBgmSource(): void {
    if (this.customBgmSource) {
      try {
        this.customBgmSource.stop();
        this.customBgmSource.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      this.customBgmSource = null;
    }
  }

  public clearCustomBgm(): void {
    this.stopCustomBgmSource();
    this.customBgmBuffer = null;
    this.applyAllGains();
  }

  public dispose(): void {
    if (this.musicTimerId) window.clearInterval(this.musicTimerId);
    if (this.sfxTimerId) window.clearInterval(this.sfxTimerId);
    this.stopCustomBgmSource();
    try {
      this.ambientNoiseSource?.stop();
      this.windLfo?.stop();
      this.rigDroneOsc?.stop();
      this.drillOsc?.stop();
      this.pumpOsc?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore close errors
    }
    this.ctx = null;
  }
}
