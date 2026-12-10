import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const STORAGE_DIR = path.resolve(process.cwd(), 'storage', 'videos');
const META_DIR = path.resolve(process.cwd(), 'storage', 'meta');

fs.mkdirSync(STORAGE_DIR, { recursive: true });
fs.mkdirSync(META_DIR, { recursive: true });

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

interface VideoMeta {
  videoId: string;
  filename: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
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

// High-capacity disk storage up to 2GB for HD match videos and live recordings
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
    fileSize: 2 * 1024 * 1024 * 1024, // 2 GB capacity
  },
});

// Direct fast multipart video upload
app.post('/api/videos/upload', upload.single('video'), (req: Request, res: Response) => {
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
      createdAt: new Date().toISOString(),
    };
    writeVideoMeta(meta);
    res.json({
      videoId: meta.videoId,
      mimeType: meta.mimeType,
      sizeBytes: meta.sizeBytes,
      streamUrl: `/api/videos/${meta.videoId}/stream`,
      downloadUrl: `/api/videos/${meta.videoId}/download`,
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal mengunggah video.' });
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

// HTTP Range streaming for instant HD seeking & playback
app.get('/api/videos/:videoId/stream', (req: Request, res: Response) => {
  const meta = readVideoMeta(req.params.videoId);
  if (!meta) {
    res.status(404).json({ error: 'Video tidak ditemukan.' });
    return;
  }
  const filePath = getVideoPath(meta.filename);
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Berkas video tidak ditemukan di penyimpanan.' });
    return;
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : Math.min(start + 4 * 1024 * 1024 - 1, fileSize - 1);
    const chunkSize = end - start + 1;
    const file = fs.createReadStream(filePath, { start, end });
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': meta.mimeType || 'video/mp4',
    });
    file.pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Accept-Ranges': 'bytes',
      'Content-Type': meta.mimeType || 'video/mp4',
    });
    fs.createReadStream(filePath).pipe(res);
  }
});

// Direct coach video download
app.get('/api/videos/:videoId/download', (req: Request, res: Response) => {
  const meta = readVideoMeta(req.params.videoId);
  if (!meta) {
    res.status(404).json({ error: 'Video tidak ditemukan.' });
    return;
  }
  const filePath = getVideoPath(meta.filename);
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Berkas video tidak ditemukan.' });
    return;
  }
  res.download(filePath, meta.originalName || meta.filename);
});

// Storage metrics
app.get('/api/videos/storage-info', (_req: Request, res: Response) => {
  try {
    const files = fs.readdirSync(STORAGE_DIR);
    let totalBytes = 0;
    for (const file of files) {
      const stat = fs.statSync(path.join(STORAGE_DIR, file));
      totalBytes += stat.size;
    }
    res.json({
      videoCount: files.length,
      usedBytes: totalBytes,
      maxPerUploadBytes: 2 * 1024 * 1024 * 1024,
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal membaca kapasitas penyimpanan.' });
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
      elapsedSeconds,
      recentNotes,
    } = req.body as {
      imageBase64?: string;
      mimeType?: string;
      sport?: 'futsal' | 'football';
      homeTeam?: string;
      awayTeam?: string;
      elapsedSeconds?: number;
      recentNotes?: string[];
    };

    if (!imageBase64) {
      res.status(400).json({ error: 'Frame gambar live wajib disertakan.' });
      return;
    }

    const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');
    const sportLabel = sport === 'football' ? 'Sepak Bola (11v11)' : 'Futsal (5v5)';
    const contextStr = recentNotes?.length ? `Catatan sebelumnya: ${recentNotes.slice(-3).join(' | ')}` : '';

    const prompt = `Anda adalah Analis Taktik AI profesional untuk pertandingan ${sportLabel} antara "${homeTeam || 'Tim Kita'}" (Home) vs "${awayTeam || 'Tim Lawan'}" (Away) pada detik ke-${elapsedSeconds ?? 0}.
${contextStr}

Amati frame kamera pertandingan secara detail: posisi setiap pemain di lapangan, jarak antarlini, tekanan bola (pressing), ruang terbuka, dan arah pergerakan pemain/orang yang terlihat di frame. Jika frame belum menampilkan lapangan penuh secara jelas, tetap berikan analisis posisi visual yang terlihat secara akurat dan instruksi taktis yang relevan.
Berikan update taktis real-time dalam Bahasa Indonesia yang ringkas, tajam, dan siap dibaca pelatih dari pinggir lapangan.`;

    const response = await ai.models.generateContent({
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
            playerMovements: {
              type: Type.ARRAY,
              description: 'Pergerakan pemain yang terdeteksi di lapangan (maksimal 10 pemain)',
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  label: { type: Type.STRING, description: 'Nomor atau peran singkat, misal H7 atau A4' },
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
    res.status(500).json({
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
      durationSeconds,
      frames,
      liveEvents,
      coachNotes,
    } = req.body as {
      sport?: 'futsal' | 'football';
      homeTeam?: string;
      awayTeam?: string;
      homeScore?: number;
      awayScore?: number;
      durationSeconds?: number;
      frames?: { timestampSec: number; imageBase64: string }[];
      liveEvents?: { timestampSec: number; tacticalAlert: string; keyObservation: string }[];
      coachNotes?: string;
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

    const promptText = `Anda adalah Direktur Taktik & Analis Performa ${sportLabel} level elite.
Analisislah pertandingan ${sportLabel} berikut secara mendalam berdasarkan rangkaian frame video yang dilampirkan serta konteks pertandingan:
- Tim Tuan Rumah (Home): ${homeTeam || 'Tim Home'} (Skor: ${homeScore ?? 0})
- Tim Tamu (Away): ${awayTeam || 'Tim Away'} (Skor: ${awayScore ?? 0})
- Durasi Video/Pertandingan: ${durationSeconds ?? 0} detik
- Catatan Tambahan Pelatih: ${coachNotes || 'Tidak ada'}
${liveTimelineSummary}

Berikan laporan analisis lengkap dalam Bahasa Indonesia profesional yang mencakup:
1. Ringkasan eksekutif pertandingan & estimasi penguasaan bola.
2. Kekuatan & kelemahan kedua tim (Home & Away) secara spesifik taktis.
3. Rekomendasi taktik otomatis untuk mengubah jalannya laga (transisi menyerang, bertahan, set-piece, pressing).
4. Rekomendasi persiapan untuk pertandingan selanjutnya.
5. Program latihan terstruktur mingguan yang disesuaikan langsung dengan kelemahan yang terdeteksi.
6. Statistik lengkap dan analisis pergerakan detail per pemain/orang (${playerTargetCount}), mencakup peran, jumlah sprint, jarak tempuh, akurasi umpan, aksi defensif, posisi X/Y rata-rata di lapangan (0-100), serta narasi analisis pergerakan individu.`;

    parts.push({ text: promptText });

    const response = await ai.models.generateContent({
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
    console.error('Full match analysis error:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Gagal menganalisis pertandingan dengan Gemini AI.',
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
