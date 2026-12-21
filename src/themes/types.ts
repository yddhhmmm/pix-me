import type { HiBitCharacterOptions } from '../diorama/sprites';
import type {
  ActiveScene,
  CustomPalette,
  DioramaConfig,
  ExportDuration,
  LumberjackPhase,
  OilRigPhase,
  PixelScale,
  SceneBounds,
  SceneTransitionState,
  ThemeId,
  WeatherParticle,
  WeatherMode,
} from '../diorama/types';

export type ThemeCategory = 'Ambient' | 'Edukasi';

export interface ThemeCameraModeOption {
  value: string;
  label: string;
  shortLabel: string;
}

export interface ThemeCameraTransform {
  zoom: number;
  tx: number;
  ty: number;
}

export interface ThemeAudioEvent {
  kind: string;
  intensity: number;
}

export interface ThemeContinuousAudioPatch {
  drillLevel?: number;
  pumpLevel?: number;
  motorHumLevel?: number;
  motorPitchRatio?: number;
}

export interface ThemeHarmonySpec {
  chords: number[][];
  melodyScale: number[];
  stepMs: number;
  filterCutoff: number;
  padType: OscillatorType;
  pluckType: OscillatorType;
  padGain: number;
  pluckGain: number;
  pluckDuration: number;
  harmonicGain?: number;
  shouldPluck: (beatInBar: number, chordIdx: number, step: number) => boolean;
  selectMelodyIndex: (
    beatInBar: number,
    chordIdx: number,
    step: number,
    scaleLen: number
  ) => number;
}

export interface ThemeAmbientBedSpec {
  filterType: BiquadFilterType;
  frequency: number;
  q: number;
  lfoFrequency: number;
  lfoGain: number;
  gain: number;
}

export interface ThemeSfxTickContext {
  ctx: AudioContext;
  sfxBus: GainNode;
  now: number;
  winterScene: ActiveScene;
  continuous: ThemeContinuousAudioPatch;
  playFilteredBurst: (
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    peakGain: number
  ) => void;
}

export interface ThemeAudioSpec {
  harmony: ThemeHarmonySpec;
  ambientBed: ThemeAmbientBedSpec;
  enableMachineryDrone?: boolean;
  tickAmbientSfx?: (sfx: ThemeSfxTickContext) => void;
  handleAudioEvent?: (event: ThemeAudioEvent, sfx: ThemeSfxTickContext) => void;
}

export interface SharedBuildingSpec {
  nx: number;
  nw: number;
  nh: number;
  depth: number;
  windows: Array<{ rx: number; ry: number; lit: boolean; warm: boolean }>;
  hasChimney: boolean;
}

export interface ThemeRenderHelpers {
  mixHex: (hexA: string, hexB: string, t: number) => string;
  hexAlpha: (hex: string, alpha: number) => string;
  propCanvas: HTMLCanvasElement;
  propCtx: CanvasRenderingContext2D;
  spriteCanvas: HTMLCanvasElement;
  spriteCtx: CanvasRenderingContext2D;
  treeCanvas: HTMLCanvasElement;
  treeCtx: CanvasRenderingContext2D;
  frostOverlayCanvas: HTMLCanvasElement;
  frostOverlayCtx: CanvasRenderingContext2D;
  smokeCanvas: HTMLCanvasElement;
  glowCanvas: HTMLCanvasElement;
  buildings: SharedBuildingSpec[];
  weatherParticles: WeatherParticle[];
  ensureGlowSprite: (color: string) => void;
  drawSoftGlow: (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    color: string,
    alpha: number
  ) => void;
  stampProp: (
    ctx: CanvasRenderingContext2D,
    hdX: number,
    hdY: number,
    scale: number,
    anchorX?: number,
    anchorY?: number
  ) => void;
  drawMountainRidge: (
    ctx: CanvasRenderingContext2D,
    width: number,
    horizonY: number,
    baseOffset: number,
    amp1: number,
    amp2: number,
    freq: number,
    phase: number,
    color: string
  ) => void;
  drawCrescentMoon: (
    ctx: CanvasRenderingContext2D,
    bounds: SceneBounds,
    moonTint: string
  ) => void;
  drawTwinklingStars: (
    ctx: CanvasRenderingContext2D,
    bounds: SceneBounds,
    time: number,
    duration: ExportDuration,
    seamless: boolean,
    starAlpha?: number
  ) => void;
  compositeFrostedText: (
    ctx: CanvasRenderingContext2D,
    config: DioramaConfig,
    width: number,
    height: number
  ) => void;
  drawActorWithShadowAndReflection: (
    ctx: CanvasRenderingContext2D,
    hdX: number,
    hdY: number,
    scale: PixelScale,
    opts: HiBitCharacterOptions,
    alpha: number,
    options?: {
      leanAngle?: number;
      showReflection?: boolean;
      reflectionOpacity?: number;
      warmRimColor?: string;
    }
  ) => void;
  drawWeatherLayer: (
    ctx: CanvasRenderingContext2D,
    bounds: SceneBounds,
    config: DioramaConfig,
    time: number
  ) => void;
}

export interface ThemeRuntimeInstance {
  resetClock?: () => void;
  clearTrails?: () => void;
}

export interface ThemeFrameContext {
  simTime: number;
  effectiveDt: number;
  transition: SceneTransitionState;
  onAudioTrigger?: (event: ThemeAudioEvent) => void;
  onContinuousAudio?: (patch: ThemeContinuousAudioPatch) => void;
}

export interface ThemeDynamicOutput {
  lumberjackPhase?: LumberjackPhase;
  lumberjackProgress?: number;
  oilRigPhase?: OilRigPhase;
  oilRigProgress?: number;
}

export interface ThemePlugin {
  id: ThemeId;
  label: string;
  subtitle: string;
  category: ThemeCategory;
  keywords: string[];
  defaultWeather: WeatherMode;
  defaultPalette: CustomPalette;
  defaultCharacterCount: number;
  minCharacters: number;
  maxCharacters: number;
  fixedStoryCharacterLabel?: string;
  defaultFrostedText: string;
  preservesFrostedTextOnSelect?: boolean;
  isStoryLoop?: boolean;
  supportsWinterSubScenes?: boolean;
  supportsExplainerHud?: boolean;
  emberSpread?: 'centered' | 'full';
  cameraModes?: ThemeCameraModeOption[];
  defaultCameraMode?: string;
  bgmPrompt: string;
  audio: ThemeAudioSpec;
  createRuntimeState?: () => ThemeRuntimeInstance;
  getCameraTransform?: (
    config: DioramaConfig,
    simTime: number,
    width: number,
    height: number
  ) => ThemeCameraTransform | null;
  renderBackdrop: (
    ctx: CanvasRenderingContext2D,
    config: DioramaConfig,
    bounds: SceneBounds,
    helpers: ThemeRenderHelpers
  ) => void;
  renderDynamic: (
    ctx: CanvasRenderingContext2D,
    config: DioramaConfig,
    bounds: SceneBounds,
    frame: ThemeFrameContext,
    helpers: ThemeRenderHelpers,
    runtime?: ThemeRuntimeInstance
  ) => ThemeDynamicOutput | void;
  /**
   * Optional full-resolution HUD & technical callout overlay rendered AFTER
   * pixel-art layers are upscaled (`imageSmoothingEnabled = false`), keeping
   * typography and engineering leader lines razor sharp.
   */
  renderOverlay?: (
    ctx: CanvasRenderingContext2D,
    config: DioramaConfig,
    bounds: SceneBounds,
    frame: ThemeFrameContext,
    helpers: ThemeRenderHelpers,
    runtime?: ThemeRuntimeInstance
  ) => void;
}
