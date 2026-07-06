import fontUrl from 'dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url';

const PDF_FONT_FILE = 'DejaVuSans.ttf';
const PDF_FONT_NAME = 'DejaVuSans';

let pdfFontData: string | null = null;

function safeFilename(name: string, ext: string): string {
  const base = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim() || 'cot-diem';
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

async function ensurePdfFont(doc: import('jspdf').jsPDF): Promise<void> {
  if (!pdfFontData) {
    const res = await fetch(fontUrl);
    if (!res.ok) throw new Error('Không tải được font PDF');
    pdfFontData = arrayBufferToBinaryString(await res.arrayBuffer());
  }
  doc.addFileToVFS(PDF_FONT_FILE, pdfFontData);
  doc.addFont(PDF_FONT_FILE, PDF_FONT_NAME, 'normal');
  doc.setFont(PDF_FONT_NAME, 'normal');
}

export interface ScoreExportRow {
  athleteName: string;
  scores: string[];
}

export interface ScoreExportOptions {
  formTitle: string;
  teamName?: string;
  columnNames: string[];
  rows: ScoreExportRow[];
}

export async function exportScoreExcel(opts: ScoreExportOptions): Promise<void> {
  const { utils, writeFile } = await import('xlsx');
  const wb = utils.book_new();
  const header = ['VĐV', ...opts.columnNames];
  const data = opts.rows.map((r) => [r.athleteName, ...r.scores]);
  const ws = utils.aoa_to_sheet([header, ...data]);
  utils.book_append_sheet(wb, ws, 'Diem');
  writeFile(wb, safeFilename(opts.formTitle, 'xlsx'));
}

export async function exportScorePdf(opts: ScoreExportOptions): Promise<void> {
  const { default: jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF();
  await ensurePdfFont(doc);

  doc.setFontSize(12);
  doc.text(opts.formTitle || 'Form điểm', 14, 15);
  if (opts.teamName) {
    doc.setFontSize(10);
    doc.text(opts.teamName, 14, 22);
  }

  const header = ['VĐV', ...opts.columnNames];
  const body = opts.rows.map((r) => [r.athleteName, ...r.scores]);
  autoTable(doc, {
    head: [header],
    body,
    startY: opts.teamName ? 28 : 20,
    styles: { font: PDF_FONT_NAME, fontStyle: 'normal', fontSize: 8 },
    headStyles: {
      fillColor: [37, 99, 235],
      font: PDF_FONT_NAME,
      fontStyle: 'normal',
    },
  });
  doc.save(safeFilename(opts.formTitle, 'pdf'));
}
