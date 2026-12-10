import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type {
  LiveTacticalUpdate,
  MatchAnalysisRecord,
  SportType,
  TeamLineup,
} from '../types/tactics';
import {
  extractVideoKeyframes,
  uploadVideoChunked,
} from '../lib/videoUtils';
import {
  buildGoogleDrivePreviewUrl,
  buildGoogleDriveViewUrl,
  GoogleDriveApiError,
  listGoogleDriveVideos,
  parseGoogleDriveFileId,
  type GoogleDriveVideoItem,
} from '../lib/googleDriveUtils';
import { connectGoogleDriveWithToken, getDriveAccessToken } from '../lib/firebase';
import { saveMatchRecord, syncCloudPreviewToMatch } from '../lib/matchRepository';

const LINEUP_STORAGE_KEY = 'taktikpitch_live_lineup_v1';

const DEFAULT_LINEUP: TeamLineup = {
  homeJerseyColor: 'Hijau Emerald / Hitam',
  awayJerseyColor: 'Biru Langit / Putih',
  homePlayers: [
    { number: '1', name: 'Rizky Pratama', position: 'GK', isStarter: true },
    { number: '4', name: 'Dimas Saputra', position: 'Anchor', isStarter: true },
    { number: '7', name: 'Fajar Ramadhan', position: 'Flank Kanan', isStarter: true },
    { number: '10', name: 'Bagas Kurnia', position: 'Flank Kiri', isStarter: true },
    { number: '9', name: 'Arif Hidayat', position: 'Pivot', isStarter: true },
  ],
  awayPlayers: [
    { number: '12', name: 'Kiper Lawan', position: 'GK', isStarter: true },
    { number: '5', name: 'Anchor Lawan', position: 'Anchor', isStarter: true },
    { number: '8', name: 'Flank Lawan 8', position: 'Flank', isStarter: true },
    { number: '11', name: 'Flank Lawan 11', position: 'Flank', isStarter: true },
    { number: '14', name: 'Pivot Lawan 14', position: 'Pivot', isStarter: true },
  ],
};

function loadInitialLineup(): TeamLineup {
  try {
    const raw = localStorage.getItem(LINEUP_STORAGE_KEY);
    if (!raw) return DEFAULT_LINEUP;
    const parsed = JSON.parse(raw) as Partial<TeamLineup>;
    return {
      homeJerseyColor: parsed.homeJerseyColor || DEFAULT_LINEUP.homeJerseyColor,
      awayJerseyColor: parsed.awayJerseyColor || DEFAULT_LINEUP.awayJerseyColor,
      homePlayers: Array.isArray(parsed.homePlayers) ? parsed.homePlayers : DEFAULT_LINEUP.homePlayers,
      awayPlayers: Array.isArray(parsed.awayPlayers) ? parsed.awayPlayers : DEFAULT_LINEUP.awayPlayers,
    };
  } catch {
    return DEFAULT_LINEUP;
  }
}

interface LiveSessionState {
  sport: SportType;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  liveNotes: string;
  teamLineup: TeamLineup;
  facingMode: 'environment' | 'user';
  quality: '1080p' | '720p';
  autoAiEnabled: boolean;
  aiIntervalSec: number;
  isStreaming: boolean;
  isRecording: boolean;
  isAnalyzingFrame: boolean;
  isFinalizing: boolean;
  finalizeStage: string;
  elapsedSec: number;
  recordedBytes: number;
  cameraError: string | null;
  liveUpdates: LiveTacticalUpdate[];
  latestUpdate: LiveTacticalUpdate | null;
  liveStream: MediaStream | null;
}

interface UploadSessionState {
  inputMode: 'file' | 'drive';
  selectedFile: File | null;
  previewUrl: string | null;
  driveUrlInput: string;
  driveFileId: string | null;
  driveFileName: string;
  drivePreviewUrl: string | null;
  driveConnected: boolean;
  driveVideos: GoogleDriveVideoItem[];
  loadingDriveVideos: boolean;
  driveError: string | null;
  driveEnableApiUrl: string | null;
  sport: SportType;
  title: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  coachNotes: string;
  maxUploadSizeMb: number;
  isProcessing: boolean;
  stageText: string;
  uploadProgress: number;
  frameProgress: number;
  errorMsg: string | null;
}

interface AnalysisSessionContextValue {
  live: LiveSessionState;
  upload: UploadSessionState;
  lastCompletedMatch: MatchAnalysisRecord | null;
  dismissCompletedMatch: () => void;
  // Live setters & actions
  setLiveSport: (sport: SportType) => void;
  setLiveHomeTeam: (name: string) => void;
  setLiveAwayTeam: (name: string) => void;
  setLiveHomeScore: React.Dispatch<React.SetStateAction<number>>;
  setLiveAwayScore: React.Dispatch<React.SetStateAction<number>>;
  setLiveNotes: (notes: string) => void;
  setTeamLineup: React.Dispatch<React.SetStateAction<TeamLineup>>;
  setLiveQuality: (q: '1080p' | '720p') => void;
  setLiveAutoAiEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  startLiveSession: (targetFacing?: 'environment' | 'user') => Promise<void>;
  toggleLiveFacing: () => Promise<void>;
  captureLiveFrameNow: () => Promise<void>;
  finishAndSaveLiveMatch: () => Promise<void>;
  stopLiveAnalysis: () => void;
  // Upload & Google Drive setters & actions
  setUploadInputMode: (mode: 'file' | 'drive') => void;
  setDriveUrlInput: (url: string) => void;
  selectDriveVideoItem: (item: GoogleDriveVideoItem) => void;
  connectGoogleDrive: () => Promise<void>;
  refreshGoogleDriveVideos: (search?: string) => Promise<void>;
  setUploadSport: (sport: SportType) => void;
  setUploadTitle: (t: string) => void;
  setUploadHomeTeam: (name: string) => void;
  setUploadAwayTeam: (name: string) => void;
  setUploadHomeScore: (score: number) => void;
  setUploadAwayScore: (score: number) => void;
  setUploadCoachNotes: (notes: string) => void;
  selectUploadFile: (file: File | null) => void;
  startUploadAnalysis: () => Promise<void>;
  stopUploadAnalysis: () => void;
}

const AnalysisSessionContext = createContext<AnalysisSessionContextValue | null>(null);

interface ProviderProps {
  ownerId: string;
  liveAiIntervalSec?: number;
  maxUploadSizeMb?: number;
  defaultQuality?: '1080p' | '720p';
  onAnalysisSaved: (match: MatchAnalysisRecord, autoOpenIfOnSourcePage?: boolean) => void;
  children: React.ReactNode;
}

export const AnalysisSessionProvider: React.FC<ProviderProps> = ({
  ownerId,
  liveAiIntervalSec = 7,
  maxUploadSizeMb = 2048,
  defaultQuality = '1080p',
  onAnalysisSaved,
  children,
}) => {
  const bgVideoRef = useRef<HTMLVideoElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const keyframesRef = useRef<{ timestampSec: number; imageBase64: string }[]>([]);
  const liveAbortRef = useRef<AbortController | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);

  // Live state
  const [liveSport, setLiveSport] = useState<SportType>('futsal');
  const [liveHomeTeam, setLiveHomeTeam] = useState('Garuda FC');
  const [liveAwayTeam, setLiveAwayTeam] = useState('Tamu United');
  const [liveHomeScore, setLiveHomeScore] = useState(0);
  const [liveAwayScore, setLiveAwayScore] = useState(0);
  const [liveNotes, setLiveNotes] = useState('');
  const [teamLineup, setTeamLineup] = useState<TeamLineup>(() => loadInitialLineup());
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [liveQuality, setLiveQuality] = useState<'1080p' | '720p'>(defaultQuality);
  const [autoAiEnabled, setLiveAutoAiEnabled] = useState(true);

  const [isStreaming, setIsStreaming] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isAnalyzingFrame, setIsAnalyzingFrame] = useState(false);
  const [isFinalizing, setIsFinalizing] = useState(false);
  const [finalizeStage, setFinalizeStage] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordedBytes, setRecordedBytes] = useState(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [liveUpdates, setLiveUpdates] = useState<LiveTacticalUpdate[]>([]);
  const [latestUpdate, setLatestUpdate] = useState<LiveTacticalUpdate | null>(null);
  const [liveStream, setLiveStream] = useState<MediaStream | null>(null);

  // Upload & Google Drive state
  const [uploadInputMode, setUploadInputMode] = useState<'file' | 'drive'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [driveUrlInput, setDriveUrlInputState] = useState('');
  const [driveFileId, setDriveFileId] = useState<string | null>(null);
  const [driveFileName, setDriveFileName] = useState('');
  const [drivePreviewUrl, setDrivePreviewUrl] = useState<string | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(() => getDriveAccessToken());
  const [driveVideos, setDriveVideos] = useState<GoogleDriveVideoItem[]>([]);
  const [loadingDriveVideos, setLoadingDriveVideos] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveEnableApiUrl, setDriveEnableApiUrl] = useState<string | null>(null);
  const [uploadSport, setUploadSport] = useState<SportType>('futsal');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadHomeTeam, setUploadHomeTeam] = useState('Garuda FC');
  const [uploadAwayTeam, setUploadAwayTeam] = useState('Rajawali Futsal');
  const [uploadHomeScore, setUploadHomeScore] = useState(2);
  const [uploadAwayScore, setUploadAwayScore] = useState(1);
  const [uploadCoachNotes, setUploadCoachNotes] = useState('');

  const [uploadProcessing, setUploadProcessing] = useState(false);
  const [uploadStageText, setUploadStageText] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [frameProgress, setFrameProgress] = useState(0);
  const [uploadErrorMsg, setUploadErrorMsg] = useState<string | null>(null);

  const [lastCompletedMatch, setLastCompletedMatch] = useState<MatchAnalysisRecord | null>(null);

  // Persist lineup locally
  useEffect(() => {
    try {
      localStorage.setItem(LINEUP_STORAGE_KEY, JSON.stringify(teamLineup));
    } catch {
      // ignore quota errors
    }
  }, [teamLineup]);

  // Sync Drive access token when user signs in/out via header
  const driveAutoLoadedForTokenRef = useRef<string | null>(null);
  useEffect(() => {
    const token = getDriveAccessToken();
    setDriveToken(token);
    if (!ownerId || ownerId === 'local') {
      setDriveVideos([]);
      driveAutoLoadedForTokenRef.current = null;
    }
  }, [ownerId]);

  useEffect(() => {
    const token = driveToken || getDriveAccessToken();
    if (
      uploadInputMode === 'drive' &&
      token &&
      driveAutoLoadedForTokenRef.current !== token
    ) {
      driveAutoLoadedForTokenRef.current = token;
      setLoadingDriveVideos(true);
      listGoogleDriveVideos(token)
        .then((list) => {
          setDriveVideos(list);
          setDriveError(null);
          setDriveEnableApiUrl(null);
        })
        .catch((err) => {
          setDriveError(err instanceof Error ? err.message : 'Gagal memuat video Google Drive.');
          if (err instanceof GoogleDriveApiError && err.enableUrl) {
            setDriveEnableApiUrl(err.enableUrl);
          }
        })
        .finally(() => setLoadingDriveVideos(false));
    }
  }, [uploadInputMode, driveToken]);

  // Apply admin default quality when idle
  useEffect(() => {
    if (!isStreaming) {
      setLiveQuality(defaultQuality);
    }
  }, [defaultQuality, isStreaming]);

  const dismissCompletedMatch = useCallback(() => {
    setLastCompletedMatch(null);
  }, []);

  useEffect(() => {
    if (!isStreaming) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isStreaming]);

  const stopLiveAnalysis = useCallback(() => {
    liveAbortRef.current?.abort();
    liveAbortRef.current = null;

    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.onstop = null;
      recorderRef.current.stop();
    }
    recorderRef.current = null;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (bgVideoRef.current) {
      bgVideoRef.current.srcObject = null;
    }
    setLiveStream(null);
    setIsStreaming(false);
    setIsRecording(false);
    setIsAnalyzingFrame(false);
    setIsFinalizing(false);
    setFinalizeStage('');
  }, []);

  useEffect(() => {
    return () => {
      stopLiveAnalysis();
      uploadAbortRef.current?.abort();
    };
  }, [stopLiveAnalysis]);

  const startLiveSession = useCallback(
    async (targetFacing = facingMode) => {
      setCameraError(null);
      try {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
        }

        const constraints: MediaStreamConstraints = {
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: liveQuality === '1080p' ? 1920 : 1280 },
            height: { ideal: liveQuality === '1080p' ? 1080 : 720 },
            frameRate: { ideal: 60, max: 60 },
          },
          audio: true,
        };

        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;
        setLiveStream(stream);

        if (bgVideoRef.current) {
          bgVideoRef.current.srcObject = stream;
          await bgVideoRef.current.play().catch(() => {});
        }

        setIsStreaming(true);
        setElapsedSec(0);
        setRecordedBytes(0);
        chunksRef.current = [];
        keyframesRef.current = [];
        setLiveUpdates([]);
        setLatestUpdate(null);

        const preferredMime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
          ? 'video/webm;codecs=vp9,opus'
          : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
            ? 'video/webm;codecs=vp8,opus'
            : 'video/webm';

        const recorder = new MediaRecorder(stream, {
          mimeType: preferredMime,
          videoBitsPerSecond: liveQuality === '1080p' ? 6_000_000 : 3_000_000,
        });

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
            setRecordedBytes((prev) => prev + ev.data.size);
          }
        };

        recorder.start(1000);
        recorderRef.current = recorder;
        setIsRecording(true);
      } catch (err) {
        setCameraError(
          err instanceof Error
            ? `Tidak dapat mengakses kamera: ${err.message}. Pastikan izin kamera diaktifkan.`
            : 'Kamera tidak tersedia pada perangkat ini.'
        );
      }
    },
    [facingMode, liveQuality]
  );

  const toggleLiveFacing = useCallback(async () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (isStreaming) {
      await startLiveSession(next);
    }
  }, [facingMode, isStreaming, startLiveSession]);

  const captureLiveFrameNow = useCallback(async () => {
    const video = bgVideoRef.current;
    const canvas = bgCanvasRef.current;
    if (!video || !canvas || !isStreaming || isAnalyzingFrame || isFinalizing) return;
    if (video.readyState < 2 || video.videoWidth === 0) return;

    setIsAnalyzingFrame(true);
    const controller = new AbortController();
    liveAbortRef.current = controller;

    try {
      const targetW = Math.min(960, video.videoWidth);
      const targetH = Math.round((video.videoHeight / video.videoWidth) * targetW) || 540;
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, targetW, targetH);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.78);

      keyframesRef.current = [
        ...keyframesRef.current.slice(-9),
        { timestampSec: elapsedSec, imageBase64: dataUrl },
      ];

      const res = await fetch('/api/ai/analyze-live-frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType: 'image/jpeg',
          sport: liveSport,
          homeTeam: liveHomeTeam,
          awayTeam: liveAwayTeam,
          elapsedSeconds: elapsedSec,
          recentNotes: liveUpdates.slice(-3).map((u) => u.tacticalAlert),
          liveCoachNotes: liveNotes,
          teamLineup,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Gagal analisis frame' }));
        throw new Error(err.error || 'Gagal analisis frame');
      }

      const update = (await res.json()) as LiveTacticalUpdate;
      setLatestUpdate(update);
      setLiveUpdates((prev) => [...prev, update].slice(-40));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setCameraError(err instanceof Error ? err.message : 'Gagal mengambil update taktis.');
    } finally {
      setIsAnalyzingFrame(false);
    }
  }, [
    elapsedSec,
    isAnalyzingFrame,
    isFinalizing,
    isStreaming,
    liveAwayTeam,
    liveHomeTeam,
    liveNotes,
    liveSport,
    liveUpdates,
    teamLineup,
  ]);

  const captureRef = useRef(captureLiveFrameNow);
  useEffect(() => {
    captureRef.current = captureLiveFrameNow;
  }, [captureLiveFrameNow]);

  useEffect(() => {
    if (!isStreaming || !autoAiEnabled) return;
    const intervalMs = Math.max(3, liveAiIntervalSec) * 1000;
    const initialTimeout = window.setTimeout(() => {
      captureRef.current();
    }, 2500);
    const interval = window.setInterval(() => {
      captureRef.current();
    }, intervalMs);
    return () => {
      window.clearTimeout(initialTimeout);
      window.clearInterval(interval);
    };
  }, [isStreaming, autoAiEnabled, liveAiIntervalSec]);

  const finishAndSaveLiveMatch = useCallback(async () => {
    if (isFinalizing) return;
    setIsFinalizing(true);
    setCameraError(null);
    const controller = new AbortController();
    liveAbortRef.current = controller;

    try {
      setFinalizeStage('Menghentikan rekaman HD...');
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        await new Promise<void>((resolve) => {
          recorder.onstop = () => resolve();
          recorder.stop();
        });
      }

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (bgVideoRef.current) {
        bgVideoRef.current.srcObject = null;
      }
      setLiveStream(null);
      setIsStreaming(false);
      setIsRecording(false);

      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }

      const recordedBlob = new Blob(chunksRef.current, { type: 'video/webm' });

      let videoId = '';
      let videoMimeType = 'video/webm';
      let videoSizeBytes = recordedBlob.size;

      if (recordedBlob.size > 0) {
        setFinalizeStage('Mengunggah rekaman video HD ke server...');
        const uploadRes = await uploadVideoChunked(
          recordedBlob,
          `live_${liveHomeTeam.replace(/\s+/g, '_')}_vs_${liveAwayTeam.replace(/\s+/g, '_')}.webm`,
          'video/webm',
          (pct) => setFinalizeStage(`Menyimpan video HD (${pct}%)...`),
          controller.signal
        );
        videoId = uploadRes.videoId;
        videoMimeType = uploadRes.mimeType;
        videoSizeBytes = uploadRes.sizeBytes;
      }

      let framesForAi = keyframesRef.current;
      if (framesForAi.length < 3 && recordedBlob.size > 10000) {
        setFinalizeStage('Mengekstrak frame kunci untuk analisis AI...');
        const extracted = await extractVideoKeyframes(
          recordedBlob,
          8,
          undefined,
          controller.signal
        ).catch(() => null);
        if (extracted?.frames.length) {
          framesForAi = extracted.frames;
        }
      }

      setFinalizeStage('Menyusun statistik pemain & rekomendasi taktik AI...');
      const aiRes = await fetch('/api/ai/analyze-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sport: liveSport,
          homeTeam: liveHomeTeam,
          awayTeam: liveAwayTeam,
          homeScore: liveHomeScore,
          awayScore: liveAwayScore,
          durationSeconds: elapsedSec,
          frames: framesForAi,
          coachNotes: liveNotes,
          teamLineup,
          liveEvents: liveUpdates.map((u) => ({
            timestampSec: u.timestampSec,
            tacticalAlert: u.tacticalAlert,
            keyObservation: u.keyObservation,
          })),
        }),
        signal: controller.signal,
      });

      if (!aiRes.ok) {
        const err = await aiRes.json().catch(() => ({ error: 'Gagal menyusun laporan pertandingan.' }));
        throw new Error(err.error || 'Gagal menyusun laporan pertandingan.');
      }

      const aiData = await aiRes.json();
      const newMatch: MatchAnalysisRecord = {
        id: `match_${Date.now()}`,
        ownerId: ownerId || 'local',
        isPublic: false,
        title: `${liveHomeTeam} vs ${liveAwayTeam} (Live)`,
        sport: liveSport,
        sourceType: 'live',
        homeTeam: liveHomeTeam,
        awayTeam: liveAwayTeam,
        homeScore: liveHomeScore,
        awayScore: liveAwayScore,
        durationSeconds: elapsedSec,
        videoId,
        videoMimeType,
        videoSizeBytes,
        resolutionLabel: liveQuality === '1080p' ? '1080p Full HD' : '720p HD',
        possessionHome: aiData.possessionHome ?? 50,
        possessionAway: aiData.possessionAway ?? 50,
        summary: aiData.summary || '',
        homeStrengths: aiData.homeStrengths || [],
        homeWeaknesses: aiData.homeWeaknesses || [],
        awayStrengths: aiData.awayStrengths || [],
        awayWeaknesses: aiData.awayWeaknesses || [],
        tacticalRecommendations: aiData.tacticalRecommendations || [],
        nextMatchPrep: aiData.nextMatchPrep || [],
        trainingProgram: aiData.trainingProgram || [],
        playerStats: aiData.playerStats || [],
        liveEvents: liveUpdates,
        createdAtMs: Date.now(),
      };

      setFinalizeStage('Menyimpan hasil analisis & preview lintas perangkat...');
      let saved = await saveMatchRecord(newMatch);
      if (videoId) {
        saved = await syncCloudPreviewToMatch(saved).catch(() => saved);
      }
      setLastCompletedMatch(saved);
      onAnalysisSaved(saved, true);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setCameraError('Proses analisis dihentikan oleh pengguna.');
      } else {
        setCameraError(err instanceof Error ? err.message : 'Gagal menyelesaikan sesi live.');
      }
    } finally {
      setIsFinalizing(false);
      setFinalizeStage('');
    }
  }, [
    elapsedSec,
    isFinalizing,
    liveAwayScore,
    liveAwayTeam,
    liveHomeScore,
    liveHomeTeam,
    liveNotes,
    liveQuality,
    liveSport,
    liveUpdates,
    onAnalysisSaved,
    ownerId,
    teamLineup,
  ]);

  // Google Drive handlers
  const setDriveUrlInput = useCallback((url: string) => {
    setDriveUrlInputState(url);
    setUploadErrorMsg(null);
    setDriveError(null);
    const parsedId = parseGoogleDriveFileId(url);
    setDriveFileId(parsedId);
    setDrivePreviewUrl(parsedId ? buildGoogleDrivePreviewUrl(parsedId) : null);
    if (!parsedId) {
      setDriveFileName('');
    }
  }, []);

  const selectDriveVideoItem = useCallback(
    (item: GoogleDriveVideoItem) => {
      setUploadErrorMsg(null);
      setDriveError(null);
      setDriveFileId(item.id);
      setDriveFileName(item.name);
      setDriveUrlInputState(buildGoogleDriveViewUrl(item.id));
      setDrivePreviewUrl(buildGoogleDrivePreviewUrl(item.id));
      if (!uploadTitle) {
        setUploadTitle(item.name.replace(/\.[^/.]+$/, '').slice(0, 100));
      }
    },
    [uploadTitle]
  );

  const refreshGoogleDriveVideos = useCallback(
    async (search = '') => {
      const token = driveToken || getDriveAccessToken();
      if (!token) return;
      setLoadingDriveVideos(true);
      setDriveError(null);
      setDriveEnableApiUrl(null);
      try {
        const list = await listGoogleDriveVideos(token, search);
        setDriveVideos(list);
      } catch (err) {
        setDriveError(err instanceof Error ? err.message : 'Gagal memuat video Google Drive.');
        if (err instanceof GoogleDriveApiError && err.enableUrl) {
          setDriveEnableApiUrl(err.enableUrl);
        }
      } finally {
        setLoadingDriveVideos(false);
      }
    },
    [driveToken]
  );

  const connectGoogleDrive = useCallback(async () => {
    setDriveError(null);
    setDriveEnableApiUrl(null);
    setUploadErrorMsg(null);
    setLoadingDriveVideos(true);
    try {
      const { accessToken } = await connectGoogleDriveWithToken();
      setDriveToken(accessToken);
      const list = await listGoogleDriveVideos(accessToken);
      setDriveVideos(list);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Gagal menghubungkan Google Drive.');
      if (err instanceof GoogleDriveApiError && err.enableUrl) {
        setDriveEnableApiUrl(err.enableUrl);
      }
    } finally {
      setLoadingDriveVideos(false);
    }
  }, []);

  // Upload & Drive analysis runner
  const selectUploadFile = useCallback(
    (file: File | null) => {
      if (!file) return;
      if (!file.type.startsWith('video/') && !/\.(mp4|mov|webm|mkv|avi)$/i.test(file.name)) {
        setUploadErrorMsg('Pilih berkas video HD yang valid (MP4, MOV, WebM, atau MKV).');
        return;
      }
      const maxBytes = maxUploadSizeMb * 1024 * 1024;
      if (file.size > maxBytes) {
        setUploadErrorMsg(`Ukuran maksimal per unggahan video adalah ${maxUploadSizeMb} MB.`);
        return;
      }

      setUploadErrorMsg(null);
      setSelectedFile(file);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(URL.createObjectURL(file));
      if (!uploadTitle) {
        setUploadTitle(file.name.replace(/\.[^/.]+$/, '').slice(0, 100));
      }
    },
    [maxUploadSizeMb, previewUrl, uploadTitle]
  );

  const stopUploadAnalysis = useCallback(() => {
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    setUploadProcessing(false);
    setUploadStageText('');
    setUploadProgress(0);
    setFrameProgress(0);
    setUploadErrorMsg('Proses analisis video dihentikan oleh pengguna.');
  }, []);

  const startUploadAnalysis = useCallback(async () => {
    if (uploadProcessing) return;
    if (uploadInputMode === 'file' && !selectedFile) return;
    if (uploadInputMode === 'drive' && !driveFileId) {
      setUploadErrorMsg('Masukkan tautan video Google Drive yang valid atau pilih video dari Google Drive.');
      return;
    }

    const controller = new AbortController();
    uploadAbortRef.current = controller;

    setUploadProcessing(true);
    setUploadErrorMsg(null);
    setUploadProgress(0);
    setFrameProgress(0);

    try {
      let videoId = '';
      let videoMimeType = 'video/mp4';
      let videoSizeBytes = 0;
      let frameSource: Blob | string;
      let resolvedDriveId = '';
      let resolvedDriveUrl = '';

      if (uploadInputMode === 'drive' && driveFileId) {
        setUploadStageText('Mengimpor & mengonversi video Google Drive untuk analisis AI...');
        setUploadProgress(25);
        const activeToken = driveToken || getDriveAccessToken();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (activeToken) {
          headers.Authorization = `Bearer ${activeToken}`;
        }

        const importRes = await fetch('/api/videos/import-drive', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            fileId: driveFileId,
            driveUrl: driveUrlInput || buildGoogleDriveViewUrl(driveFileId),
            fileName: driveFileName || undefined,
          }),
          signal: controller.signal,
        });

        if (!importRes.ok) {
          const err = await importRes.json().catch(() => ({ error: 'Gagal mengimpor video Google Drive.' }));
          throw new Error(err.error || 'Gagal mengimpor video Google Drive.');
        }

        const imported = (await importRes.json()) as {
          videoId: string;
          mimeType: string;
          sizeBytes: number;
          streamUrl: string;
          driveFileId: string;
          driveUrl: string;
        };

        videoId = imported.videoId;
        videoMimeType = imported.mimeType;
        videoSizeBytes = imported.sizeBytes;
        resolvedDriveId = imported.driveFileId || driveFileId;
        resolvedDriveUrl = imported.driveUrl || buildGoogleDriveViewUrl(driveFileId);
        frameSource = imported.streamUrl;
        setUploadProgress(100);
      } else if (selectedFile) {
        setUploadStageText('Mengunggah video HD kecepatan tinggi...');
        const uploadRes = await uploadVideoChunked(
          selectedFile,
          selectedFile.name,
          selectedFile.type || 'video/mp4',
          (pct) => setUploadProgress(pct),
          controller.signal
        );
        videoId = uploadRes.videoId;
        videoMimeType = uploadRes.mimeType;
        videoSizeBytes = uploadRes.sizeBytes;
        frameSource = selectedFile;
      } else {
        return;
      }

      setUploadStageText('Memindai frame kunci dan pergerakan pemain...');
      const extracted = await extractVideoKeyframes(
        frameSource,
        10,
        (pct) => setFrameProgress(pct),
        controller.signal
      );

      setUploadStageText('Menganalisis kekuatan, kelemahan, taktik & statistik pemain...');
      const aiRes = await fetch('/api/ai/analyze-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sport: uploadSport,
          homeTeam: uploadHomeTeam,
          awayTeam: uploadAwayTeam,
          homeScore: uploadHomeScore,
          awayScore: uploadAwayScore,
          durationSeconds: extracted.durationSeconds,
          frames: extracted.frames,
          coachNotes: uploadCoachNotes,
          teamLineup,
        }),
        signal: controller.signal,
      });

      if (!aiRes.ok) {
        const err = await aiRes.json().catch(() => ({ error: 'Gagal menganalisis video.' }));
        throw new Error(err.error || 'Gagal menganalisis video.');
      }

      const aiData = await aiRes.json();

      const matchRecord: MatchAnalysisRecord = {
        id: `match_${Date.now()}`,
        ownerId: ownerId || 'local',
        isPublic: false,
        title: uploadTitle.trim() || `${uploadHomeTeam} vs ${uploadAwayTeam}`,
        sport: uploadSport,
        sourceType: uploadInputMode === 'drive' ? 'drive' : 'upload',
        homeTeam: uploadHomeTeam.trim() || 'Tim Home',
        awayTeam: uploadAwayTeam.trim() || 'Tim Away',
        homeScore: uploadHomeScore,
        awayScore: uploadAwayScore,
        durationSeconds: extracted.durationSeconds,
        videoId,
        videoMimeType,
        videoSizeBytes,
        resolutionLabel: extracted.resolutionLabel,
        possessionHome: aiData.possessionHome ?? 50,
        possessionAway: aiData.possessionAway ?? 50,
        summary: aiData.summary || '',
        homeStrengths: aiData.homeStrengths || [],
        homeWeaknesses: aiData.homeWeaknesses || [],
        awayStrengths: aiData.awayStrengths || [],
        awayWeaknesses: aiData.awayWeaknesses || [],
        tacticalRecommendations: aiData.tacticalRecommendations || [],
        nextMatchPrep: aiData.nextMatchPrep || [],
        trainingProgram: aiData.trainingProgram || [],
        playerStats: aiData.playerStats || [],
        liveEvents: [],
        driveFileId: resolvedDriveId || undefined,
        driveUrl: resolvedDriveUrl || undefined,
        createdAtMs: Date.now(),
      };

      setUploadStageText('Menyimpan hasil & menyinkronkan preview video ke Cloud...');
      let saved = await saveMatchRecord(matchRecord);
      if (videoId) {
        saved = await syncCloudPreviewToMatch(saved).catch(() => saved);
      }
      setLastCompletedMatch(saved);
      onAnalysisSaved(saved, false);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setUploadErrorMsg('Proses analisis video dihentikan oleh pengguna.');
      } else {
        setUploadErrorMsg(
          err instanceof Error ? err.message : 'Terjadi kesalahan saat menganalisis video.'
        );
      }
    } finally {
      setUploadProcessing(false);
      setUploadStageText('');
      uploadAbortRef.current = null;
    }
  }, [
    driveFileId,
    driveFileName,
    driveToken,
    driveUrlInput,
    onAnalysisSaved,
    ownerId,
    selectedFile,
    teamLineup,
    uploadAwayScore,
    uploadAwayTeam,
    uploadCoachNotes,
    uploadHomeScore,
    uploadHomeTeam,
    uploadInputMode,
    uploadProcessing,
    uploadSport,
    uploadTitle,
  ]);

  const value: AnalysisSessionContextValue = {
    live: {
      sport: liveSport,
      homeTeam: liveHomeTeam,
      awayTeam: liveAwayTeam,
      homeScore: liveHomeScore,
      awayScore: liveAwayScore,
      liveNotes,
      teamLineup,
      facingMode,
      quality: liveQuality,
      autoAiEnabled,
      aiIntervalSec: liveAiIntervalSec,
      isStreaming,
      isRecording,
      isAnalyzingFrame,
      isFinalizing,
      finalizeStage,
      elapsedSec,
      recordedBytes,
      cameraError,
      liveUpdates,
      latestUpdate,
      liveStream,
    },
    upload: {
      inputMode: uploadInputMode,
      selectedFile,
      previewUrl,
      driveUrlInput,
      driveFileId,
      driveFileName,
      drivePreviewUrl,
      driveConnected: Boolean(driveToken || getDriveAccessToken()),
      driveVideos,
      loadingDriveVideos,
      driveError,
      driveEnableApiUrl,
      sport: uploadSport,
      title: uploadTitle,
      homeTeam: uploadHomeTeam,
      awayTeam: uploadAwayTeam,
      homeScore: uploadHomeScore,
      awayScore: uploadAwayScore,
      coachNotes: uploadCoachNotes,
      maxUploadSizeMb,
      isProcessing: uploadProcessing,
      stageText: uploadStageText,
      uploadProgress,
      frameProgress,
      errorMsg: uploadErrorMsg,
    },
    lastCompletedMatch,
    dismissCompletedMatch,
    setLiveSport,
    setLiveHomeTeam,
    setLiveAwayTeam,
    setLiveHomeScore,
    setLiveAwayScore,
    setLiveNotes,
    setTeamLineup,
    setLiveQuality,
    setLiveAutoAiEnabled,
    startLiveSession,
    toggleLiveFacing,
    captureLiveFrameNow,
    finishAndSaveLiveMatch,
    stopLiveAnalysis,
    setUploadInputMode,
    setDriveUrlInput,
    selectDriveVideoItem,
    connectGoogleDrive,
    refreshGoogleDriveVideos,
    setUploadSport,
    setUploadTitle,
    setUploadHomeTeam,
    setUploadAwayTeam,
    setUploadHomeScore,
    setUploadAwayScore,
    setUploadCoachNotes,
    selectUploadFile,
    startUploadAnalysis,
    stopUploadAnalysis,
  };

  return (
    <AnalysisSessionContext.Provider value={value}>
      <video ref={bgVideoRef} muted playsInline autoPlay className="hidden" />
      <canvas ref={bgCanvasRef} className="hidden" />
      {children}
    </AnalysisSessionContext.Provider>
  );
};

export function useAnalysisSession(): AnalysisSessionContextValue {
  const ctx = useContext(AnalysisSessionContext);
  if (!ctx) {
    throw new Error('useAnalysisSession must be used within AnalysisSessionProvider');
  }
  return ctx;
}
