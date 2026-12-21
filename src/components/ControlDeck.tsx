import { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Music,
  Pause,
  Play,
  RotateCcw,
  Search,
  Square,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type { RecordingResult } from '../diorama/recorder';
import { getPixelGridDimensions } from '../diorama/simulation';
import {
  EXPORT_DURATIONS,
  type ActiveScene,
  type AspectRatio,
  type AudioConfig,
  type DioramaConfig,
  type ExportDuration,
  type OilRigCameraMode,
  type PixelScale,
  type SceneMode,
  type ThemeId,
  type WeatherMode,
} from '../diorama/types';
import {
  filterThemes,
  getThemePlugin,
  THEME_CATEGORY_FILTERS,
  type ThemeCategoryFilter,
} from '../themes/registry';

interface ControlDeckProps {
  config: DioramaConfig;
  audioConfig: AudioConfig;
  activeScene: ActiveScene;
  secondsUntilSwitch: number;
  videoFormatLabel: string;
  isRecording: boolean;
  recordingElapsed: number;
  lastRecording: RecordingResult | null;
  recordingError: string | null;
  bgmUploadError: string | null;
  onSelectTheme: (theme: ThemeId) => void;
  onUpdateConfig: (patch: Partial<DioramaConfig>) => void;
  onUpdateAudio: (patch: Partial<AudioConfig>) => void;
  onUploadCustomBgm: (file: File) => void;
  onClearCustomBgm: () => void;
  onToggleRecording: () => void;
  onResetDefaults: () => void;
}

const WINTER_SCENE_OPTIONS: Array<{ value: SceneMode; label: string }> = [
  { value: 'auto', label: 'Otomatis' },
  { value: 'kite', label: 'Layangan' },
  { value: 'skating', label: 'Ice Skating' },
];

const WEATHER_OPTIONS: Array<{ value: WeatherMode; label: string }> = [
  { value: 'snow', label: 'Salju' },
  { value: 'rain', label: 'Hujan' },
  { value: 'embers', label: 'Bara / Kunang' },
  { value: 'none', label: 'Tanpa' },
];

const RATIO_OPTIONS: Array<{ value: AspectRatio; label: string; sub: string }> = [
  { value: '9:16', label: '9:16', sub: 'Reels / TikTok' },
  { value: '1:1', label: '1:1', sub: 'Feed' },
];

export function ControlDeck({
  config,
  audioConfig,
  activeScene,
  secondsUntilSwitch,
  videoFormatLabel,
  isRecording,
  recordingElapsed,
  lastRecording,
  recordingError,
  bgmUploadError,
  onSelectTheme,
  onUpdateConfig,
  onUpdateAudio,
  onUploadCustomBgm,
  onClearCustomBgm,
  onToggleRecording,
  onResetDefaults,
}: ControlDeckProps) {
  const [promptCopied, setPromptCopied] = useState(false);
  const [categoryFilter, setCategoryFilter] =
    useState<ThemeCategoryFilter>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const bgmInputRef = useRef<HTMLInputElement | null>(null);

  const grid = getPixelGridDimensions(config.pixelScale, config.aspectRatio);
  const activePlugin = getThemePlugin(config.theme);
  const supportsWinterSubScenes = Boolean(activePlugin.supportsWinterSubScenes);
  const supportsExplainerHud = Boolean(activePlugin.supportsExplainerHud);
  const isFixedStoryCharacter = Boolean(activePlugin.fixedStoryCharacterLabel);
  const cameraModes = activePlugin.cameraModes;
  const hasCustomBgm = Boolean(audioConfig.customBgmName);

  const filteredThemes = useMemo(
    () => filterThemes(categoryFilter, searchQuery),
    [categoryFilter, searchQuery]
  );
  const activeInFiltered = filteredThemes.some((t) => t.id === config.theme);

  const showingWinterKite =
    supportsWinterSubScenes &&
    (config.sceneMode === 'kite' ||
      (config.sceneMode === 'auto' && activeScene === 'kite'));

  const charCountValue = supportsWinterSubScenes
    ? showingWinterKite
      ? config.kiteCharacterCount
      : config.skatingCharacterCount
    : config.themeCharacterCount;

  const charMin = supportsWinterSubScenes
    ? showingWinterKite
      ? 1
      : 2
    : activePlugin.minCharacters;
  const charMax = supportsWinterSubScenes
    ? showingWinterKite
      ? 6
      : 8
    : activePlugin.maxCharacters;
  const charStep = supportsWinterSubScenes && !showingWinterKite ? 2 : 1;

  const handleCharacterCountChange = (val: number) => {
    if (supportsWinterSubScenes) {
      if (showingWinterKite) {
        onUpdateConfig({ kiteCharacterCount: val });
      } else {
        onUpdateConfig({ skatingCharacterCount: val });
      }
    } else {
      onUpdateConfig({ themeCharacterCount: val });
    }
  };

  const handleCopyPrompt = async () => {
    const prompt = activePlugin.bgmPrompt;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(prompt);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = prompt;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setPromptCopied(true);
      window.setTimeout(() => setPromptCopied(false), 2000);
    }
  };

  const formatFileSize = (bytes: number): string => {
    const mb = bytes / (1024 * 1024);
    return mb >= 1
      ? `${mb.toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  };

  return (
    <aside
      aria-label="Kontrol Multi-Theme Pixel Loop Studio"
      className="flex w-full shrink-0 flex-col border-t border-[#1E2833] bg-[#11161D] lg:h-screen lg:w-[432px] lg:overflow-hidden lg:border-l lg:border-t-0"
    >
      {/* Header */}
      <header className="flex shrink-0 items-start justify-between gap-4 border-b border-[#1E2833] px-5 py-3.5">
        <div>
          <h1 className="font-display text-lg font-semibold tracking-tight text-[#F1F6FA]">
            Pixel Loop Studio
          </h1>
          <p className="mt-0.5 text-xs text-[#8FA3B8]">
            Hi-Bit HD-2D · Multi-Theme 10–30 dtk
          </p>
        </div>
        <button
          type="button"
          onClick={onResetDefaults}
          disabled={isRecording}
          aria-label="Reset tema ke pengaturan bawaan"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#24303D] bg-[#161D26] px-2.5 text-xs font-medium text-[#B8C9DA] transition-colors hover:border-[#34465A] hover:text-white focus-visible:outline-2 focus-visible:outline-[#56B4E9] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset
        </button>
      </header>

      <div className="flex flex-1 flex-col divide-y divide-[#1E2833] lg:overflow-y-auto">
        {/* 1. Theme Category Filter, Quick Search, Theme Dropdown + Dynamic Sub-Controls */}
        <div className="space-y-3 px-5 py-3.5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="theme-select"
                className="text-sm font-semibold text-[#E6EEF5]"
              >
                Pilih Tema
              </label>
              <span className="text-xs text-[#8FA3B8] truncate">
                {activePlugin.subtitle}
              </span>
            </div>

            {/* Quick Category Filter ("Semua", "Ambient", "Edukasi") + Compact Search */}
            <div className="flex items-center gap-1.5">
              <div
                role="group"
                aria-label="Filter kategori tema"
                className="grid shrink-0 grid-cols-3 gap-0.5 rounded-lg border border-[#1D2733] bg-[#0B0F14] p-0.5"
              >
                {THEME_CATEGORY_FILTERS.map((cat) => {
                  const selected = categoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setCategoryFilter(cat)}
                      className={`h-7 rounded-md px-2 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#56B4E9] whitespace-nowrap ${
                        selected
                          ? 'bg-[#1D3549] text-[#F1F8FD]'
                          : 'text-[#8FA3B8] hover:text-[#DCE8F2]'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>

              <div className="relative min-w-0 flex-1">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6F849A]"
                  aria-hidden="true"
                />
                <input
                  id="theme-search-input"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari tema..."
                  aria-label="Cari tema"
                  className="h-8 w-full rounded-lg border border-[#24303D] bg-[#0C1016] pl-8 pr-7 text-xs text-[#E6EEF5] placeholder:text-[#63788D] focus:border-[#56B4E9] focus:outline-none"
                />
                {searchQuery.length > 0 && (
                  <button
                    type="button"
                    aria-label="Hapus pencarian tema"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-1.5 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-[#8FA3B8] hover:text-white focus-visible:outline-2 focus-visible:outline-[#56B4E9]"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            <select
              id="theme-select"
              value={activeInFiltered ? config.theme : ''}
              disabled={isRecording}
              onChange={(e) => {
                if (e.target.value) {
                  onSelectTheme(e.target.value as ThemeId);
                }
              }}
              className="h-9 w-full rounded-lg border border-[#24303D] bg-[#0C1016] px-3 text-sm font-medium text-[#E6EEF5] focus:border-[#56B4E9] focus:outline-none disabled:opacity-50"
            >
              {filteredThemes.length === 0 && (
                <option value="" disabled>
                  Tidak ada tema yang cocok
                </option>
              )}
              {!activeInFiltered && filteredThemes.length > 0 && (
                <option value="" disabled>
                  — Pilih dari {filteredThemes.length} tema cocok —
                </option>
              )}
              {filteredThemes.map((plugin) => (
                <option key={plugin.id} value={plugin.id}>
                  [{plugin.category}] {plugin.label} — {plugin.subtitle}
                </option>
              ))}
            </select>
          </div>

          {/* Sub-Scene selector for themes supporting dual sub-scenes (e.g. Winter Ice) */}
          {supportsWinterSubScenes && (
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-medium text-[#C5D5E4]">
                  Adegan {activePlugin.label}
                </span>
                {config.sceneMode === 'auto' && (
                  <span className="font-mono-tabular text-[#8FA3B8]">
                    {activeScene === 'kite' ? 'Layangan' : 'Skating'} · Ganti{' '}
                    {secondsUntilSwitch} dtk
                  </span>
                )}
              </div>
              <div
                role="group"
                aria-label="Mode adegan Winter Ice"
                className="grid grid-cols-3 gap-1 rounded-lg border border-[#1D2733] bg-[#0B0F14] p-1"
              >
                {WINTER_SCENE_OPTIONS.map((opt) => {
                  const selected = config.sceneMode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onUpdateConfig({ sceneMode: opt.value })}
                      className={`min-h-[32px] rounded-md px-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#56B4E9] whitespace-nowrap truncate ${
                        selected
                          ? 'bg-[#1D3549] text-[#F1F8FD]'
                          : 'text-[#8FA3B8] hover:text-[#DCE8F2]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Dynamic Camera / Scene Mode selector rendered automatically for any plugin defining cameraModes */}
          {cameraModes && cameraModes.length > 0 && (
            <div>
              <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                <label
                  htmlFor="oil-rig-camera-select"
                  className="font-medium text-[#C5D5E4]"
                >
                  Mode Kamera / Adegan
                </label>
                <span className="text-[#8FA3B8]">
                  {config.oilRigCameraMode === (activePlugin.defaultCameraMode ?? 'full-cycle')
                    ? '4 fase otomatis'
                    : 'Loop kontinu halus'}
                </span>
              </div>
              <select
                id="oil-rig-camera-select"
                value={config.oilRigCameraMode}
                disabled={isRecording}
                onChange={(e) =>
                  onUpdateConfig({
                    oilRigCameraMode: e.target.value as OilRigCameraMode,
                  })
                }
                className="h-9 w-full rounded-lg border border-[#24303D] bg-[#0C1016] px-3 text-xs font-medium text-[#E6EEF5] focus:border-[#56B4E9] focus:outline-none disabled:opacity-50"
              >
                {cameraModes.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Explainer Telemetry HUD & Callout Toggle (shown ONLY for themes with supportsExplainerHud: true) */}
          {supportsExplainerHud && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-[#1E2835] bg-[#0B0F15] px-3 py-2">
              <div className="min-w-0">
                <span className="block text-xs font-medium text-[#D6E3EF]">
                  Telemetry HUD &amp; Callout
                </span>
                <span className="block text-[11px] text-[#7F94A9]">
                  Speedometer, RPM, label komponen &amp; garis ukur
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={config.showExplainerHud ?? true}
                aria-label="Telemetry HUD & Callout"
                onClick={() =>
                  onUpdateConfig({
                    showExplainerHud: !(config.showExplainerHud ?? true),
                  })
                }
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[#56B4E9] ${
                  (config.showExplainerHud ?? true)
                    ? 'bg-[#56B4E9]'
                    : 'bg-[#263342]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                    (config.showExplainerHud ?? true)
                      ? 'translate-x-4.5'
                      : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
          )}

          {/* Rasio Kanvas: 9:16 (1080x1920) & 1:1 (1080x1080) */}
          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-medium text-[#C5D5E4]">Rasio Kanvas</span>
              <span className="font-mono-tabular text-[#8FA3B8]">
                {config.aspectRatio === '9:16' ? '1080×1920' : '1080×1080'}
              </span>
            </div>
            <div
              role="group"
              aria-label="Pilih rasio kanvas"
              className="grid grid-cols-2 gap-1 rounded-lg border border-[#1D2733] bg-[#0B0F14] p-1"
            >
              {RATIO_OPTIONS.map((opt) => {
                const selected = config.aspectRatio === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={isRecording}
                    aria-pressed={selected}
                    onClick={() => onUpdateConfig({ aspectRatio: opt.value })}
                    className={`min-h-[32px] rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#56B4E9] disabled:opacity-50 whitespace-nowrap ${
                      selected
                        ? 'bg-[#1D3549] text-[#F1F8FD]'
                        : 'text-[#8FA3B8] hover:text-[#DCE8F2]'
                    }`}
                  >
                    <span className="font-mono-tabular">{opt.label}</span>{' '}
                    <span className="text-[11px] opacity-80">· {opt.sub}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 2. Kustomisasi Cepat (Palet Warna & Cuaca/Partikel) */}
        <div className="space-y-3 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-[#E6EEF5]">
            Kustomisasi Cepat
          </h2>

          {/* Palet Warna */}
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-xs text-[#B8C9DA] cursor-pointer">
              <span className="truncate">Langit Atas</span>
              <div className="flex items-center gap-1.5 rounded-lg border border-[#24303D] bg-[#0C1016] px-2 py-1">
                <input
                  type="color"
                  aria-label="Warna Langit Atas"
                  value={config.palette.skyTop}
                  onChange={(e) =>
                    onUpdateConfig({
                      palette: { ...config.palette, skyTop: e.target.value },
                    })
                  }
                  className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                <span className="font-mono-tabular text-[11px] text-[#9BB0C4] uppercase">
                  {config.palette.skyTop}
                </span>
              </div>
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#B8C9DA] cursor-pointer">
              <span className="truncate">Permukaan</span>
              <div className="flex items-center gap-1.5 rounded-lg border border-[#24303D] bg-[#0C1016] px-2 py-1">
                <input
                  type="color"
                  aria-label="Warna Permukaan Bawah"
                  value={config.palette.groundBottom}
                  onChange={(e) =>
                    onUpdateConfig({
                      palette: {
                        ...config.palette,
                        groundBottom: e.target.value,
                      },
                    })
                  }
                  className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                <span className="font-mono-tabular text-[11px] text-[#9BB0C4] uppercase">
                  {config.palette.groundBottom}
                </span>
              </div>
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#B8C9DA] cursor-pointer">
              <span className="truncate">Aksen / Efek</span>
              <div className="flex items-center gap-1.5 rounded-lg border border-[#24303D] bg-[#0C1016] px-2 py-1">
                <input
                  type="color"
                  aria-label="Warna Aksen dan Partikel"
                  value={config.palette.accentColor}
                  onChange={(e) =>
                    onUpdateConfig({
                      palette: {
                        ...config.palette,
                        accentColor: e.target.value,
                      },
                    })
                  }
                  className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                <span className="font-mono-tabular text-[11px] text-[#9BB0C4] uppercase">
                  {config.palette.accentColor}
                </span>
              </div>
            </label>
          </div>

          {/* Pilihan Cuaca / Partikel */}
          <div>
            <span className="mb-1 block text-xs font-medium text-[#C5D5E4]">
              Cuaca &amp; Partikel
            </span>
            <div
              role="group"
              aria-label="Pilih cuaca atau partikel"
              className="grid grid-cols-4 gap-1 rounded-lg border border-[#1D2733] bg-[#0B0F14] p-1"
            >
              {WEATHER_OPTIONS.map((opt) => {
                const selected = config.weather === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onUpdateConfig({ weather: opt.value })}
                    className={`min-h-[32px] rounded-md px-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#56B4E9] whitespace-nowrap truncate ${
                      selected
                        ? 'bg-[#1D3549] text-[#F1F8FD]'
                        : 'text-[#8FA3B8] hover:text-[#DCE8F2]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 3. Parameter Hi-Bit, Animasi & Teks Kaca Beku */}
        <div className="space-y-3 px-5 py-3.5">
          {/* Skala Piksel Slider 2px - 6px */}
          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label
                htmlFor="pixel-scale-slider"
                className="font-medium text-[#C5D5E4]"
              >
                Skala Piksel (Hi-Bit)
              </label>
              <span className="font-mono-tabular text-[#56B4E9]">
                {config.pixelScale}px · {grid.width}×{grid.height}
              </span>
            </div>
            <input
              id="pixel-scale-slider"
              type="range"
              min={2}
              max={6}
              step={1}
              value={config.pixelScale}
              onChange={(e) =>
                onUpdateConfig({
                  pixelScale: parseInt(e.target.value, 10) as PixelScale,
                })
              }
              className="studio-slider"
            />
          </div>

          {/* Kecepatan & Jumlah Karakter side-by-side */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label
                  htmlFor="speed-slider"
                  className="font-medium text-[#C5D5E4]"
                >
                  Kecepatan
                </label>
                <span className="font-mono-tabular text-[#56B4E9]">
                  {config.speed.toFixed(2)}×
                </span>
              </div>
              <input
                id="speed-slider"
                type="range"
                min={0.25}
                max={2.5}
                step={0.05}
                value={config.speed}
                onChange={(e) =>
                  onUpdateConfig({ speed: parseFloat(e.target.value) })
                }
                className="studio-slider"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label
                  htmlFor="character-count-slider"
                  className="font-medium text-[#C5D5E4]"
                >
                  Karakter
                </label>
                <span className="font-mono-tabular text-[#56B4E9]">
                  {activePlugin.fixedStoryCharacterLabel ?? charCountValue}
                </span>
              </div>
              <input
                id="character-count-slider"
                type="range"
                min={charMin}
                max={charMax}
                step={charStep}
                disabled={isFixedStoryCharacter}
                value={charCountValue}
                onChange={(e) =>
                  handleCharacterCountChange(parseInt(e.target.value, 10))
                }
                className="studio-slider disabled:opacity-45"
              />
            </div>
          </div>

          {/* Teks Samar / Kaca Beku di Balik Permukaan */}
          <div className="space-y-1.5 pt-0.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="frosted-text-input"
                className="text-xs font-medium text-[#C5D5E4]"
              >
                Teks Kaca Beku (di Balik Es / Latar)
              </label>
              {config.frostedText.length > 0 && (
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ frostedText: '' })}
                  className="text-xs font-medium text-[#8FA3B8] hover:text-white hover:underline"
                >
                  Kosongkan
                </button>
              )}
            </div>
            <textarea
              id="frosted-text-input"
              rows={2}
              maxLength={64}
              value={config.frostedText}
              onChange={(e) => onUpdateConfig({ frostedText: e.target.value })}
              placeholder="Ketik teks samar atau kosongkan..."
              className="w-full resize-none rounded-lg border border-[#24303D] bg-[#0C1016] px-3 py-1.5 text-sm text-[#E6EEF5] placeholder:text-[#5F7387] focus:border-[#56B4E9] focus:outline-none"
            />
            {config.frostedText.trim().length > 0 && (
              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="frosted-opacity-slider"
                    className="text-[#8FA3B8]"
                  >
                    Opasitas Teks Buram
                  </label>
                  <span className="font-mono-tabular text-[#8FA3B8]">
                    {Math.round(config.frostedTextOpacity * 100)}%
                  </span>
                </div>
                <input
                  id="frosted-opacity-slider"
                  type="range"
                  min={0.12}
                  max={0.6}
                  step={0.02}
                  value={config.frostedTextOpacity}
                  onChange={(e) =>
                    onUpdateConfig({
                      frostedTextOpacity: parseFloat(e.target.value),
                    })
                  }
                  className="studio-slider"
                />
              </div>
            )}
          </div>
        </div>

        {/* 4. Audio & Atmosfer Suara (Web Audio API + Upload BGM + Salin Prompt) */}
        <div className="space-y-3 px-5 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#E6EEF5]">
              Audio &amp; Atmosfer Suara
            </h2>
            <span className="text-[11px] text-[#8FA3B8]">
              Ikut terekam di video
            </span>
          </div>

          {/* Built-in Procedural Lo-Fi Ambient Music */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  role="switch"
                  aria-checked={audioConfig.musicEnabled && !hasCustomBgm}
                  aria-label="Aktifkan Musik Ambient Bawaan"
                  disabled={hasCustomBgm}
                  onClick={() =>
                    onUpdateAudio({ musicEnabled: !audioConfig.musicEnabled })
                  }
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[#56B4E9] disabled:opacity-40 ${
                    audioConfig.musicEnabled && !hasCustomBgm
                      ? 'bg-[#56B4E9]'
                      : 'bg-[#263342]'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      audioConfig.musicEnabled && !hasCustomBgm
                        ? 'translate-x-4.5'
                        : 'translate-x-0.5'
                    }`}
                  />
                </button>
                <label
                  htmlFor="music-volume-slider"
                  className="text-xs font-medium text-[#C5D5E4] truncate"
                >
                  Musik Ambient {hasCustomBgm ? '(Diganti BGM)' : ''}
                </label>
              </div>
              <span className="font-mono-tabular text-xs text-[#56B4E9]">
                {Math.round(audioConfig.musicVolume * 100)}%
              </span>
            </div>
            <input
              id="music-volume-slider"
              type="range"
              min={0}
              max={1}
              step={0.05}
              disabled={!audioConfig.musicEnabled || hasCustomBgm}
              value={audioConfig.musicVolume}
              onChange={(e) =>
                onUpdateAudio({ musicVolume: parseFloat(e.target.value) })
              }
              className="studio-slider disabled:opacity-40"
            />
          </div>

          {/* Theme-Synchronized SFX */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  role="switch"
                  aria-checked={audioConfig.sfxEnabled}
                  aria-label="Aktifkan Efek Suara Tema"
                  onClick={() =>
                    onUpdateAudio({ sfxEnabled: !audioConfig.sfxEnabled })
                  }
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[#56B4E9] ${
                    audioConfig.sfxEnabled ? 'bg-[#56B4E9]' : 'bg-[#263342]'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      audioConfig.sfxEnabled ? 'translate-x-4.5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
                <label
                  htmlFor="sfx-volume-slider"
                  className="text-xs font-medium text-[#C5D5E4] truncate"
                >
                  Efek Suara (SFX Tema)
                </label>
              </div>
              <span className="font-mono-tabular text-xs text-[#56B4E9]">
                {Math.round(audioConfig.sfxVolume * 100)}%
              </span>
            </div>
            <input
              id="sfx-volume-slider"
              type="range"
              min={0}
              max={1}
              step={0.05}
              disabled={!audioConfig.sfxEnabled}
              value={audioConfig.sfxVolume}
              onChange={(e) =>
                onUpdateAudio({ sfxVolume: parseFloat(e.target.value) })
              }
              className="studio-slider disabled:opacity-40"
            />
          </div>

          {/* Upload Custom BGM (MP3/WAV) + Independent Volume */}
          <div className="space-y-2 rounded-lg border border-[#1E2835] bg-[#0B0F15] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Music className="h-3.5 w-3.5 shrink-0 text-[#8FA3B8]" aria-hidden="true" />
                <span className="text-xs font-medium text-[#C5D5E4] truncate">
                  {audioConfig.customBgmName ?? 'Upload BGM Kustom (MP3 / WAV)'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  ref={bgmInputRef}
                  type="file"
                  accept="audio/mpeg,audio/wav,audio/ogg,audio/*,.mp3,.wav"
                  aria-label="Pilih file BGM kustom MP3 atau WAV"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      onUploadCustomBgm(file);
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => bgmInputRef.current?.click()}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-[#263445] bg-[#151D27] px-2 text-[11px] font-medium text-[#D5E3F0] transition-colors hover:border-[#3A4F66] hover:text-white disabled:opacity-45 whitespace-nowrap"
                >
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  {hasCustomBgm ? 'Ganti' : 'Unggah'}
                </button>
                {hasCustomBgm && (
                  <button
                    type="button"
                    disabled={isRecording}
                    aria-label="Hapus BGM kustom"
                    onClick={onClearCustomBgm}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#2E2226] bg-[#1E161A] text-[#E89898] transition-colors hover:bg-[#2C1C20] disabled:opacity-45"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {hasCustomBgm && (
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <label htmlFor="custom-bgm-volume-slider" className="text-[#94ABC0]">
                    Volume BGM Kustom (Loop Otomatis)
                  </label>
                  <span className="font-mono-tabular text-[#56B4E9]">
                    {Math.round(audioConfig.customBgmVolume * 100)}%
                  </span>
                </div>
                <input
                  id="custom-bgm-volume-slider"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={audioConfig.customBgmVolume}
                  onChange={(e) =>
                    onUpdateAudio({
                      customBgmVolume: parseFloat(e.target.value),
                    })
                  }
                  className="studio-slider"
                />
              </div>
            )}

            {bgmUploadError && (
              <p role="alert" className="text-[11px] text-[#F28B82]">
                {bgmUploadError}
              </p>
            )}
          </div>

          {/* Copy English BGM Prompt for Active Theme */}
          <button
            type="button"
            onClick={handleCopyPrompt}
            className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[#24303D] bg-[#141B24] px-3 text-xs font-medium text-[#C8D8E8] transition-colors hover:border-[#394D63] hover:text-white focus-visible:outline-2 focus-visible:outline-[#56B4E9]"
          >
            {promptCopied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#5BD69C]" aria-hidden="true" />
                Prompt BGM Tersalin ke Clipboard!
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Salin Prompt BGM Tema Ini
              </>
            )}
          </button>
        </div>
      </div>

      {/* 5. Pinned Export Footer: Always visible above the fold on desktop */}
      <footer className="shrink-0 space-y-2.5 border-t border-[#1E2833] bg-[#0F141B] px-5 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#E6EEF5]">
            Ekspor Loop Video
          </h2>
          <span className="font-mono-tabular text-xs text-[#8FA3B8]">
            60 FPS · {videoFormatLabel}
          </span>
        </div>

        {/* Pilihan Format Durasi: 10 dtk, 15 dtk, 30 dtk */}
        <div
          role="group"
          aria-label="Pilih durasi ekspor video"
          className="grid grid-cols-3 gap-1 rounded-lg border border-[#1D2733] bg-[#0B0F14] p-1"
        >
          {EXPORT_DURATIONS.map((dur: ExportDuration) => {
            const selected = config.exportDuration === dur;
            return (
              <button
                key={dur}
                type="button"
                disabled={isRecording}
                aria-pressed={selected}
                onClick={() => onUpdateConfig({ exportDuration: dur })}
                className={`min-h-[32px] rounded-md font-mono-tabular text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#56B4E9] disabled:opacity-50 whitespace-nowrap ${
                  selected
                    ? 'bg-[#1D3549] text-[#F1F8FD]'
                    : 'text-[#8FA3B8] hover:text-[#DCE8F2]'
                }`}
              >
                {dur} dtk
              </button>
            );
          })}
        </div>

        {/* Seamless Loop Toggle */}
        <div className="flex items-center justify-between gap-3">
          <div>
            <span className="block text-xs font-medium text-[#D6E3EF]">
              Mode Seamless Loop
            </span>
            <span className="block text-[11px] text-[#7F94A9]">
              Sinkronkan awal &amp; akhir video menyambung mulus
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={config.seamlessLoop}
            aria-label="Mode Seamless Loop"
            disabled={isRecording}
            onClick={() =>
              onUpdateConfig({ seamlessLoop: !config.seamlessLoop })
            }
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#56B4E9] disabled:opacity-50 ${
              config.seamlessLoop ? 'bg-[#56B4E9]' : 'bg-[#263342]'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                config.seamlessLoop ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Playback & Primary Record CTA */}
        <div className="flex items-center gap-2.5 pt-0.5">
          <button
            type="button"
            onClick={() => onUpdateConfig({ isPaused: !config.isPaused })}
            disabled={isRecording}
            aria-label={config.isPaused ? 'Lanjutkan animasi' : 'Jeda animasi'}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#24303D] bg-[#161D26] px-3.5 text-xs font-medium text-[#D4E2EE] transition-colors hover:border-[#374B60] hover:text-white focus-visible:outline-2 focus-visible:outline-[#56B4E9] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            {config.isPaused ? (
              <>
                <Play className="h-4 w-4" aria-hidden="true" />
                Lanjut
              </>
            ) : (
              <>
                <Pause className="h-4 w-4" aria-hidden="true" />
                Jeda
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleRecording}
            className={`inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E89B3C] whitespace-nowrap ${
              isRecording
                ? 'bg-[#C94444] text-white hover:bg-[#DC5252]'
                : 'bg-[#E89B3C] text-[#11151B] hover:bg-[#F3AB4F]'
            }`}
          >
            {isRecording ? (
              <>
                <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                Hentikan ({recordingElapsed.toFixed(0)}/{config.exportDuration} dtk)
              </>
            ) : (
              <>
                <Video className="h-4 w-4" aria-hidden="true" />
                Render &amp; Download Video
              </>
            )}
          </button>
        </div>

        {recordingError && (
          <p role="alert" className="text-xs leading-relaxed text-[#F28B82]">
            {recordingError}
          </p>
        )}

        {lastRecording && !isRecording && (
          <div className="flex items-center justify-between gap-2 pt-0.5 text-xs text-[#9BB6CC]">
            <span className="truncate">
              Tersimpan · {formatFileSize(lastRecording.sizeBytes)} (
              {lastRecording.durationSeconds.toFixed(1)} dtk)
            </span>
            <a
              href={lastRecording.url}
              download={lastRecording.filename}
              className="inline-flex items-center gap-1 font-medium text-[#56B4E9] hover:text-[#86CCF5] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Unduh Ulang
            </a>
          </div>
        )}
      </footer>
    </aside>
  );
}
