import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { MatchAnalysisRecord } from '../types/tactics';
import { formatBytes, formatDuration } from './videoUtils';

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: {
    finalY: number;
  };
};

const COLORS = {
  slate950: [15, 23, 42] as [number, number, number],
  slate900: [30, 41, 59] as [number, number, number],
  slate700: [51, 65, 85] as [number, number, number],
  slate500: [100, 116, 139] as [number, number, number],
  slate200: [226, 232, 240] as [number, number, number],
  slate100: [241, 245, 249] as [number, number, number],
  slate50: [248, 250, 252] as [number, number, number],
  emerald: [16, 185, 129] as [number, number, number],
  emeraldDark: [5, 150, 105] as [number, number, number],
  emeraldLight: [236, 253, 245] as [number, number, number],
  sky: [14, 165, 233] as [number, number, number],
  skyLight: [240, 249, 255] as [number, number, number],
  amber: [217, 119, 6] as [number, number, number],
  amberLight: [255, 251, 235] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
};

function ensureSpace(doc: JsPdfWithAutoTable, currentY: number, neededMm: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + neededMm > pageHeight - 18) {
    doc.addPage();
    return 24;
  }
  return currentY;
}

function drawSectionHeading(doc: JsPdfWithAutoTable, title: string, subtitle: string, y: number): number {
  const nextY = ensureSpace(doc, y, 16);
  doc.setFillColor(...COLORS.emerald);
  doc.rect(14, nextY, 2.5, 6.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...COLORS.slate950);
  doc.text(title, 19, nextY + 4.5);

  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.slate500);
    doc.text(subtitle, 19, nextY + 9);
    return nextY + 13;
  }
  return nextY + 9;
}

export function generateMatchPdfReport(
  match: MatchAnalysisRecord,
  coachName?: string | null
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const margin = 14;
  const contentWidth = pageWidth - margin * 2; // 182mm
  const createdDate = new Date(match.createdAtMs || Date.now()).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  // =========================================================================
  // PAGE 1 PROFESSIONAL TACTICAL HEADER BANNER
  // =========================================================================
  doc.setFillColor(...COLORS.slate950);
  doc.rect(0, 0, pageWidth, 42, 'F');

  // Top emerald tactical accent stripe
  doc.setFillColor(...COLORS.emerald);
  doc.rect(0, 0, pageWidth, 2.2, 'F');

  // Vector Pitch Emblem on top-left
  doc.setDrawColor(...COLORS.emerald);
  doc.setLineWidth(0.6);
  doc.roundedRect(margin, 8.5, 13, 9, 1.2, 1.2, 'S');
  doc.line(margin + 6.5, 8.5, margin + 6.5, 17.5);
  doc.circle(margin + 6.5, 13, 1.8, 'S');

  // Brand & Document Classification
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...COLORS.white);
  doc.text('TAKTIKPITCH', margin + 16.5, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text('LAPORAN ANALISIS PERTANDINGAN & REKOMENDASI TAKTIK AI', margin + 16.5, 17.3);

  // Match Title inside header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...COLORS.white);
  const titleLines = doc.splitTextToSize(match.title, 118) as string[];
  doc.text(titleLines[0] || match.title, margin, 28);

  // Metadata subtitle line
  const sportLabel = match.sport === 'futsal' ? 'Futsal 5v5' : 'Sepak Bola 11v11';
  const sourceLabel =
    match.sourceType === 'live'
      ? 'Rekaman Live Kamera'
      : match.sourceType === 'drive'
        ? 'Tautan Google Drive'
        : 'Unggahan Video HD';
  const metaLine = `${sportLabel}  ·  ${sourceLabel}  ·  Durasi ${formatDuration(match.durationSeconds)}${
    match.resolutionLabel ? `  ·  ${match.resolutionLabel}` : ''
  }${match.videoSizeBytes > 0 ? ` (${formatBytes(match.videoSizeBytes)})` : ''}`;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(metaLine, margin, 34.5);

  // Right-aligned header info block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.emerald);
  doc.text('DOKUMEN RESMI PELATIH', pageWidth - margin, 12.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(`Tanggal: ${createdDate}`, pageWidth - margin, 17.5, { align: 'right' });
  if (coachName) {
    doc.text(`Pelatih: ${coachName}`, pageWidth - margin, 22, { align: 'right' });
  }
  doc.text(`ID: ${match.id.slice(0, 22)}`, pageWidth - margin, 34.5, { align: 'right' });

  // =========================================================================
  // SCOREBOARD & POSSESSION CARD
  // =========================================================================
  let y = 48;
  doc.setFillColor(...COLORS.slate50);
  doc.setDrawColor(...COLORS.slate200);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, y, contentWidth, 26, 2.5, 2.5, 'FD');

  // Home Team
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.emeraldDark);
  doc.text('TIM TUAN RUMAH', margin + 6, y + 6.5);

  doc.setFontSize(12);
  doc.setTextColor(...COLORS.slate950);
  doc.text(match.homeTeam.slice(0, 26), margin + 6, y + 13);

  // Score Center Pill Box
  const centerX = pageWidth / 2;
  doc.setFillColor(...COLORS.slate950);
  doc.roundedRect(centerX - 18, y + 4.5, 36, 11.5, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...COLORS.white);
  doc.text(`${match.homeScore}  :  ${match.awayScore}`, centerX, y + 12.3, { align: 'center' });

  // Away Team
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.sky);
  doc.text('TIM LAWAN', pageWidth - margin - 6, y + 6.5, { align: 'right' });

  doc.setFontSize(12);
  doc.setTextColor(...COLORS.slate950);
  doc.text(match.awayTeam.slice(0, 26), pageWidth - margin - 6, y + 13, { align: 'right' });

  // Possession Bar
  const barY = y + 19.5;
  const barW = contentWidth - 44;
  const barX = margin + 22;
  const homeWidth = Math.max(5, Math.min(95, match.possessionHome)) * (barW / 100);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.emeraldDark);
  doc.text(`${match.possessionHome}%`, margin + 6, barY + 2.5);

  doc.setTextColor(...COLORS.sky);
  doc.text(`${match.possessionAway}%`, pageWidth - margin - 6, barY + 2.5, { align: 'right' });

  doc.setFillColor(...COLORS.sky);
  doc.roundedRect(barX, barY, barW, 3, 1, 1, 'F');
  doc.setFillColor(...COLORS.emerald);
  doc.roundedRect(barX, barY, homeWidth, 3, 1, 1, 'F');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...COLORS.slate500);
  doc.text('PENGUASAAN BOLA', centerX, barY - 1.2, { align: 'center' });

  y += 33;

  // =========================================================================
  // SECTION 1: RINGKASAN EKSEKUTIF
  // =========================================================================
  y = drawSectionHeading(
    doc,
    '1. Ringkasan Eksekutif Pertandingan',
    'Evaluasi performa menyeluruh berdasarkan pengamatan video dan pola permainan',
    y
  );

  const summaryText = match.summary || 'Ringkasan analisis pertandingan tidak tersedia.';
  const summaryLines = doc.splitTextToSize(summaryText, contentWidth - 10) as string[];
  const summaryBoxH = summaryLines.length * 4.6 + 8;

  y = ensureSpace(doc, y, summaryBoxH);
  doc.setFillColor(...COLORS.slate50);
  doc.setDrawColor(...COLORS.slate200);
  doc.roundedRect(margin, y, contentWidth, summaryBoxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLORS.slate700);
  doc.text(summaryLines, margin + 5, y + 6.5);
  y += summaryBoxH + 8;

  // =========================================================================
  // SECTION 2: KEKUATAN & KELEMAHAN KEDUA TIM
  // =========================================================================
  y = drawSectionHeading(
    doc,
    '2. Analisis Kekuatan & Kelemahan Kedua Tim',
    `Perbandingan taktis ${match.homeTeam} vs ${match.awayTeam}`,
    y
  );

  const swotRows: string[][] = [];
  const maxSwot = Math.max(
    match.homeStrengths.length,
    match.homeWeaknesses.length,
    match.awayStrengths.length,
    match.awayWeaknesses.length,
    1
  );

  for (let i = 0; i < maxSwot; i++) {
    swotRows.push([
      match.homeStrengths[i] ? `+ ${match.homeStrengths[i]}` : '-',
      match.homeWeaknesses[i] ? `! ${match.homeWeaknesses[i]}` : '-',
      match.awayStrengths[i] ? `+ ${match.awayStrengths[i]}` : '-',
      match.awayWeaknesses[i] ? `! ${match.awayWeaknesses[i]}` : '-',
    ]);
  }

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [
      [
        `Kekuatan ${match.homeTeam}`,
        `Kelemahan ${match.homeTeam}`,
        `Kekuatan ${match.awayTeam}`,
        `Kelemahan ${match.awayTeam}`,
      ],
    ],
    body: swotRows,
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 3,
      textColor: COLORS.slate700,
      lineColor: COLORS.slate200,
      lineWidth: 0.2,
      valign: 'top',
    },
    headStyles: {
      fillColor: COLORS.slate900,
      textColor: COLORS.white,
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: COLORS.slate50,
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 9;

  // =========================================================================
  // SECTION 3: REKOMENDASI TAKTIK OTOMATIS
  // =========================================================================
  if (match.tacticalRecommendations.length > 0) {
    y = drawSectionHeading(
      doc,
      '3. Rekomendasi Taktik Otomatis',
      'Penyesuaian formasi, pressing, transisi, dan eksploitasi zona target',
      y
    );

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Fase / Zona', 'Judul Taktik', 'Instruksi Pelaksanaan', 'Dampak yang Diharapkan']],
      body: match.tacticalRecommendations.map((rec) => [
        `${rec.phase}\n(${rec.targetZone})`,
        rec.title,
        rec.instruction,
        rec.expectedImpact,
      ]),
      theme: 'striped',
      styles: {
        fontSize: 8,
        cellPadding: 3,
        textColor: COLORS.slate700,
        valign: 'top',
      },
      headStyles: {
        fillColor: COLORS.emeraldDark,
        textColor: COLORS.white,
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 30, fontStyle: 'bold' },
        1: { cellWidth: 36, fontStyle: 'bold', textColor: COLORS.slate950 },
        2: { cellWidth: 72 },
        3: { cellWidth: 44 },
      },
    });

    y = (doc.lastAutoTable?.finalY ?? y) + 9;
  }

  // =========================================================================
  // SECTION 4: STATISTIK LENGKAP PEMAIN
  // =========================================================================
  if (match.playerStats.length > 0) {
    y = drawSectionHeading(
      doc,
      '4. Statistik Lengkap Pemain',
      'Metrik kontribusi individu, akurasi umpan, intensitas sprint, jarak tempuh, dan rating',
      y
    );

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['#', 'Nama Pemain', 'Tim', 'Posisi', 'Mnt', 'G/A', 'Tmbk', 'Umpan', 'Int/Tkl', 'Spr', 'Jarak', 'Rtg']],
      body: match.playerStats.map((p) => [
        `#${p.playerNumber}`,
        p.name,
        p.team === 'home' ? match.homeTeam.slice(0, 12) : match.awayTeam.slice(0, 12),
        p.position,
        `${p.minutesPlayed}'`,
        `${p.goals}/${p.assists}`,
        `${p.shotsOnTarget}/${p.shots}`,
        `${p.passAccuracy}%`,
        `${p.interceptions}/${p.tackles}`,
        `${p.sprintCount}`,
        `${p.distanceKm.toFixed(1)}km`,
        p.rating.toFixed(1),
      ]),
      theme: 'striped',
      styles: {
        fontSize: 7.5,
        cellPadding: 2.3,
        textColor: COLORS.slate700,
        halign: 'right',
      },
      headStyles: {
        fillColor: COLORS.slate950,
        textColor: COLORS.white,
        fontStyle: 'bold',
        halign: 'right',
      },
      columnStyles: {
        0: { halign: 'left', fontStyle: 'bold', cellWidth: 9 },
        1: { halign: 'left', fontStyle: 'bold', textColor: COLORS.slate950, cellWidth: 30 },
        2: { halign: 'left', cellWidth: 22 },
        3: { halign: 'left', cellWidth: 20 },
        11: { fontStyle: 'bold', textColor: COLORS.amber },
      },
    });

    y = (doc.lastAutoTable?.finalY ?? y) + 9;

    // Detailed Movement Breakdown
    y = drawSectionHeading(
      doc,
      '5. Analisis Detail Pergerakan Setiap Pemain',
      'Evaluasi pergerakan tanpa bola, pressing, dan ruang gerak per individu',
      y
    );

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Pemain', 'Zona Utama', 'Analisis Pergerakan AI']],
      body: match.playerStats.map((p) => [
        `#${p.playerNumber} ${p.name}\n(${p.team === 'home' ? match.homeTeam : match.awayTeam} · ${p.position})`,
        p.primaryZone,
        p.movementAnalysis,
      ]),
      theme: 'grid',
      styles: {
        fontSize: 8,
        cellPadding: 3,
        textColor: COLORS.slate700,
        lineColor: COLORS.slate200,
        valign: 'top',
      },
      headStyles: {
        fillColor: COLORS.slate900,
        textColor: COLORS.white,
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 44, fontStyle: 'bold', textColor: COLORS.slate950 },
        1: { cellWidth: 30 },
        2: { cellWidth: 108 },
      },
    });

    y = (doc.lastAutoTable?.finalY ?? y) + 9;
  }

  // =========================================================================
  // SECTION 6: PERSIAPAN PERTANDINGAN BERIKUTNYA
  // =========================================================================
  if (match.nextMatchPrep.length > 0) {
    y = drawSectionHeading(
      doc,
      '6. Rekomendasi Persiapan Laga Berikutnya',
      'Prioritas perbaikan taktik dan antisipasi strategi calon lawan',
      y
    );

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Prioritas', 'Area Fokus', 'Rencana Aksi', 'Antisipasi Lawan']],
      body: match.nextMatchPrep.map((n) => [
        n.priority,
        n.area,
        n.actionPlan,
        n.opponentCounter,
      ]),
      theme: 'striped',
      styles: {
        fontSize: 8,
        cellPadding: 3,
        textColor: COLORS.slate700,
        valign: 'top',
      },
      headStyles: {
        fillColor: COLORS.slate900,
        textColor: COLORS.white,
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 20, fontStyle: 'bold' },
        1: { cellWidth: 36, fontStyle: 'bold', textColor: COLORS.slate950 },
        2: { cellWidth: 68 },
        3: { cellWidth: 58 },
      },
    });

    y = (doc.lastAutoTable?.finalY ?? y) + 9;
  }

  // =========================================================================
  // SECTION 7: PROGRAM LATIHAN TERKUSTOMISASI
  // =========================================================================
  if (match.trainingProgram.length > 0) {
    y = drawSectionHeading(
      doc,
      '7. Program Latihan Terkustomisasi Tim',
      'Kurikulum latihan berbasis kelemahan dan kebutuhan spesifik dari laga ini',
      y
    );

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Hari & Fokus', 'Sesi Latihan', 'Durasi / Intensitas', 'Deskripsi Drill & Target Pemain']],
      body: match.trainingProgram.map((d) => [
        `${d.day}\n${d.focusArea}`,
        d.sessionTitle,
        `${d.durationMinutes} Menit\n(${d.intensity})`,
        `${d.drillDescription}\nTarget: ${d.targetPlayers}`,
      ]),
      theme: 'striped',
      styles: {
        fontSize: 8,
        cellPadding: 3,
        textColor: COLORS.slate700,
        valign: 'top',
      },
      headStyles: {
        fillColor: COLORS.emeraldDark,
        textColor: COLORS.white,
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 32, fontStyle: 'bold' },
        1: { cellWidth: 36, fontStyle: 'bold', textColor: COLORS.slate950 },
        2: { cellWidth: 28 },
        3: { cellWidth: 86 },
      },
    });

    y = (doc.lastAutoTable?.finalY ?? y) + 9;
  }

  // =========================================================================
  // SECTION 8: LOG MOMEN LIVE (JIKA ADA)
  // =========================================================================
  if (match.liveEvents.length > 0) {
    y = drawSectionHeading(
      doc,
      '8. Catatan Momen Taktik Real-Time',
      'Rekaman instruksi langsung selama pertandingan berlangsung',
      y
    );

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Waktu', 'Formasi & Penguasaan', 'Instruksi Taktik Live', 'Pengamatan Lapangan']],
      body: match.liveEvents.map((ev) => [
        formatDuration(ev.timestampSec),
        `${ev.formationHome} vs ${ev.formationAway} (${ev.possessionEstimateHome}%)`,
        ev.tacticalAlert,
        ev.keyObservation,
      ]),
      theme: 'striped',
      styles: {
        fontSize: 7.5,
        cellPadding: 2.5,
        textColor: COLORS.slate700,
        valign: 'top',
      },
      headStyles: {
        fillColor: COLORS.slate900,
        textColor: COLORS.white,
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 16, fontStyle: 'bold' },
        1: { cellWidth: 34 },
        2: { cellWidth: 62, fontStyle: 'bold', textColor: COLORS.slate950 },
        3: { cellWidth: 70 },
      },
    });
  }

  // =========================================================================
  // RUNNING HEADER (PAGES 2+) & FOOTER (ALL PAGES)
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);

    if (p > 1) {
      doc.setFillColor(...COLORS.slate950);
      doc.rect(0, 0, pageWidth, 14, 'F');
      doc.setFillColor(...COLORS.emerald);
      doc.rect(0, 0, pageWidth, 1.2, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...COLORS.white);
      doc.text('TAKTIKPITCH', margin, 8.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(203, 213, 225);
      doc.text(`${match.homeTeam} vs ${match.awayTeam}  ·  ${createdDate}`, pageWidth - margin, 8.8, {
        align: 'right',
      });
    }

    // Footer on every page
    doc.setDrawColor(...COLORS.slate200);
    doc.setLineWidth(0.25);
    doc.line(margin, pageHeight - 11.5, pageWidth - margin, pageHeight - 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.slate500);
    doc.text(
      `TaktikPitch Tactical Report · ${match.homeTeam} ${match.homeScore}-${match.awayScore} ${match.awayTeam}`,
      margin,
      pageHeight - 6.8
    );
    doc.text(`Halaman ${p} dari ${totalPages}`, pageWidth - margin, pageHeight - 6.8, {
      align: 'right',
    });
  }

  const safeFile = `Laporan_Taktik_${match.homeTeam}_vs_${match.awayTeam}.pdf`
    .replace(/[^a-zA-Z0-9_.-]+/g, '_')
    .replace(/_+/g, '_');
  doc.save(safeFile);
}
