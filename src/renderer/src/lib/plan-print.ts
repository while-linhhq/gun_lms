import * as pdfjs from 'pdfjs-dist';
import { renderAsync } from 'docx-preview';
import * as XLSX from 'xlsx';
import { ipc } from '@/lib/ipc';
import { installDesktopPolyfills } from '@/lib/desktop-polyfills';

installDesktopPolyfills();

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

export type PlanPrintCoverInput = {
  title: string;
  teamName?: string | null;
  disciplineName?: string | null;
  tags?: string[];
  contentHtml?: string | null;
  includeCover: boolean;
  includeNotes: boolean;
};

export type PlanPrintFileAttachment = {
  fileName: string;
  ext: string;
  dataBase64: string;
};

const XLSX_MAX_ROWS = 500;
const XLSX_MAX_COLS = 40;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function hasNoteContent(html: string | null | undefined): boolean {
  if (!html) return false;
  return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim().length > 0;
}

function decodeBase64(dataBase64: string): Uint8Array {
  return Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
}

const PRINT_PAGE_STYLES = `
  @page { size: A4; margin: 18mm 16mm; }
  * { box-sizing: border-box; }
  body {
    font-family: "Segoe UI", system-ui, sans-serif;
    color: #111;
    font-size: 11pt;
    line-height: 1.45;
    margin: 0;
  }
  .brand {
    font-size: 9pt;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #555;
    margin-bottom: 6mm;
  }
  h1 {
    font-size: 18pt;
    line-height: 1.25;
    margin: 0 0 4mm;
  }
  .meta {
    color: #444;
    font-size: 10pt;
    margin-bottom: 8mm;
  }
  .meta span + span::before { content: " · "; }
  .section-title {
    font-size: 9pt;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #333;
    border-bottom: 1px solid #ccc;
    padding-bottom: 2mm;
    margin: 0 0 4mm;
  }
  .notes { margin-bottom: 8mm; }
  .notes :where(p, ul, ol) { margin: 0 0 3mm; }
  .notes ul, .notes ol { padding-left: 5mm; }
  .notes img { max-width: 100%; height: auto; }
  .notes table { width: 100%; border-collapse: collapse; margin: 3mm 0; }
  .notes th, .notes td { border: 1px solid #bbb; padding: 2mm 3mm; }
  .notes th { background: #f3f3f3; }
  .footer { margin-top: 10mm; font-size: 9pt; color: #666; }
  .attachment-doc { page-break-before: always; break-before: page; }
  .attachment-doc-title {
    font-size: 12pt;
    font-weight: 700;
    margin: 0 0 6mm;
    color: #333;
  }
  .pdf-page {
    page-break-before: always;
    break-before: page;
    margin: 0 0 4mm;
  }
  .pdf-page:first-of-type { page-break-before: auto; break-before: auto; }
  .pdf-page img {
    display: block;
    width: 100%;
    max-width: 100%;
    height: auto;
  }
  .docx-print .docx-wrapper { background: #fff !important; padding: 0 !important; }
  .docx-print .docx { margin: 0 auto !important; box-shadow: none !important; }
  .docx-print img { max-width: 100%; height: auto; }
  .docx-print table { border-collapse: collapse; max-width: 100%; }
  .xlsx-sheet { page-break-before: always; break-before: page; margin-bottom: 6mm; }
  .xlsx-sheet:first-of-type { page-break-before: auto; break-before: auto; }
  .xlsx-sheet-title {
    font-size: 10pt;
    font-weight: 700;
    margin: 0 0 3mm;
    color: #333;
  }
  .xlsx-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 8.5pt;
    table-layout: fixed;
  }
  .xlsx-table td {
    border: 1px solid #bbb;
    padding: 1.2mm 1.8mm;
    vertical-align: top;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .xlsx-table tr:first-child td { background: #f3f3f3; font-weight: 600; }
  .truncate-note {
    margin-top: 2mm;
    font-size: 8pt;
    color: #666;
  }
`;

function buildCoverBody(input: PlanPrintCoverInput): string {
  const metaParts = [
    input.teamName ? `Đội: ${escapeHtml(input.teamName)}` : '',
    input.disciplineName ? `Nội dung: ${escapeHtml(input.disciplineName)}` : '',
    input.tags?.length ? `Thẻ: ${input.tags.map(escapeHtml).join(', ')}` : '',
  ].filter(Boolean);

  const showNotes = input.includeNotes && hasNoteContent(input.contentHtml);
  const showTitle = input.includeCover || showNotes;
  const showMeta = input.includeCover && metaParts.length > 0;

  return `
  ${showTitle ? `
  <div class="brand">Gun LMS · Giáo án tập luyện</div>
  <h1>${escapeHtml(input.title)}</h1>
  ${showMeta ? `<div class="meta">${metaParts.map((p) => `<span>${p}</span>`).join('')}</div>` : ''}
  ` : ''}
  ${showNotes ? `
  <div class="notes">
    <div class="section-title">Ghi chú</div>
    ${input.contentHtml ?? ''}
  </div>
  ` : ''}
  <div class="footer">In lúc ${escapeHtml(new Date().toLocaleString('vi-VN'))}</div>`;
}

export function buildPlanPrintHtml(input: PlanPrintCoverInput, attachmentsHtml = ''): string {
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(input.title)}</title>
  <style>${PRINT_PAGE_STYLES}</style>
</head>
<body>
  ${buildCoverBody(input)}
  ${attachmentsHtml}
</body>
</html>`;
}

async function renderPdfAttachmentPages(
  attachment: PlanPrintFileAttachment,
  signal?: AbortSignal,
): Promise<string> {
  if (signal?.aborted) throw new DOMException('Đã hủy in', 'AbortError');

  const copy = decodeBase64(attachment.dataBase64);
  const doc = await pdfjs.getDocument({ data: copy }).promise;

  const chunks: string[] = [
    `<section class="attachment-doc pdf-doc"><div class="attachment-doc-title">${escapeHtml(attachment.fileName)}</div>`,
  ];

  for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
    if (signal?.aborted) throw new DOMException('Đã hủy in', 'AbortError');
    const page = await doc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.35 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    chunks.push(`<div class="pdf-page"><img src="${dataUrl}" alt="Trang ${pageNum}" /></div>`);
  }

  chunks.push('</section>');
  return chunks.join('');
}

async function renderDocxAttachmentPages(
  attachment: PlanPrintFileAttachment,
  signal?: AbortSignal,
): Promise<string> {
  if (signal?.aborted) throw new DOMException('Đã hủy in', 'AbortError');

  const bytes = decodeBase64(attachment.dataBase64);
  const container = document.createElement('div');
  container.setAttribute('aria-hidden', 'true');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.style.width = '210mm';
  document.body.appendChild(container);

  try {
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    await renderAsync(ab as ArrayBuffer, container, undefined, {
      className: 'docx-preview-body',
      inWrapper: true,
      ignoreWidth: false,
      breakPages: true,
    });
    if (signal?.aborted) throw new DOMException('Đã hủy in', 'AbortError');
    return `<section class="attachment-doc docx-doc">
      <div class="attachment-doc-title">${escapeHtml(attachment.fileName)}</div>
      <div class="docx-print">${container.innerHTML}</div>
    </section>`;
  } finally {
    container.remove();
  }
}

function renderXlsxAttachmentPages(
  attachment: PlanPrintFileAttachment,
  signal?: AbortSignal,
): string {
  if (signal?.aborted) throw new DOMException('Đã hủy in', 'AbortError');

  const bytes = decodeBase64(attachment.dataBase64);
  const wb = XLSX.read(bytes, { type: 'array' });
  const sheetNames = wb.SheetNames ?? [];
  if (!sheetNames.length) {
    return `<section class="attachment-doc xlsx-doc">
      <div class="attachment-doc-title">${escapeHtml(attachment.fileName)}</div>
      <p>File không có sheet dữ liệu.</p>
    </section>`;
  }

  const parts: string[] = [
    `<section class="attachment-doc xlsx-doc"><div class="attachment-doc-title">${escapeHtml(attachment.fileName)}</div>`,
  ];

  for (const sheetName of sheetNames) {
    if (signal?.aborted) throw new DOMException('Đã hủy in', 'AbortError');
    const sheet = wb.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(sheet, {
      header: 1,
      defval: '',
      raw: false,
    }) as unknown as Array<Array<string | number | boolean | null>>;

    const totalRows = matrix.length;
    const rows = matrix.slice(0, XLSX_MAX_ROWS).map((row) =>
      (row ?? []).slice(0, XLSX_MAX_COLS).map((cell) => escapeHtml(String(cell ?? ''))),
    );

    parts.push(`<div class="xlsx-sheet"><div class="xlsx-sheet-title">${escapeHtml(sheetName)}</div>`);
    if (!rows.length) {
      parts.push('<p>Sheet trống.</p>');
    } else {
      parts.push('<table class="xlsx-table"><tbody>');
      for (const row of rows) {
        parts.push('<tr>');
        for (const cell of row) parts.push(`<td>${cell}</td>`);
        parts.push('</tr>');
      }
      parts.push('</tbody></table>');
    }
    if (totalRows > XLSX_MAX_ROWS) {
      parts.push(`<p class="truncate-note">Chỉ in ${XLSX_MAX_ROWS}/${totalRows} dòng đầu của sheet này.</p>`);
    }
    parts.push('</div>');
  }

  parts.push('</section>');
  return parts.join('');
}

async function renderAttachmentPages(
  attachment: PlanPrintFileAttachment,
  signal?: AbortSignal,
): Promise<string> {
  const ext = attachment.ext.toLowerCase();
  if (ext === 'pdf') return renderPdfAttachmentPages(attachment, signal);
  if (ext === 'docx') return renderDocxAttachmentPages(attachment, signal);
  if (ext === 'xlsx') return renderXlsxAttachmentPages(attachment, signal);
  throw new Error(`Định dạng «${ext}» chưa hỗ trợ in xem trước`);
}

export async function buildPlanPrintHtmlWithAttachments(
  input: PlanPrintCoverInput,
  attachments: PlanPrintFileAttachment[],
  signal?: AbortSignal,
): Promise<string> {
  const parts: string[] = [];
  for (const attachment of attachments) {
    parts.push(await renderAttachmentPages(attachment, signal));
  }
  return buildPlanPrintHtml(input, parts.join(''));
}

/** @deprecated Use buildPlanPrintHtmlWithAttachments */
export async function buildPlanPrintHtmlWithPdfs(
  input: PlanPrintCoverInput,
  pdfAttachments: Array<{ fileName: string; dataBase64: string }>,
  signal?: AbortSignal,
): Promise<string> {
  return buildPlanPrintHtmlWithAttachments(
    input,
    pdfAttachments.map((a) => ({ ...a, ext: 'pdf' })),
    signal,
  );
}

export function printHtmlDocument(html: string, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Đã hủy in', 'AbortError'));
      return;
    }

    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    document.body.appendChild(iframe);

    let settled = false;
    const timers: number[] = [];

    const finish = () => {
      if (settled) return;
      settled = true;
      timers.forEach((id) => window.clearTimeout(id));
      iframe.remove();
      resolve();
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      timers.forEach((id) => window.clearTimeout(id));
      iframe.remove();
      reject(err);
    };

    const onAbort = () => fail(new DOMException('Đã hủy in', 'AbortError'));
    signal?.addEventListener('abort', onAbort, { once: true });

    const win = iframe.contentWindow;
    const doc = iframe.contentDocument;
    if (!win || !doc) {
      signal?.removeEventListener('abort', onAbort);
      finish();
      return;
    }

    const onAfterPrint = () => finish();
    win.addEventListener('afterprint', onAfterPrint, { once: true });
    window.addEventListener('afterprint', onAfterPrint, { once: true });

    const mq = window.matchMedia('print');
    const onPrintChange = () => {
      if (!mq.matches) {
        timers.push(window.setTimeout(finish, 400));
      }
    };
    if (mq.addEventListener) mq.addEventListener('change', onPrintChange);
    else mq.addListener(onPrintChange);

    timers.push(window.setTimeout(finish, 120_000));

    doc.open();
    doc.write(html);
    doc.close();

    timers.push(window.setTimeout(() => {
      try {
        win.focus();
        win.print();
      } catch (err) {
        fail(err as Error);
      }
    }, 200));
  });
}

export async function isNativePlanPrintAvailable(): Promise<boolean> {
  try {
    const info = await ipc<{ userData: string }>('app:info');
    return info.userData !== '(browser)';
  } catch {
    return false;
  }
}

export { hasNoteContent };
