import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Share2,
  Copy,
  Check,
  FileText,
  Globe,
  Lock,
  Search,
  Clock,
  Activity,
  Target,
  Dumbbell,
  ShieldAlert,
  TrendingUp,
  CloudUpload,
  Loader2,
} from 'lucide-react';
import type { MatchAnalysisRecord, PlayerMatchStat } from '../types/tactics';
import { TacticalPitchSvg } from './TacticalPitchSvg';
import { formatBytes, formatDuration } from '../lib/videoUtils';
import { saveMatchRecord, toggleMatchPublicShare } from '../lib/matchRepository';
import { generateMatchPdfReport } from '../lib/pdfReportGenerator';
import { auth } from '../lib/firebase';

interface MatchAnalysisReportProps {
  match: MatchAnalysisRecord;
  onBack: () => void;
  onUpdateMatch: (updated: MatchAnalysisRecord) => void;
  isSharedView?: boolean;
}

type ReportTab = 'tactics' | 'players' | 'training' | 'timeline';

export const MatchAnalysisReport: React.FC<MatchAnalysisReportProps> = ({
  match,
  onBack,
  onUpdateMatch,
  isSharedView = false,
}) => {
  const [activeTab, setActiveTab] = useState<ReportTab>('tactics');
  const [teamFilter, setTeamFilter] = useState<'all' | 'home' | 'away'>('all');
  const [playerQuery, setPlayerQuery] = useState('');
  const [selectedPlayer, setSelectedPlayer] = useState<PlayerMatchStat | null>(
    match.playerStats[0] || null
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [togglingShare, setTogglingShare] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [savingCloud, setSavingCloud] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const shareUrl = useMemo(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('match', match.id);
    return url.toString();
  }, [match.id]);

  const filteredPlayers = useMemo(() => {
    return match.playerStats.filter((p) => {
      if (teamFilter !== 'all' && p.team !== teamFilter) return false;
      if (playerQuery.trim()) {
        const q = playerQuery.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.position.toLowerCase().includes(q) ||
          String(p.playerNumber).includes(q)
        );
      }
      return true;
    });
  }, [match.playerStats, playerQuery, teamFilter]);

  const handleTogglePublic = async () => {
    if (togglingShare) return;
    setTogglingShare(true);
    try {
      const next = !match.isPublic;
      await toggleMatchPublicShare(match.id, next);
      onUpdateMatch({ ...match, isPublic: next });
    } finally {
      setTogglingShare(false);
    }
  };

  const handleShareNative = async () => {
    if (!match.isPublic) {
      await toggleMatchPublicShare(match.id, true).catch(() => {});
      onUpdateMatch({ ...match, isPublic: true });
    }
    const text = `Analisis Taktik ${match.homeTeam} ${match.homeScore}-${match.awayScore} ${match.awayTeam} (${match.sport === 'futsal' ? 'Futsal' : 'Sepak Bola'}): ${match.summary.slice(0, 140)}...`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: match.title,
          text,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to share sheet
      }
    }
    setShareOpen((o) => !o);
  };

  const handleCopyShareLink = async () => {
    if (!match.isPublic) {
      await toggleMatchPublicShare(match.id, true).catch(() => {});
      onUpdateMatch({ ...match, isPublic: true });
    }
    await navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2200);
  };

  const handleDownloadPdfA4 = () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      generateMatchPdfReport(match, auth.currentUser?.displayName);
    } finally {
      window.setTimeout(() => setExportingPdf(false), 400);
    }
  };

  const handleSaveToCloud = async () => {
    if (savingCloud) return;
    setSavingCloud(true);
    setSaveNotice(null);
    try {
      const saved = await saveMatchRecord(match);
      onUpdateMatch(saved);
      setSaveNotice(
        auth.currentUser
          ? 'Hasil analisis tersimpan permanen di Cloud Firebase.'
          : 'Tersimpan di perangkat. Masuk dengan Google untuk menyimpan ke Cloud.'
      );
      window.setTimeout(() => setSaveNotice(null), 3500);
    } finally {
      setSavingCloud(false);
    }
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(
    `Laporan Analisis TaktikPitch: ${match.homeTeam} ${match.homeScore}-${match.awayScore} ${match.awayTeam}\n${shareUrl}`
  )}`;
  const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
    `Analisis Pertandingan ${match.homeTeam} vs ${match.awayTeam} (${match.homeScore}-${match.awayScore})`
  )}&url=${encodeURIComponent(shareUrl)}`;

  return (
    <div className="space-y-6">
      {/* Top Action & Score Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {!isSharedView && (
              <button
                type="button"
                onClick={onBack}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 flex items-center justify-center text-slate-300 cursor-pointer"
                aria-label="Kembali ke arsip"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span className="text-emerald-400 font-semibold">
                  {match.sport === 'futsal' ? 'Futsal 5v5' : 'Sepak Bola 11v11'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{match.sourceType === 'live' ? 'Rekaman Live Kamera' : 'Video Unggahan'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{match.resolutionLabel || 'HD'}</span>
                {match.videoSizeBytes > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{formatBytes(match.videoSizeBytes)}</span>
                  </>
                )}
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-100 truncate mt-0.5">
                {match.title}
              </h2>
            </div>
          </div>

          {/* Coach Export & Share Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {!isSharedView && (
              <button
                type="button"
                onClick={handleSaveToCloud}
                disabled={savingCloud}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
              >
                {savingCloud ? (
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                ) : (
                  <CloudUpload className="w-4 h-4 text-emerald-400" />
                )}
                {match.ownerId && match.ownerId !== 'local' ? 'Tersimpan di Cloud' : 'Simpan Hasil'}
              </button>
            )}
            {match.videoId && (
              <a
                href={`/api/videos/${encodeURIComponent(match.videoId)}/download`}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors"
              >
                <Download className="w-4 h-4 text-emerald-400" />
                Unduh Video HD
              </a>
            )}
            <button
              type="button"
              onClick={handleDownloadPdfA4}
              disabled={exportingPdf}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
            >
              <FileText className="w-4 h-4 text-sky-400" />
              {exportingPdf ? 'Membuat PDF...' : 'Unduh PDF (A4)'}
            </button>
            <button
              type="button"
              onClick={handleShareNative}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              Bagikan Pelatih & Sosmed
            </button>
          </div>
        </div>

        {saveNotice && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-950/60 border border-emerald-700/60 text-xs text-emerald-200 flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{saveNotice}</span>
          </div>
        )}

        {/* Inline Share Panel */}
        {shareOpen && (
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                {match.isPublic ? (
                  <>
                    <Globe className="w-4 h-4 text-emerald-400" />
                    <span>Tautan Publik Aktif (Dapat dibuka pelatih & tim)</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4 text-amber-400" />
                    <span>Laporan Privat (Hanya Anda)</span>
                  </>
                )}
              </div>
              <p className="text-xs text-slate-400 font-mono-tabular break-all">{shareUrl}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!isSharedView && (
                <button
                  type="button"
                  onClick={handleTogglePublic}
                  disabled={togglingShare}
                  className="min-h-[40px] px-3 rounded-lg bg-slate-900 border border-slate-700 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  {match.isPublic ? 'Jadikan Privat' : 'Aktifkan Publik'}
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="min-h-[40px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLink ? 'Tersalin' : 'Salin Link'}
              </button>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center"
              >
                WhatsApp
              </a>
              <a
                href={twitterUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white inline-flex items-center"
              >
                X / Twitter
              </a>
            </div>
          </div>
        )}

        {/* Scoreboard & Possession Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-slate-800 items-center">
          <div className="flex items-center justify-between md:justify-start gap-4">
            <div>
              <p className="text-xs text-emerald-400 font-medium">Tim Tuan Rumah</p>
              <p className="text-lg font-bold text-slate-100">{match.homeTeam}</p>
            </div>
            <span className="font-mono-tabular text-3xl font-extrabold text-white">{match.homeScore}</span>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-mono-tabular">
              <span className="text-emerald-400 font-semibold">{match.possessionHome}%</span>
              <span className="text-slate-400">Penguasaan Bola</span>
              <span className="text-sky-400 font-semibold">{match.possessionAway}%</span>
            </div>
            <div className="h-2.5 rounded-full bg-slate-950 overflow-hidden flex">
              <div className="bg-emerald-500 h-full" style={{ width: `${match.possessionHome}%` }} />
              <div className="bg-sky-500 h-full" style={{ width: `${match.possessionAway}%` }} />
            </div>
            <div className="text-center text-xs text-slate-500 font-mono-tabular">
              Durasi {formatDuration(match.durationSeconds)} · {match.playerStats.length} Pemain Dianalisis
            </div>
          </div>

          <div className="flex items-center justify-between md:justify-end gap-4">
            <span className="font-mono-tabular text-3xl font-extrabold text-white">{match.awayScore}</span>
            <div className="text-right">
              <p className="text-xs text-sky-400 font-medium">Tim Lawan</p>
              <p className="text-lg font-bold text-slate-100">{match.awayTeam}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Video Player + Interactive Pitch Map Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col">
          {match.videoId ? (
            <video
              src={`/api/videos/${encodeURIComponent(match.videoId)}/stream`}
              controls
              playsInline
              className="w-full aspect-video bg-slate-950 object-contain"
            />
          ) : (
            <div className="w-full aspect-video bg-slate-950 flex flex-col items-center justify-center p-6 text-center">
              <Activity className="w-8 h-8 text-slate-600 mb-2" />
              <p className="text-sm text-slate-400">
                Video tidak dilampirkan — menampilkan laporan taktis & statistik tersimpan.
              </p>
            </div>
          )}
          <div className="p-5 border-t border-slate-800 flex-1">
            <p className="text-xs font-medium text-slate-400 mb-1.5">Ringkasan Analisis Video AI</p>
            <p className="text-sm text-slate-200 leading-relaxed">{match.summary}</p>
          </div>
        </div>

        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-100 mb-1">
              Peta Posisi & Pergerakan Pemain
            </h3>
            <p className="text-xs text-slate-400 mb-3">
              Klik nomor pemain di lapangan untuk memeriksa detail statistik & pergerakannya.
            </p>
            <TacticalPitchSvg
              sport={match.sport}
              homeTeam={match.homeTeam}
              awayTeam={match.awayTeam}
              playerStats={match.playerStats}
              selectedPlayerNumber={selectedPlayer?.playerNumber ?? null}
              onSelectPlayer={(p) => {
                setSelectedPlayer(p);
                setActiveTab('players');
              }}
            />
          </div>

          {selectedPlayer && (
            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-mono-tabular text-emerald-400 font-bold mr-2">
                    #{selectedPlayer.playerNumber}
                  </span>
                  <span className="text-sm font-bold text-slate-100">{selectedPlayer.name}</span>
                  <span className="text-xs text-slate-400 ml-2">
                    {selectedPlayer.position} · {selectedPlayer.team === 'home' ? match.homeTeam : match.awayTeam}
                  </span>
                </div>
                <span className="font-mono-tabular text-sm font-bold text-amber-400">
                  {selectedPlayer.rating.toFixed(1)}
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{selectedPlayer.movementAnalysis}</p>
            </div>
          )}
        </div>
      </div>

      {/* Report Navigation Tabs */}
      <div className="flex overflow-x-auto gap-1.5 p-1.5 bg-slate-900 border border-slate-800 rounded-xl">
        <button
          type="button"
          onClick={() => setActiveTab('tactics')}
          className={`min-h-[42px] px-4 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors inline-flex items-center gap-2 cursor-pointer ${
            activeTab === 'tactics'
              ? 'bg-emerald-500 text-slate-950'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          <Target className="w-4 h-4" />
          Kekuatan, Kelemahan & Taktik
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('players')}
          className={`min-h-[42px] px-4 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors inline-flex items-center gap-2 cursor-pointer ${
            activeTab === 'players'
              ? 'bg-emerald-500 text-slate-950'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          <Activity className="w-4 h-4" />
          Statistik & Pergerakan Pemain ({match.playerStats.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('training')}
          className={`min-h-[42px] px-4 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors inline-flex items-center gap-2 cursor-pointer ${
            activeTab === 'training'
              ? 'bg-emerald-500 text-slate-950'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          <Dumbbell className="w-4 h-4" />
          Persiapan & Program Latihan
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('timeline')}
          className={`min-h-[42px] px-4 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors inline-flex items-center gap-2 cursor-pointer ${
            activeTab === 'timeline'
              ? 'bg-emerald-500 text-slate-950'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          <Clock className="w-4 h-4" />
          Log Momen Live ({match.liveEvents.length})
        </button>
      </div>

      {/* TAB 1: Strengths, Weaknesses & Automatic Tactical Recommendations */}
      {activeTab === 'tactics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Home Team SWOT */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <h3 className="text-base font-bold text-slate-100">{match.homeTeam}</h3>
                <span className="text-xs font-medium text-emerald-400">Tim Tuan Rumah</span>
              </div>
              <div>
                <p className="text-xs font-semibold text-emerald-400 mb-2 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" /> Kekuatan Utama
                </p>
                <ul className="space-y-2 text-sm text-slate-200">
                  {match.homeStrengths.map((item, idx) => (
                    <li key={idx} className="pb-2 border-b border-slate-800/60 last:border-0 last:pb-0">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="pt-2 border-t border-slate-800">
                <p className="text-xs font-semibold text-amber-400 mb-2 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" /> Kelemahan Terdeteksi
                </p>
                <ul className="space-y-2 text-sm text-slate-300">
                  {match.homeWeaknesses.map((item, idx) => (
                    <li key={idx} className="pb-2 border-b border-slate-800/60 last:border-0 last:pb-0">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Away Team SWOT */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <h3 className="text-base font-bold text-slate-100">{match.awayTeam}</h3>
                <span className="text-xs font-medium text-sky-400">Tim Lawan</span>
              </div>
              <div>
                <p className="text-xs font-semibold text-emerald-400 mb-2 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" /> Kekuatan Utama
                </p>
                <ul className="space-y-2 text-sm text-slate-200">
                  {match.awayStrengths.map((item, idx) => (
                    <li key={idx} className="pb-2 border-b border-slate-800/60 last:border-0 last:pb-0">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="pt-2 border-t border-slate-800">
                <p className="text-xs font-semibold text-amber-400 mb-2 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" /> Kelemahan Terdeteksi
                </p>
                <ul className="space-y-2 text-sm text-slate-300">
                  {match.awayWeaknesses.map((item, idx) => (
                    <li key={idx} className="pb-2 border-b border-slate-800/60 last:border-0 last:pb-0">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Automatic AI Tactical Adjustments */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6">
            <h3 className="text-base font-bold text-slate-100 mb-4">
              Rekomendasi Taktik Otomatis AI
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {match.tacticalRecommendations.map((rec, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="text-emerald-400 font-semibold">{rec.phase}</span>
                    <span>Zona: {rec.targetZone}</span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-100">{rec.title}</h4>
                  <p className="text-sm text-slate-300 leading-relaxed">{rec.instruction}</p>
                  <p className="text-xs text-slate-400 pt-2 border-t border-slate-800/80">
                    Dampak: {rec.expectedImpact}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Full Player Statistics & Per-Player Movement Analysis */}
      {activeTab === 'players' && (
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-950 rounded-xl border border-slate-800 w-fit">
                <button
                  type="button"
                  onClick={() => setTeamFilter('all')}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold ${
                    teamFilter === 'all' ? 'bg-slate-800 text-white' : 'text-slate-400'
                  }`}
                >
                  Semua Pemain
                </button>
                <button
                  type="button"
                  onClick={() => setTeamFilter('home')}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold ${
                    teamFilter === 'home' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400'
                  }`}
                >
                  {match.homeTeam}
                </button>
                <button
                  type="button"
                  onClick={() => setTeamFilter('away')}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold ${
                    teamFilter === 'away' ? 'bg-sky-500 text-slate-950' : 'text-slate-400'
                  }`}
                >
                  {match.awayTeam}
                </button>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={playerQuery}
                  onChange={(e) => setPlayerQuery(e.target.value)}
                  placeholder="Cari nama, nomor, atau posisi..."
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {/* High-density tabular stats grid */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400">
                    <th className="py-3 pr-3 font-medium">Pemain</th>
                    <th className="py-3 px-2 font-medium">Posisi</th>
                    <th className="py-3 px-2 font-medium text-right">Mnt</th>
                    <th className="py-3 px-2 font-medium text-right">G / A</th>
                    <th className="py-3 px-2 font-medium text-right">Tembakan</th>
                    <th className="py-3 px-2 font-medium text-right">Umpan %</th>
                    <th className="py-3 px-2 font-medium text-right">Int / Tkl</th>
                    <th className="py-3 px-2 font-medium text-right">Sprint</th>
                    <th className="py-3 px-2 font-medium text-right">Jarak</th>
                    <th className="py-3 pl-2 font-medium text-right">Rating</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-sm">
                  {filteredPlayers.map((p, i) => {
                    const isSelected =
                      selectedPlayer?.playerNumber === p.playerNumber && selectedPlayer?.team === p.team;
                    return (
                      <tr
                        key={`${p.team}-${p.playerNumber}-${i}`}
                        onClick={() => setSelectedPlayer(p)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-slate-800/60' : 'hover:bg-slate-800/30'
                        }`}
                      >
                        <td className="py-3 pr-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-mono-tabular text-xs font-bold ${
                                p.team === 'home' ? 'text-emerald-400' : 'text-sky-400'
                              }`}
                            >
                              #{p.playerNumber}
                            </span>
                            <span className="font-medium text-slate-100">{p.name}</span>
                          </div>
                        </td>
                        <td className="py-3 px-2 text-xs text-slate-400 whitespace-nowrap">{p.position}</td>
                        <td className="py-3 px-2 text-right font-mono-tabular text-slate-300">{p.minutesPlayed}'</td>
                        <td className="py-3 px-2 text-right font-mono-tabular text-slate-100">
                          {p.goals}/{p.assists}
                        </td>
                        <td className="py-3 px-2 text-right font-mono-tabular text-slate-300">
                          {p.shotsOnTarget}/{p.shots}
                        </td>
                        <td className="py-3 px-2 text-right font-mono-tabular text-slate-200">{p.passAccuracy}%</td>
                        <td className="py-3 px-2 text-right font-mono-tabular text-slate-300">
                          {p.interceptions}/{p.tackles}
                        </td>
                        <td className="py-3 px-2 text-right font-mono-tabular text-slate-200">{p.sprintCount}</td>
                        <td className="py-3 px-2 text-right font-mono-tabular text-slate-200">
                          {p.distanceKm.toFixed(1)} km
                        </td>
                        <td className="py-3 pl-2 text-right font-mono-tabular font-bold text-amber-400">
                          {p.rating.toFixed(1)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Detailed Individual Movement Breakdown Cards */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6">
            <h3 className="text-base font-bold text-slate-100 mb-4">
              Analisis Detail Pergerakan Setiap Pemain
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredPlayers.map((p, idx) => (
                <div
                  key={`${p.team}-${p.playerNumber}-mv-${idx}`}
                  className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`font-mono-tabular text-xs font-bold ${
                          p.team === 'home' ? 'text-emerald-400' : 'text-sky-400'
                        }`}
                      >
                        #{p.playerNumber}
                      </span>
                      <span className="text-sm font-bold text-slate-100 truncate">{p.name}</span>
                      <span className="text-xs text-slate-500">· {p.position}</span>
                    </div>
                    <span className="text-xs text-slate-400 font-mono-tabular shrink-0">
                      Zona: {p.primaryZone}
                    </span>
                  </div>
                  <p className="text-sm text-slate-300 leading-relaxed">{p.movementAnalysis}</p>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 font-mono-tabular pt-1">
                    <span>Umpan Sukses: {p.passesCompleted} ({p.passAccuracy}%)</span>
                    <span>·</span>
                    <span>Sprint: {p.sprintCount}x</span>
                    <span>·</span>
                    <span>Jarak: {p.distanceKm.toFixed(1)} km</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Next-Match Prep & Tailored Training Program */}
      {activeTab === 'training' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-100">
              Rekomendasi Persiapan Laga Berikutnya
            </h3>
            <div className="space-y-3">
              {match.nextMatchPrep.map((item, idx) => (
                <div key={idx} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-100">{item.area}</span>
                    <span
                      className={`font-semibold ${
                        item.priority === 'Utama' || item.priority === 'Tinggi'
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                      }`}
                    >
                      Prioritas {item.priority}
                    </span>
                  </div>
                  <p className="text-sm text-slate-300 leading-relaxed">{item.actionPlan}</p>
                  <p className="text-xs text-slate-400 pt-1.5 border-t border-slate-800/70">
                    Antisipasi Lawan: {item.opponentCounter}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-100">
              Program Latihan Disesuaikan Kebutuhan Tim
            </h3>
            <div className="space-y-3">
              {match.trainingProgram.map((drill, idx) => (
                <div key={idx} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-emerald-400">
                      {drill.day} · {drill.focusArea}
                    </span>
                    <span className="font-mono-tabular text-slate-400">
                      {drill.durationMinutes} menit · Intensitas {drill.intensity}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-100">{drill.sessionTitle}</h4>
                  <p className="text-sm text-slate-300 leading-relaxed">{drill.drillDescription}</p>
                  <p className="text-xs text-slate-400">Fokus Pemain: {drill.targetPlayers}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Live Timeline */}
      {activeTab === 'timeline' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6">
          <h3 className="text-base font-bold text-slate-100 mb-4">
            Catatan Taktik Real-Time Selama Pertandingan
          </h3>
          {match.liveEvents.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">
              Tidak ada log live streaming karena pertandingan ini dianalisis dari unggahan video penuh.
            </p>
          ) : (
            <div className="space-y-3">
              {match.liveEvents.map((ev, idx) => (
                <div key={idx} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className="font-mono-tabular font-bold text-emerald-400">
                      {formatDuration(ev.timestampSec)}
                    </span>
                    <span>·</span>
                    <span>
                      Formasi {ev.formationHome} vs {ev.formationAway}
                    </span>
                    <span>·</span>
                    <span>Penguasaan {ev.possessionEstimateHome}%</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-100">{ev.tacticalAlert}</p>
                  <p className="text-xs text-slate-300">{ev.keyObservation}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
