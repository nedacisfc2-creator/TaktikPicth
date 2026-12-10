import React, { useRef, useState } from 'react';
import {
  UploadCloud,
  Film,
  Loader2,
  AlertTriangle,
  Play,
  Check,
  Square,
  Link2,
  ExternalLink,
  Search,
  RefreshCw,
  HardDrive,
  Plus,
  Trash2,
  Sparkles,
} from 'lucide-react';
import { formatBytes } from '../lib/videoUtils';
import {
  buildGoogleDriveViewUrl,
  parseMultipleGoogleDriveLinks,
} from '../lib/googleDriveUtils';
import { useAnalysisSession } from '../context/AnalysisSessionContext';

export const VideoUploadAnalyzer: React.FC = () => {
  const {
    upload,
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
  } = useAnalysisSession();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [driveSearch, setDriveSearch] = useState('');

  const handleAnalyzeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await startUploadAnalysis();
  };

  const detectedInputLinks = parseMultipleGoogleDriveLinks(upload.driveUrlInput);
  const canStartAnalysis =
    upload.inputMode === 'drive'
      ? upload.driveLinks.length > 0 || Boolean(upload.driveFileId) || detectedInputLinks.length > 0
      : Boolean(upload.selectedFile);

  return (
    <form onSubmit={handleAnalyzeSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Video Source Switcher + File Dropzone / Google Drive Link & Preview */}
      <div className="lg:col-span-7 space-y-4">
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-900 rounded-xl border border-slate-800">
          <button
            type="button"
            disabled={upload.isProcessing}
            onClick={() => setUploadInputMode('file')}
            className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              upload.inputMode === 'file'
                ? 'bg-emerald-500 text-slate-950 font-bold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <UploadCloud className="w-4 h-4" />
            Unggah File Video HD
          </button>
          <button
            type="button"
            disabled={upload.isProcessing}
            onClick={() => setUploadInputMode('drive')}
            className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              upload.inputMode === 'drive'
                ? 'bg-emerald-500 text-slate-950 font-bold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Link2 className="w-4 h-4" />
            Tautan Google Drive
          </button>
        </div>

        {upload.inputMode === 'file' ? (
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
        ) : (
          <div className="space-y-4">
            {/* Multi-Link Google Drive URL Input + Queue + Live Inline Preview */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="gdrive-url-input" className="text-xs font-semibold text-slate-200 flex items-center gap-2">
                    <HardDrive className="w-4 h-4 text-emerald-400" />
                    Tautan Video Google Drive (Bisa Beberapa Link)
                  </label>
                  <div className="flex items-center gap-3">
                    {upload.driveLinks.length > 0 && (
                      <span className="text-[11px] font-mono-tabular text-emerald-400">
                        {upload.driveLinks.length} video ditautkan
                      </span>
                    )}
                    {upload.driveFileId && (
                      <a
                        href={buildGoogleDriveViewUrl(upload.driveFileId)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1"
                      >
                        Buka di Drive <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <textarea
                    id="gdrive-url-input"
                    rows={2}
                    disabled={upload.isProcessing}
                    value={upload.driveUrlInput}
                    onChange={(e) => setDriveUrlInput(e.target.value)}
                    placeholder="Tempel 1 atau beberapa link Google Drive (pisahkan tiap link dengan baris baru), lalu klik Tambah Link"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 resize-y"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs">
                      {upload.driveUrlInput.trim() ? (
                        detectedInputLinks.length > 0 ? (
                          <span className="text-emerald-400">
                            {detectedInputLinks.length} tautan Google Drive valid siap ditambahkan.
                          </span>
                        ) : (
                          <span className="text-amber-400">
                            Format tautan Google Drive belum dikenali (gunakan link drive.google.com/file/d/...).
                          </span>
                        )
                      ) : (
                        <span className="text-slate-400">
                          Cocok untuk Babak 1 + Babak 2 atau rekaman dari beberapa sudut kamera.
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {upload.driveLinks.length > 0 && (
                        <button
                          type="button"
                          disabled={upload.isProcessing}
                          onClick={() => clearAllDriveLinks()}
                          className="min-h-[38px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
                        >
                          Kosongkan
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={upload.isProcessing || detectedInputLinks.length === 0}
                        onClick={() => addDriveLinksFromInput()}
                        className="min-h-[38px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Tambah Link {detectedInputLinks.length > 1 ? `(${detectedInputLinks.length})` : ''}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Queued Multiple Google Drive Links */}
                {upload.driveLinks.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-800">
                    <p className="text-[11px] font-semibold text-slate-400">
                      Daftar Tautan Google Drive ({upload.driveLinks.length}/12) — klik untuk preview:
                    </p>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {upload.driveLinks.map((link, idx) => {
                        const isActive = upload.driveFileId === link.fileId;
                        return (
                          <div
                            key={link.fileId}
                            className={`flex flex-wrap sm:flex-nowrap items-center gap-2 p-2 rounded-xl border transition-colors ${
                              isActive
                                ? 'bg-emerald-500/10 border-emerald-500/60'
                                : 'bg-slate-950 border-slate-800'
                            }`}
                          >
                            <button
                              type="button"
                              disabled={upload.isProcessing}
                              onClick={() => selectActiveDriveLink(link.fileId)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer ${
                                isActive
                                  ? 'bg-emerald-500 text-slate-950'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                              }`}
                            >
                              {isActive ? `Preview #${idx + 1}` : `Pilih #${idx + 1}`}
                            </button>
                            <input
                              type="text"
                              disabled={upload.isProcessing}
                              value={link.label || ''}
                              onChange={(e) => updateDriveLinkLabel(link.fileId, e.target.value)}
                              placeholder={`Label video ${idx + 1} (mis. Babak 1)`}
                              className="flex-1 min-w-[120px] h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                            />
                            <a
                              href={link.url || buildGoogleDriveViewUrl(link.fileId)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-400 shrink-0"
                              title="Buka di Google Drive"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              disabled={upload.isProcessing}
                              onClick={() => removeDriveLink(link.fileId)}
                              aria-label="Hapus tautan"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Inline Google Drive Video Preview Player */}
              {upload.drivePreviewUrl ? (
                <div>
                  {upload.driveLinks.length > 1 && (
                    <div className="px-4 py-2 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center gap-1.5">
                      {upload.driveLinks.map((link, idx) => {
                        const isActive = upload.driveFileId === link.fileId;
                        return (
                          <button
                            key={link.fileId}
                            type="button"
                            onClick={() => selectActiveDriveLink(link.fileId)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                              isActive
                                ? 'bg-emerald-500 text-slate-950 font-bold'
                                : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
                            }`}
                          >
                            {link.label || `Video ${idx + 1}`}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <iframe
                    key={upload.drivePreviewUrl}
                    src={upload.drivePreviewUrl}
                    title={upload.driveFileName || 'Preview Video Google Drive'}
                    allow="autoplay; fullscreen"
                    allowFullScreen
                    className="w-full aspect-video bg-slate-950 border-0"
                  />
                  <div className="px-4 py-3 bg-slate-950/90 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                    <span>
                      Preview aktif: <strong className="text-slate-200">{upload.driveFileName || 'Video Google Drive'}</strong>
                    </span>
                    <span className="text-emerald-400 font-medium">
                      {upload.driveLinks.length > 1
                        ? `${upload.driveLinks.length} Video Siap Dianalisis AI`
                        : 'Siap Dianalisis AI'}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="aspect-video bg-slate-950 flex flex-col items-center justify-center p-6 text-center space-y-2">
                  <Link2 className="w-8 h-8 text-slate-600" />
                  <p className="text-sm font-semibold text-slate-200">
                    Preview Video Google Drive
                  </p>
                  <p className="text-xs text-slate-400 max-w-md">
                    Tempel satu atau beberapa tautan video Google Drive di atas, atau pilih beberapa video dari akun Google Drive Anda di bawah untuk melihat preview langsung dan menjalankan analisis AI gabungan.
                  </p>
                </div>
              )}
            </div>

            {/* Google Drive Account Connector & Video Browser */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-xs font-bold text-slate-100">
                    Pilih Langsung dari Google Drive Anda
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {upload.driveConnected
                      ? 'Terhubung dengan Google Drive — pilih rekaman pertandingan Anda di bawah.'
                      : 'Masuk untuk mengakses video pribadi maupun video tim di Google Drive Anda.'}
                  </p>
                </div>

                {!upload.driveConnected ? (
                  <button
                    type="button"
                    disabled={upload.isProcessing || upload.loadingDriveVideos}
                    onClick={() => connectGoogleDrive()}
                    className="gsi-material-button inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-900 text-xs font-semibold shadow-sm cursor-pointer transition-colors"
                  >
                    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                    <span>Sign in with Google</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={upload.loadingDriveVideos}
                    onClick={() => refreshGoogleDriveVideos(driveSearch)}
                    className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${upload.loadingDriveVideos ? 'animate-spin' : ''}`} />
                    Segarkan
                  </button>
                )}
              </div>

              {upload.driveError && (
                <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-700/60 text-xs text-amber-100 space-y-2.5">
                  <p className="leading-relaxed">{upload.driveError}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {upload.driveEnableApiUrl && (
                      <a
                        href={upload.driveEnableApiUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold inline-flex items-center gap-1.5"
                      >
                        Aktifkan Google Drive API <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        upload.driveEnableApiUrl ? refreshGoogleDriveVideos(driveSearch) : connectGoogleDrive()
                      }
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold cursor-pointer"
                    >
                      {upload.driveEnableApiUrl ? 'Coba Muat Daftar Lagi' : 'Hubungkan Ulang'}
                    </button>
                  </div>
                </div>
              )}

              {upload.driveConnected && (
                <div className="space-y-2.5">
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={driveSearch}
                        onChange={(e) => setDriveSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            refreshGoogleDriveVideos(driveSearch);
                          }
                        }}
                        placeholder="Cari nama video di Google Drive..."
                        className="w-full h-9 pl-8 pr-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => refreshGoogleDriveVideos(driveSearch)}
                      className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                    >
                      Cari
                    </button>
                  </div>

                  {upload.loadingDriveVideos ? (
                    <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-400">
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                      <span>Memuat daftar video Google Drive...</span>
                    </div>
                  ) : upload.driveVideos.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      Tidak ditemukan berkas video pada pencarian ini di Google Drive Anda.
                    </p>
                  ) : (
                    <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                      {upload.driveVideos.map((item) => {
                        const inQueue = upload.driveLinks.some((l) => l.fileId === item.id);
                        const isActive = upload.driveFileId === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={upload.isProcessing}
                            onClick={() => selectDriveVideoItem(item)}
                            className={`w-full text-left p-2.5 rounded-xl border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                              isActive
                                ? 'bg-emerald-500/10 border-emerald-500/60'
                                : inQueue
                                  ? 'bg-emerald-950/30 border-emerald-700/40'
                                  : 'bg-slate-950 hover:bg-slate-800/80 border-slate-800'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-100 truncate">{item.name}</p>
                              <p className="text-[11px] text-slate-400 font-mono-tabular mt-0.5">
                                {item.sizeBytes > 0 ? formatBytes(item.sizeBytes) : 'Video Drive'}
                                {item.resolutionLabel ? ` · ${item.resolutionLabel}` : ''}
                              </p>
                            </div>
                            <span
                              className={`text-[11px] font-semibold px-2.5 py-1 rounded-md shrink-0 ${
                                isActive
                                  ? 'bg-emerald-500 text-slate-950'
                                  : inQueue
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-slate-800 text-slate-200'
                              }`}
                            >
                              {isActive ? 'Dipreview' : inQueue ? 'Ditambahkan' : '+ Tambah'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* High-Speed Upload / Drive Import & Analysis Progress with Explicit Stop Button */}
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
                  <span>
                    {upload.inputMode === 'drive'
                      ? 'Impor & Konversi Video Google Drive'
                      : 'Transfer Video HD ke Server'}
                  </span>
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

        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-slate-400">Skor Pertandingan</label>
            <div className="inline-flex p-0.5 rounded-lg bg-slate-950 border border-slate-800">
              <button
                type="button"
                disabled={upload.isProcessing}
                onClick={() => setUploadAutoDetectScore(true)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                  upload.autoDetectScore
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                Otomatis AI
              </button>
              <button
                type="button"
                disabled={upload.isProcessing}
                onClick={() => setUploadAutoDetectScore(false)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  !upload.autoDetectScore
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Manual
              </button>
            </div>
          </div>

          {upload.autoDetectScore ? (
            <div className="rounded-xl bg-slate-950 border border-emerald-500/30 p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-emerald-300 inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Skor Otomatis Dideteksi AI dari Video
                </span>
                {upload.scoreDetectionNote && (
                  <span className="font-mono-tabular text-xs font-bold text-white bg-slate-900 border border-slate-700 px-2 py-0.5 rounded-md">
                    {upload.homeScore} : {upload.awayScore}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                {upload.scoreDetectionNote ||
                  'AI akan membaca papan skor di layar serta momen gol/selebrasi di dalam video secara otomatis saat analisis berjalan.'}
              </p>
            </div>
          ) : (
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
          )}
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
            disabled={!canStartAnalysis}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            Mulai Analisis AI & Simpan Otomatis
          </button>
        )}

        <div className="pt-2 border-t border-slate-800 space-y-1.5 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Mendukung unggahan file HD lokal maupun tautan Google Drive</span>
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
