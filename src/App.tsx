import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ControlDeck } from './components/ControlDeck';
import { DioramaStage, type StageActions } from './components/DioramaStage';
import { StudioAudioEngine } from './diorama/audioEngine';
import {
  detectSupportedVideoFormat,
  startCanvasRecording,
  type RecorderHandle,
  type RecordingResult,
} from './diorama/recorder';
import {
  AUTO_CYCLE_SECONDS,
  type ActiveScene,
  type AudioConfig,
  type DioramaConfig,
  type OilRigCameraMode,
  type ThemeId,
} from './diorama/types';
import { getThemePlugin } from './themes/registry';
import type {
  ThemeAudioEvent,
  ThemeContinuousAudioPatch,
} from './themes/types';

function createInitialConfig(theme: ThemeId = 'winter-ice'): DioramaConfig {
  const plugin = getThemePlugin(theme);
  return {
    theme,
    aspectRatio: '9:16',
    sceneMode: 'auto',
    oilRigCameraMode: (plugin.defaultCameraMode as OilRigCameraMode) ?? 'full-cycle',
    speed: 1.0,
    kiteCharacterCount: 2,
    skatingCharacterCount: 4,
    themeCharacterCount: plugin.defaultCharacterCount,
    pixelScale: 4, // Hi-Bit default 4px (270x480 on 9:16, 270x270 on 1:1)
    weather: plugin.defaultWeather,
    palette: { ...plugin.defaultPalette },
    frostedText: plugin.defaultFrostedText,
    frostedTextOpacity: 0.34,
    exportDuration: 15,
    seamlessLoop: true,
    showExplainerHud: true,
    isPaused: false,
  };
}

function createInitialAudioConfig(): AudioConfig {
  return {
    musicEnabled: true,
    musicVolume: 0.4,
    sfxEnabled: true,
    sfxVolume: 0.6,
    customBgmVolume: 0.55,
    customBgmName: null,
    isMuted: false,
  };
}

export default function App() {
  const [config, setConfig] = useState<DioramaConfig>(() =>
    createInitialConfig('winter-ice')
  );
  const [audioConfig, setAudioConfig] = useState<AudioConfig>(() =>
    createInitialAudioConfig()
  );
  const [activeScene, setActiveScene] = useState<ActiveScene>('kite');
  const [secondsUntilSwitch, setSecondsUntilSwitch] =
    useState<number>(AUTO_CYCLE_SECONDS);

  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingElapsed, setRecordingElapsed] = useState<number>(0);
  const [recordingProgress, setRecordingProgress] = useState<number>(0);
  const [lastRecording, setLastRecording] = useState<RecordingResult | null>(
    null
  );
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const [bgmUploadError, setBgmUploadError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageActionsRef = useRef<StageActions | null>(null);
  const recorderHandleRef = useRef<RecorderHandle | null>(null);
  const lastRecordingUrlRef = useRef<string | null>(null);
  const audioEngineRef = useRef<StudioAudioEngine | null>(null);

  const formatInfo = useMemo(() => detectSupportedVideoFormat(true), []);

  // Initialize StudioAudioEngine once and cleanly dispose on unmount
  useEffect(() => {
    const engine = new StudioAudioEngine();
    audioEngineRef.current = engine;

    const unlockAudio = () => {
      void engine.resume();
    };
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });

    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      recorderHandleRef.current?.stopEarly();
      engine.dispose();
      audioEngineRef.current = null;
      if (lastRecordingUrlRef.current) {
        URL.revokeObjectURL(lastRecordingUrlRef.current);
      }
    };
  }, []);

  // Sync visual theme, sub-scene, pause state, and audio settings into Web Audio engine
  useEffect(() => {
    audioEngineRef.current?.updateState(
      config.theme,
      activeScene,
      audioConfig,
      config.isPaused
    );
  }, [config.theme, activeScene, audioConfig, config.isPaused]);

  const handleUpdateConfig = useCallback((patch: Partial<DioramaConfig>) => {
    void audioEngineRef.current?.resume();
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateAudio = useCallback((patch: Partial<AudioConfig>) => {
    void audioEngineRef.current?.resume();
    setAudioConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleToggleMute = useCallback(() => {
    void audioEngineRef.current?.resume();
    setAudioConfig((prev) => ({ ...prev, isMuted: !prev.isMuted }));
  }, []);

  const handleSelectTheme = useCallback((theme: ThemeId) => {
    void audioEngineRef.current?.resume();
    const plugin = getThemePlugin(theme);
    setConfig((prev) => ({
      ...prev,
      theme,
      weather: plugin.defaultWeather,
      palette: { ...plugin.defaultPalette },
      themeCharacterCount: plugin.defaultCharacterCount,
      frostedText: plugin.preservesFrostedTextOnSelect
        ? prev.frostedText || plugin.defaultFrostedText
        : plugin.defaultFrostedText,
    }));
  }, []);

  const handleResetDefaults = useCallback(() => {
    setConfig((prev) => ({
      ...createInitialConfig(prev.theme),
      aspectRatio: prev.aspectRatio,
    }));
    audioEngineRef.current?.clearCustomBgm();
    setAudioConfig(createInitialAudioConfig());
    setRecordingError(null);
    setBgmUploadError(null);
  }, []);

  const handleUploadCustomBgm = useCallback(async (file: File) => {
    const engine = audioEngineRef.current;
    if (!engine) return;
    setBgmUploadError(null);
    try {
      const name = await engine.loadCustomBgm(file);
      setAudioConfig((prev) => ({
        ...prev,
        customBgmName: name,
      }));
    } catch {
      setBgmUploadError('Gagal memuat file audio. Pastikan format MP3 atau WAV valid.');
    }
  }, []);

  const handleClearCustomBgm = useCallback(() => {
    audioEngineRef.current?.clearCustomBgm();
    setAudioConfig((prev) => ({
      ...prev,
      customBgmName: null,
    }));
    setBgmUploadError(null);
  }, []);

  const handleTransitionStatus = useCallback(
    (scene: ActiveScene, secLeft: number) => {
      setActiveScene(scene);
      setSecondsUntilSwitch(secLeft);
    },
    []
  );

  const handleAudioTrigger = useCallback((event: ThemeAudioEvent) => {
    audioEngineRef.current?.triggerThemeEvent(event);
  }, []);

  const handleContinuousAudio = useCallback((patch: ThemeContinuousAudioPatch) => {
    audioEngineRef.current?.updateContinuousAudio(patch);
  }, []);

  const handleToggleRecording = useCallback(async () => {
    if (isRecording) {
      recorderHandleRef.current?.stopEarly();
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = audioEngineRef.current;
    if (engine) {
      await engine.resume();
    }
    const audioStream = engine?.getRecordingAudioStream() ?? null;

    // Ensure animation is playing; if Seamless Loop or story plugin is active, align t=0 cleanly
    const activePlugin = getThemePlugin(config.theme);
    const isStoryTheme = Boolean(activePlugin.isStoryLoop);
    setConfig((prev) => ({
      ...prev,
      isPaused: false,
      speed: prev.seamlessLoop || isStoryTheme ? 1.0 : prev.speed,
    }));
    if (config.seamlessLoop || isStoryTheme) {
      stageActionsRef.current?.resetLoopClock();
    }

    setRecordingError(null);
    setRecordingElapsed(0);
    setRecordingProgress(0);

    const handle = startCanvasRecording(
      canvas,
      config.exportDuration,
      {
        theme: config.theme,
        aspectRatio: config.aspectRatio,
        audioStream,
      },
      {
        onProgress: (elapsed, ratio) => {
          setRecordingElapsed(elapsed);
          setRecordingProgress(ratio);
        },
        onComplete: (result) => {
          if (lastRecordingUrlRef.current) {
            URL.revokeObjectURL(lastRecordingUrlRef.current);
          }
          lastRecordingUrlRef.current = result.url;
          setLastRecording(result);
          setIsRecording(false);
          setRecordingProgress(0);
          setRecordingElapsed(0);
          recorderHandleRef.current = null;
        },
        onError: (message) => {
          setRecordingError(message);
          setIsRecording(false);
          setRecordingProgress(0);
          setRecordingElapsed(0);
          recorderHandleRef.current = null;
        },
      }
    );

    if (handle) {
      recorderHandleRef.current = handle;
      setIsRecording(true);
    }
  }, [
    isRecording,
    config.exportDuration,
    config.theme,
    config.aspectRatio,
    config.seamlessLoop,
  ]);

  return (
    <main className="flex min-h-screen w-full flex-col bg-[#0B0E12] text-[#E6EEF5] lg:h-screen lg:flex-row lg:overflow-hidden">
      <DioramaStage
        config={config}
        activeScene={activeScene}
        isMuted={audioConfig.isMuted}
        isRecording={isRecording}
        recordingProgress={recordingProgress}
        recordingElapsed={recordingElapsed}
        canvasRef={canvasRef}
        stageActionsRef={stageActionsRef}
        onToggleMute={handleToggleMute}
        onTransitionStatus={handleTransitionStatus}
        onAudioTrigger={handleAudioTrigger}
        onContinuousAudio={handleContinuousAudio}
      />

      <ControlDeck
        config={config}
        audioConfig={audioConfig}
        activeScene={activeScene}
        secondsUntilSwitch={secondsUntilSwitch}
        videoFormatLabel={formatInfo.format.label}
        isRecording={isRecording}
        recordingElapsed={recordingElapsed}
        lastRecording={lastRecording}
        recordingError={recordingError}
        bgmUploadError={bgmUploadError}
        onSelectTheme={handleSelectTheme}
        onUpdateConfig={handleUpdateConfig}
        onUpdateAudio={handleUpdateAudio}
        onUploadCustomBgm={handleUploadCustomBgm}
        onClearCustomBgm={handleClearCustomBgm}
        onToggleRecording={handleToggleRecording}
        onResetDefaults={handleResetDefaults}
      />
    </main>
  );
}
