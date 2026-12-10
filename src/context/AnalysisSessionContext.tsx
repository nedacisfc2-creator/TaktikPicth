import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type {
  DriveVideoLinkItem,
  LiveTacticalUpdate,
  MatchAnalysisRecord,
  SportType,
  TeamLineup,
} from '../types/tactics';
import {
  extractVideoKeyframes,
  uploadVideoChunked,
  type ExtractedFrame,
} from '../lib/videoUtils';
import {
  buildGoogleDrivePreviewUrl,
  buildGoogleDriveViewUrl,
  GoogleDriveApiError,
  listGoogleDriveVideos,
  parseGoogleDriveFileId,
  parseMultipleGoogleDriveLinks,
  type GoogleDriveVideoItem,
} from '../lib/googleDriveUtils';
import { connectGoogleDriveWithToken, getDriveAccessToken } from '../lib/firebase';
import { saveMatchRecord } from '../lib/matchRepository';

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
  autoScoreEnabled: boolean;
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
  driveLinks: DriveVideoLinkItem[];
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
  autoDetectScore: boolean;
  homeScore: number;
  awayScore: number;
  scoreDetectionNote: string | null;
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
  setLiveAutoScoreEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  startLiveSession: (targetFacing?: 'environment' | 'user') => Promise<void>;
  toggleLiveFacing: () => Promise<void>;
  captureLiveFrameNow: () => Promise<void>;
  finishAndSaveLiveMatch: () => Promise<void>;
  stopLiveAnalysis: () => void;
  // Upload & Google Drive setters & actions
  setUploadInputMode: (mode: 'file' | 'drive') => void;
  setDriveUrlInput: (url: string) => void;
  addDriveLinksFromInput: (rawText?: string) => number;
  selectActiveDriveLink: (fileId: string) => void;
  removeDriveLink: (fileId: string) => void;
  updateDriveLinkLabel: (fileId: string, label: string) => void;
  clearAllDriveLinks: () => void;
  selectDriveVideoItem: (item: GoogleDriveVideoItem) => void;
  connectGoogleDrive: () => Promise<void>;
  refreshGoogleDriveVideos: (search?: string) => Promise<void>;
  setUploadSport: (sport: SportType) => void;
  setUploadTitle: (t: string) => void;
  setUploadHomeTeam: (name: string) => void;
  setUploadAwayTeam: (name: string) => void;
  setUploadAutoDetectScore: (auto: boolean) => void;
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
  const lastAutoGoalAtRef = useRef<number>(0);
  const manualLiveScoreEditedRef = useRef<boolean>(false);

  // Live state
  const [liveSport, setLiveSport] = useState<SportType>('futsal');
  const [liveHomeTeam, setLiveHomeTeam] = useState('Garuda FC');
  const [liveAwayTeam, setLiveAwayTeam] = useState('Tamu United');
  const [liveHomeScore, setLiveHomeScoreState] = useState(0);
  const [liveAwayScore, setLiveAwayScoreState] = useState(0);
  const [liveNotes, setLiveNotes] = useState('');
  const [teamLineup, setTeamLineup] = useState<TeamLineup>(() => loadInitialLineup());
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [liveQuality, setLiveQuality] = useState<'1080p' | '720p'>(defaultQuality);
  const [autoAiEnabled, setLiveAutoAiEnabled] = useState(true);
  const [liveAutoScoreEnabled, setLiveAutoScoreEnabled] = useState(true);

  const liveHomeScoreRef = useRef(0);
  const liveAwayScoreRef = useRef(0);
  const liveAutoScoreEnabledRef = useRef(true);

  useEffect(() => {
    liveHomeScoreRef.current = liveHomeScore;
  }, [liveHomeScore]);

  useEffect(() => {
    liveAwayScoreRef.current = liveAwayScore;
  }, [liveAwayScore]);

  useEffect(() => {
    liveAutoScoreEnabledRef.current = liveAutoScoreEnabled;
  }, [liveAutoScoreEnabled]);

  const setLiveHomeScore: React.Dispatch<React.SetStateAction<number>> = useCallback((action) => {
    manualLiveScoreEditedRef.current = true;
    setLiveHomeScoreState((prev) => {
      const next = typeof action === 'function' ? action(prev) : action;
      const clamped = Math.max(0, Math.min(99, Math.round(next || 0)));
      liveHomeScoreRef.current = clamped;
      return clamped;
    });
  }, []);

  const setLiveAwayScore: React.Dispatch<React.SetStateAction<number>> = useCallback((action) => {
    manualLiveScoreEditedRef.current = true;
    setLiveAwayScoreState((prev) => {
      const next = typeof action === 'function' ? action(prev) : action;
      const clamped = Math.max(0, Math.min(99, Math.round(next || 0)));
      liveAwayScoreRef.current = clamped;
      return clamped;
    });
  }, []);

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
  const [driveLinks, setDriveLinks] = useState<DriveVideoLinkItem[]>([]);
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
  const [uploadAutoDetectScore, setUploadAutoDetectScore] = useState(true);
  const [uploadHomeScore, setUploadHomeScore] = useState(0);
  const [uploadAwayScore, setUploadAwayScore] = useState(0);
  const [uploadScoreDetectionNote, setUploadScoreDetectionNote] = useState<string | null>(null);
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
        setLiveHomeScoreState(0);
        setLiveAwayScoreState(0);
        liveHomeScoreRef.current = 0;
        liveAwayScoreRef.current = 0;
        manualLiveScoreEditedRef.current = false;
        lastAutoGoalAtRef.current = 0;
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
          homeScore: liveHomeScoreRef.current,
          awayScore: liveAwayScoreRef.current,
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

      if (liveAutoScoreEnabledRef.current) {
        const currentHome = liveHomeScoreRef.current;
        const currentAway = liveAwayScoreRef.current;
        let nextHome = currentHome;
        let nextAway = currentAway;

        const detHome =
          typeof update.detectedScoreHome === 'number' && Number.isFinite(update.detectedScoreHome)
            ? Math.max(0, Math.min(99, Math.round(update.detectedScoreHome)))
            : undefined;
        const detAway =
          typeof update.detectedScoreAway === 'number' && Number.isFinite(update.detectedScoreAway)
            ? Math.max(0, Math.min(99, Math.round(update.detectedScoreAway)))
            : undefined;
        const goalTeam = update.goalDetectedTeam;
        const now = Date.now();
        const cooldownElapsed = now - lastAutoGoalAtRef.current > 14_000;

        if ((goalTeam === 'home' || goalTeam === 'away') && cooldownElapsed) {
          if (goalTeam === 'home') {
            nextHome =
              detHome !== undefined && detHome > currentHome && detHome <= currentHome + 2
                ? detHome
                : Math.min(99, currentHome + 1);
          } else {
            nextAway =
              detAway !== undefined && detAway > currentAway && detAway <= currentAway + 2
                ? detAway
                : Math.min(99, currentAway + 1);
          }
          lastAutoGoalAtRef.current = now;
        } else if (
          detHome !== undefined &&
          detAway !== undefined &&
          !manualLiveScoreEditedRef.current
        ) {
          const reasonableDelta =
            detHome >= currentHome &&
            detHome <= currentHome + 3 &&
            detAway >= currentAway &&
            detAway <= currentAway + 3;
          if (reasonableDelta && (detHome !== currentHome || detAway !== currentAway)) {
            nextHome = detHome;
            nextAway = detAway;
          }
        }

        if (nextHome !== currentHome) {
          liveHomeScoreRef.current = nextHome;
          setLiveHomeScoreState(nextHome);
        }
        if (nextAway !== currentAway) {
          liveAwayScoreRef.current = nextAway;
          setLiveAwayScoreState(nextAway);
        }
      }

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
      const currentHome = liveHomeScoreRef.current;
      const currentAway = liveAwayScoreRef.current;
      const shouldAutoDetectFinalScore =
        liveAutoScoreEnabledRef.current &&
        (!manualLiveScoreEditedRef.current || (currentHome === 0 && currentAway === 0));

      const aiRes = await fetch('/api/ai/analyze-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sport: liveSport,
          homeTeam: liveHomeTeam,
          awayTeam: liveAwayTeam,
          homeScore: currentHome,
          awayScore: currentAway,
          autoDetectScore: shouldAutoDetectFinalScore,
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
      const finalHomeScore =
        shouldAutoDetectFinalScore &&
        typeof aiData.detectedHomeScore === 'number' &&
        Number.isFinite(aiData.detectedHomeScore)
          ? Math.max(0, Math.min(99, Math.round(aiData.detectedHomeScore)))
          : currentHome;
      const finalAwayScore =
        shouldAutoDetectFinalScore &&
        typeof aiData.detectedAwayScore === 'number' &&
        Number.isFinite(aiData.detectedAwayScore)
          ? Math.max(0, Math.min(99, Math.round(aiData.detectedAwayScore)))
          : currentAway;

      liveHomeScoreRef.current = finalHomeScore;
      liveAwayScoreRef.current = finalAwayScore;
      setLiveHomeScoreState(finalHomeScore);
      setLiveAwayScoreState(finalAwayScore);

      const newMatch: MatchAnalysisRecord = {
        id: `match_${Date.now()}`,
        ownerId: ownerId || 'local',
        isPublic: false,
        title: `${liveHomeTeam} vs ${liveAwayTeam} (Live)`,
        sport: liveSport,
        sourceType: 'live',
        homeTeam: liveHomeTeam,
        awayTeam: liveAwayTeam,
        homeScore: finalHomeScore,
        awayScore: finalAwayScore,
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

      setFinalizeStage('Menyimpan hasil analisis...');
      const saved = await saveMatchRecord(newMatch);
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
    liveAwayTeam,
    liveHomeTeam,
    liveNotes,
    liveQuality,
    liveSport,
    liveUpdates,
    onAnalysisSaved,
    ownerId,
    teamLineup,
  ]);

  // Google Drive handlers (supports single & multiple Google Drive links)
  const setDriveUrlInput = useCallback(
    (url: string) => {
      setDriveUrlInputState(url);
      setUploadErrorMsg(null);
      setDriveError(null);
      if (driveLinks.length === 0) {
        const parsedId = parseGoogleDriveFileId(url) || parseMultipleGoogleDriveLinks(url)[0]?.fileId || null;
        setDriveFileId(parsedId);
        setDrivePreviewUrl(parsedId ? buildGoogleDrivePreviewUrl(parsedId) : null);
        if (!parsedId) {
          setDriveFileName('');
        }
      }
    },
    [driveLinks.length]
  );

  const addDriveLinksFromInput = useCallback(
    (rawText?: string): number => {
      const sourceText = rawText ?? driveUrlInput;
      const parsed = parseMultipleGoogleDriveLinks(sourceText, driveLinks.length);
      if (parsed.length === 0) {
        setUploadErrorMsg('Tautan Google Drive belum valid. Gunakan format drive.google.com/file/d/...');
        return 0;
      }
      setUploadErrorMsg(null);
      setDriveError(null);

      let addedCount = 0;
      let firstAdded: DriveVideoLinkItem | null = null;
      setDriveLinks((prev) => {
        const existingIds = new Set(prev.map((l) => l.fileId));
        const next = [...prev];
        for (const item of parsed) {
          if (existingIds.has(item.fileId)) continue;
          if (next.length >= 12) break;
          const labeled: DriveVideoLinkItem = {
            ...item,
            label: `Video Drive ${next.length + 1}`,
          };
          next.push(labeled);
          existingIds.add(item.fileId);
          addedCount += 1;
          if (!firstAdded) firstAdded = labeled;
        }
        return next;
      });

      const previewTarget = firstAdded || parsed[0];
      if (previewTarget) {
        setDriveFileId(previewTarget.fileId);
        setDriveFileName(previewTarget.label || 'Video Google Drive');
        setDrivePreviewUrl(buildGoogleDrivePreviewUrl(previewTarget.fileId));
      }
      setDriveUrlInputState('');
      return addedCount;
    },
    [driveLinks.length, driveUrlInput]
  );

  const selectActiveDriveLink = useCallback(
    (fileId: string) => {
      const found = driveLinks.find((l) => l.fileId === fileId);
      setDriveFileId(fileId);
      setDriveFileName(found?.label || 'Video Google Drive');
      setDrivePreviewUrl(buildGoogleDrivePreviewUrl(fileId));
    },
    [driveLinks]
  );

  const removeDriveLink = useCallback(
    (fileId: string) => {
      setDriveLinks((prev) => {
        const next = prev.filter((l) => l.fileId !== fileId);
        if (driveFileId === fileId) {
          const fallback = next[0] || null;
          setDriveFileId(fallback ? fallback.fileId : null);
          setDriveFileName(fallback ? fallback.label || '' : '');
          setDrivePreviewUrl(fallback ? buildGoogleDrivePreviewUrl(fallback.fileId) : null);
        }
        return next;
      });
    },
    [driveFileId]
  );

  const updateDriveLinkLabel = useCallback(
    (fileId: string, label: string) => {
      setDriveLinks((prev) =>
        prev.map((l) => (l.fileId === fileId ? { ...l, label: label.slice(0, 80) } : l))
      );
      if (driveFileId === fileId) {
        setDriveFileName(label.slice(0, 80));
      }
    },
    [driveFileId]
  );

  const clearAllDriveLinks = useCallback(() => {
    setDriveLinks([]);
    setDriveUrlInputState('');
    setDriveFileId(null);
    setDriveFileName('');
    setDrivePreviewUrl(null);
    setUploadErrorMsg(null);
  }, []);

  const selectDriveVideoItem = useCallback(
    (item: GoogleDriveVideoItem) => {
      setUploadErrorMsg(null);
      setDriveError(null);
      const cleanName = item.name.replace(/\.[^/.]+$/, '').slice(0, 80);

      setDriveLinks((prev) => {
        if (prev.some((l) => l.fileId === item.id)) {
          return prev;
        }
        if (prev.length >= 12) return prev;
        return [
          ...prev,
          {
            fileId: item.id,
            url: buildGoogleDriveViewUrl(item.id),
            label: cleanName || `Video Drive ${prev.length + 1}`,
          },
        ];
      });

      setDriveFileId(item.id);
      setDriveFileName(item.name);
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

    // Combine explicit queued driveLinks + any un-added links currently typed/pasted in driveUrlInput
    const effectiveDriveLinks: DriveVideoLinkItem[] = [];
    if (uploadInputMode === 'drive') {
      const seen = new Set<string>();
      for (const item of driveLinks) {
        if (!item.fileId || seen.has(item.fileId)) continue;
        seen.add(item.fileId);
        effectiveDriveLinks.push(item);
      }
      if (driveUrlInput.trim()) {
        const inlineParsed = parseMultipleGoogleDriveLinks(
          driveUrlInput,
          effectiveDriveLinks.length
        );
        for (const item of inlineParsed) {
          if (seen.has(item.fileId) || effectiveDriveLinks.length >= 12) continue;
          seen.add(item.fileId);
          effectiveDriveLinks.push(item);
        }
      }
      if (effectiveDriveLinks.length === 0 && driveFileId) {
        effectiveDriveLinks.push({
          fileId: driveFileId,
          url: buildGoogleDriveViewUrl(driveFileId),
          label: driveFileName || 'Video Google Drive 1',
        });
      }
      if (effectiveDriveLinks.length === 0) {
        setUploadErrorMsg(
          'Masukkan minimal satu tautan video Google Drive yang valid atau pilih video dari Google Drive.'
        );
        return;
      }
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
      let resolvedDriveId = '';
      let resolvedDriveUrl = '';
      let extractedDurationSeconds = 0;
      let extractedResolutionLabel = 'HD';
      let combinedFrames: ExtractedFrame[] = [];

      if (uploadInputMode === 'drive') {
        const activeToken = driveToken || getDriveAccessToken();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (activeToken) {
          headers.Authorization = `Bearer ${activeToken}`;
        }

        const totalLinks = effectiveDriveLinks.length;
        const framesPerVideo =
          totalLinks === 1 ? 10 : Math.max(2, Math.floor(12 / totalLinks));
        let importedCount = 0;
        let lastImportError: string | null = null;

        for (let idx = 0; idx < totalLinks; idx++) {
          if (controller.signal.aborted) {
            throw new DOMException('Proses analisis dihentikan.', 'AbortError');
          }
          const link = effectiveDriveLinks[idx];
          const linkLabel = link.label || `Video ${idx + 1}`;
          setUploadStageText(
            totalLinks > 1
              ? `Mengimpor video Google Drive ${idx + 1}/${totalLinks} (${linkLabel})...`
              : 'Mengimpor & mengonversi video Google Drive untuk analisis AI...'
          );

          const importRes = await fetch('/api/videos/import-drive', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              fileId: link.fileId,
              driveUrl: link.url || buildGoogleDriveViewUrl(link.fileId),
              fileName: link.label || undefined,
            }),
            signal: controller.signal,
          });

          if (!importRes.ok) {
            const err = await importRes
              .json()
              .catch(() => ({ error: 'Gagal mengimpor video Google Drive.' }));
            lastImportError = `${linkLabel}: ${err.error || 'Gagal mengimpor video Google Drive.'}`;
            if (totalLinks === 1) {
              throw new Error(err.error || 'Gagal mengimpor video Google Drive.');
            }
            continue;
          }

          const imported = (await importRes.json()) as {
            videoId: string;
            mimeType: string;
            sizeBytes: number;
            streamUrl: string;
            driveFileId: string;
            driveUrl: string;
          };

          importedCount += 1;
          if (!videoId) {
            videoId = imported.videoId;
            videoMimeType = imported.mimeType;
            resolvedDriveId = imported.driveFileId || link.fileId;
            resolvedDriveUrl = imported.driveUrl || link.url;
          }
          videoSizeBytes += imported.sizeBytes || 0;
          setUploadProgress(Math.round(((idx + 1) / totalLinks) * 100));

          setUploadStageText(
            totalLinks > 1
              ? `Memindai frame video Drive ${idx + 1}/${totalLinks} (${linkLabel})...`
              : 'Memindai frame kunci dan pergerakan pemain...'
          );

          const extracted = await extractVideoKeyframes(
            imported.streamUrl,
            framesPerVideo,
            (pct) => {
              const overall = Math.round(((idx + pct / 100) / totalLinks) * 100);
              setFrameProgress(overall);
            },
            controller.signal
          );

          const offsetSec = extractedDurationSeconds;
          extractedDurationSeconds += extracted.durationSeconds || 0;
          if (idx === 0 || extracted.resolutionLabel) {
            extractedResolutionLabel = extracted.resolutionLabel || extractedResolutionLabel;
          }
          combinedFrames.push(
            ...extracted.frames.map((f) => ({
              timestampSec: Math.round(offsetSec + f.timestampSec),
              imageBase64: f.imageBase64,
            }))
          );
        }

        if (importedCount === 0 || combinedFrames.length === 0) {
          throw new Error(
            lastImportError ||
              'Tidak ada video Google Drive yang berhasil diimpor. Pastikan link bersifat publik atau akun Drive sudah terhubung.'
          );
        }

        if (!resolvedDriveId && effectiveDriveLinks[0]) {
          resolvedDriveId = effectiveDriveLinks[0].fileId;
          resolvedDriveUrl = effectiveDriveLinks[0].url;
        }
        setFrameProgress(100);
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

        setUploadStageText('Memindai frame kunci dan pergerakan pemain...');
        const extracted = await extractVideoKeyframes(
          selectedFile,
          10,
          (pct) => setFrameProgress(pct),
          controller.signal
        );
        extractedDurationSeconds = extracted.durationSeconds;
        extractedResolutionLabel = extracted.resolutionLabel;
        combinedFrames = extracted.frames;
      } else {
        return;
      }

      const drivePartNotes =
        uploadInputMode === 'drive' && effectiveDriveLinks.length > 1
          ? `\n[Tautan Multi-Video Google Drive (${effectiveDriveLinks.length} bagian): ${effectiveDriveLinks
              .map((l, i) => `${i + 1}. ${l.label || l.fileId}`)
              .join('; ')}]`
          : '';

      setUploadScoreDetectionNote(null);
      setUploadStageText('Menganalisis skor, kekuatan, kelemahan, taktik & statistik pemain...');
      const aiRes = await fetch('/api/ai/analyze-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sport: uploadSport,
          homeTeam: uploadHomeTeam,
          awayTeam: uploadAwayTeam,
          homeScore: uploadHomeScore,
          awayScore: uploadAwayScore,
          autoDetectScore: uploadAutoDetectScore,
          durationSeconds: extractedDurationSeconds,
          frames: combinedFrames,
          coachNotes: `${uploadCoachNotes}${drivePartNotes}`.trim(),
          teamLineup,
        }),
        signal: controller.signal,
      });

      if (!aiRes.ok) {
        const err = await aiRes.json().catch(() => ({ error: 'Gagal menganalisis video.' }));
        throw new Error(err.error || 'Gagal menganalisis video.');
      }

      const aiData = await aiRes.json();

      const finalHomeScore =
        uploadAutoDetectScore &&
        typeof aiData.detectedHomeScore === 'number' &&
        Number.isFinite(aiData.detectedHomeScore)
          ? Math.max(0, Math.min(99, Math.round(aiData.detectedHomeScore)))
          : uploadHomeScore;
      const finalAwayScore =
        uploadAutoDetectScore &&
        typeof aiData.detectedAwayScore === 'number' &&
        Number.isFinite(aiData.detectedAwayScore)
          ? Math.max(0, Math.min(99, Math.round(aiData.detectedAwayScore)))
          : uploadAwayScore;

      setUploadHomeScore(finalHomeScore);
      setUploadAwayScore(finalAwayScore);
      setUploadScoreDetectionNote(
        typeof aiData.scoreDetectionNote === 'string' && aiData.scoreDetectionNote.trim()
          ? aiData.scoreDetectionNote.trim()
          : null
      );

      const matchRecord: MatchAnalysisRecord = {
        id: `match_${Date.now()}`,
        ownerId: ownerId || 'local',
        isPublic: false,
        title: uploadTitle.trim() || `${uploadHomeTeam} vs ${uploadAwayTeam}`,
        sport: uploadSport,
        sourceType: uploadInputMode === 'drive' ? 'drive' : 'upload',
        homeTeam: uploadHomeTeam.trim() || 'Tim Home',
        awayTeam: uploadAwayTeam.trim() || 'Tim Away',
        homeScore: finalHomeScore,
        awayScore: finalAwayScore,
        durationSeconds: extractedDurationSeconds,
        videoId,
        videoMimeType,
        videoSizeBytes,
        resolutionLabel: extractedResolutionLabel,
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
        driveLinks:
          uploadInputMode === 'drive' && effectiveDriveLinks.length > 0
            ? effectiveDriveLinks
            : undefined,
        createdAtMs: Date.now(),
      };

      setUploadStageText('Menyimpan hasil analisis...');
      const saved = await saveMatchRecord(matchRecord);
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
    driveLinks,
    driveToken,
    driveUrlInput,
    onAnalysisSaved,
    ownerId,
    selectedFile,
    teamLineup,
    uploadAutoDetectScore,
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
      autoScoreEnabled: liveAutoScoreEnabled,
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
      driveLinks,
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
      autoDetectScore: uploadAutoDetectScore,
      homeScore: uploadHomeScore,
      awayScore: uploadAwayScore,
      scoreDetectionNote: uploadScoreDetectionNote,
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
    setLiveAutoScoreEnabled,
    startLiveSession,
    toggleLiveFacing,
    captureLiveFrameNow,
    finishAndSaveLiveMatch,
    stopLiveAnalysis,
    setUploadInputMode,
    setDriveUrlInput,
    addDriveLinksFromInput,
    selectActiveDriveLink,
    removeDriveLink,
    updateDriveLinkLabel,
    clearAllDriveLinks,
    selectDriveVideoItem,
    connectGoogleDrive,
    refreshGoogleDriveVideos,
    setUploadSport,
    setUploadTitle,
    setUploadHomeTeam,
    setUploadAwayTeam,
    setUploadAutoDetectScore,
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
