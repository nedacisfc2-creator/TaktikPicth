import React, { useEffect, useRef, useState } from 'react';
import {
  Video,
  VideoOff,
  Maximize2,
  Minimize2,
  RotateCw,
  Square,
  Circle,
  Zap,
  SwitchCamera,
  AlertTriangle,
  Loader2,
  Plus,
  Minus,
} from 'lucide-react';
import { TacticalPitchSvg } from './TacticalPitchSvg';
import { formatBytes, formatDuration } from '../lib/videoUtils';
import { useAnalysisSession } from '../context/AnalysisSessionContext';

export const LiveCameraStudio: React.FC = () => {
  const {
    live,
    setLiveSport,
    setLiveHomeTeam,
    setLiveAwayTeam,
    setLiveHomeScore,
    setLiveAwayScore,
    setLiveQuality,
    setLiveAutoAiEnabled,
    startLiveSession,
    toggleLiveFacing,
    captureLiveFrameNow,
    finishAndSaveLiveMatch,
    stopLiveAnalysis,
  } = useAnalysisSession();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [forceLandscape, setForceLandscape] = useState(false);

  // Re-attach persistent MediaStream whenever returning to the Live Camera screen
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    if (live.liveStream) {
      if (videoEl.srcObject !== live.liveStream) {
        videoEl.srcObject = live.liveStream;
      }
      videoEl.play().catch(() => {});
    } else {
      videoEl.srcObject = null;
    }
  }, [live.liveStream]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreenLandscape = async () => {
    const target = containerRef.current;
    if (!target) return;

    try {
      if (!document.fullscreenElement) {
        await target.requestFullscreen();
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (orientation: string) => Promise<void>;
        };
        if (orientation?.lock) {
          await orientation.lock('landscape').catch(() => {
            setForceLandscape(true);
          });
        }
      } else {
        setForceLandscape(false);
        await document.exitFullscreen();
      }
    } catch {
      setForceLandscape((prev) => !prev);
    }
  };

  const handleStopAll = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    setForceLandscape(false);
    stopLiveAnalysis();
  };

  return (
    <div className="space-y-6">
      {/* Match & Camera Configuration Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5">
        <div className="lg:col-span-3 flex flex-col gap-1.5">
          <label className="text-xs font-medium text-slate-400">Cabang Olahraga</label>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-950 rounded-xl border border-slate-800">
            <button
              type="button"
              disabled={live.isStreaming}
              onClick={() => setLiveSport('futsal')}
              className={`min-h-[40px] px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                live.sport === 'futsal'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Futsal 5v5
            </button>
            <button
              type="button"
              disabled={live.isStreaming}
              onClick={() => setLiveSport('football')}
              className={`min-h-[40px] px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                live.sport === 'football'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Sepak Bola
            </button>
          </div>
        </div>

        <div className="lg:col-span-3 flex flex-col gap-1.5">
          <label htmlFor="live-home-team" className="text-xs font-medium text-slate-400">
            Tim Tuan Rumah (Home)
          </label>
          <input
            id="live-home-team"
            type="text"
            value={live.homeTeam}
            onChange={(e) => setLiveHomeTeam(e.target.value)}
            maxLength={60}
            className="h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <div className="lg:col-span-3 flex flex-col gap-1.5">
          <label htmlFor="live-away-team" className="text-xs font-medium text-slate-400">
            Tim Lawan (Away)
          </label>
          <input
            id="live-away-team"
            type="text"
            value={live.awayTeam}
            onChange={(e) => setLiveAwayTeam(e.target.value)}
            maxLength={60}
            className="h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <div className="lg:col-span-3 flex flex-col gap-1.5">
          <label className="text-xs font-medium text-slate-400">Kualitas Streaming & Rekam</label>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-950 rounded-xl border border-slate-800">
            <button
              type="button"
              disabled={live.isStreaming}
              onClick={() => setLiveQuality('1080p')}
              className={`min-h-[40px] px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                live.quality === '1080p'
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              1080p HD
            </button>
            <button
              type="button"
              disabled={live.isStreaming}
              onClick={() => setLiveQuality('720p')}
              className={`min-h-[40px] px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                live.quality === '720p'
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              720p Cepat
            </button>
          </div>
        </div>
      </div>

      {live.cameraError && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-rose-950/50 border border-rose-800/70 text-rose-200 text-sm">
          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <span>{live.cameraError}</span>
        </div>
      )}

      {/* Main Live Camera Viewport + Fullscreen Landscape HUD */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div
          ref={containerRef}
          className={`xl:col-span-8 relative bg-slate-950 rounded-2xl overflow-hidden border border-slate-800 ${
            isFullscreen ? 'w-screen h-screen rounded-none border-none' : 'aspect-video'
          } ${forceLandscape && !isFullscreen ? 'fixed inset-0 z-50 w-screen h-screen rounded-none' : ''}`}
        >
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            className="w-full h-full object-cover bg-slate-950"
          />

          {/* Idle State Overlay before starting camera */}
          {!live.isStreaming && !live.isFinalizing && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-slate-950/85">
              <div className="w-16 h-16 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center mb-4">
                <Video className="w-8 h-8 text-emerald-400" />
              </div>
              <h3 className="text-lg sm:text-xl font-bold text-slate-100 text-balance">
                Kamera Taktik Real-Time Siap Digunakan
              </h3>
              <p className="text-sm text-slate-400 max-w-md mt-2">
                Arahkan kamera secara landscape ke lapangan. Analisis tetap berjalan meski Anda berpindah menu sampai Anda menekan Berhenti atau Selesai.
              </p>
              <button
                type="button"
                onClick={() => startLiveSession(live.facingMode)}
                className="mt-6 min-h-[48px] px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Circle className="w-4 h-4 fill-current" />
                Mulai Kamera Live & Rekam HD
              </button>
            </div>
          )}

          {/* Finalizing Overlay with Stop option */}
          {live.isFinalizing && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/90 p-6 text-center">
              <Loader2 className="w-10 h-10 text-emerald-400 animate-spin mb-4" />
              <h3 className="text-lg font-bold text-slate-100">Memproses Laporan Pertandingan</h3>
              <p className="text-sm text-slate-300 mt-1">{live.finalizeStage}</p>
              <button
                type="button"
                onClick={handleStopAll}
                className="mt-5 min-h-[42px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Berhenti Analisis
              </button>
            </div>
          )}

          {/* LIVE OVERLAY HUD ON CAMERA FEED */}
          {live.isStreaming && (
            <>
              <div className="absolute top-0 left-0 right-0 p-3 sm:p-4 bg-gradient-to-b from-slate-950/90 via-slate-950/60 to-transparent flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 bg-slate-950/75 backdrop-blur-md border border-slate-800/80 rounded-xl px-3 py-1.5">
                  {live.isRecording && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-400 whitespace-nowrap">
                      <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                      REC
                    </span>
                  )}
                  <span className="font-mono-tabular text-sm font-semibold text-slate-100">
                    {formatDuration(live.elapsedSec)}
                  </span>
                  <span className="text-slate-600">·</span>
                  <span className="font-mono-tabular text-xs text-slate-300 hidden sm:inline">
                    {formatBytes(live.recordedBytes)}
                  </span>
                </div>

                {/* Live Interactive Scoreboard */}
                <div className="flex items-center gap-2 bg-slate-950/80 backdrop-blur-md border border-slate-800/80 rounded-xl px-3 py-1">
                  <span className="text-xs font-semibold text-emerald-300 truncate max-w-[80px] sm:max-w-[120px]">
                    {live.homeTeam}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setLiveHomeScore((s) => Math.max(0, s - 1))}
                      aria-label="Kurangi skor tuan rumah"
                      className="w-7 h-7 rounded-lg bg-slate-900 hover:bg-slate-800 flex items-center justify-center text-slate-300"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="font-mono-tabular text-base font-bold text-white px-1.5">
                      {live.homeScore}
                    </span>
                    <button
                      type="button"
                      onClick={() => setLiveHomeScore((s) => s + 1)}
                      aria-label="Tambah skor tuan rumah"
                      className="w-7 h-7 rounded-lg bg-slate-900 hover:bg-slate-800 flex items-center justify-center text-slate-300"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <span className="text-slate-500 text-xs font-bold">:</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setLiveAwayScore((s) => Math.max(0, s - 1))}
                      aria-label="Kurangi skor lawan"
                      className="w-7 h-7 rounded-lg bg-slate-900 hover:bg-slate-800 flex items-center justify-center text-slate-300"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="font-mono-tabular text-base font-bold text-white px-1.5">
                      {live.awayScore}
                    </span>
                    <button
                      type="button"
                      onClick={() => setLiveAwayScore((s) => s + 1)}
                      aria-label="Tambah skor lawan"
                      className="w-7 h-7 rounded-lg bg-slate-900 hover:bg-slate-800 flex items-center justify-center text-slate-300"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <span className="text-xs font-semibold text-sky-300 truncate max-w-[80px] sm:max-w-[120px]">
                    {live.awayTeam}
                  </span>
                </div>

                {/* Camera Action Buttons */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => toggleLiveFacing()}
                    title="Ganti Kamera"
                    className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-slate-950/80 hover:bg-slate-900 border border-slate-800 text-slate-200 flex items-center justify-center"
                  >
                    <SwitchCamera className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleFullscreenLandscape}
                    title="Mode Layar Penuh & Landscape"
                    className="min-h-[40px] px-3 rounded-xl bg-slate-950/80 hover:bg-slate-900 border border-slate-800 text-slate-200 flex items-center gap-1.5 text-xs font-medium whitespace-nowrap"
                  >
                    {isFullscreen || forceLandscape ? (
                      <>
                        <Minimize2 className="w-4 h-4" />
                        <span className="hidden sm:inline">Keluar Layar Penuh</span>
                      </>
                    ) : (
                      <>
                        <Maximize2 className="w-4 h-4" />
                        <span className="hidden sm:inline">Layar Penuh</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Bottom Scrim Bar: Live AI Tactical Alert Overlay directly on Camera */}
              <div className="absolute bottom-0 left-0 right-0 p-3 sm:p-4 bg-gradient-to-t from-slate-950/95 via-slate-950/80 to-transparent">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div className="flex-1 min-w-0 bg-slate-950/80 backdrop-blur-md border border-slate-800/90 rounded-xl p-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs mb-1">
                      <span
                        className={`font-semibold ${
                          live.latestUpdate?.urgency === 'critical'
                            ? 'text-rose-400'
                            : live.latestUpdate?.urgency === 'warning'
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                        }`}
                      >
                        {live.latestUpdate?.urgency === 'critical'
                          ? 'Peringatan Kritis'
                          : live.latestUpdate?.urgency === 'warning'
                            ? 'Penyesuaian Taktik'
                            : 'Analisis Real-Time AI'}
                      </span>
                      <span className="text-slate-600">·</span>
                      <span className="text-slate-300 font-mono-tabular">
                        Formasi {live.latestUpdate?.formationHome || '1-2-1'} vs{' '}
                        {live.latestUpdate?.formationAway || '1-2-1'}
                      </span>
                      <span className="text-slate-600">·</span>
                      <span className="text-slate-300 font-mono-tabular">
                        Penguasaan {live.latestUpdate?.possessionEstimateHome ?? 50}%
                      </span>
                      {live.isAnalyzingFrame && (
                        <>
                          <span className="text-slate-600">·</span>
                          <span className="text-emerald-300 inline-flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin" /> Memindai frame
                          </span>
                        </>
                      )}
                    </div>

                    <p className="text-sm sm:text-base font-semibold text-white leading-snug">
                      {live.latestUpdate?.tacticalAlert ||
                        'Mengamati pergerakan pemain dan struktur formasi di lapangan...'}
                    </p>
                    {live.latestUpdate?.recommendedAction && (
                      <p className="text-xs text-slate-300 mt-1">
                        Aksi Pelatih: {live.latestUpdate.recommendedAction}
                      </p>
                    )}
                  </div>

                  {/* Live Control Cluster */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => captureLiveFrameNow()}
                      disabled={live.isAnalyzingFrame}
                      className="min-h-[44px] px-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Zap className="w-4 h-4 text-amber-400" />
                      Pindai Sekarang
                    </button>
                    <button
                      type="button"
                      onClick={handleStopAll}
                      className="min-h-[44px] px-3.5 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      Berhenti
                    </button>
                    <button
                      type="button"
                      onClick={() => finishAndSaveLiveMatch()}
                      className="min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      Selesai & Simpan
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Side Live Tactical Radar & Timeline */}
        <div className="xl:col-span-4 space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-100">Radar Pergerakan Pemain Live</h3>
              <button
                type="button"
                onClick={() => setLiveAutoAiEnabled((v) => !v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  live.autoAiEnabled
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {live.autoAiEnabled ? 'Auto AI: Aktif (7d)' : 'Auto AI: Jeda'}
              </button>
            </div>

            <TacticalPitchSvg
              sport={live.sport}
              homeTeam={live.homeTeam}
              awayTeam={live.awayTeam}
              liveMovements={live.latestUpdate?.playerMovements || []}
              compact
            />

            {live.latestUpdate?.keyObservation && (
              <div className="pt-2 border-t border-slate-800">
                <p className="text-xs font-medium text-slate-400 mb-1">Detail Pergerakan Terlihat</p>
                <p className="text-sm text-slate-200 leading-relaxed">{live.latestUpdate.keyObservation}</p>
              </div>
            )}

            {live.latestUpdate && live.latestUpdate.playerMovements.length > 0 && (
              <div className="pt-2 border-t border-slate-800 space-y-1.5 max-h-40 overflow-y-auto">
                <p className="text-xs font-medium text-slate-400">Vektor Pemain Terdeteksi</p>
                {live.latestUpdate.playerMovements.slice(0, 6).map((pm) => (
                  <div
                    key={pm.id}
                    className="flex items-center justify-between text-xs py-1 border-b border-slate-800/60 last:border-0"
                  >
                    <span className="font-medium text-slate-200">
                      <span className={pm.team === 'home' ? 'text-emerald-400' : 'text-sky-400'}>
                        {pm.label}
                      </span>{' '}
                      · {pm.role}
                    </span>
                    <span className="text-slate-400 truncate max-w-[140px]">{pm.action}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-100">Log Instruksi Taktik Live</h3>
              <span className="font-mono-tabular text-xs text-slate-400">{live.liveUpdates.length} update</span>
            </div>
            {live.liveUpdates.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Update taktis real-time akan muncul di sini setiap 7 detik saat kamera live aktif.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {[...live.liveUpdates].reverse().map((u, idx) => (
                  <div key={idx} className="pb-2.5 border-b border-slate-800/70 last:border-0 last:pb-0">
                    <div className="flex items-center gap-2 text-xs text-slate-400 mb-0.5">
                      <span className="font-mono-tabular text-emerald-400">{formatDuration(u.timestampSec)}</span>
                      <span>·</span>
                      <span>
                        {u.momentum === 'home'
                          ? live.homeTeam
                          : u.momentum === 'away'
                            ? live.awayTeam
                            : 'Berimbang'}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-slate-200">{u.tacticalAlert}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Landscape Tip */}
      <div className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-slate-900/70 border border-slate-800 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <RotateCw className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            Tips Mobile: Tekan tombol <strong className="text-slate-200">Layar Penuh</strong> untuk mode landscape. Analisis tetap aktif jika Anda berpindah menu hingga tombol <strong className="text-slate-200">Berhenti</strong> atau <strong className="text-slate-200">Selesai</strong> ditekan.
          </span>
        </div>
        {live.isStreaming && (
          <button
            type="button"
            onClick={handleStopAll}
            className="text-rose-400 hover:text-rose-300 font-medium whitespace-nowrap inline-flex items-center gap-1 cursor-pointer"
          >
            <VideoOff className="w-3.5 h-3.5" /> Berhenti
          </button>
        )}
      </div>
    </div>
  );
};
