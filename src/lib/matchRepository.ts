import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import {
  db,
  auth,
  handleFirestoreError,
  OperationType,
  isFirestoreQuotaError,
  isFirestoreWriteQuotaBlocked,
  markFirestoreWriteQuotaExceeded,
} from './firebase';
import type {
  DriveVideoLinkItem,
  MatchAnalysisRecord,
  CoachProfile,
  RegisteredCoachEntry,
} from '../types/tactics';

const LOCAL_STORAGE_KEY = 'taktikpitch_local_matches_v1';
const ensuredProfileUids = new Set<string>();

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120) || `match_${Date.now()}`;
}

function clampString(val: string | undefined, max: number): string {
  return (val || '').slice(0, max);
}

function clampStringArray(arr: string[] | undefined, maxItems: number, maxLen = 480): string[] {
  if (!Array.isArray(arr)) return [];
  return arr.slice(0, maxItems).map((item) => String(item).slice(0, maxLen));
}

async function hashEmailSha256(email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  const data = new TextEncoder().encode(normalized);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function ensureCoachProfile(
  userId: string,
  displayName: string,
  email?: string | null
): Promise<CoachProfile> {
  const safeUid = sanitizeId(userId);
  const fallbackProfile: CoachProfile = {
    uid: safeUid,
    displayName: clampString(displayName || 'Pelatih', 100),
    clubName: '',
    sportFocus: 'both',
  };

  if (ensuredProfileUids.has(safeUid) || isFirestoreWriteQuotaBlocked()) {
    return fallbackProfile;
  }

  const ref = doc(db, 'users', safeUid);
  let profile: CoachProfile = fallbackProfile;

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const d = snap.data();
      profile = {
        uid: safeUid,
        displayName: String(d.displayName || displayName),
        clubName: String(d.clubName || ''),
        sportFocus: (d.sportFocus as CoachProfile['sportFocus']) || 'both',
      };
    } else if (!isFirestoreWriteQuotaBlocked()) {
      const payload = {
        uid: safeUid,
        displayName: clampString(displayName || 'Pelatih', 100),
        clubName: '',
        sportFocus: 'both' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      profile = {
        uid: safeUid,
        displayName: payload.displayName,
        clubName: '',
        sportFocus: 'both',
      };
    }
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreWriteQuotaExceeded();
      return profile;
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${safeUid}`);
  }

  // Register non-PII coach directory card ONLY if missing (avoid redundant writes on every reload)
  if (!isFirestoreWriteQuotaBlocked()) {
    const dirRef = doc(db, 'coachDirectory', safeUid);
    try {
      const dirSnap = await getDoc(dirRef);
      if (!dirSnap.exists()) {
        await setDoc(dirRef, {
          uid: safeUid,
          displayName: clampString(profile.displayName || 'Pelatih', 100),
          clubName: clampString(profile.clubName || '', 100),
          sportFocus: profile.sportFocus,
          isDiscoverable: true,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        markFirestoreWriteQuotaExceeded();
        return profile;
      }
      handleFirestoreError(err, OperationType.WRITE, `coachDirectory/${safeUid}`);
    }
  }

  // Register SHA-256 email lookup index ONLY if missing
  if (email && email.includes('@') && !isFirestoreWriteQuotaBlocked()) {
    const emailHash = await hashEmailSha256(email);
    const idxRef = doc(db, 'coachEmailIndex', emailHash);
    try {
      const idxSnap = await getDoc(idxRef);
      if (!idxSnap.exists()) {
        await setDoc(idxRef, {
          uid: safeUid,
          displayName: clampString(profile.displayName || 'Pelatih', 100),
          clubName: clampString(profile.clubName || '', 100),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        markFirestoreWriteQuotaExceeded();
        return profile;
      }
      handleFirestoreError(err, OperationType.WRITE, `coachEmailIndex/${emailHash}`);
    }
  }

  ensuredProfileUids.add(safeUid);
  return profile;
}

export async function updateCoachProfile(profile: CoachProfile): Promise<void> {
  const safeUid = sanitizeId(profile.uid);
  const ref = doc(db, 'users', safeUid);
  try {
    await updateDoc(ref, {
      displayName: clampString(profile.displayName, 100),
      clubName: clampString(profile.clubName, 100),
      sportFocus: profile.sportFocus,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'coachDirectory', safeUid), {
      uid: safeUid,
      displayName: clampString(profile.displayName, 100),
      clubName: clampString(profile.clubName, 100),
      sportFocus: profile.sportFocus,
      isDiscoverable: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${safeUid}`);
  }
}

export async function fetchRegisteredCoaches(): Promise<RegisteredCoachEntry[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const colRef = collection(db, 'coachDirectory');
  try {
    const q = query(colRef, where('isDiscoverable', '==', true), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid || d.id),
          displayName: String(data.displayName || 'Pelatih'),
          clubName: String(data.clubName || ''),
          sportFocus: (data.sportFocus as RegisteredCoachEntry['sportFocus']) || 'both',
          isDiscoverable: data.isDiscoverable !== false,
        };
      })
      .filter((entry) => entry.uid !== user.uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'coachDirectory');
  }
}

export async function fetchAllCoachesForAdmin(): Promise<RegisteredCoachEntry[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const colRef = collection(db, 'coachDirectory');
  try {
    const q = query(colRef, limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid || d.id),
        displayName: String(data.displayName || 'Pelatih'),
        clubName: String(data.clubName || ''),
        sportFocus: (data.sportFocus as RegisteredCoachEntry['sportFocus']) || 'both',
        isDiscoverable: data.isDiscoverable !== false,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'coachDirectory');
  }
}

export async function findRegisteredCoachByEmail(
  email: string
): Promise<RegisteredCoachEntry | null> {
  if (!auth.currentUser || !email.trim().includes('@')) return null;
  const emailHash = await hashEmailSha256(email);
  const path = `coachEmailIndex/${emailHash}`;
  try {
    const snap = await getDoc(doc(db, 'coachEmailIndex', emailHash));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      uid: String(d.uid),
      displayName: String(d.displayName || 'Pelatih'),
      clubName: String(d.clubName || ''),
      sportFocus: 'both',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

function sanitizeRecordArray<T>(arr: T[] | undefined, maxItems: number): T[] {
  if (!Array.isArray(arr)) return [];
  return arr.slice(0, maxItems).map((item) => JSON.parse(JSON.stringify(item)) as T);
}

function sanitizeIdList(arr: string[] | undefined, maxItems = 25): string[] {
  if (!Array.isArray(arr)) return [];
  const unique = new Set<string>();
  for (const item of arr) {
    const clean = String(item).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    if (clean) unique.add(clean);
    if (unique.size >= maxItems) break;
  }
  return Array.from(unique);
}

function sanitizeDriveLinks(
  links: DriveVideoLinkItem[] | undefined,
  fallbackId?: string,
  fallbackUrl?: string
): DriveVideoLinkItem[] {
  const out: DriveVideoLinkItem[] = [];
  const seen = new Set<string>();
  if (Array.isArray(links)) {
    for (const item of links) {
      const fileId = String(item?.fileId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
      if (!fileId || seen.has(fileId)) continue;
      seen.add(fileId);
      const url = clampString(
        item?.url || `https://drive.google.com/file/d/${fileId}/view`,
        500
      );
      const label = clampString(item?.label || `Video Drive ${out.length + 1}`, 80);
      out.push({ fileId, url, label });
      if (out.length >= 12) break;
    }
  }
  const fbId = String(fallbackId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (out.length === 0 && fbId) {
    out.push({
      fileId: fbId,
      url: clampString(fallbackUrl || `https://drive.google.com/file/d/${fbId}/view`, 500),
      label: 'Video Google Drive 1',
    });
  }
  return out;
}

function toFirestoreMatchPayload(match: MatchAnalysisRecord, ownerId: string, isCreate: boolean) {
  const base = {
    isPublic: Boolean(match.isPublic),
    sharedWithUids: sanitizeIdList(match.sharedWithUids, 25),
    title: clampString(match.title || `${match.homeTeam} vs ${match.awayTeam}`, 140),
    sport: match.sport === 'football' ? 'football' : 'futsal',
    homeTeam: clampString(match.homeTeam || 'Tim Home', 80),
    awayTeam: clampString(match.awayTeam || 'Tim Away', 80),
    homeScore: Math.max(0, Math.min(99, Math.round(Number(match.homeScore) || 0))),
    awayScore: Math.max(0, Math.min(99, Math.round(Number(match.awayScore) || 0))),
    durationSeconds: Math.max(0, Math.min(86400, Math.round(Number(match.durationSeconds) || 0))),
    videoId: clampString(match.videoId, 128),
    videoMimeType: clampString(match.videoMimeType, 64),
    videoSizeBytes: Math.max(0, Number(match.videoSizeBytes) || 0),
    resolutionLabel: clampString(match.resolutionLabel || 'HD 1080p', 32),
    possessionHome: Math.max(0, Math.min(100, Math.round(Number(match.possessionHome) || 50))),
    possessionAway: Math.max(0, Math.min(100, Math.round(Number(match.possessionAway) || 50))),
    summary: clampString(match.summary, 3900),
    homeStrengths: clampStringArray(match.homeStrengths, 8),
    homeWeaknesses: clampStringArray(match.homeWeaknesses, 8),
    awayStrengths: clampStringArray(match.awayStrengths, 8),
    awayWeaknesses: clampStringArray(match.awayWeaknesses, 8),
    tacticalRecommendations: sanitizeRecordArray(match.tacticalRecommendations, 14),
    nextMatchPrep: sanitizeRecordArray(match.nextMatchPrep, 14),
    trainingProgram: sanitizeRecordArray(match.trainingProgram, 14),
    playerStats: sanitizeRecordArray(match.playerStats, 24),
    liveEvents: sanitizeRecordArray(match.liveEvents, 50),
    cloudPreviewChunks: Math.max(0, Math.min(24, Math.round(Number(match.cloudPreviewChunks) || 0))),
    cloudPreviewMimeType: clampString(match.cloudPreviewMimeType || 'video/mp4', 64),
    driveLinks: sanitizeDriveLinks(match.driveLinks, match.driveFileId, match.driveUrl),
    driveFileId: clampString(
      (match.driveLinks?.[0]?.fileId || match.driveFileId || ''),
      128
    ),
    driveUrl: clampString(
      (match.driveLinks?.[0]?.url || match.driveUrl || ''),
      500
    ),
    lastAiPrompt: clampString(match.lastAiPrompt || '', 2000),
    updatedAt: serverTimestamp(),
  };

  if (isCreate) {
    return {
      ...base,
      sourceType:
        match.sourceType === 'live'
          ? 'live'
          : match.sourceType === 'drive'
            ? 'drive'
            : 'upload',
      ownerId: sanitizeId(ownerId),
      createdAt: serverTimestamp(),
    };
  }
  return base;
}

export async function saveMatchRecord(match: MatchAnalysisRecord): Promise<MatchAnalysisRecord> {
  saveLocalMatch(match);

  const user = auth.currentUser;
  if (!user || isFirestoreWriteQuotaBlocked()) {
    return match;
  }

  const safeId = sanitizeId(match.id);
  const docRef = doc(db, 'matches', safeId);

  try {
    const existing = await getDoc(docRef);
    if (existing.exists()) {
      const existingOwner = existing.data()?.ownerId;
      if (existingOwner !== user.uid) {
        throw new Error('Laporan ini dimiliki oleh akun lain sehingga tidak dapat diubah.');
      }
      const payload = toFirestoreMatchPayload(match, user.uid, false);
      await updateDoc(docRef, payload);
    } else {
      const payload = toFirestoreMatchPayload(match, user.uid, true);
      await setDoc(docRef, payload);
    }
    const synced = { ...match, id: safeId, ownerId: user.uid };
    saveLocalMatch(synced);
    return synced;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreWriteQuotaExceeded();
      return match;
    }
    if (err instanceof Error && err.message.includes('dimiliki oleh akun lain')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `matches/${safeId}`);
  }
}

export async function syncLocalMatchesToCloud(userId: string): Promise<void> {
  if (isFirestoreWriteQuotaBlocked()) return;
  const local = loadLocalMatches();
  const unsynced = local.filter((m) => !m.ownerId || m.ownerId === 'local');
  for (const item of unsynced) {
    if (isFirestoreWriteQuotaBlocked()) break;
    try {
      await saveMatchRecord({ ...item, ownerId: userId });
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        markFirestoreWriteQuotaExceeded();
        break;
      }
      // Skip individual sync errors
    }
  }
}

export async function toggleMatchPublicShare(matchId: string, isPublic: boolean): Promise<void> {
  const local = loadLocalMatches();
  const updatedLocal = local.map((m) => (m.id === matchId ? { ...m, isPublic } : m));
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updatedLocal));

  const user = auth.currentUser;
  if (!user || isFirestoreWriteQuotaBlocked()) return;
  const safeId = sanitizeId(matchId);
  const docRef = doc(db, 'matches', safeId);
  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      const localMatch = updatedLocal.find((m) => sanitizeId(m.id) === safeId);
      if (localMatch) {
        await saveMatchRecord({ ...localMatch, isPublic });
      }
      return;
    }
    if (snap.data()?.ownerId !== user.uid) {
      throw new Error('Hanya pemilik laporan yang dapat mengubah pengaturan tautan publik.');
    }
    await updateDoc(docRef, {
      isPublic,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreWriteQuotaExceeded();
      throw new Error('Kuota tulis harian gratis Firestore tercapai; perubahan disimpan di perangkat.');
    }
    if (err instanceof Error && err.message.includes('Hanya pemilik laporan')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `matches/${safeId}`);
  }
}

export async function updateMatchSharedWithUids(
  match: MatchAnalysisRecord,
  sharedWithUids: string[]
): Promise<MatchAnalysisRecord> {
  const cleanUids = sanitizeIdList(sharedWithUids, 25);
  const updatedLocalMatch = { ...match, sharedWithUids: cleanUids };
  saveLocalMatch(updatedLocalMatch);

  const user = auth.currentUser;
  if (!user || isFirestoreWriteQuotaBlocked()) return updatedLocalMatch;

  const safeId = sanitizeId(match.id);
  const docRef = doc(db, 'matches', safeId);
  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      const created = await saveMatchRecord(updatedLocalMatch);
      return created;
    }
    if (snap.data()?.ownerId !== user.uid) {
      throw new Error('Hanya pemilik laporan yang dapat mengatur daftar akses akun.');
    }
    await updateDoc(docRef, {
      sharedWithUids: cleanUids,
      updatedAt: serverTimestamp(),
    });
    return { ...updatedLocalMatch, ownerId: user.uid };
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreWriteQuotaExceeded();
      throw new Error('Kuota tulis harian gratis Firestore tercapai; akses Cloud belum dapat diperbarui hari ini.');
    }
    if (err instanceof Error && err.message.includes('Hanya pemilik laporan')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `matches/${safeId}`);
  }
}

export async function deleteMatchRecord(matchId: string): Promise<void> {
  const local = loadLocalMatches().filter((m) => m.id !== matchId);
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(local));

  if (!auth.currentUser || isFirestoreWriteQuotaBlocked()) return;
  const safeId = sanitizeId(matchId);
  try {
    await deleteDoc(doc(db, 'matches', safeId));
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreWriteQuotaExceeded();
      return;
    }
    handleFirestoreError(err, OperationType.DELETE, `matches/${safeId}`);
  }
}

function docToMatchRecord(id: string, d: Record<string, unknown>): MatchAnalysisRecord {
  const created = d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now();
  return {
    id,
    ownerId: String(d.ownerId || ''),
    sharedWithUids: Array.isArray(d.sharedWithUids) ? (d.sharedWithUids as string[]) : [],
    isPublic: Boolean(d.isPublic),
    title: String(d.title || 'Pertandingan'),
    sport: d.sport === 'football' ? 'football' : 'futsal',
    sourceType:
      d.sourceType === 'live'
        ? 'live'
        : d.sourceType === 'drive'
          ? 'drive'
          : 'upload',
    homeTeam: String(d.homeTeam || 'Tim Home'),
    awayTeam: String(d.awayTeam || 'Tim Away'),
    homeScore: Number(d.homeScore || 0),
    awayScore: Number(d.awayScore || 0),
    durationSeconds: Number(d.durationSeconds || 0),
    videoId: String(d.videoId || ''),
    videoMimeType: String(d.videoMimeType || ''),
    videoSizeBytes: Number(d.videoSizeBytes || 0),
    resolutionLabel: String(d.resolutionLabel || 'HD 1080p'),
    possessionHome: Number(d.possessionHome || 50),
    possessionAway: Number(d.possessionAway || 50),
    summary: String(d.summary || ''),
    homeStrengths: Array.isArray(d.homeStrengths) ? (d.homeStrengths as string[]) : [],
    homeWeaknesses: Array.isArray(d.homeWeaknesses) ? (d.homeWeaknesses as string[]) : [],
    awayStrengths: Array.isArray(d.awayStrengths) ? (d.awayStrengths as string[]) : [],
    awayWeaknesses: Array.isArray(d.awayWeaknesses) ? (d.awayWeaknesses as string[]) : [],
    tacticalRecommendations: Array.isArray(d.tacticalRecommendations)
      ? (d.tacticalRecommendations as MatchAnalysisRecord['tacticalRecommendations'])
      : [],
    nextMatchPrep: Array.isArray(d.nextMatchPrep)
      ? (d.nextMatchPrep as MatchAnalysisRecord['nextMatchPrep'])
      : [],
    trainingProgram: Array.isArray(d.trainingProgram)
      ? (d.trainingProgram as MatchAnalysisRecord['trainingProgram'])
      : [],
    playerStats: Array.isArray(d.playerStats)
      ? (d.playerStats as MatchAnalysisRecord['playerStats'])
      : [],
    liveEvents: Array.isArray(d.liveEvents)
      ? (d.liveEvents as MatchAnalysisRecord['liveEvents'])
      : [],
    cloudPreviewChunks: Number(d.cloudPreviewChunks || 0),
    cloudPreviewMimeType: String(d.cloudPreviewMimeType || 'video/mp4'),
    driveFileId: String(d.driveFileId || ''),
    driveUrl: String(d.driveUrl || ''),
    driveLinks: sanitizeDriveLinks(
      Array.isArray(d.driveLinks) ? (d.driveLinks as DriveVideoLinkItem[]) : undefined,
      String(d.driveFileId || ''),
      String(d.driveUrl || '')
    ),
    lastAiPrompt: String(d.lastAiPrompt || ''),
    createdAtMs: created,
  };
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const sub = bytes.subarray(i, i + step);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const len = binary.length;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/**
 * Cross-device video streaming is served directly via `/api/videos/:videoId/stream`
 * and `/api/videos/:videoId/cloud-preview` on the app server rather than storing
 * large Base64 chunks inside Firestore (which exhausts daily write unit quotas).
 */
export async function syncCloudPreviewToMatch(
  match: MatchAnalysisRecord
): Promise<MatchAnalysisRecord> {
  return match;
}

/**
 * Retrieves cross-device MP4 preview chunks from Firestore and assembles a playable Blob URL.
 */
export async function fetchCloudPreviewBlobUrl(matchId: string): Promise<string | null> {
  const safeId = sanitizeId(matchId);
  const chunksCol = collection(db, 'matches', safeId, 'videoChunks');
  try {
    const snap = await getDocs(query(chunksCol, limit(24)));
    if (snap.empty) return null;

    const sorted = snap.docs
      .map((d) => d.data() as { index?: number; data?: string })
      .filter((item) => typeof item.data === 'string' && item.data.length > 0)
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));

    if (sorted.length === 0) return null;
    const arrays = sorted.map((item) => base64ToUint8(item.data!));
    const blob = new Blob(arrays as unknown as BlobPart[], { type: 'video/mp4' });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export async function fetchCoachMatches(): Promise<MatchAnalysisRecord[]> {
  const local = loadLocalMatches();
  const user = auth.currentUser;
  if (!user) return local;

  const colRef = collection(db, 'matches');
  try {
    const q = query(colRef, where('ownerId', '==', user.uid), limit(40));
    const snap = await getDocs(q);
    const remote = snap.docs.map((docSnap) => docToMatchRecord(docSnap.id, docSnap.data()));
    const remoteIds = new Set(remote.map((r) => r.id));
    const merged = [...remote, ...local.filter((l) => !remoteIds.has(l.id) && l.ownerId === 'local')];
    return merged.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'matches');
  }
}

export async function fetchSharedWithMeMatches(): Promise<MatchAnalysisRecord[]> {
  const user = auth.currentUser;
  if (!user) return [];

  const colRef = collection(db, 'matches');
  try {
    const q = query(colRef, where('sharedWithUids', 'array-contains', user.uid), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => docToMatchRecord(docSnap.id, docSnap.data()))
      .filter((m) => m.ownerId !== user.uid)
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'matches');
  }
}

export async function fetchSharedMatchById(matchId: string): Promise<MatchAnalysisRecord | null> {
  const safeId = sanitizeId(matchId);
  const localMatch = loadLocalMatches().find((m) => m.id === safeId);
  try {
    const snap = await getDoc(doc(db, 'matches', safeId));
    if (snap.exists()) {
      return docToMatchRecord(snap.id, snap.data());
    }
    return localMatch || null;
  } catch (err) {
    if (localMatch) return localMatch;
    handleFirestoreError(err, OperationType.GET, `matches/${safeId}`);
  }
}

export function loadLocalMatches(): MatchAnalysisRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalMatch(match: MatchAnalysisRecord): void {
  const existing = loadLocalMatches();
  const filtered = existing.filter((m) => m.id !== match.id);
  const updated = [{ ...match, createdAtMs: match.createdAtMs || Date.now() }, ...filtered].slice(0, 30);
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
}
