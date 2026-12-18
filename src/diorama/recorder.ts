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

export function detectSupportedVideoFormat(hasAudio: boolean = true): {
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
  }, hasAudio);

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
 * Starts a 60 FPS MediaRecorder capture combining the HD-2D canvas video stream
 * AND the live Web Audio API MediaStreamAudioDestinationNode track into one video file!
 */
export function startCanvasRecording(
  canvas: HTMLCanvasElement,
  durationSeconds: ExportDuration,
  meta: {
    theme: ThemeId;
    aspectRatio: AspectRatio;
    audioStream?: MediaStream | null;
  },
  callbacks: {
    onProgress: (elapsedSeconds: number, ratio: number) => void;
    onComplete: (result: RecordingResult) => void;
    onError: (message: string) => void;
  }
): RecorderHandle | null {
  const audioTracks = meta.audioStream ? meta.audioStream.getAudioTracks() : [];
  const hasAudio = audioTracks.length > 0;
  const { supported, format } = detectSupportedVideoFormat(hasAudio);
  if (!supported || typeof canvas.captureStream !== 'function') {
    callbacks.onError(
      'Browser ini belum mendukung perekaman MediaRecorder pada canvas.'
    );
    return null;
  }

  const dims = getCanvasDimensions(meta.aspectRatio);
  const canvasStream = canvas.captureStream(60);
  const videoTracks = canvasStream.getVideoTracks();
  const combinedStream = new MediaStream([...videoTracks, ...audioTracks]);
  const chunks: BlobPart[] = [];

  let recorder: MediaRecorder;
  try {
    const options: MediaRecorderOptions = {
      videoBitsPerSecond: 12_000_000,
      audioBitsPerSecond: 192_000,
    };
    if (format.mimeType) {
      options.mimeType = format.mimeType;
    }
    recorder = new MediaRecorder(combinedStream, options);
  } catch {
    try {
      recorder = new MediaRecorder(combinedStream);
    } catch {
      videoTracks.forEach((track) => track.stop());
      callbacks.onError('Gagal memulai perekam video pada browser ini.');
      return null;
    }
  }

  const startTime = performance.now();
  let stopped = false;

  const cleanupVideoTracks = () => {
    // Only stop the temporary canvas video tracks — keep the shared Web Audio destination track live!
    videoTracks.forEach((track) => track.stop());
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
    cleanupVideoTracks();
    callbacks.onError('Terjadi kendala saat merekam frame video.');
  };

  recorder.onstop = () => {
    window.clearInterval(timerId);
    cleanupVideoTracks();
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
