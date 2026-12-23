import type { UserProfile } from '../types/chat';

interface NetworkInfoLike {
  saveData?: boolean;
  effectiveType?: string;
}

export function isUltraLowDataPreferred(user?: UserProfile | null): boolean {
  if (user?.mediaPrefs?.lowDataCalls) return true;
  if (typeof navigator !== 'undefined') {
    const conn = (navigator as unknown as { connection?: NetworkInfoLike }).connection;
    if (conn?.saveData) return true;
    if (conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g' || conn?.effectiveType === '3g') {
      return true;
    }
  }
  return false;
}

export function getVoiceAudioConstraints(): MediaTrackConstraints {
  return {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    channelCount: 1,
  };
}

export function getVoiceRecorderOptions(
  supportedMime: string,
  ultraLowData: boolean,
): MediaRecorderOptions {
  const opts: MediaRecorderOptions = {
    audioBitsPerSecond: ultraLowData ? 12000 : 16000,
  };
  if (supportedMime) {
    opts.mimeType = supportedMime;
  }
  return opts;
}

function loadImageElement(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image decode failed'));
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

export async function compressImageForLowData(
  file: File | Blob,
  options?: {
    isHd?: boolean;
    ultraLowData?: boolean;
    filename?: string;
  },
): Promise<{ blob: Blob; filename: string; wasCompressed: boolean }> {
  const origName =
    options?.filename || (file instanceof File ? file.name : `photo-${Date.now()}.jpg`);
  const mime = (file.type || '').toLowerCase();

  // Keep animated GIFs or already tiny files (< 35 KB) untouched
  if (mime === 'image/gif' || origName.toLowerCase().endsWith('.gif') || file.size < 35 * 1024) {
    return { blob: file, filename: origName, wasCompressed: false };
  }

  if (!mime.startsWith('image/') && !/\.(jpe?g|png|webp)$/i.test(origName)) {
    return { blob: file, filename: origName, wasCompressed: false };
  }

  try {
    const img = await loadImageElement(file);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      return { blob: file, filename: origName, wasCompressed: false };
    }

    const isHd = Boolean(options?.isHd);
    const ultraLowData = Boolean(options?.ultraLowData);
    const maxDim = isHd ? 1600 : ultraLowData ? 720 : 960;
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const dstW = Math.max(1, Math.round(srcW * scale));
    const dstH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = dstW;
    canvas.height = dstH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { blob: file, filename: origName, wasCompressed: false };
    }
    ctx.drawImage(img, 0, 0, dstW, dstH);

    const quality = isHd ? 0.82 : ultraLowData ? 0.56 : 0.68;
    const webpBlob = await canvasToBlob(canvas, 'image/webp', quality);
    const jpegBlob =
      webpBlob && webpBlob.type === 'image/webp'
        ? null
        : await canvasToBlob(canvas, 'image/jpeg', quality);

    const best = webpBlob && webpBlob.type === 'image/webp' ? webpBlob : jpegBlob;
    if (best && best.size > 0 && best.size < file.size) {
      const nextExt = best.type === 'image/webp' ? '.webp' : '.jpg';
      const baseName = origName.replace(/\.[^.]+$/, '');
      return {
        blob: best,
        filename: `${baseName}${nextExt}`,
        wasCompressed: true,
      };
    }
  } catch {
    // Fall back safely to original file if browser canvas cannot decode
  }

  return { blob: file, filename: origName, wasCompressed: false };
}
