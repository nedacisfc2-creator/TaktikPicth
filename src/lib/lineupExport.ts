import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { SportType, TeamLineup } from '../types/tactics';

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: {
    finalY: number;
  };
};

function sanitizeSlug(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 40) || 'tim';
}

export function downloadLineupPdf(
  sport: SportType,
  homeTeam: string,
  awayTeam: string,
  lineup: TeamLineup,
  brandName = 'TaktikPitch'
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as JsPdfWithAutoTable;
  const pageWidth = doc.internal.pageSize.getWidth();
  const sportLabel = sport === 'football' ? 'SEPAK BOLA (11v11)' : 'FUTSAL (5v5)';

  // Dark tactical header banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 42, 'F');
  doc.setFillColor(16, 185, 129);
  doc.rect(0, 42, pageWidth, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(255, 255, 255);
  doc.text(brandName.toUpperCase(), 14, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  doc.text('DAFTAR SUSUNAN PEMAIN (DSP) & PANDUAN DETEKSI KAMERA AI', 14, 21.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(16, 185, 129);
  doc.text(`${homeTeam || 'Tim Home'}  vs  ${awayTeam || 'Tim Away'}`, 14, 32);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(`${sportLabel}  ·  Dicetak ${new Date().toLocaleDateString('id-ID')}`, 14, 37.5);

  let y = 52;

  // Home section
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`TIM TUAN RUMAH (HOME): ${homeTeam || 'Tim Home'}`, 14, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Warna Kostum / Jersey: ${lineup.homeJerseyColor || '-'}`, 14, y + 5.5);

  autoTable(doc, {
    startY: y + 8.5,
    head: [['No.', 'Nama Lengkap Pemain', 'Posisi / Peran', 'Status']],
    body:
      lineup.homePlayers.length > 0
        ? lineup.homePlayers.map((p) => [
            p.number ? `#${p.number}` : '-',
            p.name || 'Pemain',
            p.position || '-',
            p.isStarter ? 'Starter' : 'Cadangan',
          ])
        : [['-', 'Belum ada pemain terdaftar', '-', '-']],
    theme: 'grid',
    headStyles: { fillColor: [5, 150, 105], textColor: [255, 255, 255], fontSize: 9 },
    styles: { fontSize: 9, cellPadding: 2.8, textColor: [30, 41, 59] },
    columnStyles: { 0: { cellWidth: 18, halign: 'center', fontStyle: 'bold' }, 3: { cellWidth: 28 } },
    margin: { left: 14, right: 14 },
  });

  y = (doc.lastAutoTable?.finalY ?? y + 35) + 12;

  // Away section
  if (y > 225) {
    doc.addPage();
    y = 20;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`TIM LAWAN (AWAY): ${awayTeam || 'Tim Away'}`, 14, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Warna Kostum / Jersey: ${lineup.awayJerseyColor || '-'}`, 14, y + 5.5);

  autoTable(doc, {
    startY: y + 8.5,
    head: [['No.', 'Nama Lengkap Pemain', 'Posisi / Peran', 'Status']],
    body:
      lineup.awayPlayers.length > 0
        ? lineup.awayPlayers.map((p) => [
            p.number ? `#${p.number}` : '-',
            p.name || 'Pemain',
            p.position || '-',
            p.isStarter ? 'Starter' : 'Cadangan',
          ])
        : [['-', 'Belum ada pemain terdaftar', '-', '-']],
    theme: 'grid',
    headStyles: { fillColor: [14, 116, 144], textColor: [255, 255, 255], fontSize: 9 },
    styles: { fontSize: 9, cellPadding: 2.8, textColor: [30, 41, 59] },
    columnStyles: { 0: { cellWidth: 18, halign: 'center', fontStyle: 'bold' }, 3: { cellWidth: 28 } },
    margin: { left: 14, right: 14 },
  });

  const footerY = Math.min(282, (doc.lastAutoTable?.finalY ?? 240) + 12);
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Catatan: Lembar ini digunakan bersama sistem kamera live AI untuk mempercepat pengenalan nomor punggung dan warna kostum.',
    14,
    footerY
  );

  const fileName = `DSP_${sanitizeSlug(homeTeam)}_vs_${sanitizeSlug(awayTeam)}.pdf`;
  doc.save(fileName);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function downloadLineupImagePng(
  sport: SportType,
  homeTeam: string,
  awayTeam: string,
  lineup: TeamLineup,
  brandName = 'TaktikPitch'
): Promise<void> {
  const width = 1600;
  const maxRows = Math.max(lineup.homePlayers.length, lineup.awayPlayers.length, 5);
  const rowHeight = 50;
  const height = Math.max(980, 380 + maxRows * rowHeight);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background
  ctx.fillStyle = '#020617';
  ctx.fillRect(0, 0, width, height);

  // Header Banner
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, 160);
  ctx.fillStyle = '#10b981';
  ctx.fillRect(0, 160, width, 4);

  ctx.fillStyle = '#10b981';
  ctx.font = 'bold 22px Inter, system-ui, sans-serif';
  ctx.fillText(`${brandName.toUpperCase()}  ·  DAFTAR SUSUNAN PEMAIN`, 64, 52);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px Inter, system-ui, sans-serif';
  ctx.fillText(`${homeTeam || 'Tim Home'}   vs   ${awayTeam || 'Tim Away'}`, 64, 108);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 20px Inter, system-ui, sans-serif';
  const sportText = sport === 'football' ? 'Sepak Bola 11v11' : 'Futsal 5v5';
  ctx.fillText(
    `${sportText}  ·  Referensi Deteksi Pemain & Warna Kostum  ·  ${new Date().toLocaleDateString('id-ID')}`,
    64,
    140
  );

  const colW = 716;
  const colTop = 200;
  const colH = height - 250;

  // Draw Home Column Card
  drawRoundedRect(ctx, 64, colTop, colW, colH, 20);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Draw Away Column Card
  drawRoundedRect(ctx, 820, colTop, colW, colH, 20);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.stroke();

  const renderTeamColumn = (
    x: number,
    title: string,
    jersey: string,
    accentHex: string,
    players: TeamLineup['homePlayers']
  ) => {
    ctx.fillStyle = accentHex;
    ctx.font = 'bold 26px Inter, system-ui, sans-serif';
    ctx.fillText(title, x + 32, colTop + 48);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 18px Inter, system-ui, sans-serif';
    ctx.fillText(`Jersey: ${jersey || 'Tidak ditentukan'}`, x + 32, colTop + 80);

    // Header divider
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x + 32, colTop + 100, colW - 64, 2);

    players.slice(0, 18).forEach((p, idx) => {
      const ry = colTop + 122 + idx * rowHeight;
      if (idx % 2 === 0) {
        drawRoundedRect(ctx, x + 28, ry, colW - 56, rowHeight - 6, 10);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fillStyle = '#091122';
        ctx.fill();
      }

      // Jersey number box
      drawRoundedRect(ctx, x + 38, ry + 7, 56, 30, 8);
      ctx.fillStyle = p.isStarter ? accentHex : '#334155';
      ctx.fill();

      ctx.fillStyle = p.isStarter ? '#020617' : '#e2e8f0';
      ctx.font = 'bold 18px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(p.number ? `#${p.number}` : '#', x + 66, ry + 28);
      ctx.textAlign = 'left';

      // Player name
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 20px Inter, system-ui, sans-serif';
      ctx.fillText((p.name || 'Pemain').slice(0, 28), x + 112, ry + 29);

      // Position & status
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 17px Inter, system-ui, sans-serif';
      ctx.textAlign = 'right';
      const rightLabel = `${p.position || '-'} · ${p.isStarter ? 'Starter' : 'Cadangan'}`;
      ctx.fillText(rightLabel, x + colW - 42, ry + 29);
      ctx.textAlign = 'left';
    });
  };

  renderTeamColumn(64, `HOME · ${homeTeam || 'Tim Home'}`, lineup.homeJerseyColor, '#10b981', lineup.homePlayers);
  renderTeamColumn(820, `AWAY · ${awayTeam || 'Tim Away'}`, lineup.awayJerseyColor, '#38bdf8', lineup.awayPlayers);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `DSP_${sanitizeSlug(homeTeam)}_vs_${sanitizeSlug(awayTeam)}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
