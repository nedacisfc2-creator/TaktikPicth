import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Video,
  UploadCloud,
  FolderOpen,
  LayoutDashboard,
  LogIn,
  LogOut,
  ChevronRight,
  HardDrive,
  Loader2,
  Square,
  CheckCircle2,
  X,
  ShieldCheck,
} from 'lucide-react';
import {
  auth,
  onAuthStateChanged,
  signInCoachWithGoogle,
  signOutCoach,
  subscribeQuotaExceeded,
  type User,
} from './lib/firebase';
import {
  deleteMatchRecord,
  ensureCoachProfile,
  fetchCoachMatches,
  fetchSharedMatchById,
  fetchSharedWithMeMatches,
  loadLocalMatches,
  syncLocalMatchesToCloud,
} from './lib/matchRepository';
import type { AppPublicSettings, MatchAnalysisRecord } from './types/tactics';
import { LiveCameraStudio } from './components/LiveCameraStudio';
import { VideoUploadAnalyzer } from './components/VideoUploadAnalyzer';
import { MatchAnalysisReport } from './components/MatchAnalysisReport';
import { MatchArchiveView } from './components/MatchArchiveView';
import { AdminPanelView } from './components/AdminPanelView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { formatBytes, formatDuration } from './lib/videoUtils';
import { AnalysisSessionProvider, useAnalysisSession } from './context/AnalysisSessionContext';

type AppPage = 'home' | 'live' | 'upload' | 'archive' | 'report' | 'admin';

const DEFAULT_PUBLIC_SETTINGS: AppPublicSettings = {
  appName: 'TaktikPitch',
  appTagline: 'Intelijen Pertandingan Sepak Bola & Futsal',
  logoDataUrl: '',
  maxUploadSizeMb: 2048,
  liveAiIntervalSec: 7,
  allowPublicSharing: true,
  defaultQuality: '1080p',
};

const ActiveAnalysisStatusBar: React.FC<{
  currentPage: AppPage;
  onNavigate: (page: AppPage) => void;
  onOpenReport: (match: MatchAnalysisRecord) => void;
}> = ({ currentPage, onNavigate, onOpenReport }) => {
  const {
    live,
    upload,
    lastCompletedMatch,
    dismissCompletedMatch,
    stopLiveAnalysis,
    stopUploadAnalysis,
    finishAndSaveLiveMatch,
  } = useAnalysisSession();

  const showLiveBar = (live.isStreaming || live.isFinalizing) && currentPage !== 'live';
  const showUploadBar = upload.isProcessing && currentPage !== 'upload';
  const showCompletedBar = Boolean(lastCompletedMatch) && currentPage !== 'report';

  if (!showLiveBar && !showUploadBar && !showCompletedBar) return null;

  return (
    <div className="space-y-3">
      {showLiveBar && (
        <div className="bg-slate-900 border border-emerald-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0 mt-1.5 sm:mt-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <span className="font-bold text-emerald-400">
                  {live.isFinalizing ? 'Menyusun Laporan Live' : 'Analisis Kamera Live Berjalan'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{formatDuration(live.elapsedSec)}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{formatBytes(live.recordedBytes)}</span>
              </div>
              <p className="text-xs text-slate-200 truncate mt-0.5">
                {live.isFinalizing
                  ? live.finalizeStage
                  : live.latestUpdate?.tacticalAlert ||
                    `${live.homeTeam} vs ${live.awayTeam} — Pemindaian taktik aktif`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('live')}
              className="min-h-[38px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-100 cursor-pointer"
            >
              Buka Kamera
            </button>
            {live.isStreaming && !live.isFinalizing && (
              <button
                type="button"
                onClick={() => finishAndSaveLiveMatch()}
                className="min-h-[38px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-slate-950 cursor-pointer"
              >
                Selesai & Simpan
              </button>
            )}
            <button
              type="button"
              onClick={stopLiveAnalysis}
              className="min-h-[38px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Berhenti
            </button>
          </div>
        </div>
      )}

      {showUploadBar && (
        <div className="bg-slate-900 border border-sky-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <Loader2 className="w-5 h-5 text-sky-400 animate-spin shrink-0 mt-0.5 sm:mt-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <span className="font-bold text-sky-400">Analisis Video Unggahan Berjalan</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">Upload {upload.uploadProgress}%</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">Frame {upload.frameProgress}%</span>
              </div>
              <p className="text-xs text-slate-200 truncate mt-0.5">
                {upload.stageText || upload.selectedFile?.name || upload.driveFileName || 'Video Google Drive'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="min-h-[38px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-100 cursor-pointer"
            >
              Lihat Proses
            </button>
            <button
              type="button"
              onClick={stopUploadAnalysis}
              className="min-h-[38px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Berhenti
            </button>
          </div>
        </div>
      )}

      {showCompletedBar && lastCompletedMatch && (
        <div className="bg-slate-900 border border-emerald-500/50 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-emerald-400">Analisis Pertandingan Selesai & Tersimpan</p>
              <p className="text-sm font-semibold text-slate-100 truncate">{lastCompletedMatch.title}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onOpenReport(lastCompletedMatch);
                dismissCompletedMatch();
              }}
              className="min-h-[38px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
            >
              Buka Laporan
            </button>
            <button
              type="button"
              onClick={dismissCompletedMatch}
              aria-label="Tutup pemberitahuan"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

function TaktikPitchShell() {
  const [page, setPage] = useState<AppPage>('home');
  const pageRef = useRef<AppPage>('home');
  pageRef.current = page;

  const [appSettings, setAppSettings] = useState<AppPublicSettings>(DEFAULT_PUBLIC_SETTINGS);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [matches, setMatches] = useState<MatchAnalysisRecord[]>(() => loadLocalMatches());
  const [sharedMatches, setSharedMatches] = useState<MatchAnalysisRecord[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [selectedMatch, setSelectedMatch] = useState<MatchAnalysisRecord | null>(null);
  const [isSharedView, setIsSharedView] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [storageUsedBytes, setStorageUsedBytes] = useState(0);

  useEffect(() => {
    return subscribeQuotaExceeded(setQuotaExceeded);
  }, []);

  // Load dynamic public app branding & settings configured by admin
  useEffect(() => {
    fetch('/api/settings/public')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AppPublicSettings | null) => {
        if (data && data.appName) {
          setAppSettings(data);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    document.title = `${appSettings.appName} — ${appSettings.appTagline}`;
  }, [appSettings.appName, appSettings.appTagline]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedId = params.get('match');
    if (sharedId) {
      fetchSharedMatchById(sharedId)
        .then((m) => {
          if (m) {
            setSelectedMatch(m);
            setIsSharedView(true);
            setPage('report');
          }
        })
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    fetch('/api/videos/storage-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.usedBytes === 'number') {
          setStorageUsedBytes(data.usedBytes);
        }
      })
      .catch(() => {});
  }, [matches.length, page]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        setLoadingMatches(true);
        try {
          await ensureCoachProfile(
            firebaseUser.uid,
            firebaseUser.displayName || firebaseUser.email || 'Pelatih',
            firebaseUser.email
          );
          await syncLocalMatchesToCloud(firebaseUser.uid);
          const [ownList, sharedList] = await Promise.all([
            fetchCoachMatches(),
            fetchSharedWithMeMatches(),
          ]);
          setMatches(ownList);
          setSharedMatches(sharedList);
        } catch (err) {
          console.error(err);
        } finally {
          setLoadingMatches(false);
        }
      } else {
        setMatches(loadLocalMatches());
        setSharedMatches([]);
      }
    });
    return unsub;
  }, []);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInCoachWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Gagal masuk dengan Google.');
    }
  };

  const handleAnalysisSaved = useCallback((match: MatchAnalysisRecord, isFromLive = false) => {
    setMatches((prev) => [match, ...prev.filter((m) => m.id !== match.id)]);
    const current = pageRef.current;
    if ((isFromLive && current === 'live') || (!isFromLive && current === 'upload')) {
      setSelectedMatch(match);
      setIsSharedView(false);
      setPage('report');
    }
  }, []);

  const handleUpdateMatch = (updated: MatchAnalysisRecord) => {
    setSelectedMatch(updated);
    setMatches((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
  };

  const handleDeleteMatch = async (matchId: string) => {
    await deleteMatchRecord(matchId);
    setMatches((prev) => prev.filter((m) => m.id !== matchId));
    if (selectedMatch?.id === matchId) {
      setSelectedMatch(null);
      setPage('archive');
    }
  };

  const navigateTo = (target: AppPage) => {
    setIsSharedView(false);
    if (target !== 'report') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('match')) {
        url.searchParams.delete('match');
        window.history.replaceState({}, '', url.toString());
      }
    }
    setPage(target);
  };

  const maxUploadLabel =
    appSettings.maxUploadSizeMb >= 1024
      ? `${(appSettings.maxUploadSizeMb / 1024).toFixed(1).replace(/\.0$/, '')} GB`
      : `${appSettings.maxUploadSizeMb} MB`;

  return (
    <AnalysisSessionProvider
      ownerId={user?.uid || 'local'}
      liveAiIntervalSec={appSettings.liveAiIntervalSec}
      maxUploadSizeMb={appSettings.maxUploadSizeMb}
      defaultQuality={appSettings.defaultQuality}
      onAnalysisSaved={handleAnalysisSaved}
    >
      <div className="min-h-screen bg-slate-950 text-slate-100 pb-20 md:pb-10 flex flex-col">
        {/* Top Bar Contract: Zone 1 (Brand Wordmark / Custom Logo) — Zone 2 (4 single-line links) — Zone 3 (1 primary action) */}
        <header className="sticky top-0 z-30 bg-slate-950/90 backdrop-blur-md border-b border-slate-800/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className="text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-2.5"
            >
              {appSettings.logoDataUrl && (
                <img
                  src={appSettings.logoDataUrl}
                  alt={appSettings.appName}
                  className="h-7 w-7 rounded-md object-contain"
                />
              )}
              <span>{appSettings.appName}</span>
            </button>

            <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
              <button
                type="button"
                onClick={() => navigateTo('home')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  page === 'home'
                    ? 'text-white border-emerald-500'
                    : 'text-slate-400 border-transparent hover:text-slate-100'
                }`}
              >
                Ringkasan
              </button>
              <button
                type="button"
                onClick={() => navigateTo('live')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  page === 'live'
                    ? 'text-white border-emerald-500'
                    : 'text-slate-400 border-transparent hover:text-slate-100'
                }`}
              >
                Kamera Live
              </button>
              <button
                type="button"
                onClick={() => navigateTo('upload')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  page === 'upload'
                    ? 'text-white border-emerald-500'
                    : 'text-slate-400 border-transparent hover:text-slate-100'
                }`}
              >
                Analisis Video
              </button>
              <button
                type="button"
                onClick={() => navigateTo('archive')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  page === 'archive' || page === 'report'
                    ? 'text-white border-emerald-500'
                    : 'text-slate-400 border-transparent hover:text-slate-100'
                }`}
              >
                Arsip & Latihan
              </button>
            </nav>

            <div className="flex items-center shrink-0">
              {authReady && user ? (
                <button
                  type="button"
                  onClick={() => signOutCoach()}
                  title={`Keluar (${user.displayName || user.email})`}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <img
                    src="/src/assets/images/coach_profile_avatar_1796869531832.jpg"
                    alt="Profil Pelatih"
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                  <span className="max-w-[110px] truncate">{user.displayName || 'Pelatih'}</span>
                  <LogOut className="w-3.5 h-3.5 text-slate-400" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  Masuk Pelatih
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
          {authError && (
            <div className="p-3.5 rounded-xl bg-rose-950/50 border border-rose-800 text-xs text-rose-200">
              {authError}
            </div>
          )}

          {quotaExceeded && (
            <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-700/60 text-xs text-amber-100 space-y-1.5">
              <p className="font-semibold text-amber-300">
                Batas kuota tulis harian gratis Firestore telah tercapai — hasil analisis tetap aman tersimpan di perangkat ini.
              </p>
              <p className="text-amber-200/90 leading-relaxed">
                Kuota gratis direset setiap hari pada tengah malam waktu Pasifik (Midnight PT). Anda dapat melihat detail kuota Spark/Enterprise di{' '}
                <a
                  href="https://firebase.google.com/pricing#cloud-firestore"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold text-amber-200 hover:text-white"
                >
                  Firebase Pricing
                </a>{' '}
                atau membuka{' '}
                <a
                  href="https://console.firebase.google.com/project/gen-lang-client-0505309016/firestore/databases/ai-studio-eb8af594-ff95-4dad-a0b1-50f1e1006c3d/data?openUpgradeDialog=true"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold text-amber-200 hover:text-white"
                >
                  Konsol Firestore Database
                </a>
                .
              </p>
            </div>
          )}

          {/* Persistent Background Analysis Progress Bar */}
          <ActiveAnalysisStatusBar
            currentPage={page}
            onNavigate={navigateTo}
            onOpenReport={(match) => {
              setSelectedMatch(match);
              setIsSharedView(false);
              setPage('report');
            }}
          />

          {/* HOME / OVERVIEW */}
          {page === 'home' && (
            <div className="space-y-8">
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                <div className="lg:col-span-6 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
                  <div className="space-y-4">
                    <p className="text-xs font-semibold text-emerald-400">
                      {appSettings.appTagline}
                    </p>
                    <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white text-balance leading-[1.12]">
                      Pengamatan Real-Time, Statistik Pemain & Rekomendasi Taktik Otomatis
                    </h1>
                    <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
                      Rekam pertandingan secara live dalam mode landscape layar penuh atau unggah video HD berkapasitas besar. Dapatkan analisis detail kekuatan, kelemahan kedua tim, pergerakan setiap pemain, serta program latihan terpersonalisasi.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => navigateTo('live')}
                      className="min-h-[48px] px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Video className="w-4 h-4" />
                      Buka Kamera Live
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('upload')}
                      className="min-h-[48px] px-5 py-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-100 text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <UploadCloud className="w-4 h-4 text-emerald-400" />
                      Unggah Video HD
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-slate-800 bg-slate-900 min-h-[260px]">
                  <img
                    src="/src/assets/images/hero_futsal_arena_1796869532074.jpg"
                    alt="Pertandingan futsal profesional di lapangan indoor"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-transparent flex flex-col justify-end p-6">
                    <p className="text-xs font-medium text-emerald-400">
                      Web & Mobile Sideline Studio
                    </p>
                    <p className="text-base sm:text-lg font-bold text-white mt-0.5">
                      Overlay taktis langsung di atas kamera live dengan penyimpanan video otomatis.
                    </p>
                  </div>
                </div>
              </section>

              <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-1">
                  <p className="text-xs text-slate-400">Kapasitas Video HD</p>
                  <p className="text-xl sm:text-2xl font-bold font-mono-tabular text-white">
                    {maxUploadLabel} / File
                  </p>
                  <p className="text-xs text-slate-500">Transfer chunk kecepatan tinggi</p>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-1">
                  <p className="text-xs text-slate-400">Update Taktik Live</p>
                  <p className="text-xl sm:text-2xl font-bold font-mono-tabular text-emerald-400">
                    {appSettings.liveAiIntervalSec} Detik
                  </p>
                  <p className="text-xs text-slate-500">Tampil langsung di kamera fullscreen</p>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-1">
                  <p className="text-xs text-slate-400">Rekaman Tersimpan</p>
                  <p className="text-xl sm:text-2xl font-bold font-mono-tabular text-white">{matches.length}</p>
                  <p className="text-xs text-slate-500">Siap diunduh & dibagikan pelatih</p>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-1">
                  <p className="text-xs text-slate-400 flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-slate-500" /> Penyimpanan Video
                  </p>
                  <p className="text-xl sm:text-2xl font-bold font-mono-tabular text-white">
                    {formatBytes(storageUsedBytes)}
                  </p>
                  <p className="text-xs text-slate-500">Streaming HD adaptif siap putar</p>
                </div>
              </section>

              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-slate-100">Analisis Pertandingan Terbaru</h2>
                    <p className="text-xs text-slate-400">
                      Hasil rekaman live maupun unggahan tersimpan otomatis untuk tinjauan tim.
                    </p>
                  </div>
                  {matches.length > 0 && (
                    <button
                      type="button"
                      onClick={() => navigateTo('archive')}
                      className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      Lihat Semua <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {matches.length === 0 ? (
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-3">
                    <p className="text-sm font-semibold text-slate-200">
                      Belum ada pertandingan yang dianalisis
                    </p>
                    <p className="text-xs text-slate-400 max-w-md mx-auto">
                      Buka Kamera Live di pinggir lapangan atau unggah rekaman video pertandingan Anda untuk memulai analisis otomatis.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {matches.slice(0, 3).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSelectedMatch(m);
                          setIsSharedView(false);
                          setPage('report');
                        }}
                        className="text-left bg-slate-900 hover:bg-slate-800/70 border border-slate-800 rounded-2xl p-5 space-y-3 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span className="font-semibold text-emerald-400">
                            {m.sport === 'futsal' ? 'Futsal' : 'Sepak Bola'}
                          </span>
                          <span className="font-mono-tabular">{formatDuration(m.durationSeconds)}</span>
                        </div>
                        <div>
                          <h3 className="text-base font-bold text-slate-100 truncate">{m.title}</h3>
                          <p className="text-xs text-slate-400 mt-0.5">
                            {m.homeTeam}{' '}
                            <strong className="text-white font-mono-tabular">
                              {m.homeScore}-{m.awayScore}
                            </strong>{' '}
                            {m.awayTeam}
                          </p>
                        </div>
                        <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">{m.summary}</p>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* LIVE CAMERA PAGE */}
          {page === 'live' && <LiveCameraStudio brandName={appSettings.appName} />}

          {/* VIDEO UPLOAD ANALYZER PAGE */}
          {page === 'upload' && <VideoUploadAnalyzer />}

          {/* ARCHIVE & TRAINING LIBRARY PAGE */}
          {page === 'archive' && (
            <MatchArchiveView
              matches={matches}
              sharedMatches={sharedMatches}
              loading={loadingMatches}
              onSelectMatch={(m, fromShared) => {
                setSelectedMatch(m);
                setIsSharedView(Boolean(fromShared));
                setPage('report');
              }}
              onDeleteMatch={handleDeleteMatch}
              onGoLive={() => navigateTo('live')}
              onGoUpload={() => navigateTo('upload')}
            />
          )}

          {/* DETAILED MATCH REPORT PAGE */}
          {page === 'report' && selectedMatch && (
            <MatchAnalysisReport
              match={selectedMatch}
              onBack={() => navigateTo('archive')}
              onUpdateMatch={handleUpdateMatch}
              isSharedView={isSharedView}
            />
          )}

          {/* ADMIN SETTINGS PANEL */}
          {page === 'admin' && (
            <AdminPanelView
              currentSettings={appSettings}
              onSettingsUpdated={(next) => setAppSettings(next)}
              onBack={() => navigateTo('home')}
            />
          )}
        </main>

        {/* Quiet Footer with Admin Panel Trigger */}
        <footer className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-10 pb-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 border-t border-slate-900 mt-10">
          <span>{appSettings.appName} · Platform Analisis Sepak Bola & Futsal</span>
          <button
            type="button"
            onClick={() => navigateTo('admin')}
            className="inline-flex items-center gap-1.5 text-slate-400 hover:text-emerald-400 transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Panel Admin</span>
          </button>
        </footer>

        {/* Mobile Bottom Tab Bar */}
        <nav
          aria-label="Navigasi Mobile"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-slate-950/95 backdrop-blur-md border-t border-slate-800 grid grid-cols-4 items-center"
        >
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 ${
              page === 'home' ? 'text-emerald-400' : 'text-slate-400'
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-[10px] font-medium">Ringkasan</span>
          </button>
          <button
            type="button"
            onClick={() => navigateTo('live')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 ${
              page === 'live' ? 'text-emerald-400' : 'text-slate-400'
            }`}
          >
            <Video className="w-5 h-5" />
            <span className="text-[10px] font-medium">Live</span>
          </button>
          <button
            type="button"
            onClick={() => navigateTo('upload')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 ${
              page === 'upload' ? 'text-emerald-400' : 'text-slate-400'
            }`}
          >
            <UploadCloud className="w-5 h-5" />
            <span className="text-[10px] font-medium">Unggah</span>
          </button>
          <button
            type="button"
            onClick={() => navigateTo('archive')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 ${
              page === 'archive' || page === 'report' ? 'text-emerald-400' : 'text-slate-400'
            }`}
          >
            <FolderOpen className="w-5 h-5" />
            <span className="text-[10px] font-medium">Arsip</span>
          </button>
        </nav>
      </div>
    </AnalysisSessionProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TaktikPitchShell />
    </ErrorBoundary>
  );
}
