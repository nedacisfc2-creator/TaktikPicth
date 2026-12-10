export type SportType = 'futsal' | 'football';
export type CaptureSourceType = 'live' | 'upload' | 'drive';

export interface PlayerMovementVector {
  id: string;
  label: string;
  team: 'home' | 'away';
  x: number; // 0-100 pitch X
  y: number; // 0-100 pitch Y
  dx: number; // velocity vector X (-25..25)
  dy: number; // velocity vector Y (-25..25)
  role: string;
  action: string;
  speedTag: 'sprint' | 'jog' | 'hold';
}

export interface LiveTacticalUpdate {
  timestampSec: number;
  tacticalAlert: string;
  urgency: 'normal' | 'warning' | 'critical';
  formationHome: string;
  formationAway: string;
  possessionEstimateHome: number;
  momentum: 'home' | 'away' | 'balanced';
  keyObservation: string;
  recommendedAction: string;
  detectedScoreHome?: number;
  detectedScoreAway?: number;
  goalDetectedTeam?: 'home' | 'away' | 'none';
  playerMovements: PlayerMovementVector[];
}

export interface TacticalRecommendation {
  phase: string;
  title: string;
  instruction: string;
  targetZone: string;
  expectedImpact: string;
}

export interface NextMatchPrepItem {
  priority: 'Tinggi' | 'Sedang' | 'Utama';
  area: string;
  actionPlan: string;
  opponentCounter: string;
}

export interface TrainingDrill {
  day: string;
  sessionTitle: string;
  focusArea: string;
  durationMinutes: number;
  intensity: 'Tinggi' | 'Sedang' | 'Pemulihan';
  drillDescription: string;
  targetPlayers: string;
}

export interface PlayerMatchStat {
  playerNumber: number;
  name: string;
  team: 'home' | 'away';
  position: string;
  minutesPlayed: number;
  goals: number;
  assists: number;
  shots: number;
  shotsOnTarget: number;
  passesCompleted: number;
  passAccuracy: number;
  interceptions: number;
  tackles: number;
  sprintCount: number;
  distanceKm: number;
  rating: number;
  primaryZone: string;
  movementAnalysis: string;
  pitchX: number;
  pitchY: number;
}

export interface DriveVideoLinkItem {
  fileId: string;
  url: string;
  label?: string;
}

export interface MatchAnalysisRecord {
  id: string;
  ownerId: string;
  sharedWithUids?: string[];
  isPublic: boolean;
  title: string;
  sport: SportType;
  sourceType: CaptureSourceType;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  durationSeconds: number;
  videoId: string;
  videoMimeType: string;
  videoSizeBytes: number;
  resolutionLabel: string;
  possessionHome: number;
  possessionAway: number;
  summary: string;
  homeStrengths: string[];
  homeWeaknesses: string[];
  awayStrengths: string[];
  awayWeaknesses: string[];
  tacticalRecommendations: TacticalRecommendation[];
  nextMatchPrep: NextMatchPrepItem[];
  trainingProgram: TrainingDrill[];
  playerStats: PlayerMatchStat[];
  liveEvents: LiveTacticalUpdate[];
  cloudPreviewChunks?: number;
  cloudPreviewMimeType?: string;
  driveFileId?: string;
  driveUrl?: string;
  driveLinks?: DriveVideoLinkItem[];
  lastAiPrompt?: string;
  createdAtMs?: number;
}

export interface CoachProfile {
  uid: string;
  displayName: string;
  clubName: string;
  sportFocus: 'futsal' | 'football' | 'both';
}

export interface RegisteredCoachEntry {
  uid: string;
  displayName: string;
  clubName: string;
  sportFocus: 'futsal' | 'football' | 'both';
  isDiscoverable?: boolean;
}

export interface LineupPlayer {
  number: string;
  name: string;
  position: string;
  isStarter: boolean;
}

export interface TeamLineup {
  homeJerseyColor: string;
  awayJerseyColor: string;
  homePlayers: LineupPlayer[];
  awayPlayers: LineupPlayer[];
}

export interface AppPublicSettings {
  appName: string;
  appTagline: string;
  logoDataUrl: string;
  maxUploadSizeMb: number;
  liveAiIntervalSec: number;
  allowPublicSharing: boolean;
  defaultQuality: '1080p' | '720p';
}
