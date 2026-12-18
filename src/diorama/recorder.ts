import {
  getCanvasDimensions,
  selectBestVideoMimeType,
  type VideoFormatSelection,
} from './simulation';
import type { AspectRatio, ExportDuration, ThemeId } from './types';

export interface RecordingResult {
  url: string;
  filename: string;
  sizeBytes: number;
  mimeType: string;
  durationSeconds: number;
}

export interface RecorderHandle {
  stopEarly: () => void;
}

export function detectSupportedVideoFormat(): {
  supported: boolean;
  format: VideoFormatSelection;
} {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return {
      supported: false,
      format: { mimeType: '', extension: 'webm', label: 'WebM' },
    };
  }

  const format = selectBestVideoMimeType((mime) => {
    try {
      return MediaRecorder.isTypeSupported(mime);
    } catch {
      return false;
    }
  });

  return { supported: true, format };
}

export function triggerBlobDownload(url: string, filename: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

/**
 * Starts a 60 FPS MediaRecorder capture from the native 1080x1920 or 1080x1080 HD-2D canvas.
 */
export function startCanvasRecording(
  canvas: HTMLCanvasElement,
  durationSeconds: ExportDuration,
  meta: {
    theme: ThemeId;
    aspectRatio: AspectRatio;
  },
  callbacks: {
    onProgress: (elapsedSeconds: number, ratio: number) => void;
    onComplete: (result: RecordingResult) => void;
    onError: (message: string) => void;
  }
): RecorderHandle | null {
  const { supported, format } = detectSupportedVideoFormat();
  if (!supported || typeof canvas.captureStream !== 'function') {
    callbacks.onError(
      'Browser ini belum mendukung perekaman MediaRecorder pada canvas.'
    );
    return null;
  }

  const dims = getCanvasDimensions(meta.aspectRatio);
  const stream = canvas.captureStream(60);
  const chunks: BlobPart[] = [];

  let recorder: MediaRecorder;
  try {
    const options: MediaRecorderOptions = {
      videoBitsPerSecond: 12_000_000,
    };
    if (format.mimeType) {
      options.mimeType = format.mimeType;
    }
    recorder = new MediaRecorder(stream, options);
  } catch {
    try {
      recorder = new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      callbacks.onError('Gagal memulai perekam video pada browser ini.');
      return null;
    }
  }

  const startTime = performance.now();
  let stopped = false;

  const cleanupTracks = () => {
    stream.getTracks().forEach((track) => track.stop());
  };

  recorder.ondataavailable = (event: BlobEvent) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  recorder.onerror = () => {
    if (stopped) return;
    stopped = true;
    window.clearInterval(timerId);
    cleanupTracks();
    callbacks.onError('Terjadi kendala saat merekam frame video.');
  };

  recorder.onstop = () => {
    window.clearInterval(timerId);
    cleanupTracks();
    const elapsed = Math.min(
      durationSeconds,
      (performance.now() - startTime) / 1000
    );
    const resolvedMime = recorder.mimeType || format.mimeType || 'video/webm';
    const ext = resolvedMime.includes('mp4') ? 'mp4' : 'webm';
    const blob = new Blob(chunks, { type: resolvedMime });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
    const filename = `pixel-loop-${meta.theme}-${dims.width}x${dims.height}-${durationSeconds}s-${stamp}.${ext}`;

    triggerBlobDownload(url, filename);
    callbacks.onComplete({
      url,
      filename,
      sizeBytes: blob.size,
      mimeType: resolvedMime,
      durationSeconds: elapsed,
    });
  };

  const stopRecording = () => {
    if (stopped) return;
    stopped = true;
    window.clearInterval(timerId);
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
  };

  const timerId = window.setInterval(() => {
    const elapsed = (performance.now() - startTime) / 1000;
    const ratio = Math.min(1, elapsed / durationSeconds);
    callbacks.onProgress(Math.min(durationSeconds, elapsed), ratio);
    if (elapsed >= durationSeconds) {
      stopRecording();
    }
  }, 100);

  recorder.start(250);

  return {
    stopEarly: stopRecording,
  };
}
