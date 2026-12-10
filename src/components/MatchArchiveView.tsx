import React, { useMemo, useState } from 'react';
import {
  Search,
  Trash2,
  Download,
  ChevronRight,
  Video,
  UploadCloud,
  Globe,
  Lock,
  FileText,
  Users,
} from 'lucide-react';
import type { MatchAnalysisRecord } from '../types/tactics';
import { formatBytes, formatDuration } from '../lib/videoUtils';
import { generateMatchPdfReport } from '../lib/pdfReportGenerator';
import { auth } from '../lib/firebase';

interface MatchArchiveViewProps {
  matches: MatchAnalysisRecord[];
  sharedMatches: MatchAnalysisRecord[];
  loading: boolean;
  onSelectMatch: (match: MatchAnalysisRecord, fromShared?: boolean) => void;
  onDeleteMatch: (matchId: string) => void;
  onGoLive: () => void;
  onGoUpload: () => void;
}

export const MatchArchiveView: React.FC<MatchArchiveViewProps> = ({
  matches,
  sharedMatches,
  loading,
  onSelectMatch,
  onDeleteMatch,
  onGoLive,
  onGoUpload,
}) => {
  const [ownershipTab, setOwnershipTab] = useState<'mine' | 'shared'>('mine');
  const [sportFilter, setSportFilter] = useState<'all' | 'futsal' | 'football'>('all');
  const [queryText, setQueryText] = useState('');

  const activeList = ownershipTab === 'mine' ? matches : sharedMatches;

  const filtered = useMemo(() => {
    return activeList.filter((m) => {
      if (sportFilter !== 'all' && m.sport !== sportFilter) return false;
      if (queryText.trim()) {
        const q = queryText.toLowerCase();
        return (
          m.title.toLowerCase().includes(q) ||
          m.homeTeam.toLowerCase().includes(q) ||
          m.awayTeam.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [activeList, queryText, sportFilter]);

  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-24 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          {/* Ownership Toggle: Milik Saya | Dibagikan ke Saya */}
          <div className="flex items-center gap-1 p-1 bg-slate-950 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => setOwnershipTab('mine')}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                ownershipTab === 'mine'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Milik Saya ({matches.length})
            </button>
            <button
              type="button"
              onClick={() => setOwnershipTab('shared')}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                ownershipTab === 'shared'
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Dibagikan ke Saya ({sharedMatches.length})
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-950 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => setSportFilter('all')}
              className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                sportFilter === 'all' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Semua
            </button>
            <button
              type="button"
              onClick={() => setSportFilter('futsal')}
              className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                sportFilter === 'futsal'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Futsal
            </button>
            <button
              type="button"
              onClick={() => setSportFilter('football')}
              className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                sportFilter === 'football'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Sepak Bola
            </button>
          </div>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Cari tim atau judul pertandingan..."
            className="w-full h-11 pl-10 pr-4 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center space-y-4">
          <h3 className="text-lg font-bold text-slate-100">
            {ownershipTab === 'shared'
              ? 'Belum Ada Laporan yang Dibagikan ke Akun Anda'
              : matches.length === 0
                ? 'Belum Ada Rekaman Analisis Tersimpan'
                : 'Tidak Ada Hasil yang Cocok'}
          </h3>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            {ownershipTab === 'shared'
              ? 'Laporan yang dibagikan oleh pelatih atau analis lain ke akun Google Anda akan muncul otomatis di sini.'
              : 'Mulai sesi kamera live atau unggah video pertandingan HD untuk menghasilkan laporan taktik otomatis, statistik pemain, dan program latihan.'}
          </p>
          {ownershipTab === 'mine' && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={onGoLive}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Video className="w-4 h-4" /> Mulai Kamera Live
              </button>
              <button
                type="button"
                onClick={onGoUpload}
                className="min-h-[44px] px-5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <UploadCloud className="w-4 h-4" /> Unggah Video HD
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-800 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          {filtered.map((m) => (
            <div
              key={m.id}
              className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-800/30 transition-colors"
            >
              <div
                onClick={() => onSelectMatch(m, ownershipTab === 'shared')}
                className="min-w-0 flex-1 cursor-pointer space-y-1.5"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="font-semibold text-emerald-400">
                    {m.sport === 'futsal' ? 'Futsal' : 'Sepak Bola'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {m.sourceType === 'live'
                      ? 'Live Kamera'
                      : m.sourceType === 'drive'
                        ? 'Google Drive'
                        : 'Video Unggahan'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{formatDuration(m.durationSeconds)}</span>
                  {m.videoSizeBytes > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{formatBytes(m.videoSizeBytes)}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    {ownershipTab === 'shared' ? (
                      <>
                        <Users className="w-3.5 h-3.5 text-sky-400" /> Dibagikan ke Anda
                      </>
                    ) : m.isPublic ? (
                      <>
                        <Globe className="w-3.5 h-3.5 text-emerald-400" /> Publik
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5 text-slate-500" /> Privat
                      </>
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <h4 className="text-base font-bold text-slate-100 truncate">{m.title}</h4>
                  <span className="font-mono-tabular text-sm font-bold text-white bg-slate-950 border border-slate-800 px-2.5 py-0.5 rounded-lg shrink-0">
                    {m.homeScore} : {m.awayScore}
                  </span>
                </div>

                <p className="text-xs text-slate-400 line-clamp-1">
                  {m.homeTeam} vs {m.awayTeam} · {m.playerStats.length} pemain · {m.trainingProgram.length} sesi latihan
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => generateMatchPdfReport(m, auth.currentUser?.displayName)}
                  title="Unduh Laporan PDF (A4)"
                  className="min-h-[42px] min-w-[42px] px-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-sky-400 inline-flex items-center justify-center cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                </button>
                {m.videoId && (
                  <a
                    href={`/api/videos/${encodeURIComponent(m.videoId)}/download`}
                    title="Unduh Video HD"
                    className="min-h-[42px] min-w-[42px] px-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 inline-flex items-center justify-center"
                  >
                    <Download className="w-4 h-4" />
                  </a>
                )}
                {ownershipTab === 'mine' && (
                  <button
                    type="button"
                    onClick={() => onDeleteMatch(m.id)}
                    title="Hapus Arsip"
                    className="min-h-[42px] min-w-[42px] px-3 rounded-xl bg-slate-950 hover:bg-rose-950/60 border border-slate-800 hover:border-rose-800 text-slate-400 hover:text-rose-300 inline-flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSelectMatch(m, ownershipTab === 'shared')}
                  className="min-h-[42px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  Buka Laporan <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
