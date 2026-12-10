import React from 'react';
import type { PlayerMovementVector, PlayerMatchStat, SportType } from '../types/tactics';

interface TacticalPitchSvgProps {
  sport: SportType;
  homeTeam: string;
  awayTeam: string;
  liveMovements?: PlayerMovementVector[];
  playerStats?: PlayerMatchStat[];
  selectedPlayerNumber?: number | null;
  onSelectPlayer?: (player: PlayerMatchStat) => void;
  compact?: boolean;
}

export const TacticalPitchSvg: React.FC<TacticalPitchSvgProps> = ({
  sport,
  homeTeam,
  awayTeam,
  liveMovements = [],
  playerStats = [],
  selectedPlayerNumber,
  onSelectPlayer,
  compact = false,
}) => {
  const isFutsal = sport === 'futsal';

  return (
    <div className="w-full">
      <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-slate-200 font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" />
            {homeTeam}
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5 text-slate-200 font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" />
            {awayTeam}
          </span>
        </div>
        <span>{isFutsal ? 'Lapangan Futsal 40×20m' : 'Lapangan Sepak Bola 105×68m'}</span>
      </div>

      <div
        className={`relative w-full overflow-hidden rounded-xl border border-slate-800 ${
          isFutsal ? 'bg-[#0b2538]' : 'bg-[#0b291d]'
        } ${compact ? 'aspect-[2/1]' : 'aspect-[16/10]'}`}
      >
        <svg viewBox="0 0 100 64" className="w-full h-full select-none" aria-label="Peta Taktik Lapangan">
          <defs>
            <marker id="arrow-home" markerWidth="4" markerHeight="4" refX="3" refY="2" orient="auto">
              <path d="M0,0 L4,2 L0,4 Z" fill="#34d399" />
            </marker>
            <marker id="arrow-away" markerWidth="4" markerHeight="4" refX="3" refY="2" orient="auto">
              <path d="M0,0 L4,2 L0,4 Z" fill="#38bdf8" />
            </marker>
          </defs>

          {/* Subtle turf stripes */}
          {!isFutsal &&
            [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
              <rect
                key={i}
                x={i * 10}
                y={0}
                width={10}
                height={64}
                fill={i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'transparent'}
              />
            ))}

          {/* Outer pitch boundary */}
          <rect
            x="4"
            y="4"
            width="92"
            height="56"
            fill="none"
            stroke="rgba(255,255,255,0.35)"
            strokeWidth="0.45"
          />

          {/* Halfway line & center circle */}
          <line x1="50" y1="4" x2="50" y2="60" stroke="rgba(255,255,255,0.32)" strokeWidth="0.4" />
          <circle cx="50" cy="32" r={isFutsal ? 7.5 : 9} fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="0.4" />
          <circle cx="50" cy="32" r="0.8" fill="rgba(255,255,255,0.55)" />

          {/* Penalty areas */}
          {isFutsal ? (
            <>
              {/* Futsal D-arcs */}
              <path
                d="M 4 19 A 13 13 0 0 1 4 45"
                fill="none"
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="0.45"
              />
              <path
                d="M 96 19 A 13 13 0 0 0 96 45"
                fill="none"
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="0.45"
              />
              <circle cx="15" cy="32" r="0.6" fill="rgba(255,255,255,0.5)" />
              <circle cx="85" cy="32" r="0.6" fill="rgba(255,255,255,0.5)" />
              <circle cx="24" cy="32" r="0.55" fill="rgba(255,255,255,0.4)" />
              <circle cx="76" cy="32" r="0.55" fill="rgba(255,255,255,0.4)" />
            </>
          ) : (
            <>
              <rect x="4" y="15" width="14" height="34" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.4" />
              <rect x="4" y="23" width="5.5" height="18" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.4" />
              <rect x="82" y="15" width="14" height="34" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.4" />
              <rect x="90.5" y="23" width="5.5" height="18" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.4" />
              <circle cx="13.5" cy="32" r="0.6" fill="rgba(255,255,255,0.5)" />
              <circle cx="86.5" cy="32" r="0.6" fill="rgba(255,255,255,0.5)" />
            </>
          )}

          {/* Live movement vectors */}
          {liveMovements.map((m) => {
            const px = 4 + (Math.max(0, Math.min(100, m.x)) / 100) * 92;
            const py = 4 + (Math.max(0, Math.min(100, m.y)) / 100) * 56;
            const tx = Math.max(5, Math.min(95, px + (m.dx || 0) * 0.6));
            const ty = Math.max(5, Math.min(59, py + (m.dy || 0) * 0.45));
            const isHome = m.team === 'home';
            const fill = isHome ? '#10b981' : '#0ea5e9';
            const stroke = isHome ? '#6ee7b7' : '#7dd3fc';
            const hasVector = Math.abs(m.dx) > 1 || Math.abs(m.dy) > 1;

            return (
              <g key={m.id}>
                {hasVector && (
                  <line
                    x1={px}
                    y1={py}
                    x2={tx}
                    y2={ty}
                    stroke={stroke}
                    strokeWidth="0.65"
                    strokeDasharray={m.speedTag === 'sprint' ? undefined : '1.4 1'}
                    markerEnd={isHome ? 'url(#arrow-home)' : 'url(#arrow-away)'}
                  />
                )}
                {m.speedTag === 'sprint' && (
                  <circle cx={px} cy={py} r="3.4" fill="none" stroke={stroke} strokeWidth="0.3" strokeOpacity="0.55" />
                )}
                <circle cx={px} cy={py} r="2.3" fill={fill} stroke="#020617" strokeWidth="0.4" />
                <text
                  x={px}
                  y={py + 0.8}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="1.9"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {m.label.slice(0, 3)}
                </text>
              </g>
            );
          })}

          {/* Match report player positions */}
          {liveMovements.length === 0 &&
            playerStats.map((p, idx) => {
              const px = 4 + (Math.max(4, Math.min(96, p.pitchX || 50)) / 100) * 92;
              const py = 4 + (Math.max(4, Math.min(96, p.pitchY || 50)) / 100) * 56;
              const isHome = p.team === 'home';
              const isSelected = selectedPlayerNumber === p.playerNumber;
              return (
                <g
                  key={`${p.team}-${p.playerNumber}-${idx}`}
                  onClick={() => onSelectPlayer?.(p)}
                  className={onSelectPlayer ? 'cursor-pointer' : undefined}
                >
                  {isSelected && (
                    <circle cx={px} cy={py} r="4.1" fill="none" stroke="#f59e0b" strokeWidth="0.5" />
                  )}
                  <circle
                    cx={px}
                    cy={py}
                    r={isSelected ? '2.8' : '2.4'}
                    fill={isHome ? '#10b981' : '#0ea5e9'}
                    stroke={isSelected ? '#ffffff' : '#020617'}
                    strokeWidth={isSelected ? '0.55' : '0.4'}
                  />
                  <text
                    x={px}
                    y={py + 0.85}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize="2"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {p.playerNumber}
                  </text>
                </g>
              );
            })}
        </svg>
      </div>
    </div>
  );
};
