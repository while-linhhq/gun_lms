import fontRegularUrl from 'dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url';
import fontBoldUrl from 'dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf?url';
import type { TeamAlert, TeamMemberRow, TeamMemberScoreRow } from '@/lib/types';

const PDF_FONT_FILE = 'DejaVuSans.ttf';
const PDF_FONT_BOLD_FILE = 'DejaVuSans-Bold.ttf';
const PDF_FONT_NAME = 'DejaVuSans';
let pdfFontRegular: string | null = null;
let pdfFontBold: string | null = null;

function safeFilename(name: string, ext: string): string {
  const base = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim() || 'bao-cao-doi';
  return `${base}.${ext}`;
}

function arrayBufferToBinaryString(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return binary;
}

async function loadFontBinary(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Không tải được font PDF');
  return arrayBufferToBinaryString(await res.arrayBuffer());
}

async function ensurePdfFont(doc: import('jspdf').jsPDF): Promise<void> {
  if (!pdfFontRegular) pdfFontRegular = await loadFontBinary(fontRegularUrl);
  if (!pdfFontBold) pdfFontBold = await loadFontBinary(fontBoldUrl);
  doc.addFileToVFS(PDF_FONT_FILE, pdfFontRegular);
  doc.addFileToVFS(PDF_FONT_BOLD_FILE, pdfFontBold);
  // Register both styles — autotable headers default to bold; without bold VFS
  // jsPDF falls back to Helvetica and Vietnamese glyphs break.
  doc.addFont(PDF_FONT_FILE, PDF_FONT_NAME, 'normal');
  doc.addFont(PDF_FONT_BOLD_FILE, PDF_FONT_NAME, 'bold');
  doc.setFont(PDF_FONT_NAME, 'normal');
}

export interface TeamReportExportInput {
  teamName: string;
  description?: string | null;
  seasonGoals?: string | null;
  coachNotes?: string | null;
  members: TeamMemberRow[];
  memberStats: TeamMemberScoreRow[];
  sessions: { session_date: string; title?: string | null; discipline_name?: string | null; location?: string | null }[];
  alerts: TeamAlert[];
}

function statFor(athleteId: number, stats: TeamMemberScoreRow[]) {
  return stats.find((s) => s.athlete_id === athleteId);
}

export async function exportTeamExcel(opts: TeamReportExportInput): Promise<void> {
  const { utils, writeFile } = await import('xlsx');
  const wb = utils.book_new();

  const infoRows = [
    ['Đội', opts.teamName],
    ['Mô tả', opts.description ?? ''],
    ['Mục tiêu mùa giải', opts.seasonGoals ?? ''],
    ['Ghi chú HLv', opts.coachNotes ?? ''],
  ];
  utils.book_append_sheet(wb, utils.aoa_to_sheet(infoRows), 'Thong tin');

  const memberHeader = ['Họ tên', 'Vai trò', 'Trạng thái', 'ĐTB điểm', 'Điểm cao nhất', '% có mặt', 'Số buổi'];
  const memberRows = opts.members.map((m) => {
    const s = statFor(m.athlete_id, opts.memberStats);
    return [
      m.full_name ?? '',
      m.role === 'captain' ? 'Đội trưởng' : 'Thành viên',
      m.status === 'active' ? 'Đang tập' : 'Nghỉ',
      s?.avg_score ?? '',
      s?.best_score ?? '',
      s ? `${s.attendance_rate}%` : '',
      s?.session_count ?? 0,
    ];
  });
  utils.book_append_sheet(wb, utils.aoa_to_sheet([memberHeader, ...memberRows]), 'Thanh vien');

  const sessHeader = ['Ngày', 'Buổi tập', 'Nội dung', 'Địa điểm'];
  const sessRows = opts.sessions.map((s) => [
    s.session_date,
    s.title ?? 'Buổi tập',
    s.discipline_name ?? '',
    s.location ?? '',
  ]);
  utils.book_append_sheet(wb, utils.aoa_to_sheet([sessHeader, ...sessRows]), 'Buoi tap');

  if (opts.alerts.length) {
    const alertHeader = ['VĐV', 'Loại', 'Nội dung'];
    const alertRows = opts.alerts.map((a) => [a.athlete_name, a.type, a.message]);
    utils.book_append_sheet(wb, utils.aoa_to_sheet([alertHeader, ...alertRows]), 'Canh bao');
  }

  writeFile(wb, safeFilename(`Bao-cao-${opts.teamName}`, 'xlsx'));
}

export async function exportTeamPdf(opts: TeamReportExportInput): Promise<void> {
  const { default: jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF();
  await ensurePdfFont(doc);

  let y = 14;
  doc.setFont(PDF_FONT_NAME, 'bold');
  doc.setFontSize(14);
  doc.text(`Báo cáo đội: ${opts.teamName}`, 14, y);
  y += 8;
  doc.setFont(PDF_FONT_NAME, 'normal');
  doc.setFontSize(9);
  if (opts.description) { doc.text(`Mô tả: ${opts.description}`, 14, y); y += 5; }
  if (opts.seasonGoals) { doc.text(`Mục tiêu: ${opts.seasonGoals}`, 14, y); y += 5; }
  if (opts.coachNotes) { doc.text(`Ghi chú HLv: ${opts.coachNotes}`, 14, y); y += 5; }
  y += 3;

  autoTable(doc, {
    head: [['Họ tên', 'Vai trò', 'ĐTB', 'Cao nhất', '% có mặt']],
    body: opts.members.map((m) => {
      const s = statFor(m.athlete_id, opts.memberStats);
      return [
        m.full_name ?? '',
        m.role === 'captain' ? 'Đội trưởng' : 'TV',
        s?.avg_score != null ? String(s.avg_score) : '—',
        s?.best_score != null ? String(s.best_score) : '—',
        s ? `${s.attendance_rate}%` : '—',
      ];
    }),
    startY: y,
    styles: { font: PDF_FONT_NAME, fontStyle: 'normal', fontSize: 8 },
    headStyles: { fillColor: [37, 99, 235], font: PDF_FONT_NAME, fontStyle: 'bold' },
  });

  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable?.finalY ?? y + 40;
  autoTable(doc, {
    head: [['Ngày', 'Buổi tập', 'Nội dung', 'Địa điểm']],
    body: opts.sessions.slice(0, 30).map((s) => [
      s.session_date,
      s.title ?? 'Buổi tập',
      s.discipline_name ?? '',
      s.location ?? '',
    ]),
    startY: finalY + 8,
    styles: { font: PDF_FONT_NAME, fontStyle: 'normal', fontSize: 8 },
    headStyles: { fillColor: [22, 163, 74], font: PDF_FONT_NAME, fontStyle: 'bold' },
  });

  doc.save(safeFilename(`Bao-cao-${opts.teamName}`, 'pdf'));
}
