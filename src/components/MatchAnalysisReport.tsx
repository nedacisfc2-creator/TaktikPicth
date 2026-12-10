import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Users,
  UserPlus,
  X,
  RefreshCw,
  Upload,
  ExternalLink,
  Sparkles,
  Pencil,
  Save,
  Plus,
  Trash2,
  Link2,
} from 'lucide-react';
import type {
  DriveVideoLinkItem,
  MatchAnalysisRecord,
  PlayerMatchStat,
  RegisteredCoachEntry,
} from '../types/tactics';
import { TacticalPitchSvg } from './TacticalPitchSvg';
import { extractVideoKeyframes, formatBytes, formatDuration } from '../lib/videoUtils';
import {
  fetchCloudPreviewBlobUrl,
  fetchRegisteredCoaches,
  findRegisteredCoachByEmail,
  saveMatchRecord,
  toggleMatchPublicShare,
  updateMatchSharedWithUids,
} from '../lib/matchRepository';
import { generateMatchPdfReport } from '../lib/pdfReportGenerator';
import {
  buildGoogleDrivePreviewUrl,
  buildGoogleDriveViewUrl,
  parseMultipleGoogleDriveLinks,
} from '../lib/googleDriveUtils';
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
  const [registeredCoaches, setRegisteredCoaches] = useState<RegisteredCoachEntry[]>([]);
  const [loadingCoaches, setLoadingCoaches] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [accountShareStatus, setAccountShareStatus] = useState<string | null>(null);
  const [updatingRecipientUid, setUpdatingRecipientUid] = useState<string | null>(null);

  // Edit & AI Refinement Studio state
  const [editOpen, setEditOpen] = useState(false);
  const [editTab, setEditTab] = useState<'ai' | 'manual'>('ai');
  const [aiPrompt, setAiPrompt] = useState(match.lastAiPrompt || '');
  const [rescanVideo, setRescanVideo] = useState(false);
  const [refiningAi, setRefiningAi] = useState(false);
  const [refineError, setRefineError] = useState<string | null>(null);
  const [manualSaving, setManualSaving] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState(match.title);
  const [draftHomeTeam, setDraftHomeTeam] = useState(match.homeTeam);
  const [draftAwayTeam, setDraftAwayTeam] = useState(match.awayTeam);
  const [draftHomeScore, setDraftHomeScore] = useState(match.homeScore);
  const [draftAwayScore, setDraftAwayScore] = useState(match.awayScore);
  const [draftPossessionHome, setDraftPossessionHome] = useState(match.possessionHome);
  const [draftSummary, setDraftSummary] = useState(match.summary);
  const [draftHomeStrengths, setDraftHomeStrengths] = useState(match.homeStrengths.join('\n'));
  const [draftHomeWeaknesses, setDraftHomeWeaknesses] = useState(match.homeWeaknesses.join('\n'));
  const [draftAwayStrengths, setDraftAwayStrengths] = useState(match.awayStrengths.join('\n'));
  const [draftAwayWeaknesses, setDraftAwayWeaknesses] = useState(match.awayWeaknesses.join('\n'));
  const [draftPlayers, setDraftPlayers] = useState<PlayerMatchStat[]>(match.playerStats);
  const [draftDriveLinks, setDraftDriveLinks] = useState<DriveVideoLinkItem[]>(() =>
    Array.isArray(match.driveLinks) && match.driveLinks.length > 0
      ? match.driveLinks
      : match.driveFileId
        ? [
            {
              fileId: match.driveFileId,
              url: match.driveUrl || buildGoogleDriveViewUrl(match.driveFileId),
              label: 'Video Google Drive 1',
            },
          ]
        : []
  );
  const [draftDriveInput, setDraftDriveInput] = useState('');

  const effectiveDriveLinks = useMemo<DriveVideoLinkItem[]>(() => {
    if (Array.isArray(match.driveLinks) && match.driveLinks.length > 0) {
      return match.driveLinks;
    }
    if (match.driveFileId) {
      return [
        {
          fileId: match.driveFileId,
          url: match.driveUrl || buildGoogleDriveViewUrl(match.driveFileId),
          label: 'Video Google Drive 1',
        },
      ];
    }
    return [];
  }, [match.driveFileId, match.driveLinks, match.driveUrl]);

  const [activeDriveId, setActiveDriveId] = useState<string>(
    () => effectiveDriveLinks[0]?.fileId || ''
  );

  const activeDriveLink = useMemo(
    () =>
      effectiveDriveLinks.find((l) => l.fileId === activeDriveId) ||
      effectiveDriveLinks[0] ||
      null,
    [activeDriveId, effectiveDriveLinks]
  );

  const currentUid = auth.currentUser?.uid || null;
  const canManageMatch =
    !isSharedView &&
    (!currentUid || !match.ownerId || match.ownerId === 'local' || match.ownerId === currentUid);

  const [videoMode, setVideoMode] = useState<'checking' | 'server' | 'cloud' | 'local' | 'unavailable'>('checking');
  const [playerView, setPlayerView] = useState<'app' | 'drive'>(
    effectiveDriveLinks.length > 0 ? 'drive' : 'app'
  );
  const [videoSrc, setVideoSrc] = useState<string | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);

  const loadCloudFallback = async (): Promise<boolean> => {
    if (match.videoId) {
      const compactPreviewUrl = `/api/videos/${encodeURIComponent(match.videoId)}/cloud-preview`;
      try {
        const head = await fetch(compactPreviewUrl, { method: 'HEAD' });
        if (head.ok) {
          setVideoSrc(compactPreviewUrl);
          setVideoMode('cloud');
          return true;
        }
      } catch {
        // ignore and try legacy Firestore preview chunks if present
      }
    }
    if (match.cloudPreviewChunks && match.cloudPreviewChunks > 0) {
      const blobUrl = await fetchCloudPreviewBlobUrl(match.id);
      if (blobUrl) {
        if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = blobUrl;
        setVideoSrc(blobUrl);
        setVideoMode('cloud');
        return true;
      }
    }
    setVideoSrc(null);
    setVideoMode('unavailable');
    return false;
  };

  useEffect(() => {
    if (effectiveDriveLinks.length > 0) {
      if (!effectiveDriveLinks.some((l) => l.fileId === activeDriveId)) {
        setActiveDriveId(effectiveDriveLinks[0].fileId);
      }
    } else if (activeDriveId) {
      setActiveDriveId('');
    }
  }, [effectiveDriveLinks, activeDriveId]);

  useEffect(() => {
    let cancelled = false;
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }

    setPlayerView(effectiveDriveLinks.length > 0 ? 'drive' : 'app');
    setActiveDriveId(effectiveDriveLinks[0]?.fileId || '');

    if (!match.videoId) {
      setVideoMode('unavailable');
      setVideoSrc(null);
      return;
    }

    setVideoMode('checking');
    const serverUrl = `/api/videos/${encodeURIComponent(match.videoId)}/stream`;

    (async () => {
      try {
        const probe = await fetch(serverUrl, { method: 'HEAD' });
        const ct = probe.headers.get('content-type') || '';
        if (!cancelled && probe.ok && (ct.startsWith('video/') || ct.includes('octet-stream'))) {
          setVideoSrc(serverUrl);
          setVideoMode('server');
          return;
        }
      } catch {
        // ignore and try compact preview / cloud fallback
      }

      if (cancelled) return;
      const loadedCloud = await loadCloudFallback();
      if (cancelled && loadedCloud && blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    })();

    return () => {
      cancelled = true;
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, [match.id, match.videoId]);

  const handleLocalFallbackFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    const url = URL.createObjectURL(file);
    blobUrlRef.current = url;
    setVideoSrc(url);
    setVideoMode('local');
    e.target.value = '';
  };

  useEffect(() => {
    if (!shareOpen || !auth.currentUser) return;
    setLoadingCoaches(true);
    fetchRegisteredCoaches()
      .then((list) => setRegisteredCoaches(list))
      .catch(() => {})
      .finally(() => setLoadingCoaches(false));
  }, [shareOpen]);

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
    if (togglingShare || !canManageMatch) return;
    setTogglingShare(true);
    setAccountShareStatus(null);
    try {
      const next = !match.isPublic;
      await toggleMatchPublicShare(match.id, next);
      onUpdateMatch({ ...match, isPublic: next });
    } catch (err) {
      setAccountShareStatus(
        err instanceof Error ? err.message : 'Gagal mengubah status tautan publik.'
      );
    } finally {
      setTogglingShare(false);
    }
  };

  const handleShareTogglePanel = () => {
    setShareOpen((o) => !o);
    setAccountShareStatus(null);
  };

  const handleShareSystemSheet = async () => {
    if (canManageMatch && !match.isPublic) {
      await toggleMatchPublicShare(match.id, true)
        .then(() => onUpdateMatch({ ...match, isPublic: true }))
        .catch(() => {});
    }
    const text = `Analisis Taktik ${match.homeTeam} ${match.homeScore}-${match.awayScore} ${match.awayTeam} (${match.sport === 'futsal' ? 'Futsal' : 'Sepak Bola'}): ${match.summary.slice(0, 140)}...`;
    if (navigator.share) {
      await navigator.share({
        title: match.title,
        text,
        url: shareUrl,
      }).catch(() => {});
    }
  };

  const handleGrantAccess = async (recipient: RegisteredCoachEntry) => {
    if (!auth.currentUser) {
      setAccountShareStatus('Masuk dengan akun Google terlebih dahulu untuk membagikan ke akun terdaftar.');
      return;
    }
    if (!canManageMatch) {
      setAccountShareStatus('Hanya pemilik laporan yang dapat membagikan akses akun.');
      return;
    }
    setUpdatingRecipientUid(recipient.uid);
    setAccountShareStatus(null);
    try {
      const current = match.sharedWithUids || [];
      if (current.includes(recipient.uid)) {
        setAccountShareStatus(`${recipient.displayName} sudah memiliki akses ke laporan ini.`);
        return;
      }
      const nextUids = [...current, recipient.uid];
      const updated = await updateMatchSharedWithUids(match, nextUids);
      onUpdateMatch(updated);
      setAccountShareStatus(`Laporan berhasil dibagikan ke akun ${recipient.displayName}.`);
    } catch (err) {
      setAccountShareStatus(
        err instanceof Error ? err.message : 'Gagal membagikan laporan ke akun terpilih.'
      );
    } finally {
      setUpdatingRecipientUid(null);
    }
  };

  const handleRevokeAccess = async (uid: string) => {
    if (!canManageMatch) return;
    setUpdatingRecipientUid(uid);
    setAccountShareStatus(null);
    try {
      const nextUids = (match.sharedWithUids || []).filter((id) => id !== uid);
      const updated = await updateMatchSharedWithUids(match, nextUids);
      onUpdateMatch(updated);
      setAccountShareStatus('Akses akun telah dicabut.');
    } catch (err) {
      setAccountShareStatus(
        err instanceof Error ? err.message : 'Gagal mencabut akses akun.'
      );
    } finally {
      setUpdatingRecipientUid(null);
    }
  };

  const handleShareByEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim()) return;
    if (!auth.currentUser) {
      setAccountShareStatus('Masuk dengan akun Google terlebih dahulu untuk mencari akun terdaftar.');
      return;
    }
    if (!canManageMatch) {
      setAccountShareStatus('Hanya pemilik laporan yang dapat membagikan akses akun.');
      return;
    }
    setUpdatingRecipientUid('email-lookup');
    setAccountShareStatus(null);
    try {
      const found = await findRegisteredCoachByEmail(emailInput);
      if (!found) {
        setAccountShareStatus('Email tersebut belum terdaftar atau belum pernah login di aplikasi ini.');
        return;
      }
      if (found.uid === auth.currentUser.uid) {
        setAccountShareStatus('Anda adalah pemilik laporan ini.');
        return;
      }
      await handleGrantAccess(found);
      setEmailInput('');
    } catch (err) {
      setAccountShareStatus(
        err instanceof Error ? err.message : 'Gagal mencari akun email terdaftar.'
      );
    } finally {
      setUpdatingRecipientUid(null);
    }
  };

  const handleCopyShareLink = async () => {
    if (canManageMatch && !match.isPublic) {
      await toggleMatchPublicShare(match.id, true)
        .then(() => onUpdateMatch({ ...match, isPublic: true }))
        .catch(() => {});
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
    if (savingCloud || !canManageMatch) return;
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
    } catch (err) {
      setSaveNotice(
        err instanceof Error ? err.message : 'Gagal menyimpan laporan ke Cloud Firebase.'
      );
    } finally {
      setSavingCloud(false);
    }
  };

  const syncDraftsFromMatch = (source: MatchAnalysisRecord) => {
    setAiPrompt(source.lastAiPrompt || '');
    setDraftTitle(source.title);
    setDraftHomeTeam(source.homeTeam);
    setDraftAwayTeam(source.awayTeam);
    setDraftHomeScore(source.homeScore);
    setDraftAwayScore(source.awayScore);
    setDraftPossessionHome(source.possessionHome);
    setDraftSummary(source.summary);
    setDraftHomeStrengths(source.homeStrengths.join('\n'));
    setDraftHomeWeaknesses(source.homeWeaknesses.join('\n'));
    setDraftAwayStrengths(source.awayStrengths.join('\n'));
    setDraftAwayWeaknesses(source.awayWeaknesses.join('\n'));
    setDraftPlayers(source.playerStats.map((p) => ({ ...p })));
    const links: DriveVideoLinkItem[] =
      Array.isArray(source.driveLinks) && source.driveLinks.length > 0
        ? source.driveLinks.map((l) => ({ ...l }))
        : source.driveFileId
          ? [
              {
                fileId: source.driveFileId,
                url: source.driveUrl || buildGoogleDriveViewUrl(source.driveFileId),
                label: 'Video Google Drive 1',
              },
            ]
          : [];
    setDraftDriveLinks(links);
    setDraftDriveInput('');
  };

  const handleToggleEditor = () => {
    if (!editOpen) {
      syncDraftsFromMatch(match);
      setRefineError(null);
      setManualError(null);
      setShareOpen(false);
      setEditOpen(true);
    } else {
      setEditOpen(false);
    }
  };

  const handleRefineWithAi = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedPrompt = aiPrompt.trim();
    if (!trimmedPrompt || refiningAi) return;

    setRefiningAi(true);
    setRefineError(null);
    setSaveNotice(null);

    try {
      let frames: { timestampSec: number; imageBase64: string }[] | undefined;
      if (rescanVideo && videoSrc) {
        const extracted = await extractVideoKeyframes(videoSrc, 6).catch(() => null);
        if (extracted?.frames?.length) {
          frames = extracted.frames;
        }
      }

      const resp = await fetch('/api/ai/refine-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentMatch: match,
          customPrompt: trimmedPrompt,
          frames,
        }),
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Gagal memperbarui analisis menggunakan AI.');
      }

      const possHome = Math.max(
        0,
        Math.min(100, Math.round(Number(data.possessionHome ?? match.possessionHome) || 50))
      );
      const updatedRecord: MatchAnalysisRecord = {
        ...match,
        possessionHome: possHome,
        possessionAway: 100 - possHome,
        summary: typeof data.summary === 'string' && data.summary.trim() ? data.summary.trim() : match.summary,
        homeStrengths: Array.isArray(data.homeStrengths) && data.homeStrengths.length > 0 ? data.homeStrengths : match.homeStrengths,
        homeWeaknesses: Array.isArray(data.homeWeaknesses) && data.homeWeaknesses.length > 0 ? data.homeWeaknesses : match.homeWeaknesses,
        awayStrengths: Array.isArray(data.awayStrengths) && data.awayStrengths.length > 0 ? data.awayStrengths : match.awayStrengths,
        awayWeaknesses: Array.isArray(data.awayWeaknesses) && data.awayWeaknesses.length > 0 ? data.awayWeaknesses : match.awayWeaknesses,
        tacticalRecommendations:
          Array.isArray(data.tacticalRecommendations) && data.tacticalRecommendations.length > 0
            ? data.tacticalRecommendations
            : match.tacticalRecommendations,
        nextMatchPrep:
          Array.isArray(data.nextMatchPrep) && data.nextMatchPrep.length > 0
            ? data.nextMatchPrep
            : match.nextMatchPrep,
        trainingProgram:
          Array.isArray(data.trainingProgram) && data.trainingProgram.length > 0
            ? data.trainingProgram
            : match.trainingProgram,
        playerStats:
          Array.isArray(data.playerStats) && data.playerStats.length > 0
            ? data.playerStats
            : match.playerStats,
        lastAiPrompt: trimmedPrompt,
      };

      const saved = await saveMatchRecord(updatedRecord);
      onUpdateMatch(saved);
      syncDraftsFromMatch(saved);
      if (saved.playerStats.length > 0) {
        setSelectedPlayer(saved.playerStats[0]);
      }
      setEditOpen(false);
      setSaveNotice('Hasil analisis berhasil diperbarui dengan prompt AI dan disimpan.');
      window.setTimeout(() => setSaveNotice(null), 4000);
    } catch (err) {
      setRefineError(
        err instanceof Error ? err.message : 'Terjadi kendala saat memperbarui analisis dengan AI.'
      );
    } finally {
      setRefiningAi(false);
    }
  };

  const parseLineList = (text: string, fallback: string[]) => {
    const items = text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    return items.length > 0 ? items : fallback;
  };

  const updateDraftPlayer = (index: number, patch: Partial<PlayerMatchStat>) => {
    setDraftPlayers((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  };

  const handleSaveManualEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (manualSaving) return;
    setManualSaving(true);
    setManualError(null);
    setSaveNotice(null);

    try {
      const mergedLinks: DriveVideoLinkItem[] = [];
      const seenDrive = new Set<string>();
      for (const item of draftDriveLinks) {
        if (!item.fileId || seenDrive.has(item.fileId)) continue;
        seenDrive.add(item.fileId);
        mergedLinks.push(item);
      }
      if (draftDriveInput.trim()) {
        for (const item of parseMultipleGoogleDriveLinks(draftDriveInput, mergedLinks.length)) {
          if (seenDrive.has(item.fileId) || mergedLinks.length >= 12) continue;
          seenDrive.add(item.fileId);
          mergedLinks.push(item);
        }
      }

      const clampedPossHome = Math.max(0, Math.min(100, Math.round(Number(draftPossessionHome) || 50)));
      const updatedRecord: MatchAnalysisRecord = {
        ...match,
        title: draftTitle.trim() || `${draftHomeTeam.trim() || match.homeTeam} vs ${draftAwayTeam.trim() || match.awayTeam}`,
        homeTeam: draftHomeTeam.trim() || match.homeTeam,
        awayTeam: draftAwayTeam.trim() || match.awayTeam,
        homeScore: Math.max(0, Math.min(99, Math.round(Number(draftHomeScore) || 0))),
        awayScore: Math.max(0, Math.min(99, Math.round(Number(draftAwayScore) || 0))),
        possessionHome: clampedPossHome,
        possessionAway: 100 - clampedPossHome,
        summary: draftSummary.trim() || match.summary,
        homeStrengths: parseLineList(draftHomeStrengths, match.homeStrengths),
        homeWeaknesses: parseLineList(draftHomeWeaknesses, match.homeWeaknesses),
        awayStrengths: parseLineList(draftAwayStrengths, match.awayStrengths),
        awayWeaknesses: parseLineList(draftAwayWeaknesses, match.awayWeaknesses),
        driveLinks: mergedLinks,
        driveFileId: mergedLinks[0]?.fileId || '',
        driveUrl: mergedLinks[0]?.url || '',
        playerStats: draftPlayers.map((p) => ({
          ...p,
          playerNumber: Math.max(1, Math.min(99, Math.round(Number(p.playerNumber) || 1))),
          name: p.name.trim() || `Pemain #${p.playerNumber}`,
          position: p.position.trim() || 'Pemain',
          goals: Math.max(0, Math.round(Number(p.goals) || 0)),
          assists: Math.max(0, Math.round(Number(p.assists) || 0)),
          rating: Math.max(1, Math.min(10, Number(p.rating) || 6.5)),
        })),
      };

      const saved = await saveMatchRecord(updatedRecord);
      onUpdateMatch(saved);
      if (selectedPlayer) {
        const refreshed =
          saved.playerStats.find(
            (p) => p.playerNumber === selectedPlayer.playerNumber && p.team === selectedPlayer.team
          ) || saved.playerStats[0] || null;
        setSelectedPlayer(refreshed);
      }
      setEditOpen(false);
      setSaveNotice('Perubahan manual laporan berhasil disimpan.');
      window.setTimeout(() => setSaveNotice(null), 4000);
    } catch (err) {
      setManualError(err instanceof Error ? err.message : 'Gagal menyimpan perubahan manual.');
    } finally {
      setManualSaving(false);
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
                <span>
                  {match.sourceType === 'live'
                    ? 'Rekaman Live Kamera'
                    : match.sourceType === 'drive'
                      ? 'Tautan Google Drive'
                      : 'Video Unggahan'}
                </span>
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
            {canManageMatch && (
              <button
                type="button"
                onClick={handleToggleEditor}
                className={`min-h-[44px] px-4 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                  editOpen
                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-200'
                    : 'bg-slate-950 hover:bg-slate-800 border-emerald-500/40 text-emerald-300'
                }`}
              >
                <Sparkles className="w-4 h-4 text-emerald-400" />
                Edit &amp; Prompt AI
              </button>
            )}
            {canManageMatch && (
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
            {match.videoId && videoMode === 'server' && (
              <a
                href={`/api/videos/${encodeURIComponent(match.videoId)}/download`}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors"
              >
                <Download className="w-4 h-4 text-emerald-400" />
                Unduh Video HD
              </a>
            )}
            {activeDriveLink && (
              <a
                href={activeDriveLink.url || buildGoogleDriveViewUrl(activeDriveLink.fileId)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors"
              >
                <ExternalLink className="w-4 h-4 text-emerald-400" />
                {effectiveDriveLinks.length > 1
                  ? `Buka Drive (${effectiveDriveLinks.length})`
                  : 'Buka Google Drive'}
              </a>
            )}
            {videoMode === 'cloud' && videoSrc && (
              <a
                href={videoSrc}
                download={`${match.title.replace(/[^a-zA-Z0-9_-]/g, '_') || 'pertandingan'}.mp4`}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors"
              >
                <Download className="w-4 h-4 text-emerald-400" />
                Unduh Preview MP4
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
              onClick={handleShareTogglePanel}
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

        {/* Inline Share Panel: Registered Accounts + Public/Social Links */}
        {shareOpen && (
          <div className="p-4 sm:p-5 rounded-xl bg-slate-950 border border-slate-800 space-y-5">
            {/* Part 1: Share directly with Registered TaktikPitch Accounts */}
            {canManageMatch && (
              <div className="space-y-3 pb-4 border-b border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                    <Users className="w-4 h-4 text-emerald-400" />
                    <span>Bagikan ke Akun Terdaftar TaktikPitch</span>
                  </div>
                  <span className="text-xs text-slate-400 font-mono-tabular">
                    {(match.sharedWithUids || []).length} akun diberi akses
                  </span>
                </div>

                {!auth.currentUser ? (
                  <p className="text-xs text-amber-300">
                    Silakan masuk lewat tombol &ldquo;Masuk Pelatih&rdquo; di kanan atas untuk membagikan laporan ke sesama akun terdaftar.
                  </p>
                ) : (
                  <>
                    <form onSubmit={handleShareByEmail} className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="email"
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder="Masukkan email akun terdaftar (mis. pelatih@gmail.com)"
                        className="flex-1 h-10 px-3.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="submit"
                        disabled={updatingRecipientUid === 'email-lookup' || !emailInput.trim()}
                        className="min-h-[40px] px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Kirim Akses Email
                      </button>
                    </form>

                    {accountShareStatus && (
                      <p className="text-xs text-emerald-300">{accountShareStatus}</p>
                    )}

                    {/* Registered Coaches Directory Picker */}
                    <div className="space-y-2">
                      <p className="text-xs text-slate-400">
                        {loadingCoaches
                          ? 'Memuat daftar akun terdaftar...'
                          : registeredCoaches.length > 0
                            ? 'Pilih langsung dari akun pelatih yang terdaftar:'
                            : 'Belum ada akun terdaftar lain di direktori (gunakan pencarian email di atas).'}
                      </p>
                      {registeredCoaches.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-44 overflow-y-auto pr-1">
                          {registeredCoaches.map((coach) => {
                            const hasAccess = (match.sharedWithUids || []).includes(coach.uid);
                            const isBusy = updatingRecipientUid === coach.uid;
                            return (
                              <div
                                key={coach.uid}
                                className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900 border border-slate-800"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-slate-100 truncate">
                                    {coach.displayName}
                                  </p>
                                  <p className="text-[11px] text-slate-400 truncate">
                                    {coach.clubName || 'Pelatih Terdaftar'}
                                  </p>
                                </div>
                                {hasAccess ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleRevokeAccess(coach.uid)}
                                    className="px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-300 hover:bg-rose-950/60 hover:text-rose-300 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                                  >
                                    <Check className="w-3 h-3" /> Terbagi
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleGrantAccess(coach)}
                                    className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 text-slate-200 text-[11px] font-semibold shrink-0 cursor-pointer transition-colors"
                                  >
                                    {isBusy ? '...' : 'Bagikan'}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Active shared UIDs not in current directory view */}
                    {(match.sharedWithUids || []).length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-[11px] text-slate-400">Akun dengan akses:</span>
                        {(match.sharedWithUids || []).map((uid) => {
                          const found = registeredCoaches.find((c) => c.uid === uid);
                          return (
                            <span
                              key={uid}
                              className="inline-flex items-center gap-1.5 text-[11px] text-slate-200 bg-slate-900 border border-slate-800 px-2.5 py-1 rounded-lg"
                            >
                              <span>{found?.displayName || `Akun ${uid.slice(0, 6)}`}</span>
                              <button
                                type="button"
                                onClick={() => handleRevokeAccess(uid)}
                                aria-label="Cabut akses"
                                className="text-slate-400 hover:text-rose-400 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Part 2: Public Link & Social Media Sharing */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
                      <span>Laporan Privat (Hanya Anda & Akun Terdaftar yang Dipilih)</span>
                    </>
                  )}
                </div>
                <p className="text-xs text-slate-400 font-mono-tabular break-all">{shareUrl}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {canManageMatch && (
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
                {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                  <button
                    type="button"
                    onClick={handleShareSystemSheet}
                    className="min-h-[40px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-100 cursor-pointer"
                  >
                    Lainnya
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Inline Edit & AI Prompt Refinement Studio */}
        {editOpen && !isSharedView && (
          <div className="p-4 sm:p-5 rounded-xl bg-slate-950 border border-emerald-500/30 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-400" />
                <div>
                  <h3 className="text-sm font-bold text-slate-100">
                    Editor Laporan &amp; Prompt Tambahan AI
                  </h3>
                  <p className="text-xs text-slate-400">
                    Perbarui laporan dengan instruksi baru untuk Gemini AI atau koreksi manual.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditTab('ai')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    editTab === 'ai'
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Prompt AI
                </button>
                <button
                  type="button"
                  onClick={() => setEditTab('manual')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    editTab === 'manual'
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit Manual
                </button>
              </div>
            </div>

            {editTab === 'ai' ? (
              <form onSubmit={handleRefineWithAi} className="space-y-4">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-200">
                    Tambahkan Instruksi / Prompt Khusus untuk AI
                  </label>
                  <textarea
                    rows={4}
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder="Contoh: Koreksi nama pemain #10 tim home menjadi Rizky Pratama (Pivot), perketat evaluasi transisi bertahan di babak kedua, dan tambahkan program latihan penyelesaian akhir."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                  <div className="flex flex-wrap gap-2">
                    {[
                      'Fokuskan evaluasi pada kelemahan transisi bertahan & rekomendasi pressing tinggi.',
                      'Perjelas peran dan pergerakan taktis setiap pemain serta sesuaikan rating performa.',
                      'Tambahkan sesi drill bola mati (set-piece) & finishing 1v1 pada program latihan.',
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() =>
                          setAiPrompt((prev) =>
                            prev.trim() ? `${prev.trim()}\n${preset}` : preset
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-300 text-left cursor-pointer transition-colors"
                      >
                        + {preset}
                      </button>
                    ))}
                  </div>
                </div>

                {videoSrc && (
                  <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rescanVideo}
                      onChange={(e) => setRescanVideo(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-900 text-emerald-500 focus:ring-emerald-500"
                    />
                    <span>
                      Sertakan pemindaian ulang frame video agar AI memeriksa ulang visual lapangan
                    </span>
                  </label>
                )}

                {refineError && (
                  <div className="px-3.5 py-2.5 rounded-lg bg-rose-950/60 border border-rose-700/60 text-xs text-rose-200">
                    {refineError}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditOpen(false)}
                    className="min-h-[40px] px-4 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={refiningAi || !aiPrompt.trim()}
                    className="min-h-[40px] px-5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    {refiningAi ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Memperbarui Analisis AI...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        Perbarui Analisis dengan AI
                      </>
                    )}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleSaveManualEdits} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 lg:col-span-1 space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-400">
                      Judul Laporan
                    </label>
                    <input
                      type="text"
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-400">
                      Tim Tuan Rumah &amp; Skor
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={draftHomeTeam}
                        onChange={(e) => setDraftHomeTeam(e.target.value)}
                        className="flex-1 h-10 px-3 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                      />
                      <input
                        type="number"
                        min={0}
                        max={99}
                        value={draftHomeScore}
                        onChange={(e) => setDraftHomeScore(Number(e.target.value))}
                        className="w-16 h-10 px-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-center font-mono-tabular text-slate-100 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-400">
                      Tim Lawan &amp; Skor
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={draftAwayTeam}
                        onChange={(e) => setDraftAwayTeam(e.target.value)}
                        className="flex-1 h-10 px-3 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                      />
                      <input
                        type="number"
                        min={0}
                        max={99}
                        value={draftAwayScore}
                        onChange={(e) => setDraftAwayScore(Number(e.target.value))}
                        className="w-16 h-10 px-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-center font-mono-tabular text-slate-100 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-300">Penguasaan Bola</span>
                    <span className="font-mono-tabular text-emerald-400">
                      {draftHomeTeam || 'Home'} {draftPossessionHome}% · {draftAwayTeam || 'Away'}{' '}
                      {100 - Math.max(0, Math.min(100, draftPossessionHome))}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={draftPossessionHome}
                    onChange={(e) => setDraftPossessionHome(Number(e.target.value))}
                    className="w-full accent-emerald-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-400">
                    Ringkasan Taktik Pertandingan
                  </label>
                  <textarea
                    rows={3}
                    value={draftSummary}
                    onChange={(e) => setDraftSummary(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-emerald-400">
                      Kekuatan {draftHomeTeam || 'Home'} (1 poin per baris)
                    </label>
                    <textarea
                      rows={3}
                      value={draftHomeStrengths}
                      onChange={(e) => setDraftHomeStrengths(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-amber-400">
                      Kelemahan {draftHomeTeam || 'Home'} (1 poin per baris)
                    </label>
                    <textarea
                      rows={3}
                      value={draftHomeWeaknesses}
                      onChange={(e) => setDraftHomeWeaknesses(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-sky-400">
                      Kekuatan {draftAwayTeam || 'Away'} (1 poin per baris)
                    </label>
                    <textarea
                      rows={3}
                      value={draftAwayStrengths}
                      onChange={(e) => setDraftAwayStrengths(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-rose-400">
                      Kelemahan {draftAwayTeam || 'Away'} (1 poin per baris)
                    </label>
                    <textarea
                      rows={3}
                      value={draftAwayWeaknesses}
                      onChange={(e) => setDraftAwayWeaknesses(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                {/* Multiple Google Drive Links Attachment Section */}
                <div className="space-y-2.5 p-3.5 rounded-xl bg-slate-900/70 border border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-emerald-300 flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5" />
                      Tautan Video Google Drive Terkait ({draftDriveLinks.length}/12)
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Tempel 1 atau beberapa link (baris baru) lalu klik Tambah
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <textarea
                      rows={2}
                      value={draftDriveInput}
                      onChange={(e) => setDraftDriveInput(e.target.value)}
                      placeholder="https://drive.google.com/file/d/.../view"
                      className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const parsed = parseMultipleGoogleDriveLinks(
                          draftDriveInput,
                          draftDriveLinks.length
                        );
                        if (parsed.length === 0) return;
                        setDraftDriveLinks((prev) => {
                          const existingIds = new Set(prev.map((l) => l.fileId));
                          const next = [...prev];
                          for (const item of parsed) {
                            if (existingIds.has(item.fileId) || next.length >= 12) continue;
                            existingIds.add(item.fileId);
                            next.push({ ...item, label: `Video Drive ${next.length + 1}` });
                          }
                          return next;
                        });
                        setDraftDriveInput('');
                      }}
                      className="min-h-[40px] px-3.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tambah Link
                    </button>
                  </div>
                  {draftDriveLinks.length > 0 && (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {draftDriveLinks.map((link, idx) => (
                        <div
                          key={link.fileId}
                          className="flex items-center gap-2 p-2 rounded-lg bg-slate-950 border border-slate-800"
                        >
                          <span className="text-[11px] font-mono-tabular text-slate-500 w-6 text-center">
                            #{idx + 1}
                          </span>
                          <input
                            type="text"
                            value={link.label || ''}
                            onChange={(e) =>
                              setDraftDriveLinks((prev) =>
                                prev.map((l) =>
                                  l.fileId === link.fileId
                                    ? { ...l, label: e.target.value.slice(0, 80) }
                                    : l
                                )
                              )
                            }
                            placeholder={`Label video ${idx + 1}`}
                            className="flex-1 h-8 px-2 rounded bg-slate-900 border border-slate-800 text-xs text-slate-100"
                          />
                          <a
                            href={link.url || buildGoogleDriveViewUrl(link.fileId)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-slate-400 hover:text-emerald-400 p-1"
                            title="Buka di Google Drive"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() =>
                              setDraftDriveLinks((prev) =>
                                prev.filter((l) => l.fileId !== link.fileId)
                              )
                            }
                            aria-label="Hapus link Drive"
                            className="text-slate-400 hover:text-rose-400 p-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {draftPlayers.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold text-slate-400">
                      Koreksi Cepat Data Pemain ({draftPlayers.length} pemain)
                    </p>
                    <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                      {draftPlayers.map((p, idx) => (
                        <div
                          key={`${p.team}-${p.playerNumber}-${idx}`}
                          className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 grid grid-cols-12 gap-2 items-center"
                        >
                          <input
                            type="number"
                            min={1}
                            max={99}
                            value={p.playerNumber}
                            onChange={(e) =>
                              updateDraftPlayer(idx, { playerNumber: Number(e.target.value) })
                            }
                            aria-label="Nomor punggung"
                            className="col-span-2 sm:col-span-1 h-8 px-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-center font-mono-tabular text-slate-100"
                          />
                          <input
                            type="text"
                            value={p.name}
                            onChange={(e) => updateDraftPlayer(idx, { name: e.target.value })}
                            placeholder="Nama"
                            className="col-span-6 sm:col-span-3 h-8 px-2 rounded bg-slate-950 border border-slate-800 text-xs text-slate-100"
                          />
                          <input
                            type="text"
                            value={p.position}
                            onChange={(e) => updateDraftPlayer(idx, { position: e.target.value })}
                            placeholder="Posisi"
                            className="col-span-4 sm:col-span-2 h-8 px-2 rounded bg-slate-950 border border-slate-800 text-xs text-slate-100"
                          />
                          <div className="col-span-4 sm:col-span-1 flex items-center gap-1">
                            <span className="text-[10px] text-slate-500">G</span>
                            <input
                              type="number"
                              min={0}
                              value={p.goals}
                              onChange={(e) =>
                                updateDraftPlayer(idx, { goals: Number(e.target.value) })
                              }
                              className="w-full h-8 px-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-center font-mono-tabular text-slate-100"
                            />
                          </div>
                          <div className="col-span-4 sm:col-span-1 flex items-center gap-1">
                            <span className="text-[10px] text-slate-500">A</span>
                            <input
                              type="number"
                              min={0}
                              value={p.assists}
                              onChange={(e) =>
                                updateDraftPlayer(idx, { assists: Number(e.target.value) })
                              }
                              className="w-full h-8 px-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-center font-mono-tabular text-slate-100"
                            />
                          </div>
                          <div className="col-span-4 sm:col-span-1 flex items-center gap-1">
                            <span className="text-[10px] text-slate-500">Rtg</span>
                            <input
                              type="number"
                              min={1}
                              max={10}
                              step={0.1}
                              value={p.rating}
                              onChange={(e) =>
                                updateDraftPlayer(idx, { rating: Number(e.target.value) })
                              }
                              className="w-full h-8 px-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-center font-mono-tabular text-emerald-300"
                            />
                          </div>
                          <input
                            type="text"
                            value={p.movementAnalysis}
                            onChange={(e) =>
                              updateDraftPlayer(idx, { movementAnalysis: e.target.value })
                            }
                            placeholder="Catatan pergerakan"
                            className="col-span-12 sm:col-span-3 h-8 px-2 rounded bg-slate-950 border border-slate-800 text-xs text-slate-300"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {manualError && (
                  <div className="px-3.5 py-2.5 rounded-lg bg-rose-950/60 border border-rose-700/60 text-xs text-rose-200">
                    {manualError}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditOpen(false)}
                    className="min-h-[40px] px-4 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={manualSaving}
                    className="min-h-[40px] px-5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    {manualSaving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Menyimpan...
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4" />
                        Simpan Perubahan Manual
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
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
          <input
            ref={localFileInputRef}
            type="file"
            accept="video/*,.mp4,.mov,.webm,.mkv"
            onChange={handleLocalFallbackFile}
            className="hidden"
          />

          {effectiveDriveLinks.length > 0 && (
            <div className="px-4 py-2.5 bg-slate-950 border-b border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setPlayerView('drive')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      playerView === 'drive'
                        ? 'bg-emerald-500 text-slate-950 font-bold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Preview Google Drive ({effectiveDriveLinks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlayerView('app')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      playerView === 'app'
                        ? 'bg-emerald-500 text-slate-950 font-bold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Pemutar Video HD
                  </button>
                </div>
                {activeDriveLink && (
                  <a
                    href={activeDriveLink.url || buildGoogleDriveViewUrl(activeDriveLink.fileId)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1"
                  >
                    Buka Asli di Drive <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              {playerView === 'drive' && effectiveDriveLinks.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {effectiveDriveLinks.map((link, idx) => {
                    const isActive = activeDriveLink?.fileId === link.fileId;
                    return (
                      <button
                        key={link.fileId}
                        type="button"
                        onClick={() => setActiveDriveId(link.fileId)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                          isActive
                            ? 'bg-emerald-500 text-slate-950 font-bold'
                            : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
                        }`}
                      >
                        {link.label || `Video Drive ${idx + 1}`}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeDriveLink && playerView === 'drive' ? (
            <div className="relative bg-slate-950">
              <iframe
                key={activeDriveLink.fileId}
                src={buildGoogleDrivePreviewUrl(activeDriveLink.fileId)}
                title={activeDriveLink.label || match.title}
                allow="autoplay; fullscreen"
                allowFullScreen
                className="w-full aspect-video bg-slate-950 border-0"
              />
            </div>
          ) : videoMode === 'checking' ? (
            <div className="w-full aspect-video bg-slate-950 flex flex-col items-center justify-center p-6 text-center gap-2">
              <Loader2 className="w-7 h-7 text-emerald-400 animate-spin" />
              <p className="text-xs text-slate-400">Menyiapkan pemutar video lintas perangkat...</p>
            </div>
          ) : videoSrc ? (
            <div className="relative bg-slate-950">
              <video
                key={videoSrc}
                src={videoSrc}
                controls
                playsInline
                preload="metadata"
                crossOrigin={videoMode === 'server' ? 'anonymous' : undefined}
                onError={() => {
                  if (videoMode === 'server') {
                    loadCloudFallback();
                  } else {
                    setVideoMode('unavailable');
                    setVideoSrc(null);
                  }
                }}
                className="w-full aspect-video bg-slate-950 object-contain"
              />
              {videoMode === 'cloud' && (
                <div className="px-4 py-2 bg-slate-950/90 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>
                    Memutar salinan video MP4 adaptif (kompatibel lintas perangkat &amp; browser)
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="w-full aspect-video bg-slate-950 flex flex-col items-center justify-center p-6 text-center space-y-3">
              <Activity className="w-8 h-8 text-slate-600" />
              <div className="space-y-1 max-w-md">
                <p className="text-sm font-semibold text-slate-200">
                  Video belum tersedia di perangkat atau browser ini
                </p>
                <p className="text-xs text-slate-400">
                  {match.videoId
                    ? 'Buka laporan ini sebentar di perangkat pengunggah agar preview cloud otomatis tersinkron, atau pilih berkas video asli dari perangkat Anda.'
                    : 'Analisis ini disimpan tanpa berkas video — laporan taktis & statistik tetap lengkap.'}
                </p>
              </div>
              {match.videoId && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => loadCloudFallback()}
                    className="min-h-[38px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
                    Muat dari Cloud
                  </button>
                  <button
                    type="button"
                    onClick={() => localFileInputRef.current?.click()}
                    className="min-h-[38px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Putar File dari Perangkat
                  </button>
                </div>
              )}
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
