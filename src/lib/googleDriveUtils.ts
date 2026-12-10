import type { DriveVideoLinkItem } from '../types/tactics';

export interface GoogleDriveVideoItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  modifiedTime: string;
  thumbnailLink?: string;
  durationMillis?: number;
  resolutionLabel?: string;
}

export class GoogleDriveApiError extends Error {
  code: 'API_DISABLED' | 'TOKEN_EXPIRED' | 'UNKNOWN';
  enableUrl?: string;

  constructor(
    message: string,
    code: 'API_DISABLED' | 'TOKEN_EXPIRED' | 'UNKNOWN' = 'UNKNOWN',
    enableUrl?: string
  ) {
    super(message);
    this.name = 'GoogleDriveApiError';
    this.code = code;
    this.enableUrl = enableUrl;
  }
}

/**
 * Extracts a Google Drive file ID from common Drive share URLs, preview URLs, uc download URLs, or raw IDs.
 */
export function parseGoogleDriveFileId(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;

  // Raw Drive file ID pasted directly
  if (/^[a-zA-Z0-9_-]{18,100}$/.test(raw)) {
    return raw;
  }

  try {
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const url = new URL(normalized);
    if (!url.hostname.includes('google.com')) {
      return null;
    }

    // Format: /file/d/<FILE_ID>/view or /preview or /d/<FILE_ID>
    const pathMatch = url.pathname.match(/\/(?:file\/d|d)\/([a-zA-Z0-9_-]{10,128})/);
    if (pathMatch?.[1]) {
      return pathMatch[1];
    }

    // Format: ?id=<FILE_ID>
    const queryId = url.searchParams.get('id');
    if (queryId && /^[a-zA-Z0-9_-]{10,128}$/.test(queryId)) {
      return queryId;
    }
  } catch {
    const fallbackMatch = raw.match(/(?:\/d\/|[?&]id=)([a-zA-Z0-9_-]{10,128})/);
    if (fallbackMatch?.[1]) {
      return fallbackMatch[1];
    }
  }

  return null;
}

export function buildGoogleDrivePreviewUrl(fileId: string): string {
  const safeId = fileId.replace(/[^a-zA-Z0-9_-]/g, '');
  return `https://drive.google.com/file/d/${encodeURIComponent(safeId)}/preview`;
}

export function buildGoogleDriveViewUrl(fileId: string): string {
  const safeId = fileId.replace(/[^a-zA-Z0-9_-]/g, '');
  return `https://drive.google.com/file/d/${encodeURIComponent(safeId)}/view`;
}

/**
 * Extracts one or many Google Drive links/IDs from multi-line or space/comma-separated text.
 */
export function parseMultipleGoogleDriveLinks(
  input: string,
  startingIndex = 0
): DriveVideoLinkItem[] {
  const tokens = input
    .split(/[\n\r,;\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const results: DriveVideoLinkItem[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    const fileId = parseGoogleDriveFileId(token);
    if (!fileId || seen.has(fileId)) continue;
    seen.add(fileId);
    results.push({
      fileId,
      url: /^https?:\/\//i.test(token) ? token : buildGoogleDriveViewUrl(fileId),
      label: `Video Drive ${startingIndex + results.length + 1}`,
    });
    if (results.length >= 12) break;
  }

  return results;
}

/**
 * Fetches video files from the user's connected Google Drive using their client-side OAuth access token.
 */
export async function listGoogleDriveVideos(
  accessToken: string,
  searchQuery = ''
): Promise<GoogleDriveVideoItem[]> {
  const sanitizedSearch = searchQuery.trim().replace(/'/g, "\\'");
  const qParts = ["mimeType contains 'video/'", 'trashed = false'];
  if (sanitizedSearch) {
    qParts.push(`name contains '${sanitizedSearch}'`);
  }

  const params = new URLSearchParams({
    q: qParts.join(' and '),
    fields:
      'files(id,name,mimeType,size,modifiedTime,thumbnailLink,videoMediaMetadata(width,height,durationMillis))',
    orderBy: 'modifiedTime desc',
    pageSize: '20',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    const rawMsg = String(errBody?.error?.message || '');
    const reason = String(errBody?.error?.errors?.[0]?.reason || '');

    if (
      res.status === 403 &&
      (reason === 'accessNotConfigured' ||
        rawMsg.includes('has not been used in project') ||
        rawMsg.includes('is disabled'))
    ) {
      const urlMatch = rawMsg.match(/https:\/\/console\.[^\s]+/);
      const enableUrl =
        urlMatch?.[0] ||
        'https://console.developers.google.com/apis/api/drive.googleapis.com/overview?project=685794288647';
      throw new GoogleDriveApiError(
        'Google Drive API pada proyek Google Cloud belum diaktifkan untuk menelusuri daftar file pribadi. Anda tetap bisa langsung menempel link berbagi Google Drive di kolom atas, atau aktifkan Google Drive API lewat tombol di bawah.',
        'API_DISABLED',
        enableUrl
      );
    }

    if (res.status === 401) {
      throw new GoogleDriveApiError(
        'Sesi Google Drive berakhir. Klik Hubungkan Ulang Google Drive.',
        'TOKEN_EXPIRED'
      );
    }

    throw new GoogleDriveApiError(
      rawMsg || 'Gagal membaca daftar video dari Google Drive.',
      'UNKNOWN'
    );
  }

  const data = (await res.json()) as {
    files?: Array<{
      id?: string;
      name?: string;
      mimeType?: string;
      size?: string;
      modifiedTime?: string;
      thumbnailLink?: string;
      videoMediaMetadata?: {
        width?: number;
        height?: number;
        durationMillis?: string;
      };
    }>;
  };

  return (data.files || [])
    .filter((f): f is NonNullable<typeof f> & { id: string } => Boolean(f.id))
    .map((f) => {
      const h = f.videoMediaMetadata?.height || 0;
      const w = f.videoMediaMetadata?.width || 0;
      const resolutionLabel =
        h >= 2160
          ? '4K UHD'
          : h >= 1080
            ? '1080p Full HD'
            : h >= 720
              ? '720p HD'
              : w && h
                ? `${w}x${h}`
                : undefined;

      return {
        id: f.id,
        name: f.name || 'Video Pertandingan',
        mimeType: f.mimeType || 'video/mp4',
        sizeBytes: Number(f.size || 0),
        modifiedTime: f.modifiedTime || '',
        thumbnailLink: f.thumbnailLink,
        durationMillis: f.videoMediaMetadata?.durationMillis
          ? Number(f.videoMediaMetadata.durationMillis)
          : undefined,
        resolutionLabel,
      };
    });
}
