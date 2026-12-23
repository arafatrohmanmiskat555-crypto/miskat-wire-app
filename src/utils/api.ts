import type { MessageAttachment } from '../types/chat';

export class ApiError extends Error {
  status: number;
  data?: Record<string, unknown>;
  constructor(message: string, status: number, data?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export async function apiRequest<T>(
  url: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 12000;
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: options.method || 'GET',
      headers,
      credentials: 'include',
      signal: controller.signal,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message =
        typeof data?.error === 'string' ? data.error : `Request failed (${response.status})`;
      throw new ApiError(message, response.status, data as Record<string, unknown>);
    }
    return data as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('Network request timed out — retrying automatically.', 408);
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function uploadAttachment(
  file: File | Blob,
  token: string,
  meta?: {
    filename?: string;
    isHd?: boolean;
    isVoiceNote?: boolean;
    isVideoNote?: boolean;
    durationSeconds?: number;
    timeoutMs?: number;
  },
): Promise<MessageAttachment> {
  const formData = new FormData();
  if (file instanceof File) {
    formData.append('file', file, meta?.filename || file.name);
  } else {
    formData.append('file', file, meta?.filename || 'recording.webm');
  }
  if (meta?.isHd) formData.append('isHd', 'true');
  if (meta?.isVoiceNote) formData.append('isVoiceNote', 'true');
  if (meta?.isVideoNote) formData.append('isVideoNote', 'true');
  if (meta?.durationSeconds !== undefined) {
    formData.append('durationSeconds', String(meta.durationSeconds));
  }

  const controller = new AbortController();
  const timeoutMs = meta?.timeoutMs ?? 45000;
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch('/api/upload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Requested-With': 'XMLHttpRequest',
      },
      credentials: 'include',
      signal: controller.signal,
      body: formData,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = typeof data?.error === 'string' ? data.error : 'File upload failed.';
      throw new ApiError(message, response.status);
    }
    return data.attachment as MessageAttachment;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('Upload timed out on slow connection — please tap retry.', 408);
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}
