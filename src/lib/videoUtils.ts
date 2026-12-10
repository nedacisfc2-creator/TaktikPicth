export interface UploadResult {
  videoId: string;
  mimeType: string;
  sizeBytes: number;
  streamUrl: string;
  downloadUrl: string;
}

/**
 * High-speed chunked binary uploader supporting large HD match videos (up to 2GB).
 */
export async function uploadVideoChunked(
  fileOrBlob: Blob,
  originalName: string,
  mimeType: string,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<UploadResult> {
  const initRes = await fetch('/api/videos/chunk-init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ originalName, mimeType }),
    signal,
  });
  if (!initRes.ok) {
    const err = await initRes.json().catch(() => ({ error: 'Gagal inisialisasi upload.' }));
    throw new Error(err.error || 'Gagal inisialisasi upload.');
  }
  const { videoId } = (await initRes.json()) as { videoId: string };

  const chunkSize = 4 * 1024 * 1024; // 4 MB chunks for fast reliable streaming
  const totalBytes = fileOrBlob.size;
  let offset = 0;
  let lastResult: UploadResult = {
    videoId,
    mimeType,
    sizeBytes: totalBytes,
    streamUrl: `/api/videos/${videoId}/stream`,
    downloadUrl: `/api/videos/${videoId}/download`,
  };

  if (totalBytes === 0) {
    onProgress?.(100);
    return lastResult;
  }

  while (offset < totalBytes) {
    if (signal?.aborted) {
      throw new DOMException('Proses unggah dihentikan oleh pengguna.', 'AbortError');
    }
    const end = Math.min(offset + chunkSize, totalBytes);
    const slice = fileOrBlob.slice(offset, end);
    const buffer = await slice.arrayBuffer();

    const appendRes = await fetch(`/api/videos/chunk-append/${encodeURIComponent(videoId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: buffer,
      signal,
    });
    if (!appendRes.ok) {
      const err = await appendRes.json().catch(() => ({ error: 'Gagal mengunggah potongan video.' }));
      throw new Error(err.error || 'Gagal mengunggah potongan video.');
    }
    lastResult = (await appendRes.json()) as UploadResult;
    offset = end;
    onProgress?.(Math.min(100, Math.round((offset / totalBytes) * 100)));
  }

  // Finalize & normalize to universal browser MP4 (H.264/AAC +faststart)
  try {
    const finRes = await fetch(`/api/videos/${encodeURIComponent(videoId)}/finalize`, {
      method: 'POST',
      signal,
    });
    if (finRes.ok) {
      lastResult = (await finRes.json()) as UploadResult;
    }
  } catch {
    // fallback safely to uploaded chunks result
  }

  return lastResult;
}

export interface ExtractedFrame {
  timestampSec: number;
  imageBase64: string;
}

/**
 * Extracts crisp HD-scaled JPEG keyframes across a video Blob or URL for rapid Gemini multimodal inspection.
 */
export async function extractVideoKeyframes(
  source: Blob | string,
  targetFrames = 8,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<{ frames: ExtractedFrame[]; durationSeconds: number; resolutionLabel: string }> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Ekstraksi frame dihentikan.', 'AbortError'));
      return;
    }

    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';

    const objectUrl = typeof source === 'string' ? source : URL.createObjectURL(source);
    let cleanedUp = false;

    const cleanup = () => {
      if (!cleanedUp && typeof source !== 'string') {
        URL.revokeObjectURL(objectUrl);
        cleanedUp = true;
      }
    };

    const onAbort = () => {
      cleanup();
      reject(new DOMException('Ekstraksi frame dihentikan oleh pengguna.', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    video.onerror = () => {
      signal?.removeEventListener('abort', onAbort);
      cleanup();
      reject(new Error('Format video tidak didukung oleh browser untuk ekstraksi frame.'));
    };

    video.onloadedmetadata = async () => {
      try {
        const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
        const width = video.videoWidth || 1280;
        const height = video.videoHeight || 720;
        const resolutionLabel =
          height >= 2160 ? '4K UHD' : height >= 1080 ? '1080p Full HD' : height >= 720 ? '720p HD' : `${width}x${height}`;

        const canvas = document.createElement('canvas');
        const targetWidth = Math.min(960, width);
        const targetHeight = Math.round((height / width) * targetWidth) || 540;
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');

        const frames: ExtractedFrame[] = [];
        const count = Math.min(targetFrames, Math.max(3, Math.floor(duration / 2) || 4));

        for (let i = 0; i < count; i++) {
          if (signal?.aborted) {
            throw new DOMException('Ekstraksi frame dihentikan oleh pengguna.', 'AbortError');
          }
          const ts = count === 1 ? 0 : (duration * (i + 0.5)) / count;
          await seekVideoTo(video, ts);
          if (ctx) {
            ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
            frames.push({
              timestampSec: Math.round(ts),
              imageBase64: canvas.toDataURL('image/jpeg', 0.78),
            });
          }
          onProgress?.(Math.round(((i + 1) / count) * 100));
        }

        signal?.removeEventListener('abort', onAbort);
        cleanup();
        resolve({
          frames,
          durationSeconds: Math.round(duration),
          resolutionLabel,
        });
      } catch (err) {
        signal?.removeEventListener('abort', onAbort);
        cleanup();
        reject(err);
      }
    };

    video.src = objectUrl;
  });
}

function seekVideoTo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve) => {
    const onSeeked = () => {
      video.removeEventListener('seeked', onSeeked);
      resolve();
    };
    video.addEventListener('seeked', onSeeked);
    video.currentTime = Math.max(0, Math.min(timeSec, video.duration || timeSec));
  });
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
