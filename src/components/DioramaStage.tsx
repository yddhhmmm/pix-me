import { useEffect, useRef } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { OilRigContinuousAudio } from '../diorama/oilRig';
import {
  DioramaRenderer,
  type DioramaAudioTrigger,
} from '../diorama/renderer';
import {
  getCanvasDimensions,
  getPixelGridDimensions,
} from '../diorama/simulation';
import {
  OIL_RIG_CAMERA_OPTIONS,
  THEME_PRESETS,
  type ActiveScene,
  type DioramaConfig,
} from '../diorama/types';

export interface StageActions {
  resetLoopClock: () => void;
}

interface DioramaStageProps {
  config: DioramaConfig;
  activeScene: ActiveScene;
  isMuted: boolean;
  isRecording: boolean;
  recordingProgress: number;
  recordingElapsed: number;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  stageActionsRef: React.MutableRefObject<StageActions | null>;
  onToggleMute: () => void;
  onTransitionStatus: (activeScene: ActiveScene, secondsUntilSwitch: number) => void;
  onAudioTrigger: (event: DioramaAudioTrigger) => void;
  onOilRigAudioState: (state: OilRigContinuousAudio) => void;
}

export function DioramaStage({
  config,
  activeScene,
  isMuted,
  isRecording,
  recordingProgress,
  recordingElapsed,
  canvasRef,
  stageActionsRef,
  onToggleMute,
  onTransitionStatus,
  onAudioTrigger,
  onOilRigAudioState,
}: DioramaStageProps) {
  const configRef = useRef<DioramaConfig>(config);
  const statusCbRef = useRef(onTransitionStatus);
  const audioTriggerCbRef = useRef(onAudioTrigger);
  const oilRigAudioCbRef = useRef(onOilRigAudioState);
  const rendererRef = useRef<DioramaRenderer | null>(null);
  const wakeLoopRef = useRef<(() => void) | null>(null);
  const prevModeRef = useRef(config.sceneMode);
  const prevThemeRef = useRef(config.theme);
  const prevRatioRef = useRef(config.aspectRatio);
  const prevRigCamRef = useRef(config.oilRigCameraMode);

  useEffect(() => {
    configRef.current = config;
    if (prevModeRef.current !== config.sceneMode) {
      prevModeRef.current = config.sceneMode;
      if (config.sceneMode === 'auto') {
        rendererRef.current?.resetTransitionClock();
      }
      if (config.sceneMode === 'kite') {
        rendererRef.current?.clearTrails();
      }
    }
    if (prevThemeRef.current !== config.theme) {
      prevThemeRef.current = config.theme;
      rendererRef.current?.resetLoopClock();
    }
    if (prevRigCamRef.current !== config.oilRigCameraMode) {
      prevRigCamRef.current = config.oilRigCameraMode;
      rendererRef.current?.resetLoopClock();
    }
    if (prevRatioRef.current !== config.aspectRatio) {
      prevRatioRef.current = config.aspectRatio;
      rendererRef.current?.clearTrails();
    }
    // Wake the render loop if it was parked in paused state (either to paint 1 updated frame or resume playback)
    wakeLoopRef.current?.();
  }, [config]);

  useEffect(() => {
    statusCbRef.current = onTransitionStatus;
  }, [onTransitionStatus]);

  useEffect(() => {
    audioTriggerCbRef.current = onAudioTrigger;
  }, [onAudioTrigger]);

  useEffect(() => {
    oilRigAudioCbRef.current = onOilRigAudioState;
  }, [onOilRigAudioState]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const renderer = new DioramaRenderer();
    rendererRef.current = renderer;
    stageActionsRef.current = {
      resetLoopClock: () => renderer.resetLoopClock(),
    };

    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    let isScheduled = false;
    let lastTs = performance.now();
    let lastReportedScene: ActiveScene | null = null;
    let lastReportedSec = -1;

    const scheduleNext = (frameMs: number) => {
      if (disposed || isScheduled) return;
      isScheduled = true;
      // If software rendering takes > 14ms, yield briefly so UI & compositor stay responsive
      if (frameMs > 14) {
        timerId = window.setTimeout(() => {
          timerId = 0;
          if (!disposed) rafId = window.requestAnimationFrame(tick);
        }, 16);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const tick = (now: number) => {
      rafId = 0;
      isScheduled = false;
      if (disposed) return;

      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const cfg = configRef.current;
      const t0 = performance.now();
      const state = renderer.renderFrame(
        ctx,
        cfg,
        dt,
        (evt) => {
          audioTriggerCbRef.current(evt);
        },
        (rigAudio) => {
          oilRigAudioCbRef.current(rigAudio);
        }
      );
      const frameMs = performance.now() - t0;

      if (state.lumberjackPhase) {
        canvas.dataset.lumberjackPhase = state.lumberjackPhase;
      } else {
        delete canvas.dataset.lumberjackPhase;
      }

      if (state.oilRigPhase) {
        canvas.dataset.oilRigPhase = state.oilRigPhase;
      } else {
        delete canvas.dataset.oilRigPhase;
      }

      const roundedSec = Math.ceil(state.secondsUntilSwitch);
      if (
        cfg.theme === 'winter-ice' &&
        (state.activeScene !== lastReportedScene ||
          (cfg.sceneMode === 'auto' && roundedSec !== lastReportedSec))
      ) {
        lastReportedScene = state.activeScene;
        lastReportedSec = roundedSec;
        statusCbRef.current(state.activeScene, roundedSec);
      }

      // Park RAF completely when paused (0% CPU until unpaused or config changes)
      if (!cfg.isPaused) {
        scheduleNext(frameMs);
      }
    };

    wakeLoopRef.current = () => {
      if (disposed) return;
      if (!isScheduled) {
        lastTs = performance.now();
        scheduleNext(0);
      }
    };

    scheduleNext(0);

    return () => {
      disposed = true;
      wakeLoopRef.current = null;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      stageActionsRef.current = null;
    };
  }, [canvasRef, stageActionsRef]);

  const dims = getCanvasDimensions(config.aspectRatio);
  const grid = getPixelGridDimensions(config.pixelScale, config.aspectRatio);
  const preset = THEME_PRESETS[config.theme];

  const rigCameraOption = OIL_RIG_CAMERA_OPTIONS.find(
    (o) => o.value === config.oilRigCameraMode
  );

  const sceneSummary =
    config.theme === 'winter-ice'
      ? activeScene === 'kite'
        ? `${preset.label} · Bermain Layangan`
        : `${preset.label} · Ice Skating`
      : config.theme === 'offshore-oil-rig' && rigCameraOption
        ? `${preset.label} · ${rigCameraOption.shortLabel}`
        : preset.label;

  const isSquare = config.aspectRatio === '1:1';

  return (
    <section
      aria-label="Pratinjau Multi-Theme Pixel Loop Studio"
      className="flex flex-1 flex-col items-center justify-center px-4 py-5 lg:px-8 lg:py-6"
    >
      <div className="relative flex flex-col items-center">
        {/* Crisp HD-2D Canvas Container adapting smoothly between 9:16 and 1:1 */}
        <div className="relative overflow-hidden rounded-xl border border-[#222C38] bg-[#0D1117] shadow-[0_24px_64px_rgba(0,0,0,0.68)]">
          <canvas
            ref={canvasRef}
            width={dims.width}
            height={dims.height}
            data-testid="diorama-canvas"
            data-theme={config.theme}
            data-aspect-ratio={config.aspectRatio}
            data-scene-mode={config.sceneMode}
            data-oil-rig-camera={config.oilRigCameraMode}
            data-active-scene={activeScene}
            data-pixel-scale={config.pixelScale}
            data-weather={config.weather}
            data-seamless={config.seamlessLoop ? 'true' : 'false'}
            data-recording={isRecording ? 'true' : 'false'}
            className={
              isSquare
                ? 'block aspect-square w-[min(90vw,540px)] h-auto lg:h-[min(78vh,740px)] lg:w-auto'
                : 'block aspect-[9/16] h-[min(72vh,760px)] w-auto max-w-[calc(100vw-32px)] lg:h-[min(86vh,820px)]'
            }
          />

          {/* Quick Mute / Unmute Audio toggle button on preview stage */}
          <button
            type="button"
            onClick={onToggleMute}
            aria-pressed={isMuted}
            aria-label={isMuted ? 'Aktifkan suara pratinjau' : 'Bisukan suara pratinjau'}
            title={isMuted ? 'Aktifkan suara pratinjau' : 'Bisukan suara pratinjau'}
            className="absolute right-3 top-3 inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-[#0B0E12]/75 px-2.5 text-xs font-medium text-[#E8F1F8] backdrop-blur-sm transition-colors hover:border-white/30 hover:bg-[#111720]/90 focus-visible:outline-2 focus-visible:outline-[#56B4E9]"
          >
            {isMuted ? (
              <>
                <VolumeX className="h-4 w-4 text-[#F28B82]" aria-hidden="true" />
                <span>Mute</span>
              </>
            ) : (
              <>
                <Volume2 className="h-4 w-4 text-[#56B4E9]" aria-hidden="true" />
                <span>Audio</span>
              </>
            )}
          </button>

          {/* Subtle non-intrusive bottom recording progress bar strictly during active export */}
          {isRecording && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pb-3 pt-6"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#F5FAFF]">
                <span>
                  Merekam {dims.width}×{dims.height} + Audio
                  {config.seamlessLoop ? ' · Seamless Loop' : ''}
                </span>
                <span className="font-mono-tabular">
                  {recordingElapsed.toFixed(1)} / {config.exportDuration.toFixed(1)} dtk
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full bg-[#E89B3C] transition-[width] duration-100"
                  style={{ width: `${Math.round(recordingProgress * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Clean unboxed typographic metadata below the canvas */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs text-[#8FA3B8]">
          <span className="text-[#D8E5F0]">{sceneSummary}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">
            {dims.width}×{dims.height} ({config.aspectRatio})
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">
            Hi-Bit {grid.width}×{grid.height} ({config.pixelScale}px)
          </span>
        </div>
      </div>
    </section>
  );
}
