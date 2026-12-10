import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  HardDrive,
  Users,
  Sliders,
  Image as ImageIcon,
  Trash2,
  RefreshCw,
  LogOut,
  Check,
  AlertTriangle,
  Loader2,
  Upload,
  Download,
  Lock,
  ArrowLeft,
} from 'lucide-react';
import type { AppPublicSettings, RegisteredCoachEntry } from '../types/tactics';
import { formatBytes } from '../lib/videoUtils';
import { fetchAllCoachesForAdmin } from '../lib/matchRepository';
import { auth, signInCoachWithGoogle } from '../lib/firebase';

const ADMIN_TOKEN_KEY = 'taktikpitch_admin_token_v1';

interface AdminVideoEntry {
  videoId: string;
  filename: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

interface AdminOverviewData {
  settings: AppPublicSettings;
  storage: {
    videoCount: number;
    usedBytes: number;
    maxPerUploadBytes: number;
    totalDiskQuotaBytes: number;
  };
  videos: AdminVideoEntry[];
}

interface AdminPanelViewProps {
  currentSettings: AppPublicSettings;
  onSettingsUpdated: (next: AppPublicSettings) => void;
  onBack: () => void;
}

type AdminTab = 'branding' | 'system' | 'storage' | 'accounts';

async function fileToOptimizedLogoDataUrl(file: File): Promise<string> {
  if (file.type === 'image/svg+xml') {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Gagal membaca file SVG.'));
      reader.readAsDataURL(file);
    });
  }

  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const maxDim = 256;
      const ratio = Math.min(maxDim / img.width, maxDim / img.height, 1);
      const w = Math.max(1, Math.round(img.width * ratio));
      const h = Math.max(1, Math.round(img.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      URL.revokeObjectURL(url);
      if (!ctx) {
        reject(new Error('Canvas tidak tersedia.'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/png', 0.92));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Gagal memproses gambar logo.'));
    };
    img.src = url;
  });
}

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  currentSettings,
  onSettingsUpdated,
  onBack,
}) => {
  const [token, setToken] = useState<string>(() => sessionStorage.getItem(ADMIN_TOKEN_KEY) || '');
  const [passcode, setPasscode] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [authErr, setAuthErr] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>('branding');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [draftSettings, setDraftSettings] = useState<AppPublicSettings>(currentSettings);
  const [coaches, setCoaches] = useState<RegisteredCoachEntry[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [loadingCoaches, setLoadingCoaches] = useState(false);
  const [coachesErr, setCoachesErr] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteVideoId, setConfirmDeleteVideoId] = useState<string | null>(null);
  const [deletingVideoId, setDeletingVideoId] = useState<string | null>(null);

  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const loadAdminOverview = useCallback(async (activeToken: string) => {
    if (!activeToken) return;
    setLoadingOverview(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if (res.status === 401) {
        sessionStorage.removeItem(ADMIN_TOKEN_KEY);
        setToken('');
        setOverview(null);
        return;
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Gagal memuat data admin.' }));
        throw new Error(err.error || 'Gagal memuat data admin.');
      }
      const data = (await res.json()) as AdminOverviewData;
      setOverview(data);
      setDraftSettings(data.settings);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat ringkasan admin.');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const loadRegisteredAccounts = useCallback(async () => {
    if (!auth.currentUser) {
      setCoaches([]);
      return;
    }
    setLoadingCoaches(true);
    setCoachesErr(null);
    try {
      const list = await fetchAllCoachesForAdmin();
      setCoaches(list);
    } catch (err) {
      setCoachesErr(err instanceof Error ? err.message : 'Gagal memuat daftar akun terdaftar.');
    } finally {
      setLoadingCoaches(false);
    }
  }, []);

  useEffect(() => {
    if (token) {
      loadAdminOverview(token);
      loadRegisteredAccounts();
    }
  }, [token, loadAdminOverview, loadRegisteredAccounts]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) return;
    setLoggingIn(true);
    setAuthErr(null);

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: passcode.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Kode akses admin tidak valid.');
      }
      sessionStorage.setItem(ADMIN_TOKEN_KEY, data.token);
      setToken(data.token);
      setPasscode('');
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Gagal login admin.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleAdminLogout = () => {
    sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    setToken('');
    setOverview(null);
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const dataUrl = await fileToOptimizedLogoDataUrl(file);
      setDraftSettings((prev) => ({ ...prev, logoDataUrl: dataUrl }));
      setStatusMsg('Pratinjau logo diperbarui. Klik "Simpan Pengaturan" untuk menerapkan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses logo.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSavingSettings(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(draftSettings),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan pengaturan.');
      }
      if (data.settings) {
        setDraftSettings(data.settings);
        onSettingsUpdated(data.settings);
        setOverview((prev) => (prev ? { ...prev, settings: data.settings } : prev));
      }
      setStatusMsg('Pengaturan aplikasi berhasil disimpan & diterapkan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDeleteVideo = async (videoId: string) => {
    if (!token) return;
    setDeletingVideoId(videoId);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/admin/videos/${encodeURIComponent(videoId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Gagal menghapus video.' }));
        throw new Error(err.error || 'Gagal menghapus video.');
      }
      setConfirmDeleteVideoId(null);
      setStatusMsg('Video berhasil dihapus dan kapasitas penyimpanan diperbarui.');
      await loadAdminOverview(token);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus video.');
    } finally {
      setDeletingVideoId(null);
    }
  };

  if (!token) {
    return (
      <div className="max-w-md mx-auto py-8 sm:py-12">
        <button
          type="button"
          onClick={onBack}
          className="mb-4 text-xs font-semibold text-slate-400 hover:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Aplikasi
        </button>

        <form
          onSubmit={handleLoginSubmit}
          className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <ShieldCheck className="w-6 h-6 text-emerald-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">Login Panel Admin</h1>
              <p className="text-xs text-slate-400">
                Masukkan kode otorisasi untuk mengelola pengaturan, akun, logo, dan penyimpanan.
              </p>
            </div>
          </div>

          <div>
            <label htmlFor="admin-passcode" className="block text-xs font-medium text-slate-300 mb-1.5">
              Kode Akses Admin
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="admin-passcode"
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Masukkan kode admin"
                autoComplete="current-password"
                required
                className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {authErr && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-950/50 border border-rose-800/70 text-xs text-rose-200">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{authErr}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loggingIn || !passcode.trim()}
            className="w-full min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {loggingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            {loggingIn ? 'Memverifikasi...' : 'Masuk Panel Admin'}
          </button>
        </form>
      </div>
    );
  }

  const usedBytes = overview?.storage.usedBytes ?? 0;
  const quotaBytes = overview?.storage.totalDiskQuotaBytes ?? 20 * 1024 * 1024 * 1024;
  const usedPct = Math.min(100, Math.round((usedBytes / quotaBytes) * 1000) / 10);

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900 border border-slate-800 rounded-2xl p-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-white">Panel Pengaturan Admin</h1>
            <p className="text-xs text-slate-400">
              Kelola branding logo, batas kapasitas video, interval AI, berkas server, dan daftar akun pelatih.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              loadAdminOverview(token);
              loadRegisteredAccounts();
            }}
            className="min-h-[40px] px-3.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
            Muat Ulang
          </button>
          <button
            type="button"
            onClick={handleAdminLogout}
            className="min-h-[40px] px-3.5 rounded-xl bg-rose-950/50 hover:bg-rose-900/60 border border-rose-800/70 text-xs font-semibold text-rose-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar Admin
          </button>
        </div>
      </div>

      {/* Overview Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Kapasitas Terpakai</p>
          <p className="text-xl font-bold font-mono-tabular text-white">{formatBytes(usedBytes)}</p>
          <p className="text-xs text-slate-500">dari kuota {formatBytes(quotaBytes)} ({usedPct}%)</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Video di Server</p>
          <p className="text-xl font-bold font-mono-tabular text-white">
            {overview?.storage.videoCount ?? 0} File
          </p>
          <p className="text-xs text-slate-500">Rekaman live & unggahan HD</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Maks Upload / File</p>
          <p className="text-xl font-bold font-mono-tabular text-emerald-400">
            {draftSettings.maxUploadSizeMb >= 1024
              ? `${(draftSettings.maxUploadSizeMb / 1024).toFixed(1).replace(/\.0$/, '')} GB`
              : `${draftSettings.maxUploadSizeMb} MB`}
          </p>
          <p className="text-xs text-slate-500">Interval AI: {draftSettings.liveAiIntervalSec} detik</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Akun Terdaftar</p>
          <p className="text-xl font-bold font-mono-tabular text-white">
            {auth.currentUser ? coaches.length : '-'}
          </p>
          <p className="text-xs text-slate-500">
            {auth.currentUser ? 'Direktori Pelatih Aktif' : 'Perlu login Google'}
          </p>
        </div>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-700/60 text-xs text-emerald-200">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-rose-950/50 border border-rose-800/70 text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Admin Sub-Navigation */}
      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
        {[
          { id: 'branding' as AdminTab, label: 'Logo & Branding', icon: ImageIcon },
          { id: 'system' as AdminTab, label: 'Pengaturan Sistem', icon: Sliders },
          { id: 'storage' as AdminTab, label: 'Penyimpanan & Video', icon: HardDrive },
          { id: 'accounts' as AdminTab, label: 'Akun Terdaftar', icon: Users },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                activeTab === t.id
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-900 border border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: BRANDING & LOGO */}
      {activeTab === 'branding' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5"
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            <div className="md:col-span-5 space-y-3">
              <label className="block text-xs font-semibold text-slate-300">Logo Aplikasi</label>
              <div className="p-5 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col items-center justify-center gap-4 text-center">
                {draftSettings.logoDataUrl ? (
                  <img
                    src={draftSettings.logoDataUrl}
                    alt="Logo Aplikasi"
                    className="h-20 max-w-[180px] object-contain rounded-lg"
                  />
                ) : (
                  <div className="h-20 w-20 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-emerald-400 font-extrabold text-xl">
                    {draftSettings.appName.slice(0, 2).toUpperCase()}
                  </div>
                )}

                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handleLogoFileChange}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="min-h-[38px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-emerald-400" />
                    Unggah Logo
                  </button>
                  {draftSettings.logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setDraftSettings((p) => ({ ...p, logoDataUrl: '' }))}
                      className="min-h-[38px] px-3.5 rounded-xl bg-rose-950/60 hover:bg-rose-900/60 text-xs font-semibold text-rose-200 cursor-pointer"
                    >
                      Reset Default
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Format PNG, JPG, WebP, atau SVG. Otomatis dioptimalkan untuk header & laporan PDF.
                </p>
              </div>
            </div>

            <div className="md:col-span-7 space-y-4">
              <div>
                <label htmlFor="admin-app-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Nama Aplikasi
                </label>
                <input
                  id="admin-app-name"
                  type="text"
                  maxLength={60}
                  value={draftSettings.appName}
                  onChange={(e) => setDraftSettings((p) => ({ ...p, appName: e.target.value }))}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label htmlFor="admin-app-tagline" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Tagline / Subjudul
                </label>
                <input
                  id="admin-app-tagline"
                  type="text"
                  maxLength={140}
                  value={draftSettings.appTagline}
                  onChange={(e) => setDraftSettings((p) => ({ ...p, appTagline: e.target.value }))}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  {savingSettings ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  Simpan Pengaturan Branding
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* TAB 2: SYSTEM SETTINGS */}
      {activeTab === 'system' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label htmlFor="admin-max-upload" className="block text-xs font-medium text-slate-300">
                Batas Maksimal Unggahan Video (MB)
              </label>
              <input
                id="admin-max-upload"
                type="number"
                min={100}
                max={4096}
                step={128}
                value={draftSettings.maxUploadSizeMb}
                onChange={(e) =>
                  setDraftSettings((p) => ({
                    ...p,
                    maxUploadSizeMb: Math.max(100, Math.min(4096, Number(e.target.value) || 2048)),
                  }))
                }
                className="w-full h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono-tabular text-slate-100 focus:outline-none focus:border-emerald-500"
              />
              <div className="flex flex-wrap gap-2 pt-1">
                {[512, 1024, 2048, 4096].map((mb) => (
                  <button
                    key={mb}
                    type="button"
                    onClick={() => setDraftSettings((p) => ({ ...p, maxUploadSizeMb: mb }))}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono-tabular cursor-pointer ${
                      draftSettings.maxUploadSizeMb === mb
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-slate-950 border border-slate-800 text-slate-400'
                    }`}
                  >
                    {mb >= 1024 ? `${mb / 1024} GB` : `${mb} MB`}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="admin-ai-interval" className="block text-xs font-medium text-slate-300">
                Interval Update AI Kamera Live (Detik)
              </label>
              <input
                id="admin-ai-interval"
                type="number"
                min={3}
                max={30}
                value={draftSettings.liveAiIntervalSec}
                onChange={(e) =>
                  setDraftSettings((p) => ({
                    ...p,
                    liveAiIntervalSec: Math.max(3, Math.min(30, Number(e.target.value) || 7)),
                  }))
                }
                className="w-full h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono-tabular text-slate-100 focus:outline-none focus:border-emerald-500"
              />
              <p className="text-[11px] text-slate-500">
                Rentang 3–30 detik. Nilai lebih kecil memberi respon taktis lebih cepat saat live streaming.
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-300">Kualitas Default Kamera Live</label>
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 rounded-xl border border-slate-800">
                {(['1080p', '720p'] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setDraftSettings((p) => ({ ...p, defaultQuality: q }))}
                    className={`min-h-[40px] rounded-lg text-xs font-semibold cursor-pointer ${
                      draftSettings.defaultQuality === q
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {q === '1080p' ? '1080p Full HD' : '720p Cepat'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-300">Tautan Berbagi Publik</label>
              <button
                type="button"
                onClick={() =>
                  setDraftSettings((p) => ({ ...p, allowPublicSharing: !p.allowPublicSharing }))
                }
                className={`w-full min-h-[48px] px-4 rounded-xl border text-left text-xs font-semibold flex items-center justify-between cursor-pointer ${
                  draftSettings.allowPublicSharing
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-950 border-slate-800 text-slate-400'
                }`}
              >
                <span>
                  {draftSettings.allowPublicSharing
                    ? 'Aktif — Pelatih dapat membuka tautan berbagi publik'
                    : 'Nonaktif — Hanya berbagi antar akun terdaftar'}
                </span>
                <span className="font-mono-tabular">
                  {draftSettings.allowPublicSharing ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={savingSettings}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
            >
              {savingSettings ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              Simpan Pengaturan Sistem
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: STORAGE & VIDEO FILES */}
      {activeTab === 'storage' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200">Penggunaan Ruang Penyimpanan Server</span>
              <span className="font-mono-tabular text-slate-400">
                {formatBytes(usedBytes)} / {formatBytes(quotaBytes)} ({usedPct}%)
              </span>
            </div>
            <div className="h-3 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${Math.max(usedBytes > 0 ? 2 : 0, usedPct)}%` }}
              />
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-100">
              Daftar Berkas Video Tersimpan ({overview?.videos.length ?? 0})
            </h3>

            {!overview?.videos.length ? (
              <p className="text-xs text-slate-500 py-6 text-center bg-slate-950/60 rounded-xl border border-slate-800">
                Belum ada file video tersimpan di disk server.
              </p>
            ) : (
              <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl overflow-hidden bg-slate-950/40">
                {overview.videos.map((v) => (
                  <div
                    key={v.videoId}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-100 truncate">{v.originalName}</p>
                      <p className="text-xs text-slate-400 font-mono-tabular mt-0.5">
                        {formatBytes(v.sizeBytes)} · {v.mimeType} ·{' '}
                        {new Date(v.createdAt).toLocaleString('id-ID')}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={`/api/videos/${encodeURIComponent(v.videoId)}/download`}
                        className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Unduh
                      </a>
                      {confirmDeleteVideoId === v.videoId ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingVideoId === v.videoId}
                            onClick={() => handleDeleteVideo(v.videoId)}
                            className="min-h-[36px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
                          >
                            {deletingVideoId === v.videoId ? 'Menghapus...' : 'Konfirmasi Hapus'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteVideoId(null)}
                            className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 text-xs text-slate-300 cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteVideoId(v.videoId)}
                          className="min-h-[36px] px-3 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 border border-rose-800/60 text-xs font-semibold text-rose-200 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: REGISTERED ACCOUNTS */}
      {activeTab === 'accounts' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-100">Daftar Akun Pelatih Terdaftar</h3>
              <p className="text-xs text-slate-400">
                Menampilkan seluruh akun yang terdaftar pada direktori aplikasi untuk kolaborasi & berbagi laporan.
              </p>
            </div>
            {auth.currentUser && (
              <button
                type="button"
                onClick={loadRegisteredAccounts}
                disabled={loadingCoaches}
                className="min-h-[38px] px-3.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingCoaches ? 'animate-spin' : ''}`} />
                Segarkan Akun
              </button>
            )}
          </div>

          {!auth.currentUser ? (
            <div className="p-6 rounded-xl bg-slate-950 border border-slate-800 text-center space-y-3">
              <p className="text-xs text-slate-300">
                Masuk dengan akun Google terdaftar untuk membaca daftar akun pelatih dari database cloud.
              </p>
              <button
                type="button"
                onClick={() =>
                  signInCoachWithGoogle()
                    .then(() => loadRegisteredAccounts())
                    .catch(() => {})
                }
                className="min-h-[40px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
              >
                Masuk dengan Google
              </button>
            </div>
          ) : coachesErr ? (
            <div className="p-4 rounded-xl bg-rose-950/50 border border-rose-800/70 text-xs text-rose-200">
              {coachesErr}
            </div>
          ) : loadingCoaches ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
              Memuat akun terdaftar...
            </div>
          ) : coaches.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">Belum ada akun pelatih terdaftar.</p>
          ) : (
            <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl overflow-hidden bg-slate-950/40">
              {coaches.map((c) => (
                <div
                  key={c.uid}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-sm font-bold text-slate-100">{c.displayName}</p>
                    <p className="text-xs text-slate-400">
                      {c.clubName || 'Klub belum diisi'} · Fokus:{' '}
                      {c.sportFocus === 'futsal'
                        ? 'Futsal'
                        : c.sportFocus === 'football'
                          ? 'Sepak Bola'
                          : 'Futsal & Sepak Bola'}
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <span
                      className={`text-xs font-semibold ${
                        c.isDiscoverable !== false ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {c.isDiscoverable !== false ? 'Terlihat di Direktori' : 'Tersembunyi'}
                    </span>
                    <p className="text-[11px] font-mono-tabular text-slate-500 truncate max-w-[220px]">
                      UID: {c.uid}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
