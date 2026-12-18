import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ControlDeck } from './components/ControlDeck';
import { DioramaStage, type StageActions } from './components/DioramaStage';
import {
  detectSupportedVideoFormat,
  startCanvasRecording,
  type RecorderHandle,
  type RecordingResult,
} from './diorama/recorder';
import {
  AUTO_CYCLE_SECONDS,
  THEME_PRESETS,
  type ActiveScene,
  type DioramaConfig,
  type ThemeId,
} from './diorama/types';

function createInitialConfig(theme: ThemeId = 'winter-ice'): DioramaConfig {
  const preset = THEME_PRESETS[theme];
  return {
    theme,
    aspectRatio: '9:16',
    sceneMode: 'auto',
    speed: 1.0,
    kiteCharacterCount: 2,
    skatingCharacterCount: 4,
    themeCharacterCount: preset.defaultCharacterCount,
    pixelScale: 4, // Hi-Bit default 4px (270x480 on 9:16, 270x270 on 1:1)
    weather: preset.defaultWeather,
    palette: { ...preset.defaultPalette },
    frostedText: preset.defaultFrostedText,
    frostedTextOpacity: 0.34,
    exportDuration: 15,
    seamlessLoop: true,
    isPaused: false,
  };
}

export default function App() {
  const [config, setConfig] = useState<DioramaConfig>(() =>
    createInitialConfig('winter-ice')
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

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageActionsRef = useRef<StageActions | null>(null);
  const recorderHandleRef = useRef<RecorderHandle | null>(null);
  const lastRecordingUrlRef = useRef<string | null>(null);

  const formatInfo = useMemo(() => detectSupportedVideoFormat(), []);

  useEffect(() => {
    return () => {
      recorderHandleRef.current?.stopEarly();
      if (lastRecordingUrlRef.current) {
        URL.revokeObjectURL(lastRecordingUrlRef.current);
      }
    };
  }, []);

  const handleUpdateConfig = useCallback((patch: Partial<DioramaConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectTheme = useCallback((theme: ThemeId) => {
    const preset = THEME_PRESETS[theme];
    setConfig((prev) => ({
      ...prev,
      theme,
      weather: preset.defaultWeather,
      palette: { ...preset.defaultPalette },
      themeCharacterCount: preset.defaultCharacterCount,
      frostedText:
        theme === 'winter-ice'
          ? prev.frostedText || preset.defaultFrostedText
          : '',
    }));
  }, []);

  const handleResetDefaults = useCallback(() => {
    setConfig((prev) => ({
      ...createInitialConfig(prev.theme),
      aspectRatio: prev.aspectRatio,
    }));
    setRecordingError(null);
  }, []);

  const handleTransitionStatus = useCallback(
    (scene: ActiveScene, secLeft: number) => {
      setActiveScene(scene);
      setSecondsUntilSwitch(secLeft);
    },
    []
  );

  const handleToggleRecording = useCallback(() => {
    if (isRecording) {
      recorderHandleRef.current?.stopEarly();
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    // Ensure animation is playing; if Seamless Loop is active, align t=0 cleanly with recording start
    setConfig((prev) => ({
      ...prev,
      isPaused: false,
      speed: prev.seamlessLoop ? 1.0 : prev.speed,
    }));
    if (config.seamlessLoop) {
      stageActionsRef.current?.resetLoopClock();
    }

    setRecordingError(null);
    setRecordingElapsed(0);
    setRecordingProgress(0);

    const handle = startCanvasRecording(
      canvas,
      config.exportDuration,
      { theme: config.theme, aspectRatio: config.aspectRatio },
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
  }, [isRecording, config.exportDuration, config.theme, config.aspectRatio, config.seamlessLoop]);

  return (
    <main className="flex min-h-screen w-full flex-col bg-[#0B0E12] text-[#E6EEF5] lg:h-screen lg:flex-row lg:overflow-hidden">
      <DioramaStage
        config={config}
        activeScene={activeScene}
        isRecording={isRecording}
        recordingProgress={recordingProgress}
        recordingElapsed={recordingElapsed}
        canvasRef={canvasRef}
        stageActionsRef={stageActionsRef}
        onTransitionStatus={handleTransitionStatus}
      />

      <ControlDeck
        config={config}
        activeScene={activeScene}
        secondsUntilSwitch={secondsUntilSwitch}
        videoFormatLabel={formatInfo.format.label}
        isRecording={isRecording}
        recordingElapsed={recordingElapsed}
        lastRecording={lastRecording}
        recordingError={recordingError}
        onSelectTheme={handleSelectTheme}
        onUpdateConfig={handleUpdateConfig}
        onToggleRecording={handleToggleRecording}
        onResetDefaults={handleResetDefaults}
      />
    </main>
  );
}
