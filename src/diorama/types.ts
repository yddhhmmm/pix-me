export const PIXEL_SCALES = [2, 3, 4, 5, 6] as const;
export type PixelScale = (typeof PIXEL_SCALES)[number];

export type AspectRatio = '9:16' | '1:1';
export type ExportDuration = 10 | 15 | 30;
export const EXPORT_DURATIONS: readonly ExportDuration[] = [10, 15, 30];

export type ThemeId =
  | 'winter-ice'
  | 'rainy-street'
  | 'sunset-campfire'
  | 'cozy-night'
  | 'lumberjack-forest'
  | 'offshore-oil-rig';

export type WeatherMode = 'snow' | 'rain' | 'embers' | 'none';

export type SceneMode = 'auto' | 'kite' | 'skating';
export type ActiveScene = 'kite' | 'skating';

export const AUTO_CYCLE_SECONDS = 8;

export interface CustomPalette {
  skyTop: string;
  groundBottom: string;
  accentColor: string;
}

export interface ThemePreset {
  id: ThemeId;
  label: string;
  subtitle: string;
  defaultWeather: WeatherMode;
  defaultPalette: CustomPalette;
  defaultCharacterCount: number;
  minCharacters: number;
  maxCharacters: number;
  defaultFrostedText: string;
  bgmPrompt: string;
}

export const THEME_PRESETS: Record<ThemeId, ThemePreset> = {
  'winter-ice': {
    id: 'winter-ice',
    label: 'Winter Ice',
    subtitle: 'Danau es malam · Layangan & Ice Skating',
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
    bgmPrompt:
      'Cozy winter midnight lo-fi ambient loop, shimmering celesta bells, warm muffled felt piano chords, soft icy pad textures, slow 72 BPM, nostalgic snowy frozen lake atmosphere, seamless loop, instrumental only',
  },
  'rainy-street': {
    id: 'rainy-street',
    label: 'Rainy Street',
    subtitle: 'Jalan aspal basah · Lampu hangat & payung',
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
  },
  'sunset-campfire': {
    id: 'sunset-campfire',
    label: 'Sunset Campfire',
    subtitle: 'Langit senja hangat · Api unggun & bara',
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
    bgmPrompt:
      'Warm golden sunset campfire chillhop loop, fingerpicked nylon acoustic guitar arpeggios, mellow analog pad swells, soft earthy warmth, relaxing twilight forest camping vibe, 74 BPM, seamless loop, instrumental',
  },
  'cozy-night': {
    id: 'cozy-night',
    label: 'Cozy Night',
    subtitle: 'Siluet kota hangat · Uap & kunang-kunang',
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
  },
  'lumberjack-forest': {
    id: 'lumberjack-forest',
    label: 'Lumberjack Forest',
    subtitle: 'Hutan pinus hangat · Cerita penebang kayu',
    defaultWeather: 'none',
    defaultPalette: {
      skyTop: '#36283E',
      groundBottom: '#2B3324',
      accentColor: '#F6B965',
    },
    defaultCharacterCount: 1,
    minCharacters: 1,
    maxCharacters: 1,
    defaultFrostedText: '',
    bgmPrompt:
      'Relaxed cozy woodland folk lo-fi loop, gentle fingerstyle acoustic guitar, warm wooden marimba and soft flute pad, golden morning pine forest cabin atmosphere, peaceful rustic charm, 78 BPM, seamless loop, instrumental',
  },
  'offshore-oil-rig': {
    id: 'offshore-oil-rig',
    label: 'Offshore Oil Rig',
    subtitle: 'Pengeboran laut dalam · Penampang vertikal',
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
    bgmPrompt:
      'Deep atmospheric modern industrial maritime ambient loop, warm low-pass analog synth pads, subtle hypnotic rhythmic sub pulse, distant ocean twilight offshore oil platform mood, calm cinematic documentary soundtrack, 80 BPM, seamless loop, instrumental only',
  },
};

export const THEME_LIST: ThemePreset[] = [
  THEME_PRESETS['winter-ice'],
  THEME_PRESETS['rainy-street'],
  THEME_PRESETS['sunset-campfire'],
  THEME_PRESETS['cozy-night'],
  THEME_PRESETS['lumberjack-forest'],
  THEME_PRESETS['offshore-oil-rig'],
];

export interface AudioConfig {
  musicEnabled: boolean;
  musicVolume: number; // 0..1 (default 0.4)
  sfxEnabled: boolean;
  sfxVolume: number; // 0..1 (default 0.6)
  customBgmVolume: number; // 0..1 (default 0.55)
  customBgmName: string | null;
  isMuted: boolean;
}

export type LumberjackPhase =
  | 'walk_to_tree'
  | 'chop'
  | 'tree_fall'
  | 'pickup'
  | 'walk_home'
  | 'regrow';

export interface LumberjackState {
  phase: LumberjackPhase;
  progress: number; // 0..1
  phaseProgress: number; // 0..1
  charX: number;
  charY: number;
  facing: 1 | -1;
  pose: 'walk_axe' | 'chop' | 'pickup' | 'carry_logs' | 'idle_axe';
  walkPhase: number;
  axeSwingAngle: number;
  carryLogs: boolean;
  cabinLogsAdded: boolean;
  chopIndex: number;
  chopImpact: number;
  treeBaseX: number;
  treeBaseY: number;
  treeShakeX: number;
  treeFallAngle: number;
  treeOpacity: number;
  treeScaleY: number;
  stumpVisible: boolean;
  felledLogsVisible: boolean;
  felledLogsAlpha: number;
  cameraShakeX: number;
  cameraShakeY: number;
  dustBurst: number;
  regrowGlow: number;
  woodpileX: number;
}

export type OilRigCameraMode =
  | 'full-cycle'
  | 'scene-1-overview'
  | 'scene-2-drilling'
  | 'scene-3-reservoir'
  | 'scene-4-flare';

export const OIL_RIG_CAMERA_OPTIONS: Array<{
  value: OilRigCameraMode;
  label: string;
  shortLabel: string;
}> = [
  {
    value: 'full-cycle',
    label: 'Siklus Penuh (15s Loop)',
    shortLabel: 'Siklus Penuh',
  },
  {
    value: 'scene-1-overview',
    label: 'Adegan 1: Gambaran Rig & Laut',
    shortLabel: 'Adegan 1: Rig & Laut',
  },
  {
    value: 'scene-2-drilling',
    label: 'Adegan 2: Fokus Pengeboran',
    shortLabel: 'Adegan 2: Pengeboran',
  },
  {
    value: 'scene-3-reservoir',
    label: 'Adegan 3: Fokus Reservoir & Pompa',
    shortLabel: 'Adegan 3: Reservoir & Pompa',
  },
  {
    value: 'scene-4-flare',
    label: 'Adegan 4: Fokus Api Suar & Stabilisasi',
    shortLabel: 'Adegan 4: Api Suar',
  },
];

export interface DioramaConfig {
  theme: ThemeId;
  aspectRatio: AspectRatio;
  sceneMode: SceneMode; // Applies to 'winter-ice'
  oilRigCameraMode: OilRigCameraMode; // Applies to 'offshore-oil-rig'
  speed: number; // 0.25 to 2.5
  kiteCharacterCount: number; // 1 to 6
  skatingCharacterCount: number; // 2 to 8 (even pairs)
  themeCharacterCount: number; // 1 to 6 for non-winter themes
  pixelScale: PixelScale; // 2 to 6, default 4 (Hi-Bit 270x480 / 270x270)
  weather: WeatherMode;
  palette: CustomPalette;
  frostedText: string;
  frostedTextOpacity: number; // 0.12 to 0.6
  exportDuration: ExportDuration; // 10 | 15 | 30
  seamlessLoop: boolean;
  showExplainerHud?: boolean; // Applies only to themes with supportsExplainerHud: true
  isPaused: boolean;
}

export interface Point2D {
  x: number;
  y: number;
}

export type OilRigPhase =
  | 'drilling'
  | 'breakthrough'
  | 'pumping'
  | 'stabilizing';

export interface OilRigState {
  phase: OilRigPhase;
  progress: number; // 0..1
  phaseProgress: number; // 0..1
  drillDepth: number; // 0.06..1.0 normalized depth into seabed strata
  bitAngle: number;
  bitRotationSpeed: number;
  pipeVibrationX: number;
  debrisIntensity: number;
  gasBurstIntensity: number;
  oilFlowRate: number; // 0..1 upward crude oil flow speed/visibility
  oilScrollPhase: number;
  flareScale: number; // 1.0 normal -> 1.6 during pumping
  indicatorRate: number;
  cameraShakeX: number;
  cameraShakeY: number;
  sedimentHeal: number; // 0..1 smooth strata heal during Phase 4
  drillAudioLevel: number; // 0..1
  pumpAudioLevel: number; // 0..1
}

export interface SceneTransitionState {
  activeScene: ActiveScene;
  kiteWeight: number;
  skatingWeight: number;
  cycleProgress: number;
  secondsUntilSwitch: number;
  lumberjackPhase?: LumberjackPhase;
  lumberjackProgress?: number;
  oilRigPhase?: OilRigPhase;
  oilRigProgress?: number;
}

export interface SceneBounds {
  width: number;
  height: number;
  horizonY: number;
  groundTopY: number;
  groundBottomY: number;
  marginX: number;
}

export interface SkaterPose {
  id: number;
  pairIndex: number;
  memberIndex: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  lean: number; // smooth turn lean (-1..1)
  facing: 1 | -1;
  stridePhase: number;
  outfitIndex: number;
}

export interface KiteRig {
  id: number;
  charX: number;
  charY: number;
  handX: number;
  handY: number;
  kiteX: number;
  kiteY: number;
  kiteTilt: number;
  facing: 1 | -1;
  tugAmount: number;
  outfitIndex: number;
  kiteStyleIndex: number;
  stringPoints: Point2D[];
  tailPoints: Point2D[];
}

export interface RainWalkerPose {
  id: number;
  x: number;
  y: number;
  vx: number;
  facing: 1 | -1;
  walkPhase: number;
  outfitIndex: number;
  umbrellaColor: string;
  umbrellaShade: string;
  umbrellaHighlight: string;
}

export interface CamperPose {
  id: number;
  x: number;
  y: number;
  facing: 1 | -1;
  seated: boolean;
  outfitIndex: number;
  swayPhase: number;
}

export interface CozyNightActorPose {
  id: number;
  x: number;
  y: number;
  vx: number;
  facing: 1 | -1;
  walking: boolean;
  walkPhase: number;
  outfitIndex: number;
}

export interface WeatherParticle {
  id: number;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  speedX: number;
  speedY: number;
  size: number;
  depth: number; // 0..1
  phase: number;
}

export interface SkateTrailPoint {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  age: number;
  maxAge: number;
}

export interface OutfitPalette {
  name: string;
  outline: string;
  jacket: string;
  jacketShade: string;
  jacketHighlight: string;
  beanie: string;
  beanieAccent: string;
  scarf: string;
  scarfShade: string;
  pants: string;
  pantsShade: string;
  skin: string;
  skinShade: string;
  hair: string;
}

export interface KitePalette {
  primary: string;
  secondary: string;
  highlight: string;
  outline: string;
  tail: string;
  bow: string;
}

export const CHARACTER_OUTFITS: OutfitPalette[] = [
  {
    name: 'Berry Parka',
    outline: '#1B1624',
    jacket: '#DF4F56',
    jacketShade: '#9B2936',
    jacketHighlight: '#F7837E',
    beanie: '#F4EDE2',
    beanieAccent: '#DF4F56',
    scarf: '#F4BE2C',
    scarfShade: '#BD8612',
    pants: '#222D42',
    pantsShade: '#141B29',
    skin: '#F6CCA9',
    skinShade: '#D6A17E',
    hair: '#3A2824',
  },
  {
    name: 'Amber Puffer',
    outline: '#1C1822',
    jacket: '#E69138',
    jacketShade: '#A25B18',
    jacketHighlight: '#F9BC6C',
    beanie: '#2E8384',
    beanieAccent: '#F3ECE2',
    scarf: '#F6F0E6',
    scarfShade: '#B9C4D0',
    pants: '#262F40',
    pantsShade: '#161C29',
    skin: '#EEBA96',
    skinShade: '#CB926E',
    hair: '#292228',
  },
  {
    name: 'Plum Coat',
    outline: '#1B1524',
    jacket: '#BF5885',
    jacketShade: '#813158',
    jacketHighlight: '#E384AC',
    beanie: '#7AC6EB',
    beanieAccent: '#ECF8FF',
    scarf: '#F57A62',
    scarfShade: '#B94737',
    pants: '#1F283B',
    pantsShade: '#131926',
    skin: '#F7D0AE',
    skinShade: '#D5A481',
    hair: '#4B2E2B',
  },
  {
    name: 'Pine Parka',
    outline: '#161D22',
    jacket: '#3F9674',
    jacketShade: '#23634C',
    jacketHighlight: '#6EC4A1',
    beanie: '#DB6948',
    beanieAccent: '#FAE2C8',
    scarf: '#F7CF63',
    scarfShade: '#C4962C',
    pants: '#212B3B',
    pantsShade: '#141B26',
    skin: '#EBB691',
    skinShade: '#C88D68',
    hair: '#322520',
  },
  {
    name: 'Cobalt Anorak',
    outline: '#151A28',
    jacket: '#4384D6',
    jacketShade: '#245291',
    jacketHighlight: '#76B2F7',
    beanie: '#F4BE2C',
    beanieAccent: '#FFF4CE',
    scarf: '#EA636F',
    scarfShade: '#B03946',
    pants: '#1E2738',
    pantsShade: '#121824',
    skin: '#F2C3A0',
    skinShade: '#CE9975',
    hair: '#262024',
  },
  {
    name: 'Cream Shearling',
    outline: '#1D1A24',
    jacket: '#DFD8CC',
    jacketShade: '#9F968A',
    jacketHighlight: '#F7F4EE',
    beanie: '#CD4D5E',
    beanieAccent: '#F6D8DD',
    scarf: '#49ABC0',
    scarfShade: '#2B7587',
    pants: '#252E40',
    pantsShade: '#161C29',
    skin: '#E9B38D',
    skinShade: '#C48B66',
    hair: '#3F2B24',
  },
  {
    name: 'Ochre Cape',
    outline: '#1E1922',
    jacket: '#CFA13B',
    jacketShade: '#8E6919',
    jacketHighlight: '#F0CA6C',
    beanie: '#8E5282',
    beanieAccent: '#EAD0E4',
    scarf: '#5CBD92',
    scarfShade: '#347F5E',
    pants: '#1F2838',
    pantsShade: '#131926',
    skin: '#F5CAA7',
    skinShade: '#D19E7B',
    hair: '#2B2123',
  },
  {
    name: 'Coral Down',
    outline: '#1C1622',
    jacket: '#E66A5E',
    jacketShade: '#A63E35',
    jacketHighlight: '#FA9C92',
    beanie: '#41618B',
    beanieAccent: '#D8E8FA',
    scarf: '#F5E8BC',
    scarfShade: '#C2B384',
    pants: '#212B3B',
    pantsShade: '#141B26',
    skin: '#EEBA96',
    skinShade: '#CA906C',
    hair: '#3A2722',
  },
];

export const UMBRELLA_PALETTES = [
  { color: '#E05A5A', shade: '#9E3138', highlight: '#F9948E' },
  { color: '#F0B63A', shade: '#B57F1A', highlight: '#FFE084' },
  { color: '#4EA5D9', shade: '#2A6C99', highlight: '#92D3F8' },
  { color: '#7BBF78', shade: '#48824A', highlight: '#B5E6AF' },
  { color: '#C96EA8', shade: '#8A3F70', highlight: '#EDA8D3' },
  { color: '#E6E9F0', shade: '#9EAAC0', highlight: '#FFFFFF' },
];

export const KITE_PALETTES: KitePalette[] = [
  {
    primary: '#F25C54',
    secondary: '#F7B801',
    highlight: '#FFF6DC',
    outline: '#381B24',
    tail: '#F7B801',
    bow: '#F25C54',
  },
  {
    primary: '#38BDF8',
    secondary: '#FB7185',
    highlight: '#E4F8FF',
    outline: '#1B2840',
    tail: '#FB7185',
    bow: '#FDE047',
  },
  {
    primary: '#34D399',
    secondary: '#FACC15',
    highlight: '#ECFDF5',
    outline: '#16332D',
    tail: '#FACC15',
    bow: '#F97316',
  },
  {
    primary: '#A78BFA',
    secondary: '#F472B6',
    highlight: '#F5F3FF',
    outline: '#271D42',
    tail: '#38BDF8',
    bow: '#FDE047',
  },
  {
    primary: '#FB923C',
    secondary: '#38BDF8',
    highlight: '#FFF7ED',
    outline: '#3D2219',
    tail: '#FDE047',
    bow: '#FB7185',
  },
  {
    primary: '#F43F5E',
    secondary: '#2DD4BF',
    highlight: '#FFF1F2',
    outline: '#3B1826',
    tail: '#FDE047',
    bow: '#38BDF8',
  },
];
