import React, { useRef, useState } from 'react';
import { UploadCloud, Film, Loader2, AlertTriangle, Play, Check, Square } from 'lucide-react';
import { formatBytes } from '../lib/videoUtils';
import { useAnalysisSession } from '../context/AnalysisSessionContext';

export const VideoUploadAnalyzer: React.FC = () => {
  const {
    upload,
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
  } = useAnalysisSession();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleAnalyzeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await startUploadAnalysis();
  };

  return (
    <form onSubmit={handleAnalyzeSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Video Dropzone & HD Preview */}
      <div className="lg:col-span-7 space-y-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            selectUploadFile(e.dataTransfer.files?.[0] || null);
          }}
          className={`relative rounded-2xl border-2 border-dashed transition-colors overflow-hidden ${
            isDragging
              ? 'border-emerald-400 bg-emerald-500/10'
              : 'border-slate-700 bg-slate-900 hover:border-slate-600'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*,.mp4,.mov,.webm,.mkv"
            onChange={(e) => selectUploadFile(e.target.files?.[0] || null)}
            className="hidden"
          />

          {upload.previewUrl && upload.selectedFile ? (
            <div className="space-y-0">
              <video
                src={upload.previewUrl}
                controls
                playsInline
                className="w-full aspect-video bg-slate-950 object-contain"
              />
              <div className="p-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-slate-900">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-100 truncate">{upload.selectedFile.name}</p>
                  <p className="text-xs text-slate-400 font-mono-tabular mt-0.5">
                    {formatBytes(upload.selectedFile.size)} · {upload.selectedFile.type || 'video/mp4'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={upload.isProcessing}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[40px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
                >
                  Ganti Video
                </button>
              </div>
            </div>
          ) : (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="p-10 sm:p-14 flex flex-col items-center justify-center text-center cursor-pointer"
            >
              <div className="w-16 h-16 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-center mb-4">
                <UploadCloud className="w-8 h-8 text-emerald-400" />
              </div>
              <h3 className="text-lg font-bold text-slate-100">
                Unggah Video Pertandingan Kualitas HD
              </h3>
              <p className="text-sm text-slate-400 max-w-md mt-2">
                Seret & lepas rekaman pertandingan Anda di sini, atau klik untuk memilih file dari komputer maupun HP.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-slate-500 mt-4">
                <span>
                  Kapasitas hingga{' '}
                  {upload.maxUploadSizeMb >= 1024
                    ? `${(upload.maxUploadSizeMb / 1024).toFixed(1).replace(/\.0$/, '')} GB`
                    : `${upload.maxUploadSizeMb} MB`}
                </span>
                <span aria-hidden="true">·</span>
                <span>MP4 / MOV / WebM / MKV</span>
                <span aria-hidden="true">·</span>
                <span>Tetap Berjalan di Latar Belakang</span>
              </div>
            </div>
          )}
        </div>

        {/* High-Speed Upload & Analysis Progress with Explicit Stop Button */}
        {upload.isProcessing && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Loader2 className="w-5 h-5 text-emerald-400 animate-spin shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-100">{upload.stageText}</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Anda bebas berpindah menu; analisis tetap berjalan sampai selesai atau dihentikan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={stopUploadAnalysis}
                className="min-h-[38px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Berhenti
              </button>
            </div>

            <div className="space-y-2.5">
              <div>
                <div className="flex justify-between text-xs text-slate-400 mb-1">
                  <span>Transfer Video HD ke Server</span>
                  <span className="font-mono-tabular text-slate-200">{upload.uploadProgress}%</span>
                </div>
                <div className="h-2 rounded-full bg-slate-950 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-200"
                    style={{ width: `${upload.uploadProgress}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-xs text-slate-400 mb-1">
                  <span>Ekstraksi Frame Pergerakan Pemain</span>
                  <span className="font-mono-tabular text-slate-200">{upload.frameProgress}%</span>
                </div>
                <div className="h-2 rounded-full bg-slate-950 overflow-hidden">
                  <div
                    className="h-full bg-sky-500 transition-all duration-200"
                    style={{ width: `${upload.frameProgress}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Right: Match Metadata Form */}
      <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-800">
          <Film className="w-5 h-5 text-emerald-400" />
          <h3 className="text-base font-bold text-slate-100">Detail Pertandingan</h3>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Jenis Olahraga</label>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-950 rounded-xl border border-slate-800">
            <button
              type="button"
              disabled={upload.isProcessing}
              onClick={() => setUploadSport('futsal')}
              className={`min-h-[42px] rounded-lg text-xs font-semibold transition-colors ${
                upload.sport === 'futsal'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Futsal (5v5)
            </button>
            <button
              type="button"
              disabled={upload.isProcessing}
              onClick={() => setUploadSport('football')}
              className={`min-h-[42px] rounded-lg text-xs font-semibold transition-colors ${
                upload.sport === 'football'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Sepak Bola (11v11)
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="upload-title" className="block text-xs font-medium text-slate-400 mb-1.5">
            Judul Analisis / Turnamen
          </label>
          <input
            id="upload-title"
            type="text"
            disabled={upload.isProcessing}
            value={upload.title}
            onChange={(e) => setUploadTitle(e.target.value)}
            placeholder="Contoh: Final Liga Futsal Daerah — Babak 1"
            maxLength={120}
            className="w-full h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="upload-home" className="block text-xs font-medium text-slate-400 mb-1.5">
              Tim Tuan Rumah
            </label>
            <input
              id="upload-home"
              type="text"
              disabled={upload.isProcessing}
              value={upload.homeTeam}
              onChange={(e) => setUploadHomeTeam(e.target.value)}
              maxLength={60}
              required
              className="w-full h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label htmlFor="upload-away" className="block text-xs font-medium text-slate-400 mb-1.5">
              Tim Lawan
            </label>
            <input
              id="upload-away"
              type="text"
              disabled={upload.isProcessing}
              value={upload.awayTeam}
              onChange={(e) => setUploadAwayTeam(e.target.value)}
              maxLength={60}
              required
              className="w-full h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="upload-home-score" className="block text-xs font-medium text-slate-400 mb-1.5">
              Skor {upload.homeTeam || 'Home'}
            </label>
            <input
              id="upload-home-score"
              type="number"
              min={0}
              max={99}
              disabled={upload.isProcessing}
              value={upload.homeScore}
              onChange={(e) => setUploadHomeScore(Number(e.target.value) || 0)}
              className="w-full h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono-tabular text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label htmlFor="upload-away-score" className="block text-xs font-medium text-slate-400 mb-1.5">
              Skor {upload.awayTeam || 'Away'}
            </label>
            <input
              id="upload-away-score"
              type="number"
              min={0}
              max={99}
              disabled={upload.isProcessing}
              value={upload.awayScore}
              onChange={(e) => setUploadAwayScore(Number(e.target.value) || 0)}
              className="w-full h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono-tabular text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div>
          <label htmlFor="coach-notes" className="block text-xs font-medium text-slate-400 mb-1.5">
            Fokus Pengamatan Pelatih (Opsional)
          </label>
          <textarea
            id="coach-notes"
            rows={3}
            disabled={upload.isProcessing}
            value={upload.coachNotes}
            onChange={(e) => setUploadCoachNotes(e.target.value)}
            placeholder="Misal: Perhatikan transisi bertahan flank kiri dan efektivitas powerplay 5 menit terakhir."
            maxLength={500}
            className="w-full p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 resize-none"
          />
        </div>

        {upload.errorMsg && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-950/50 border border-rose-800/70 text-xs text-rose-200">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{upload.errorMsg}</span>
          </div>
        )}

        {upload.isProcessing ? (
          <button
            type="button"
            onClick={stopUploadAnalysis}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Square className="w-4 h-4 fill-current" />
            Berhenti Menganalisis
          </button>
        ) : (
          <button
            type="submit"
            disabled={!upload.selectedFile}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            Mulai Analisis AI & Simpan Otomatis
          </button>
        )}

        <div className="pt-2 border-t border-slate-800 space-y-1.5 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Analisis kekuatan & kelemahan kedua tim otomatis</span>
          </div>
          <div className="flex items-center gap-2">
            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Statistik lengkap & detail pergerakan per pemain</span>
          </div>
          <div className="flex items-center gap-2">
            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Program latihan & persiapan laga berikutnya</span>
          </div>
        </div>
      </div>
    </form>
  );
};
