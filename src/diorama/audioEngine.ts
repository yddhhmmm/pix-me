import type { ActiveScene, AudioConfig, ThemeId } from './types';
import { getThemePlugin } from '../themes/registry';
import type {
  ThemeAudioEvent,
  ThemeContinuousAudioPatch,
  ThemeSfxTickContext,
} from '../themes/types';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Plugin-Driven Web Audio API Studio Engine:
 * - Zero hardcoded theme branches; reads harmonies, ambient noise beds, periodic SFX,
 *   machinery drones, and frame-synced audio events dynamically from `src/themes/registry.ts`.
 * - Custom BGM file (MP3/WAV) seamless loop player (auto-overrides built-in music, preserves SFX).
 * - Dual bus routing: Preview speakers (instant Mute/Unmute) + MediaStreamAudioDestinationNode
 *   so ALL audio (music + custom BGM + SFX) is automatically muxed into exported video.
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

  // Reusable muffled machinery / rotary / hydraulic pump synth channels enabled by plugins that opt in
  private machineryDroneOsc: OscillatorNode | null = null;
  private machineryDroneGain: GainNode | null = null;
  private drillOsc: OscillatorNode | null = null;
  private drillGain: GainNode | null = null;
  private pumpOsc: OscillatorNode | null = null;
  private pumpGain: GainNode | null = null;
  // Time-dilated electric motor buzz channel (strictly silent unless a plugin sets motorHumLevel > 0)
  private motorHumOsc: OscillatorNode | null = null;
  private motorHumFilter: BiquadFilterNode | null = null;
  private motorHumGain: GainNode | null = null;
  private continuousAudio: ThemeContinuousAudioPatch = {
    drillLevel: 0,
    pumpLevel: 0,
    motorHumLevel: 0,
    motorPitchRatio: 1,
  };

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
    const initialHarmony = getThemePlugin(this.currentTheme).audio.harmony;
    const musicBus = ctx.createGain();
    const musicFilter = ctx.createBiquadFilter();
    musicFilter.type = 'lowpass';
    musicFilter.frequency.value = initialHarmony.filterCutoff;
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

    const sfxBus = ctx.createGain();
    sfxBus.connect(masterMix);

    const customBgmBus = ctx.createGain();
    customBgmBus.connect(masterMix);

    // Continuous Ambient Pink Noise Bed (shaped dynamically per theme plugin)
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

    // Optional muffled machinery + rotary + hydraulic pump oscillators for educational/industrial plugins
    const subFilter = ctx.createBiquadFilter();
    subFilter.type = 'lowpass';
    subFilter.frequency.value = 185;
    subFilter.Q.value = 1.1;
    subFilter.connect(sfxBus);

    const machineryDroneOsc = ctx.createOscillator();
    machineryDroneOsc.type = 'sine';
    machineryDroneOsc.frequency.value = 56;
    const machineryDroneGain = ctx.createGain();
    machineryDroneGain.gain.value = 0;
    machineryDroneOsc.connect(machineryDroneGain);
    machineryDroneGain.connect(subFilter);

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
    pumpGain.connect(subFilter);

    // Smooth time-dilated electric motor buzz channel (tape-stop pitch drop <-> real-speed hum)
    const motorHumOsc = ctx.createOscillator();
    motorHumOsc.type = 'sawtooth';
    motorHumOsc.frequency.value = 118;
    const motorHumFilter = ctx.createBiquadFilter();
    motorHumFilter.type = 'bandpass';
    motorHumFilter.frequency.value = 340;
    motorHumFilter.Q.value = 2.6;
    const motorHumGain = ctx.createGain();
    motorHumGain.gain.value = 0;
    motorHumOsc.connect(motorHumFilter);
    motorHumFilter.connect(motorHumGain);
    motorHumGain.connect(sfxBus);

    machineryDroneOsc.start();
    drillOsc.start();
    pumpOsc.start();
    motorHumOsc.start();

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
    this.machineryDroneOsc = machineryDroneOsc;
    this.machineryDroneGain = machineryDroneGain;
    this.drillOsc = drillOsc;
    this.drillGain = drillGain;
    this.pumpOsc = pumpOsc;
    this.pumpGain = pumpGain;
    this.motorHumOsc = motorHumOsc;
    this.motorHumFilter = motorHumFilter;
    this.motorHumGain = motorHumGain;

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
        // Autoplay restriction until direct user gesture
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

    if (themeChanged) {
      this.continuousAudio = {
        drillLevel: 0,
        pumpLevel: 0,
        motorHumLevel: 0,
        motorPitchRatio: 1,
      };
    }

    if (!this.ctx) return;

    if (themeChanged) {
      this.musicStep = 0;
      this.configureAmbientBedForTheme(theme);
      if (this.musicFilter) {
        const harmony = getThemePlugin(theme).audio.harmony;
        this.musicFilter.frequency.setTargetAtTime(
          harmony.filterCutoff,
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

    // Built-in music yields cleanly whenever a custom BGM is loaded
    const musicTarget =
      activeFactor * (this.config.musicEnabled && !hasCustomBgm ? this.config.musicVolume : 0);
    this.musicBus.gain.setTargetAtTime(musicTarget, now, 0.08);

    const sfxTarget = activeFactor * (this.config.sfxEnabled ? this.config.sfxVolume : 0);
    this.sfxBus.gain.setTargetAtTime(sfxTarget, now, 0.08);

    const customTarget = activeFactor * (hasCustomBgm ? this.config.customBgmVolume : 0);
    this.customBgmBus.gain.setTargetAtTime(customTarget, now, 0.08);

    // Engage or silence optional machinery drone/drill/pump based strictly on active plugin metadata
    const plugin = getThemePlugin(this.currentTheme);
    const machineryActive = Boolean(plugin.audio.enableMachineryDrone) && !this.isPaused;
    const drillLevel = this.continuousAudio.drillLevel ?? 0;
    const pumpLevel = this.continuousAudio.pumpLevel ?? 0;

    if (this.machineryDroneGain) {
      this.machineryDroneGain.gain.setTargetAtTime(machineryActive ? 0.14 : 0, now, 0.18);
    }
    if (this.drillGain) {
      this.drillGain.gain.setTargetAtTime(
        machineryActive ? drillLevel * 0.14 : 0,
        now,
        0.09
      );
    }
    if (this.pumpGain) {
      this.pumpGain.gain.setTargetAtTime(
        machineryActive ? pumpLevel * 0.17 : 0,
        now,
        0.11
      );
    }
    if (this.motorHumGain) {
      const humLevel = this.continuousAudio.motorHumLevel ?? 0;
      const humActive = !this.isPaused && this.config.sfxEnabled && humLevel > 0.001;
      this.motorHumGain.gain.setTargetAtTime(humActive ? humLevel * 0.12 : 0, now, 0.07);
    }
  }

  private configureAmbientBedForTheme(theme: ThemeId): void {
    if (!this.ctx || !this.ambientFilter || !this.ambientGain || !this.windLfo || !this.windLfoGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const bed = getThemePlugin(theme).audio.ambientBed;
    this.ambientFilter.type = bed.filterType;
    this.ambientFilter.frequency.setTargetAtTime(bed.frequency, now, 0.3);
    this.ambientFilter.Q.setTargetAtTime(bed.q, now, 0.3);
    this.windLfo.frequency.setTargetAtTime(bed.lfoFrequency, now, 0.3);
    this.windLfoGain.gain.setTargetAtTime(bed.lfoGain, now, 0.3);
    this.ambientGain.gain.setTargetAtTime(bed.gain, now, 0.3);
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

    const harmony = getThemePlugin(this.currentTheme).audio.harmony;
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

    // Delegate melody rhythm & note selection to the active theme plugin
    if (harmony.shouldPluck(beatInBar, chordIdx, step)) {
      const scale = harmony.melodyScale;
      const noteIdx = harmony.selectMelodyIndex(beatInBar, chordIdx, step, scale.length);
      const freq = midiToFreq(scale[noteIdx]);
      this.playCozyPluck(
        freq,
        now + 0.02,
        harmony.pluckDuration,
        harmony.pluckType,
        harmony.pluckGain,
        harmony.harmonicGain ?? 0.12
      );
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
    peakGain: number,
    harmonicGain: number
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
    harmGain.gain.value = harmonicGain;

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

  private createSfxContext(now: number): ThemeSfxTickContext | null {
    if (!this.ctx || !this.sfxBus) return null;
    return {
      ctx: this.ctx,
      sfxBus: this.sfxBus,
      now,
      winterScene: this.currentWinterScene,
      continuous: this.continuousAudio,
      playFilteredBurst: (startTime, duration, filterType, freq, q, peakGain) =>
        this.playFilteredBurst(startTime, duration, filterType, freq, q, peakGain),
    };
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

    const sfxCtx = this.createSfxContext(this.ctx.currentTime + 0.02);
    if (!sfxCtx) return;
    getThemePlugin(this.currentTheme).audio.tickAmbientSfx?.(sfxCtx);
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
   * Dispatches any frame-accurate one-shot SFX trigger directly to the active theme plugin.
   */
  public triggerThemeEvent(event: ThemeAudioEvent): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.sfxBus ||
      !this.config.sfxEnabled ||
      this.isPaused
    ) {
      return;
    }
    const sfxCtx = this.createSfxContext(this.ctx.currentTime + 0.005);
    if (!sfxCtx) return;
    getThemePlugin(this.currentTheme).audio.handleAudioEvent?.(event, sfxCtx);
  }

  /**
   * Smoothly updates continuous machinery/drill/pump modulation levels from the active theme plugin.
   */
  public updateContinuousAudio(patch: ThemeContinuousAudioPatch): void {
    this.continuousAudio = {
      ...this.continuousAudio,
      ...patch,
    };
    if (!this.ctx) return;
    const plugin = getThemePlugin(this.currentTheme);
    const now = this.ctx.currentTime;
    const active = !this.isPaused && this.config.sfxEnabled;

    if (plugin.audio.enableMachineryDrone) {
      const drillLevel = this.continuousAudio.drillLevel ?? 0;
      const pumpLevel = this.continuousAudio.pumpLevel ?? 0;

      if (this.drillGain) {
        this.drillGain.gain.setTargetAtTime(
          active ? drillLevel * 0.14 : 0,
          now,
          0.08
        );
      }
      if (this.pumpGain) {
        this.pumpGain.gain.setTargetAtTime(
          active ? pumpLevel * 0.17 : 0,
          now,
          0.1
        );
      }
    }

    if (
      patch.motorHumLevel !== undefined ||
      patch.motorPitchRatio !== undefined
    ) {
      const humLevel = this.continuousAudio.motorHumLevel ?? 0;
      const pitchRatio = Math.max(0.05, Math.min(1.5, this.continuousAudio.motorPitchRatio ?? 1));
      if (this.motorHumOsc) {
        // Tape-stop slow-down drop (~36 Hz) up to crisp electric clipper buzz (~122 Hz)
        this.motorHumOsc.frequency.setTargetAtTime(34 + pitchRatio * 88, now, 0.06);
      }
      if (this.motorHumFilter) {
        this.motorHumFilter.frequency.setTargetAtTime(120 + pitchRatio * 340, now, 0.06);
      }
      if (this.motorHumGain) {
        this.motorHumGain.gain.setTargetAtTime(
          active && humLevel > 0.001 ? humLevel * 0.12 : 0,
          now,
          0.06
        );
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
      this.machineryDroneOsc?.stop();
      this.drillOsc?.stop();
      this.pumpOsc?.stop();
      this.motorHumOsc?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore close errors
    }
    this.ctx = null;
  }
}
