import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import multer from 'multer';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

dotenv.config();

const execFileAsync = promisify(execFile);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const STORAGE_DIR = path.resolve(process.cwd(), 'storage', 'videos');
const META_DIR = path.resolve(process.cwd(), 'storage', 'meta');
const PREVIEWS_DIR = path.resolve(process.cwd(), 'storage', 'previews');
const SETTINGS_FILE = path.join(META_DIR, 'app_settings.json');

fs.mkdirSync(STORAGE_DIR, { recursive: true });
fs.mkdirSync(META_DIR, { recursive: true });
fs.mkdirSync(PREVIEWS_DIR, { recursive: true });

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ADMIN_CODE = process.env.ADMIN_ACCESS_CODE || 'admtp26';
const ADMIN_SECRET =
  process.env.ADMIN_TOKEN_SECRET ||
  crypto.createHash('sha256').update(`${ADMIN_CODE}::taktikpitch_admin_salt`).digest('hex');

interface AppSettings {
  appName: string;
  appTagline: string;
  logoDataUrl: string;
  maxUploadSizeMb: number;
  liveAiIntervalSec: number;
  allowPublicSharing: boolean;
  defaultQuality: '1080p' | '720p';
}

const DEFAULT_SETTINGS: AppSettings = {
  appName: 'TaktikPitch',
  appTagline: 'Intelijen Pertandingan Sepak Bola & Futsal',
  logoDataUrl: '',
  maxUploadSizeMb: 2048,
  liveAiIntervalSec: 7,
  allowPublicSharing: true,
  defaultQuality: '1080p',
};

function readSettings(): AppSettings {
  try {
    if (!fs.existsSync(SETTINGS_FILE)) {
      return { ...DEFAULT_SETTINGS };
    }
    const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8')) as Partial<AppSettings>;
    return {
      appName: typeof raw.appName === 'string' && raw.appName.trim() ? raw.appName.trim().slice(0, 60) : DEFAULT_SETTINGS.appName,
      appTagline:
        typeof raw.appTagline === 'string' && raw.appTagline.trim()
          ? raw.appTagline.trim().slice(0, 140)
          : DEFAULT_SETTINGS.appTagline,
      logoDataUrl: typeof raw.logoDataUrl === 'string' ? raw.logoDataUrl.slice(0, 1_500_000) : '',
      maxUploadSizeMb:
        typeof raw.maxUploadSizeMb === 'number' && Number.isFinite(raw.maxUploadSizeMb)
          ? Math.max(100, Math.min(4096, Math.round(raw.maxUploadSizeMb)))
          : DEFAULT_SETTINGS.maxUploadSizeMb,
      liveAiIntervalSec:
        typeof raw.liveAiIntervalSec === 'number' && Number.isFinite(raw.liveAiIntervalSec)
          ? Math.max(3, Math.min(30, Math.round(raw.liveAiIntervalSec)))
          : DEFAULT_SETTINGS.liveAiIntervalSec,
      allowPublicSharing:
        typeof raw.allowPublicSharing === 'boolean' ? raw.allowPublicSharing : DEFAULT_SETTINGS.allowPublicSharing,
      defaultQuality: raw.defaultQuality === '720p' ? '720p' : '1080p',
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function writeSettings(next: AppSettings): void {
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(next, null, 2), 'utf-8');
}

function signAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      iat: Date.now(),
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || !verifyAdminToken(token)) {
    res.status(401).json({ error: 'Sesi admin tidak valid atau sudah berakhir. Silakan login kembali.' });
    return;
  }
  next();
}

function isTransientAiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  const status = (err as { status?: number; code?: number })?.status ?? (err as { code?: number })?.code;
  return (
    status === 503 ||
    status === 429 ||
    status === 500 ||
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('resource_exhausted') ||
    lower.includes('429') ||
    lower.includes('overloaded') ||
    lower.includes('temporarily') ||
    lower.includes('internal error')
  );
}

function formatFriendlyAiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return 'Server AI sedang mengalami lonjakan permintaan (503). Sistem sudah mencoba ulang otomatis—mohon tunggu beberapa detik lalu coba lagi.';
  }
  if (lower.includes('429') || lower.includes('resource_exhausted')) {
    return 'Batas permintaan AI sementara tercapai (429). Mohon tunggu sebentar sebelum memindai ulang.';
  }
  return raw || 'Gagal memproses permintaan dengan Gemini AI.';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type GenerateContentParams = Parameters<typeof ai.models.generateContent>[0];

async function generateContentWithRetry(params: GenerateContentParams) {
  const backoffMs = [700, 1600, 3200];
  let lastError: unknown;

  // Attempt primary model with exponential backoff
  for (let attempt = 0; attempt <= backoffMs.length; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      lastError = err;
      if (!isTransientAiError(err) || attempt === backoffMs.length) {
        break;
      }
      await sleep(backoffMs[attempt]);
    }
  }

  // Fallback to fast low-latency model when primary experiences 503/high demand
  if (isTransientAiError(lastError) && params.model !== 'gemini-3.5-flash-lite') {
    const cleanConfig = params.config ? { ...params.config } : undefined;
    if (cleanConfig && 'thinkingConfig' in cleanConfig) {
      delete (cleanConfig as { thinkingConfig?: unknown }).thinkingConfig;
    }
    for (let fbAttempt = 0; fbAttempt < 2; fbAttempt++) {
      try {
        return await ai.models.generateContent({
          ...params,
          model: 'gemini-3.5-flash-lite',
          config: cleanConfig,
        });
      } catch (fbErr) {
        lastError = fbErr;
        if (!isTransientAiError(fbErr) || fbAttempt === 1) break;
        await sleep(1000);
      }
    }
  }

  throw new Error(formatFriendlyAiError(lastError));
}

interface LineupPayload {
  homeJerseyColor?: string;
  awayJerseyColor?: string;
  homePlayers?: Array<{ number?: string; name?: string; position?: string; isStarter?: boolean }>;
  awayPlayers?: Array<{ number?: string; name?: string; position?: string; isStarter?: boolean }>;
}

function formatLineupPromptContext(
  homeTeam: string,
  awayTeam: string,
  lineup?: LineupPayload
): string {
  if (!lineup) return '';
  const homeList = (lineup.homePlayers || [])
    .filter((p) => p.name || p.number)
    .slice(0, 18)
    .map((p) => `#${p.number || '?'} ${p.name || 'Pemain'} (${p.position || '-'}${p.isStarter === false ? ', Cadangan' : ''})`)
    .join(', ');
  const awayList = (lineup.awayPlayers || [])
    .filter((p) => p.name || p.number)
    .slice(0, 18)
    .map((p) => `#${p.number || '?'} ${p.name || 'Pemain'} (${p.position || '-'}${p.isStarter === false ? ', Cadangan' : ''})`)
    .join(', ');

  if (!homeList && !awayList && !lineup.homeJerseyColor && !lineup.awayJerseyColor) {
    return '';
  }

  return `
Daftar Susunan Pemain & Warna Kostum Referensi:
- Tim Home (${homeTeam}) | Warna Jersey: ${lineup.homeJerseyColor || 'Tidak ditentukan'}
  Pemain Home: ${homeList || 'Belum diisi'}
- Tim Away (${awayTeam}) | Warna Jersey: ${lineup.awayJerseyColor || 'Tidak ditentukan'}
  Pemain Away: ${awayList || 'Belum diisi'}
Gunakan warna jersey dan nomor punggung di atas untuk mengenali serta menamai pemain secara akurat saat menganalisis frame.`;
}

interface VideoMeta {
  videoId: string;
  filename: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  normalizedWeb?: boolean;
  createdAt: string;
}

function getMetaPath(videoId: string): string {
  const safeId = videoId.replace(/[^a-zA-Z0-9_-]/g, '');
  return path.join(META_DIR, `${safeId}.json`);
}

function getVideoPath(filename: string): string {
  const safeName = path.basename(filename);
  return path.join(STORAGE_DIR, safeName);
}

function getPreviewPath(videoId: string): string {
  const safeId = videoId.replace(/[^a-zA-Z0-9_-]/g, '');
  return path.join(PREVIEWS_DIR, `${safeId}.mp4`);
}

function readVideoMeta(videoId: string): VideoMeta | null {
  const metaPath = getMetaPath(videoId);
  if (!fs.existsSync(metaPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as VideoMeta;
  } catch {
    return null;
  }
}

function writeVideoMeta(meta: VideoMeta): void {
  fs.writeFileSync(getMetaPath(meta.videoId), JSON.stringify(meta, null, 2), 'utf-8');
}

function listAllVideoMeta(): VideoMeta[] {
  const files = fs.readdirSync(META_DIR).filter((f) => f.endsWith('.json') && f !== 'app_settings.json');
  const list: VideoMeta[] = [];
  for (const f of files) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(META_DIR, f), 'utf-8')) as VideoMeta;
      if (parsed && parsed.videoId && parsed.filename) {
        const videoFilePath = getVideoPath(parsed.filename);
        const actualSize = fs.existsSync(videoFilePath) ? fs.statSync(videoFilePath).size : 0;
        list.push({ ...parsed, sizeBytes: actualSize });
      }
    } catch {
      // ignore corrupted metadata
    }
  }
  return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

const normalizeLocks = new Map<string, Promise<VideoMeta | null>>();
const previewLocks = new Map<string, Promise<string | null>>();

async function probeMedia(filePath: string): Promise<{
  formatName: string;
  durationSec: number;
  videoCodec: string;
  pixFmt: string;
  audioCodec: string;
} | null> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { timeout: 15000 }
    );
    const parsed = JSON.parse(stdout) as {
      format?: { format_name?: string; duration?: string };
      streams?: Array<{ codec_type?: string; codec_name?: string; pix_fmt?: string }>;
    };
    const vStream = parsed.streams?.find((s) => s.codec_type === 'video');
    const aStream = parsed.streams?.find((s) => s.codec_type === 'audio');
    return {
      formatName: parsed.format?.format_name || '',
      durationSec: Number(parsed.format?.duration || 0),
      videoCodec: vStream?.codec_name || '',
      pixFmt: vStream?.pix_fmt || '',
      audioCodec: aStream?.codec_name || '',
    };
  } catch {
    return null;
  }
}

/**
 * Ensures any uploaded/recorded video is stored as universal H.264/AAC +faststart MP4
 * so Safari (iOS/macOS), Chrome, Firefox, Edge, and mobile webviews all play and seek cleanly.
 */
async function normalizeVideoForWeb(videoId: string): Promise<VideoMeta | null> {
  const existingLock = normalizeLocks.get(videoId);
  if (existingLock) return existingLock;

  const task = (async (): Promise<VideoMeta | null> => {
    const meta = readVideoMeta(videoId);
    if (!meta) return null;
    if (meta.normalizedWeb) return meta;

    const inputPath = getVideoPath(meta.filename);
    if (!fs.existsSync(inputPath) || fs.statSync(inputPath).size === 0) {
      return meta;
    }

    const probe = await probeMedia(inputPath);
    if (!probe || !probe.videoCodec) {
      return meta;
    }

    const isH264Compat = probe.videoCodec === 'h264' && (probe.pixFmt === 'yuv420p' || probe.pixFmt === '');
    const isAudioCompat = !probe.audioCodec || probe.audioCodec === 'aac';
    const isMp4Container = probe.formatName.includes('mp4');

    const safeId = meta.videoId.replace(/[^a-zA-Z0-9_-]/g, '');
    const tmpOut = getVideoPath(`${safeId}_norm_tmp.mp4`);
    const finalName = `${safeId}.mp4`;
    const finalPath = getVideoPath(finalName);

    try {
      const args =
        isH264Compat && isAudioCompat && isMp4Container
          ? ['-y', '-i', inputPath, '-c', 'copy', '-movflags', '+faststart', tmpOut]
          : [
              '-y',
              '-i',
              inputPath,
              '-c:v',
              'libx264',
              '-preset',
              'veryfast',
              '-crf',
              '23',
              '-pix_fmt',
              'yuv420p',
              '-profile:v',
              'main',
              '-level',
              '3.1',
              ...(probe.audioCodec ? ['-c:a', 'aac', '-b:a', '128k', '-ac', '2'] : ['-an']),
              '-movflags',
              '+faststart',
              tmpOut,
            ];

      await execFileAsync('ffmpeg', args, { timeout: 1000 * 60 * 5 });

      if (fs.existsSync(tmpOut) && fs.statSync(tmpOut).size > 0) {
        if (inputPath !== finalPath && fs.existsSync(inputPath)) {
          fs.unlinkSync(inputPath);
        }
        fs.renameSync(tmpOut, finalPath);

        const nextSize = fs.statSync(finalPath).size;
        const baseOrig = meta.originalName.replace(/\.[^/.]+$/, '');
        const updated: VideoMeta = {
          ...meta,
          filename: finalName,
          originalName: `${baseOrig || safeId}.mp4`,
          mimeType: 'video/mp4',
          sizeBytes: nextSize,
          normalizedWeb: true,
        };
        writeVideoMeta(updated);
        return updated;
      }
    } catch (err) {
      console.warn('Video normalization warning:', err instanceof Error ? err.message : err);
      if (fs.existsSync(tmpOut)) {
        fs.unlinkSync(tmpOut);
      }
    }

    return meta;
  })().finally(() => {
    normalizeLocks.delete(videoId);
  });

  normalizeLocks.set(videoId, task);
  return task;
}

/**
 * Generates a compact H.264/AAC +faststart MP4 (<= 5.4 MB) for cross-device Firestore cloud playback.
 */
async function generateCloudPreviewMp4(videoId: string): Promise<string | null> {
  const existingLock = previewLocks.get(videoId);
  if (existingLock) return existingLock;

  const task = (async (): Promise<string | null> => {
    const previewPath = getPreviewPath(videoId);
    if (fs.existsSync(previewPath) && fs.statSync(previewPath).size > 0) {
      return previewPath;
    }

    const meta = readVideoMeta(videoId);
    if (!meta) return null;
    const inputPath = getVideoPath(meta.filename);
    if (!fs.existsSync(inputPath) || fs.statSync(inputPath).size === 0) return null;

    // If source file is already compact MP4 <= 5.2MB and normalized, reuse directly
    if (meta.normalizedWeb && meta.mimeType === 'video/mp4' && fs.statSync(inputPath).size <= 5.2 * 1024 * 1024) {
      fs.copyFileSync(inputPath, previewPath);
      return previewPath;
    }

    const probe = await probeMedia(inputPath);
    const durationSec = Math.max(5, probe?.durationSec || 60);
    // Target ~4.5 MB total so Base64 chunks comfortably fit within <= 10 Firestore docs
    const targetTotalKbps = Math.floor((4.4 * 8192) / durationSec);
    const videoKbps = Math.max(110, Math.min(480, targetTotalKbps - 48));
    const tmpPreview = `${previewPath}.tmp.mp4`;

    try {
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          inputPath,
          '-vf',
          "scale='min(640,iw)':-2",
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-b:v',
          `${videoKbps}k`,
          '-maxrate',
          `${Math.round(videoKbps * 1.25)}k`,
          '-bufsize',
          `${videoKbps * 2}k`,
          '-pix_fmt',
          'yuv420p',
          '-profile:v',
          'baseline',
          '-level',
          '3.0',
          ...(probe?.audioCodec ? ['-c:a', 'aac', '-b:a', '48k', '-ac', '1'] : ['-an']),
          '-fs',
          '5600000',
          '-movflags',
          '+faststart',
          tmpPreview,
        ],
        { timeout: 1000 * 60 * 5 }
      );

      if (fs.existsSync(tmpPreview) && fs.statSync(tmpPreview).size > 0) {
        fs.renameSync(tmpPreview, previewPath);
        return previewPath;
      }
    } catch (err) {
      console.warn('Cloud preview generation warning:', err instanceof Error ? err.message : err);
      if (fs.existsSync(tmpPreview)) {
        fs.unlinkSync(tmpPreview);
      }
    }
    return null;
  })().finally(() => {
    previewLocks.delete(videoId);
  });

  previewLocks.set(videoId, task);
  return task;
}

// High-capacity disk storage up to 4GB (enforced dynamically by admin settings)
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, STORAGE_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || (file.mimetype.includes('webm') ? '.webm' : '.mp4');
    const videoId = `vid_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    cb(null, `${videoId}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 4 * 1024 * 1024 * 1024,
  },
});

// Public application branding & runtime settings
app.get('/api/settings/public', (_req: Request, res: Response) => {
  res.json(readSettings());
});

// Admin authentication with server-verified access code
app.post('/api/admin/login', (req: Request, res: Response) => {
  const { code } = req.body as { code?: string };
  if (typeof code !== 'string' || code.trim() !== ADMIN_CODE) {
    res.status(401).json({ error: 'Kode akses admin salah.' });
    return;
  }
  const token = signAdminToken();
  res.json({
    token,
    settings: readSettings(),
  });
});

app.get('/api/admin/overview', requireAdmin, (_req: Request, res: Response) => {
  try {
    const settings = readSettings();
    const videos = listAllVideoMeta();
    const files = fs.readdirSync(STORAGE_DIR);
    let usedBytes = 0;
    for (const file of files) {
      usedBytes += fs.statSync(path.join(STORAGE_DIR, file)).size;
    }

    res.json({
      settings,
      storage: {
        videoCount: files.length,
        usedBytes,
        maxPerUploadBytes: settings.maxUploadSizeMb * 1024 * 1024,
        totalDiskQuotaBytes: 20 * 1024 * 1024 * 1024,
      },
      videos,
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal memuat overview admin.' });
  }
});

app.put('/api/admin/settings', requireAdmin, (req: Request, res: Response) => {
  try {
    const current = readSettings();
    const body = req.body as Partial<AppSettings>;

    const updated: AppSettings = {
      appName:
        typeof body.appName === 'string' && body.appName.trim()
          ? body.appName.trim().slice(0, 60)
          : current.appName,
      appTagline:
        typeof body.appTagline === 'string' && body.appTagline.trim()
          ? body.appTagline.trim().slice(0, 140)
          : current.appTagline,
      logoDataUrl:
        typeof body.logoDataUrl === 'string'
          ? body.logoDataUrl === '' || body.logoDataUrl.startsWith('data:image/')
            ? body.logoDataUrl.slice(0, 1_500_000)
            : current.logoDataUrl
          : current.logoDataUrl,
      maxUploadSizeMb:
        typeof body.maxUploadSizeMb === 'number' && Number.isFinite(body.maxUploadSizeMb)
          ? Math.max(100, Math.min(4096, Math.round(body.maxUploadSizeMb)))
          : current.maxUploadSizeMb,
      liveAiIntervalSec:
        typeof body.liveAiIntervalSec === 'number' && Number.isFinite(body.liveAiIntervalSec)
          ? Math.max(3, Math.min(30, Math.round(body.liveAiIntervalSec)))
          : current.liveAiIntervalSec,
      allowPublicSharing:
        typeof body.allowPublicSharing === 'boolean'
          ? body.allowPublicSharing
          : current.allowPublicSharing,
      defaultQuality:
        body.defaultQuality === '720p' || body.defaultQuality === '1080p'
          ? body.defaultQuality
          : current.defaultQuality,
    };

    writeSettings(updated);
    res.json({ settings: updated });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal menyimpan pengaturan.' });
  }
});

app.delete('/api/admin/videos/:videoId', requireAdmin, (req: Request, res: Response) => {
  try {
    const videoId = req.params.videoId.replace(/[^a-zA-Z0-9_-]/g, '');
    const meta = readVideoMeta(videoId);
    if (meta) {
      const videoPath = getVideoPath(meta.filename);
      if (fs.existsSync(videoPath)) {
        fs.unlinkSync(videoPath);
      }
      const metaPath = getMetaPath(videoId);
      if (fs.existsSync(metaPath)) {
        fs.unlinkSync(metaPath);
      }
    }
    const previewPath = getPreviewPath(videoId);
    if (fs.existsSync(previewPath)) {
      fs.unlinkSync(previewPath);
    }
    res.json({ deleted: true, videoId });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal menghapus video.' });
  }
});

// Direct fast multipart video upload
app.post('/api/videos/upload', upload.single('video'), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'File video tidak ditemukan pada permintaan.' });
      return;
    }
    const videoId = path.parse(req.file.filename).name;
    const meta: VideoMeta = {
      videoId,
      filename: req.file.filename,
      originalName: req.file.originalname || `${videoId}.webm`,
      mimeType: req.file.mimetype || 'video/mp4',
      sizeBytes: req.file.size,
      normalizedWeb: false,
      createdAt: new Date().toISOString(),
    };
    writeVideoMeta(meta);
    const normalized = (await normalizeVideoForWeb(videoId)) || meta;
    res.json({
      videoId: normalized.videoId,
      mimeType: normalized.mimeType,
      sizeBytes: normalized.sizeBytes,
      streamUrl: `/api/videos/${normalized.videoId}/stream`,
      downloadUrl: `/api/videos/${normalized.videoId}/download`,
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal mengunggah video.' });
  }
});

function extractDriveFileIdFromInput(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  if (/^[a-zA-Z0-9_-]{10,128}$/.test(raw)) return raw;
  const match = raw.match(/(?:\/file\/d\/|\/d\/|[?&]id=)([a-zA-Z0-9_-]{10,128})/);
  return match?.[1] || null;
}

async function fetchGoogleDriveDownloadResponse(
  fileId: string,
  bearerToken: string | null
): Promise<{
  ok: boolean;
  status: number;
  response?: globalThis.Response;
  fileName?: string;
  mimeType?: string;
  needsAuth?: boolean;
  error?: string;
}> {
  let metaName = '';
  let metaMime = '';

  if (bearerToken) {
    try {
      const metaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size&supportsAllDrives=true`,
        { headers: { Authorization: `Bearer ${bearerToken}` } }
      );
      if (metaRes.ok) {
        const meta = (await metaRes.json()) as { name?: string; mimeType?: string };
        metaName = meta.name || '';
        metaMime = meta.mimeType || '';
      }
      const mediaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
        { headers: { Authorization: `Bearer ${bearerToken}` }, redirect: 'follow' }
      );
      if (mediaRes.ok && mediaRes.body) {
        return {
          ok: true,
          status: 200,
          response: mediaRes,
          fileName: metaName,
          mimeType: metaMime,
        };
      }
    } catch {
      // Fall through to public link strategy if OAuth fetch fails
    }
  }

  const ua = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';
  const publicCandidates = [
    `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`,
    `https://drive.google.com/uc?export=download&confirm=t&id=${encodeURIComponent(fileId)}`,
  ];

  let pubRes: globalThis.Response | null = null;
  let ct = '';

  for (const candidateUrl of publicCandidates) {
    let attemptRes = await fetch(candidateUrl, { headers: { 'User-Agent': ua }, redirect: 'follow' });
    let attemptCt = (attemptRes.headers.get('content-type') || '').toLowerCase();

    // Handle Google Drive virus-scan confirmation page for large HD video files
    if (attemptRes.ok && attemptCt.includes('text/html')) {
      const html = await attemptRes.text();
      const actionMatch = html.match(/action="([^"]+drive\.usercontent\.google\.com[^"]+)"/i);
      const idMatch = html.match(/name="id"\s+value="([^"]+)"/i);
      const confirmMatch = html.match(/name="confirm"\s+value="([^"]+)"/i) || html.match(/confirm=([0-9A-Za-z_-]+)/i);
      const uuidMatch = html.match(/name="uuid"\s+value="([^"]+)"/i);

      if (confirmMatch?.[1] || uuidMatch?.[1]) {
        const nextUrl = new URL(
          actionMatch?.[1]?.replace(/&amp;/g, '&') || 'https://drive.usercontent.google.com/download'
        );
        nextUrl.searchParams.set('id', idMatch?.[1] || fileId);
        nextUrl.searchParams.set('export', 'download');
        if (confirmMatch?.[1]) nextUrl.searchParams.set('confirm', confirmMatch[1]);
        if (uuidMatch?.[1]) nextUrl.searchParams.set('uuid', uuidMatch[1]);
        attemptRes = await fetch(nextUrl.toString(), { headers: { 'User-Agent': ua }, redirect: 'follow' });
        attemptCt = (attemptRes.headers.get('content-type') || '').toLowerCase();
      }
    }

    if (attemptRes.ok && attemptRes.body && !attemptCt.includes('text/html')) {
      pubRes = attemptRes;
      ct = attemptCt;
      break;
    }
    pubRes = attemptRes;
    ct = attemptCt;
  }

  if (!pubRes || !pubRes.ok || !pubRes.body || ct.includes('text/html')) {
    const is404 = pubRes?.status === 404;
    return {
      ok: false,
      status: is404 ? 404 : 403,
      needsAuth: !bearerToken,
      error: is404
        ? 'File Google Drive tidak ditemukan. Periksa kembali tautan Google Drive Anda.'
        : 'Video Google Drive ini masih dibatasi aksesnya. Ubah setelan berbagi file di Google Drive menjadi "Siapa saja yang memiliki link" (Anyone with the link), atau aktifkan Google Drive API pada proyek Google Cloud Anda.',
    };
  }

  const disp = pubRes.headers.get('content-disposition') || '';
  const nameFromDisp = disp.match(/filename\*=UTF-8''([^;]+)|filename="([^"]+)"/i);
  const parsedName = nameFromDisp?.[1]
    ? decodeURIComponent(nameFromDisp[1])
    : nameFromDisp?.[2] || metaName;

  return {
    ok: true,
    status: 200,
    response: pubRes,
    fileName: parsedName,
    mimeType: metaMime || ct,
  };
}

// Import Google Drive video (supports both OAuth Bearer token for private Drive files & public shared links)
app.post('/api/videos/import-drive', async (req: Request, res: Response) => {
  try {
    const { driveUrl, fileId, fileName, mimeType } = req.body as {
      driveUrl?: string;
      fileId?: string;
      fileName?: string;
      mimeType?: string;
    };

    const resolvedId = extractDriveFileIdFromInput(fileId || driveUrl || '');
    if (!resolvedId) {
      res.status(400).json({ error: 'Tautan atau ID file Google Drive tidak valid.' });
      return;
    }

    const authHeader = req.headers.authorization || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    const dl = await fetchGoogleDriveDownloadResponse(resolvedId, bearerToken);
    if (!dl.ok || !dl.response?.body) {
      res.status(dl.status || 403).json({
        error: dl.error || 'Gagal mengimpor video dari Google Drive.',
        needsAuth: Boolean(dl.needsAuth),
      });
      return;
    }

    const settings = readSettings();
    const maxBytes = settings.maxUploadSizeMb * 1024 * 1024;
    const rawName = (fileName || dl.fileName || `gdrive_${resolvedId}.mp4`).replace(/[/\\?%*:|"<>]/g, '_');
    const rawMime = dl.mimeType || mimeType || 'video/mp4';
    const ext = path.extname(rawName) || (rawMime.includes('webm') ? '.webm' : '.mp4');
    const videoId = `vid_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const storedFilename = `${videoId}${ext}`;
    const filePath = getVideoPath(storedFilename);

    const reader = dl.response.body.getReader();
    const writeStream = fs.createWriteStream(filePath);
    let totalBytes = 0;
    let firstChunkChecked = false;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.length === 0) continue;

        if (!firstChunkChecked) {
          firstChunkChecked = true;
          const headText = Buffer.from(value.subarray(0, 256)).toString('utf-8').trimStart().toLowerCase();
          if (headText.startsWith('<!doctype html') || headText.startsWith('<html')) {
            writeStream.destroy();
            if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
            res.status(403).json({
              error:
                'Video Google Drive ini belum terbuka untuk umum. Hubungkan akun Google Drive Anda atau ubah setelan berbagi menjadi "Siapa saja yang memiliki link".',
              needsAuth: !bearerToken,
            });
            return;
          }
        }

        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          writeStream.destroy();
          if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
          res.status(413).json({
            error: `Ukuran video Google Drive melebihi batas maksimal ${settings.maxUploadSizeMb} MB.`,
          });
          return;
        }

        if (!writeStream.write(Buffer.from(value))) {
          await new Promise<void>((resolve) => writeStream.once('drain', resolve));
        }
      }
      await new Promise<void>((resolve, reject) => {
        writeStream.end(() => resolve());
        writeStream.on('error', reject);
      });
    } catch (streamErr) {
      writeStream.destroy();
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      throw streamErr;
    }

    if (totalBytes === 0 || !fs.existsSync(filePath)) {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      res.status(400).json({ error: 'Berkas yang diunduh dari Google Drive kosong.' });
      return;
    }

    const meta: VideoMeta = {
      videoId,
      filename: storedFilename,
      originalName: rawName,
      mimeType: rawMime.startsWith('video/') ? rawMime : 'video/mp4',
      sizeBytes: totalBytes,
      normalizedWeb: false,
      createdAt: new Date().toISOString(),
    };
    writeVideoMeta(meta);
    const normalized = (await normalizeVideoForWeb(videoId)) || meta;

    res.json({
      videoId: normalized.videoId,
      originalName: normalized.originalName,
      mimeType: normalized.mimeType,
      sizeBytes: normalized.sizeBytes,
      streamUrl: `/api/videos/${normalized.videoId}/stream`,
      downloadUrl: `/api/videos/${normalized.videoId}/download`,
      driveFileId: resolvedId,
      driveUrl: driveUrl || `https://drive.google.com/file/d/${resolvedId}/view`,
    });
  } catch (error) {
    console.error('Google Drive import error:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Gagal mengimpor video dari Google Drive.',
    });
  }
});

// High-speed chunked upload initialization for large HD videos and live recording streams
app.post('/api/videos/chunk-init', (req: Request, res: Response) => {
  try {
    const { originalName, mimeType } = req.body as { originalName?: string; mimeType?: string };
    const safeExt = path.extname(originalName || '') || (mimeType?.includes('webm') ? '.webm' : '.mp4');
    const videoId = `vid_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const filename = `${videoId}${safeExt}`;
    const filePath = getVideoPath(filename);
    fs.writeFileSync(filePath, Buffer.alloc(0));

    const meta: VideoMeta = {
      videoId,
      filename,
      originalName: originalName || filename,
      mimeType: mimeType || 'video/webm',
      sizeBytes: 0,
      createdAt: new Date().toISOString(),
    };
    writeVideoMeta(meta);
    res.json({ videoId, filename });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal inisialisasi upload.' });
  }
});

// Append binary chunk to stored HD video
app.post(
  '/api/videos/chunk-append/:videoId',
  express.raw({ type: 'application/octet-stream', limit: '32mb' }),
  (req: Request, res: Response) => {
    try {
      const videoId = req.params.videoId;
      const meta = readVideoMeta(videoId);
      if (!meta) {
        res.status(404).json({ error: 'Video ID tidak ditemukan.' });
        return;
      }
      const chunk = req.body as Buffer;
      if (!Buffer.isBuffer(chunk) || chunk.length === 0) {
        res.status(400).json({ error: 'Chunk kosong.' });
        return;
      }
      const filePath = getVideoPath(meta.filename);
      fs.appendFileSync(filePath, chunk);
      const stat = fs.statSync(filePath);
      meta.sizeBytes = stat.size;
      writeVideoMeta(meta);
      res.json({
        videoId: meta.videoId,
        sizeBytes: meta.sizeBytes,
        streamUrl: `/api/videos/${meta.videoId}/stream`,
        downloadUrl: `/api/videos/${meta.videoId}/download`,
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal menyimpan chunk video.' });
    }
  }
);

// Finalize chunked upload & normalize to universal H.264/AAC +faststart MP4
app.post('/api/videos/:videoId/finalize', async (req: Request, res: Response) => {
  try {
    const videoId = req.params.videoId.replace(/[^a-zA-Z0-9_-]/g, '');
    const meta = readVideoMeta(videoId);
    if (!meta) {
      res.status(404).json({ error: 'Video tidak ditemukan.' });
      return;
    }
    const normalized = (await normalizeVideoForWeb(videoId)) || meta;
    res.json({
      videoId: normalized.videoId,
      mimeType: normalized.mimeType,
      sizeBytes: normalized.sizeBytes,
      normalizedWeb: !!normalized.normalizedWeb,
      streamUrl: `/api/videos/${normalized.videoId}/stream`,
      downloadUrl: `/api/videos/${normalized.videoId}/download`,
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal memfinalisasi video.' });
  }
});

// Compact universal MP4 preview endpoint for cross-device Firestore sync
app.get('/api/videos/:videoId/cloud-preview', async (req: Request, res: Response) => {
  try {
    const videoId = req.params.videoId.replace(/[^a-zA-Z0-9_-]/g, '');
    await normalizeVideoForWeb(videoId);
    const previewPath = await generateCloudPreviewMp4(videoId);
    if (!previewPath || !fs.existsSync(previewPath)) {
      res.status(404).json({ error: 'Preview cloud tidak tersedia untuk video ini.' });
      return;
    }
    const stat = fs.statSync(previewPath);
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Content-Length', stat.size);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (req.method === 'HEAD') {
      res.status(200).end();
      return;
    }
    const stream = fs.createReadStream(previewPath);
    req.on('close', () => stream.destroy());
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    stream.pipe(res);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal membuat preview cloud.' });
  }
});

app.options('/api/videos/:videoId/stream', (_req: Request, res: Response) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Accept-Ranges, Content-Length, Content-Type');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.status(204).end();
});

// HTTP Range streaming for instant HD seeking & cross-browser playback (handles GET & HEAD)
app.get('/api/videos/:videoId/stream', async (req: Request, res: Response) => {
  const videoId = req.params.videoId.replace(/[^a-zA-Z0-9_-]/g, '');
  let meta = readVideoMeta(videoId);
  if (!meta) {
    res.status(404).json({ error: 'Video tidak ditemukan.' });
    return;
  }

  // Lazy normalization so legacy WebM or non-faststart MP4 files become universally playable
  if (!meta.normalizedWeb) {
    const normalized = await normalizeVideoForWeb(videoId);
    if (normalized) meta = normalized;
  }

  const filePath = getVideoPath(meta.filename);
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Berkas video tidak ditemukan di penyimpanan.' });
    return;
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const contentType = meta.mimeType && meta.mimeType !== 'application/octet-stream' ? meta.mimeType : 'video/mp4';
  const commonHeaders: Record<string, string | number> = {
    'Accept-Ranges': 'bytes',
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=3600',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length, Content-Type',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  };

  if (fileSize === 0) {
    res.writeHead(200, { ...commonHeaders, 'Content-Length': 0 });
    res.end();
    return;
  }

  if (req.method === 'HEAD') {
    res.writeHead(200, { ...commonHeaders, 'Content-Length': fileSize });
    res.end();
    return;
  }

  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!match) {
      res.writeHead(416, { ...commonHeaders, 'Content-Range': `bytes */${fileSize}` });
      res.end();
      return;
    }

    let start: number;
    let end: number;

    if (match[1] === '' && match[2] !== '') {
      const suffixLen = parseInt(match[2], 10);
      if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
        res.writeHead(416, { ...commonHeaders, 'Content-Range': `bytes */${fileSize}` });
        res.end();
        return;
      }
      start = Math.max(0, fileSize - suffixLen);
      end = fileSize - 1;
    } else {
      start = parseInt(match[1], 10);
      if (!Number.isFinite(start) || start < 0 || start >= fileSize) {
        res.writeHead(416, { ...commonHeaders, 'Content-Range': `bytes */${fileSize}` });
        res.end();
        return;
      }
      const requestedEnd = match[2] ? parseInt(match[2], 10) : Math.min(start + 4 * 1024 * 1024 - 1, fileSize - 1);
      end = Number.isFinite(requestedEnd) ? Math.min(requestedEnd, fileSize - 1) : fileSize - 1;
    }

    if (start > end) {
      res.writeHead(416, { ...commonHeaders, 'Content-Range': `bytes */${fileSize}` });
      res.end();
      return;
    }

    const chunkSize = end - start + 1;
    res.writeHead(206, {
      ...commonHeaders,
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Content-Length': chunkSize,
    });
    const file = fs.createReadStream(filePath, { start, end });
    req.on('close', () => file.destroy());
    file.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    file.pipe(res);
  } else {
    res.writeHead(200, {
      ...commonHeaders,
      'Content-Length': fileSize,
    });
    const file = fs.createReadStream(filePath);
    req.on('close', () => file.destroy());
    file.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    file.pipe(res);
  }
});

// Direct coach video download
app.get('/api/videos/:videoId/download', async (req: Request, res: Response) => {
  const videoId = req.params.videoId.replace(/[^a-zA-Z0-9_-]/g, '');
  let meta = readVideoMeta(videoId);
  if (!meta) {
    res.status(404).json({ error: 'Video tidak ditemukan.' });
    return;
  }
  if (!meta.normalizedWeb) {
    const normalized = await normalizeVideoForWeb(videoId);
    if (normalized) meta = normalized;
  }
  const filePath = getVideoPath(meta.filename);
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Berkas video tidak ditemukan.' });
    return;
  }
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.download(filePath, meta.originalName || meta.filename);
});

// Storage metrics
app.get('/api/videos/storage-info', (_req: Request, res: Response) => {
  try {
    const settings = readSettings();
    const files = fs.readdirSync(STORAGE_DIR);
    let totalBytes = 0;
    for (const file of files) {
      const stat = fs.statSync(path.join(STORAGE_DIR, file));
      totalBytes += stat.size;
    }
    res.json({
      videoCount: files.length,
      usedBytes: totalBytes,
      maxPerUploadBytes: settings.maxUploadSizeMb * 1024 * 1024,
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal membaca kapasitas penyimpanan.' });
  }
});

// Parse player lineup from uploaded image or PDF via Gemini AI
app.post('/api/ai/parse-lineup', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY belum terkonfigurasi di lingkungan server.' });
      return;
    }

    const { fileBase64, mimeType, sport, homeTeam, awayTeam } = req.body as {
      fileBase64?: string;
      mimeType?: string;
      sport?: 'futsal' | 'football';
      homeTeam?: string;
      awayTeam?: string;
    };

    if (!fileBase64) {
      res.status(400).json({ error: 'Berkas gambar atau PDF susunan pemain wajib disertakan.' });
      return;
    }

    const cleanBase64 = fileBase64.replace(/^data:[^;]+;base64,/, '');
    const safeMime = mimeType || 'image/jpeg';
    const sportLabel = sport === 'football' ? 'Sepak Bola' : 'Futsal';

    const response = await generateContentWithRetry({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: safeMime,
              data: cleanBase64,
            },
          },
          {
            text: `Ekstrak Daftar Susunan Pemain (DSP / Lineup) untuk pertandingan ${sportLabel} antara "${homeTeam || 'Tim Home'}" dan "${awayTeam || 'Tim Away'}" dari gambar atau dokumen PDF terlampir.
Kelompokkan pemain ke tim Home atau Away bila keduanya tercantum, atau ke tim Home bila hanya satu daftar tim. Sertakan nomor punggung, nama pemain, posisi (misal GK, Anchor, Flank, Pivot, CB, CM, ST), dan status starter (true/false). Jika warna jersey disebutkan, tulis juga warna jerseynya.`,
          },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            homeJerseyColor: { type: Type.STRING },
            awayJerseyColor: { type: Type.STRING },
            homePlayers: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  number: { type: Type.STRING },
                  name: { type: Type.STRING },
                  position: { type: Type.STRING },
                  isStarter: { type: Type.BOOLEAN },
                },
                required: ['number', 'name', 'position', 'isStarter'],
              },
            },
            awayPlayers: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  number: { type: Type.STRING },
                  name: { type: Type.STRING },
                  position: { type: Type.STRING },
                  isStarter: { type: Type.BOOLEAN },
                },
                required: ['number', 'name', 'position', 'isStarter'],
              },
            },
          },
          required: ['homeJerseyColor', 'awayJerseyColor', 'homePlayers', 'awayPlayers'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (error) {
    console.error('Parse lineup AI error:', error);
    res.status(503).json({
      error: error instanceof Error ? error.message : 'Gagal membaca daftar susunan pemain.',
    });
  }
});

// Real-time live camera frame tactical analysis
app.post('/api/ai/analyze-live-frame', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY belum terkonfigurasi di lingkungan server.' });
      return;
    }

    const {
      imageBase64,
      mimeType,
      sport,
      homeTeam,
      awayTeam,
      homeScore,
      awayScore,
      elapsedSeconds,
      recentNotes,
      liveCoachNotes,
      teamLineup,
    } = req.body as {
      imageBase64?: string;
      mimeType?: string;
      sport?: 'futsal' | 'football';
      homeTeam?: string;
      awayTeam?: string;
      homeScore?: number;
      awayScore?: number;
      elapsedSeconds?: number;
      recentNotes?: string[];
      liveCoachNotes?: string;
      teamLineup?: LineupPayload;
    };

    if (!imageBase64) {
      res.status(400).json({ error: 'Frame gambar live wajib disertakan.' });
      return;
    }

    const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');
    const sportLabel = sport === 'football' ? 'Sepak Bola (11v11)' : 'Futsal (5v5)';
    const contextStr = recentNotes?.length ? `Catatan sebelumnya: ${recentNotes.slice(-3).join(' | ')}` : '';
    const coachDetailStr = liveCoachNotes?.trim()
      ? `\nKeterangan Detail dari Pelatih (Fokus Pengamatan Khusus): ${liveCoachNotes.trim().slice(0, 800)}`
      : '';
    const lineupStr = formatLineupPromptContext(
      homeTeam || 'Tim Kita',
      awayTeam || 'Tim Lawan',
      teamLineup
    );

    const prompt = `Anda adalah Analis Taktik AI profesional untuk pertandingan ${sportLabel} antara "${homeTeam || 'Tim Kita'}" (Home, skor saat ini: ${homeScore ?? 0}) vs "${awayTeam || 'Tim Lawan'}" (Away, skor saat ini: ${awayScore ?? 0}) pada detik ke-${elapsedSeconds ?? 0}.
${contextStr}${coachDetailStr}${lineupStr}

Amati frame kamera pertandingan secara detail:
1. Posisi setiap pemain di lapangan (cocokkan warna jersey dan nomor dari Daftar Susunan Pemain jika terlihat), jarak antarlini, tekanan bola (pressing), ruang terbuka, dan arah pergerakan pemain/orang yang terlihat di frame.
2. Deteksi skor/gol otomatis: periksa apakah terlihat papan skor di layar/lapangan, atau apakah pada frame ini terjadi momen gol yang sangat jelas (bola masuk ke dalam gawang atau selebrasi gol langsung). Jika tidak ada gol baru atau papan skor, pertahankan skor saat ini (${homeScore ?? 0}-${awayScore ?? 0}) dan isi goalDetectedTeam dengan "none".
Berikan update taktis real-time dalam Bahasa Indonesia yang ringkas, tajam, dan siap dibaca pelatih dari pinggir lapangan.`;

    const response = await generateContentWithRetry({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType || 'image/jpeg',
              data: cleanBase64,
            },
          },
          { text: prompt },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            tacticalAlert: { type: Type.STRING, description: 'Instruksi taktis singkat 1 kalimat untuk HUD kamera.' },
            urgency: { type: Type.STRING, description: 'normal, warning, atau critical' },
            formationHome: { type: Type.STRING, description: 'Perkiraan formasi tim tuan rumah yang terlihat' },
            formationAway: { type: Type.STRING, description: 'Perkiraan formasi tim lawan' },
            possessionEstimateHome: { type: Type.INTEGER, description: 'Estimasi penguasaan bola tim tuan rumah 0-100' },
            momentum: { type: Type.STRING, description: 'home, away, atau balanced' },
            keyObservation: { type: Type.STRING, description: 'Analisis detail pergerakan pemain dan ruang lapangan' },
            recommendedAction: { type: Type.STRING, description: 'Tindakan langsung untuk pelatih' },
            detectedScoreHome: { type: Type.INTEGER, description: 'Skor tim tuan rumah yang terdeteksi di papan skor atau setelah gol baru' },
            detectedScoreAway: { type: Type.INTEGER, description: 'Skor tim lawan yang terdeteksi di papan skor atau setelah gol baru' },
            goalDetectedTeam: { type: Type.STRING, description: 'home, away, atau none' },
            playerMovements: {
              type: Type.ARRAY,
              description: 'Pergerakan pemain yang terdeteksi di lapangan (maksimal 10 pemain)',
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  label: { type: Type.STRING, description: 'Nomor/nama singkat sesuai susunan pemain, misal #7 Andi atau A4' },
                  team: { type: Type.STRING, description: 'home atau away' },
                  x: { type: Type.NUMBER, description: 'Koordinat X lapangan 5-95' },
                  y: { type: Type.NUMBER, description: 'Koordinat Y lapangan 5-95' },
                  dx: { type: Type.NUMBER, description: 'Arah gerak X -20 sampai 20' },
                  dy: { type: Type.NUMBER, description: 'Arah gerak Y -20 sampai 20' },
                  role: { type: Type.STRING },
                  action: { type: Type.STRING, description: 'Aksi pemain misal Pressing, Overlap, Pivot Hold' },
                  speedTag: { type: Type.STRING, description: 'sprint, jog, atau hold' },
                },
                required: ['id', 'label', 'team', 'x', 'y', 'dx', 'dy', 'role', 'action', 'speedTag'],
              },
            },
          },
          required: [
            'tacticalAlert',
            'urgency',
            'formationHome',
            'formationAway',
            'possessionEstimateHome',
            'momentum',
            'keyObservation',
            'recommendedAction',
            'detectedScoreHome',
            'detectedScoreAway',
            'goalDetectedTeam',
            'playerMovements',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json({
      timestampSec: elapsedSeconds ?? 0,
      ...parsed,
    });
  } catch (error) {
    console.error('Live AI frame analysis error:', error);
    res.status(503).json({
      error: error instanceof Error ? error.message : 'Gagal menganalisis frame live dengan Gemini AI.',
    });
  }
});

// Comprehensive match video / multi-frame AI tactical & player analysis
app.post('/api/ai/analyze-match', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY belum terkonfigurasi di lingkungan server.' });
      return;
    }

    const {
      sport,
      homeTeam,
      awayTeam,
      homeScore,
      awayScore,
      autoDetectScore = true,
      durationSeconds,
      frames,
      liveEvents,
      coachNotes,
      teamLineup,
    } = req.body as {
      sport?: 'futsal' | 'football';
      homeTeam?: string;
      awayTeam?: string;
      homeScore?: number;
      awayScore?: number;
      autoDetectScore?: boolean;
      durationSeconds?: number;
      frames?: { timestampSec: number; imageBase64: string }[];
      liveEvents?: { timestampSec: number; tacticalAlert: string; keyObservation: string }[];
      coachNotes?: string;
      teamLineup?: LineupPayload;
    };

    const sportLabel = sport === 'football' ? 'Sepak Bola' : 'Futsal';
    const playerTargetCount = sport === 'football' ? '10 hingga 14 pemain kunci (kedua tim)' : '8 hingga 10 pemain (5v5 kedua tim)';

    const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];

    if (Array.isArray(frames) && frames.length > 0) {
      for (const frame of frames.slice(0, 12)) {
        const clean = frame.imageBase64.replace(/^data:image\/\w+;base64,/, '');
        parts.push({
          inlineData: {
            mimeType: 'image/jpeg',
            data: clean,
          },
        });
      }
    }

    const liveTimelineSummary =
      Array.isArray(liveEvents) && liveEvents.length > 0
        ? `\nRingkasan pengamatan live:\n${liveEvents
            .slice(-12)
            .map((e) => `- Menit ${Math.floor(e.timestampSec / 60)}:${String(Math.floor(e.timestampSec % 60)).padStart(2, '0')}: ${e.tacticalAlert} (${e.keyObservation})`)
            .join('\n')}`
        : '';

    const lineupContext = formatLineupPromptContext(
      homeTeam || 'Tim Home',
      awayTeam || 'Tim Away',
      teamLineup
    );

    const scoreInstruction = autoDetectScore
      ? `Deteksi Skor Otomatis (WAJIB): Pelatih mengaktifkan deteksi skor otomatis dari video. Periksa seluruh frame video dengan cermat untuk membaca papan skor siaran/digital di layar atau papan skor lapangan, serta hitung momen gol/bola masuk gawang/selebrasi yang terlihat (plus catatan live/pelatih jika ada). Isi "detectedHomeScore" dan "detectedAwayScore" berdasarkan hasil pengamatan video yang paling akurat, dan jelaskan dasar deteksi skor tersebut secara singkat di "scoreDetectionNote" serta dalam ringkasan. Pastikan jumlah gol pemain pada playerStats selaras dengan skor yang terdeteksi.`
      : `Skor referensi manual dari pelatih adalah ${homeTeam || 'Tim Home'} ${homeScore ?? 0} - ${awayScore ?? 0} ${awayTeam || 'Tim Away'}. Tetap isi "detectedHomeScore" dan "detectedAwayScore" sesuai skor yang terlihat/referensi (${homeScore ?? 0} dan ${awayScore ?? 0}) dan jelaskan di "scoreDetectionNote".`;

    const promptText = `Anda adalah Direktur Taktik & Analis Performa ${sportLabel} level elite.
Analisislah pertandingan ${sportLabel} berikut secara mendalam berdasarkan rangkaian frame video yang dilampirkan serta konteks pertandingan:
- Tim Tuan Rumah (Home): ${homeTeam || 'Tim Home'}${!autoDetectScore ? ` (Skor manual: ${homeScore ?? 0})` : ''}
- Tim Tamu (Away): ${awayTeam || 'Tim Away'}${!autoDetectScore ? ` (Skor manual: ${awayScore ?? 0})` : ''}
- Durasi Video/Pertandingan: ${durationSeconds ?? 0} detik
- Catatan Tambahan & Detail Pelatih: ${coachNotes || 'Tidak ada'}
${lineupContext}
${liveTimelineSummary}

${scoreInstruction}

Berikan laporan analisis lengkap dalam Bahasa Indonesia profesional yang mencakup:
1. Deteksi skor akhir pertandingan (detectedHomeScore, detectedAwayScore, scoreDetectionNote) + ringkasan eksekutif pertandingan & estimasi penguasaan bola.
2. Kekuatan & kelemahan kedua tim (Home & Away) secara spesifik taktis.
3. Rekomendasi taktik otomatis untuk mengubah jalannya laga (transisi menyerang, bertahan, set-piece, pressing).
4. Rekomendasi persiapan untuk pertandingan selanjutnya.
5. Program latihan terstruktur mingguan yang disesuaikan langsung dengan kelemahan yang terdeteksi.
6. Statistik lengkap dan analisis pergerakan detail per pemain/orang (${playerTargetCount} — prioritaskan nama & nomor punggung dari Daftar Susunan Pemain jika disediakan), mencakup peran, jumlah sprint, jarak tempuh, akurasi umpan, aksi defensif, posisi X/Y rata-rata di lapangan (0-100), serta narasi analisis pergerakan individu.`;

    parts.push({ text: promptText });

    const response = await generateContentWithRetry({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedHomeScore: { type: Type.INTEGER, description: 'Skor akhir tim tuan rumah yang terdeteksi dari video/papan skor/gol.' },
            detectedAwayScore: { type: Type.INTEGER, description: 'Skor akhir tim tamu yang terdeteksi dari video/papan skor/gol.' },
            scoreDetectionNote: { type: Type.STRING, description: 'Penjelasan singkat dasar deteksi skor oleh AI dari video.' },
            possessionHome: { type: Type.INTEGER },
            possessionAway: { type: Type.INTEGER },
            summary: { type: Type.STRING },
            homeStrengths: { type: Type.ARRAY, items: { type: Type.STRING } },
            homeWeaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
            awayStrengths: { type: Type.ARRAY, items: { type: Type.STRING } },
            awayWeaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
            tacticalRecommendations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  phase: { type: Type.STRING },
                  title: { type: Type.STRING },
                  instruction: { type: Type.STRING },
                  targetZone: { type: Type.STRING },
                  expectedImpact: { type: Type.STRING },
                },
                required: ['phase', 'title', 'instruction', 'targetZone', 'expectedImpact'],
              },
            },
            nextMatchPrep: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  priority: { type: Type.STRING },
                  area: { type: Type.STRING },
                  actionPlan: { type: Type.STRING },
                  opponentCounter: { type: Type.STRING },
                },
                required: ['priority', 'area', 'actionPlan', 'opponentCounter'],
              },
            },
            trainingProgram: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  day: { type: Type.STRING },
                  sessionTitle: { type: Type.STRING },
                  focusArea: { type: Type.STRING },
                  durationMinutes: { type: Type.INTEGER },
                  intensity: { type: Type.STRING },
                  drillDescription: { type: Type.STRING },
                  targetPlayers: { type: Type.STRING },
                },
                required: ['day', 'sessionTitle', 'focusArea', 'durationMinutes', 'intensity', 'drillDescription', 'targetPlayers'],
              },
            },
            playerStats: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  playerNumber: { type: Type.INTEGER },
                  name: { type: Type.STRING },
                  team: { type: Type.STRING },
                  position: { type: Type.STRING },
                  minutesPlayed: { type: Type.INTEGER },
                  goals: { type: Type.INTEGER },
                  assists: { type: Type.INTEGER },
                  shots: { type: Type.INTEGER },
                  shotsOnTarget: { type: Type.INTEGER },
                  passesCompleted: { type: Type.INTEGER },
                  passAccuracy: { type: Type.INTEGER },
                  interceptions: { type: Type.INTEGER },
                  tackles: { type: Type.INTEGER },
                  sprintCount: { type: Type.INTEGER },
                  distanceKm: { type: Type.NUMBER },
                  rating: { type: Type.NUMBER },
                  primaryZone: { type: Type.STRING },
                  movementAnalysis: { type: Type.STRING },
                  pitchX: { type: Type.NUMBER },
                  pitchY: { type: Type.NUMBER },
                },
                required: [
                  'playerNumber', 'name', 'team', 'position', 'minutesPlayed',
                  'goals', 'assists', 'shots', 'shotsOnTarget', 'passesCompleted',
                  'passAccuracy', 'interceptions', 'tackles', 'sprintCount', 'distanceKm',
                  'rating', 'primaryZone', 'movementAnalysis', 'pitchX', 'pitchY',
                ],
              },
            },
          },
          required: [
            'detectedHomeScore', 'detectedAwayScore', 'scoreDetectionNote',
            'possessionHome', 'possessionAway', 'summary',
            'homeStrengths', 'homeWeaknesses', 'awayStrengths', 'awayWeaknesses',
            'tacticalRecommendations', 'nextMatchPrep', 'trainingProgram', 'playerStats',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (error) {
    console.error('Full match analysis error:', error);
    res.status(503).json({
      error: error instanceof Error ? error.message : 'Gagal menganalisis pertandingan dengan Gemini AI.',
    });
  }
});

// Refine / edit an already-analyzed match report using a new custom AI prompt (+ optional fresh video frames)
app.post('/api/ai/refine-match', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY belum terkonfigurasi di lingkungan server.' });
      return;
    }

    const {
      currentMatch,
      customPrompt,
      frames,
    } = req.body as {
      currentMatch?: {
        title?: string;
        sport?: 'futsal' | 'football';
        homeTeam?: string;
        awayTeam?: string;
        homeScore?: number;
        awayScore?: number;
        durationSeconds?: number;
        possessionHome?: number;
        possessionAway?: number;
        summary?: string;
        homeStrengths?: string[];
        homeWeaknesses?: string[];
        awayStrengths?: string[];
        awayWeaknesses?: string[];
        tacticalRecommendations?: unknown[];
        nextMatchPrep?: unknown[];
        trainingProgram?: unknown[];
        playerStats?: unknown[];
        liveEvents?: Array<{ timestampSec?: number; tacticalAlert?: string; keyObservation?: string }>;
      };
      customPrompt?: string;
      frames?: { timestampSec: number; imageBase64: string }[];
    };

    if (!currentMatch || !customPrompt?.trim()) {
      res.status(400).json({ error: 'Data laporan pertandingan dan instruksi prompt AI wajib diisi.' });
      return;
    }

    const sportLabel = currentMatch.sport === 'football' ? 'Sepak Bola' : 'Futsal';
    const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];

    if (Array.isArray(frames) && frames.length > 0) {
      for (const frame of frames.slice(0, 8)) {
        const clean = frame.imageBase64.replace(/^data:image\/\w+;base64,/, '');
        parts.push({
          inlineData: {
            mimeType: 'image/jpeg',
            data: clean,
          },
        });
      }
    }

    const compactCurrent = JSON.stringify({
      title: currentMatch.title,
      sport: currentMatch.sport,
      homeTeam: currentMatch.homeTeam,
      awayTeam: currentMatch.awayTeam,
      homeScore: currentMatch.homeScore,
      awayScore: currentMatch.awayScore,
      possessionHome: currentMatch.possessionHome,
      possessionAway: currentMatch.possessionAway,
      summary: currentMatch.summary,
      homeStrengths: currentMatch.homeStrengths,
      homeWeaknesses: currentMatch.homeWeaknesses,
      awayStrengths: currentMatch.awayStrengths,
      awayWeaknesses: currentMatch.awayWeaknesses,
      tacticalRecommendations: currentMatch.tacticalRecommendations,
      nextMatchPrep: currentMatch.nextMatchPrep,
      trainingProgram: currentMatch.trainingProgram,
      playerStats: currentMatch.playerStats,
    }).slice(0, 28000);

    const liveTimelineSummary =
      Array.isArray(currentMatch.liveEvents) && currentMatch.liveEvents.length > 0
        ? `\nTimeline Pengamatan Live:\n${currentMatch.liveEvents
            .slice(-12)
            .map((e) => `- Detik ${e.timestampSec ?? 0}: ${e.tacticalAlert || ''} (${e.keyObservation || ''})`)
            .join('\n')}`
        : '';

    const promptText = `Anda adalah Direktur Taktik & Analis Performa ${sportLabel} level elite.
Pelatih meminta penyempurnaan dan pembaruan hasil analisis pertandingan ${sportLabel} "${currentMatch.homeTeam || 'Tim Home'} vs ${currentMatch.awayTeam || 'Tim Away'}" yang sudah ada di bawah ini berdasarkan PROMPT TAMBAHAN PELATIH (dan frame video terbaru jika dilampirkan).

PROMPT TAMBAHAN / REVISI DARI PELATIH (WAJIB DIPRIORITASKAN):
"""
${customPrompt.trim().slice(0, 2000)}
"""

DATA HASIL ANALISIS SAAT INI:
${compactCurrent}
${liveTimelineSummary}

Tugas Anda:
- Perbarui dan sempurnakan seluruh bagian laporan analisis (ringkasan, penguasaan bola, kekuatan & kelemahan kedua tim, rekomendasi taktik, persiapan laga berikutnya, program latihan, serta statistik & narasi pergerakan per pemain) agar sepenuhnya mengikuti arahan prompt tambahan pelatih di atas dalam Bahasa Indonesia yang tajam, akurat, dan profesional.
- Pertahankan data/pemain yang sudah relevan dari analisis sebelumnya jika tidak diminta diubah oleh pelatih.`;

    parts.push({ text: promptText });

    const response = await generateContentWithRetry({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            possessionHome: { type: Type.INTEGER },
            possessionAway: { type: Type.INTEGER },
            summary: { type: Type.STRING },
            homeStrengths: { type: Type.ARRAY, items: { type: Type.STRING } },
            homeWeaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
            awayStrengths: { type: Type.ARRAY, items: { type: Type.STRING } },
            awayWeaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
            tacticalRecommendations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  phase: { type: Type.STRING },
                  title: { type: Type.STRING },
                  instruction: { type: Type.STRING },
                  targetZone: { type: Type.STRING },
                  expectedImpact: { type: Type.STRING },
                },
                required: ['phase', 'title', 'instruction', 'targetZone', 'expectedImpact'],
              },
            },
            nextMatchPrep: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  priority: { type: Type.STRING },
                  area: { type: Type.STRING },
                  actionPlan: { type: Type.STRING },
                  opponentCounter: { type: Type.STRING },
                },
                required: ['priority', 'area', 'actionPlan', 'opponentCounter'],
              },
            },
            trainingProgram: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  day: { type: Type.STRING },
                  sessionTitle: { type: Type.STRING },
                  focusArea: { type: Type.STRING },
                  durationMinutes: { type: Type.INTEGER },
                  intensity: { type: Type.STRING },
                  drillDescription: { type: Type.STRING },
                  targetPlayers: { type: Type.STRING },
                },
                required: ['day', 'sessionTitle', 'focusArea', 'durationMinutes', 'intensity', 'drillDescription', 'targetPlayers'],
              },
            },
            playerStats: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  playerNumber: { type: Type.INTEGER },
                  name: { type: Type.STRING },
                  team: { type: Type.STRING },
                  position: { type: Type.STRING },
                  minutesPlayed: { type: Type.INTEGER },
                  goals: { type: Type.INTEGER },
                  assists: { type: Type.INTEGER },
                  shots: { type: Type.INTEGER },
                  shotsOnTarget: { type: Type.INTEGER },
                  passesCompleted: { type: Type.INTEGER },
                  passAccuracy: { type: Type.INTEGER },
                  interceptions: { type: Type.INTEGER },
                  tackles: { type: Type.INTEGER },
                  sprintCount: { type: Type.INTEGER },
                  distanceKm: { type: Type.NUMBER },
                  rating: { type: Type.NUMBER },
                  primaryZone: { type: Type.STRING },
                  movementAnalysis: { type: Type.STRING },
                  pitchX: { type: Type.NUMBER },
                  pitchY: { type: Type.NUMBER },
                },
                required: [
                  'playerNumber', 'name', 'team', 'position', 'minutesPlayed',
                  'goals', 'assists', 'shots', 'shotsOnTarget', 'passesCompleted',
                  'passAccuracy', 'interceptions', 'tackles', 'sprintCount', 'distanceKm',
                  'rating', 'primaryZone', 'movementAnalysis', 'pitchX', 'pitchY',
                ],
              },
            },
          },
          required: [
            'possessionHome', 'possessionAway', 'summary',
            'homeStrengths', 'homeWeaknesses', 'awayStrengths', 'awayWeaknesses',
            'tacticalRecommendations', 'nextMatchPrep', 'trainingProgram', 'playerStats',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (error) {
    console.error('Refine match analysis error:', error);
    res.status(503).json({
      error: error instanceof Error ? error.message : 'Gagal memperbarui analisis pertandingan dengan Gemini AI.',
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TaktikPitch server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
