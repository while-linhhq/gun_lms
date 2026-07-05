// Detail of one score form: spreadsheet with athletes × columns + add/remove columns + export.
import { useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Pencil, Trash2, Download, Columns } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { Button, Modal, Spinner } from '@/components/ui';
import type { TeamScoreColumnRow, AthleteScoreRow, TeamMemberRow } from '@/lib/types';

interface ScoreFormDetail {
  id: number;
  team_id: number;
  title: string;
  note: string | null;
  team_name: string;
}

export function ScoreColumnDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();

  // ---- Queries ----
  const { data: form, isLoading: formLoading } = useQuery<ScoreFormDetail | null>({
    queryKey: ['scoreForms:getDetail', id],
    queryFn: () => ipc('scoreForms:getDetail', Number(id)),
  });

  const { data: columns, isLoading: colsLoading } = useQuery<TeamScoreColumnRow[]>({
    queryKey: ['scoreForms:columns', id],
    queryFn: () => ipc('scoreForms:columns', Number(id)),
  });

  const { data: members, isLoading: membersLoading } = useQuery<TeamMemberRow[]>({
    queryKey: ['teams:members', form?.team_id],
    queryFn: () => ipc('teams:members', form!.team_id),
    enabled: !!form?.team_id,
  });

  // ---- Period filter ----
  const now = new Date();
  const defaultStart = `${now.getFullYear()}-01-01`;
  const defaultEnd = `${now.getFullYear()}-12-31`;
  const [periodStart, setPeriodStart] = useState(defaultStart);
  const [periodEnd, setPeriodEnd] = useState(defaultEnd);

  // All scores for this form's columns in the selected period
  const colIds = columns?.map((c) => c.id) ?? [];
  const { data: allScores } = useQuery<AthleteScoreRow[]>({
    queryKey: ['athleteScores:list'],
    queryFn: () => ipc('athleteScores:list'),
  });

  // Filtered scores matching our columns + period
  const filteredScores = (allScores ?? []).filter(
    (s) =>
      colIds.includes(s.column_id) &&
      s.period_start === periodStart &&
      (s.period_end === periodEnd || (!s.period_end && !periodEnd)),
  );

  const getScore = useCallback(
    (athleteId: number, columnId: number) =>
      filteredScores.find((s) => s.athlete_id === athleteId && s.column_id === columnId),
    [filteredScores],
  );

  // --- Edit column modal ---
  const [colModal, setColModal] = useState(false);
  const [editCol, setEditCol] = useState<TeamScoreColumnRow | null>(null);
  const [colName, setColName] = useState('');
  const [colMax, setColMax] = useState(10);

  const openAddCol = () => {
    setEditCol(null);
    setColName('');
    setColMax(10);
    setColModal(true);
  };

  const openEditCol = (c: TeamScoreColumnRow) => {
    setEditCol(c);
    setColName(c.name);
    setColMax(c.max_score);
    setColModal(true);
  };

  const saveColumn = async () => {
    if (!colName.trim()) return;
    if (editCol) {
      await ipc('teamScoreColumns:update', editCol.id, { name: colName.trim(), max_score: colMax });
    } else {
      const order = (columns ?? []).length;
      await ipc('teamScoreColumns:create', {
        form_id: Number(id), team_id: form!.team_id,
        name: colName.trim(), max_score: colMax, display_order: order,
      });
    }
    await qc.invalidateQueries({ queryKey: ['scoreForms:columns', id] });
    setColModal(false);
  };

  const deleteColumn = async (colId: number) => {
    if (!confirm('Xóa cột điểm này?')) return;
    await ipc('teamScoreColumns:delete', colId);
    await qc.invalidateQueries({ queryKey: ['scoreForms:columns', id] });
  };

  // --- Score save ---
  const saveScore = async (athleteId: number, columnId: number, value: string) => {
    const num = value === '' ? null : Number(value);
    const existing = getScore(athleteId, columnId);
    const payload = {
      column_id: columnId, athlete_id: athleteId,
      score: num, period_start: periodStart, period_end: periodEnd,
    };
    if (existing) {
      await ipc('athleteScores:update', existing.id, payload);
    } else {
      await ipc('athleteScores:create', payload);
    }
    await qc.invalidateQueries({ queryKey: ['athleteScores'] });
  };

  // --- Export ---
  const exportExcel = async () => {
    if (!columns?.length || !members?.length) return;
    const XLSX = (await import('xlsx')).default;
    const wb = XLSX.utils.book_new();
    const header = ['VĐV', ...columns.map((c) => c.name)];
    const rows = members.map((m) => [
      m.full_name,
      ...columns.map((c) => String(getScore(m.athlete_id, c.id)?.score ?? '')),
    ]) as string[][];
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
    XLSX.utils.book_append_sheet(wb, ws, 'Điểm');
    XLSX.writeFile(wb, `${form?.title ?? 'cot-diem'}.xlsx`);
  };

  const exportPdf = async () => {
    if (!columns?.length || !members?.length) return;
    const { default: jsPDF } = await import('jspdf');
    const { default: autoTable } = await import('jspdf-autotable');
    const doc = new jsPDF();
    doc.text(form?.title ?? 'Form điểm', 14, 15);
    const header = ['VĐV', ...columns.map((c) => c.name)];
    const body = members.map((m) => [
      m.full_name,
      ...columns.map((c) => String(getScore(m.athlete_id, c.id)?.score ?? '')),
    ]) as string[][];
    autoTable(doc, {
      head: [header],
      body,
      startY: 20,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [37, 99, 235] },
    });
    doc.save(`${form?.title ?? 'cot-diem'}.pdf`);
  };

  if (formLoading) return <Spinner />;
  if (!form) return <div className="py-12 text-center text-[var(--text-muted)]">Không tìm thấy form điểm</div>;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-2">
        <button className="rounded p-1 hover:bg-[var(--bg-hover)]" onClick={() => nav('/scores')}>
          <ArrowLeft size={18} />
        </button>
        <div className="flex-1">
          <h1 className="text-xl font-bold">{form.title}</h1>
          <p className="text-xs text-[var(--text-muted)]">{form.team_name}{form.note ? ` — ${form.note}` : ''}</p>
        </div>
        <div className="flex gap-1">
          <Button variant="ghost" onClick={exportExcel} disabled={!columns?.length || !members?.length}>
            <Download size={14} /> Excel
          </Button>
          <Button variant="ghost" onClick={exportPdf} disabled={!columns?.length || !members?.length}>
            <Download size={14} /> PDF
          </Button>
          <Button onClick={openAddCol}><Plus size={14} /> Thêm cột</Button>
        </div>
      </div>

      {/* Period filter */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium">Từ</label>
          <input type="date" className="rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-2 py-1 text-xs outline-none focus:border-[var(--primary)]" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium">Đến</label>
          <input type="date" className="rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-2 py-1 text-xs outline-none focus:border-[var(--primary)]" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
        </div>
        <span className="text-xs text-[var(--text-muted)]">
          {columns?.length ?? 0} cột &middot; {members?.length ?? 0} VĐV
        </span>
      </div>

      {/* Loading states */}
      {(colsLoading || membersLoading) && <Spinner />}

      {/* Empty state */}
      {!colsLoading && columns?.length === 0 && (
        <div className="py-12 text-center text-[var(--text-muted)]">
          <Columns size={36} className="mx-auto mb-2 opacity-30" />
          <p>Chưa có cột điểm. Thêm cột điểm để bắt đầu nhập.</p>
          <Button className="mt-3" onClick={openAddCol}><Plus size={14} /> Thêm cột</Button>
        </div>
      )}

      {/* Spreadsheet */}
      {columns && columns.length > 0 && members && members.length > 0 && (
        <div className="overflow-auto rounded-lg border border-[var(--border)] bg-white shadow-sm dark:bg-slate-950">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 dark:bg-slate-900 dark:text-slate-200">
              <tr>
                <th className="border border-slate-300 px-2 py-1 text-center font-semibold text-slate-500 dark:border-slate-700 dark:text-slate-400" style={{ width: 42 }}>#</th>
                <th className="sticky left-0 z-20 whitespace-nowrap border border-slate-300 bg-slate-100 px-2 py-1.5 font-semibold dark:border-slate-700 dark:bg-slate-900" style={{ minWidth: 180 }}>VĐV</th>
                {columns.map((c, index) => (
                  <th key={c.id} className="group relative whitespace-nowrap border border-slate-300 bg-slate-100 px-2 py-1.5 text-center font-semibold dark:border-slate-700 dark:bg-slate-900" style={{ minWidth: 96 }}>
                    <div className="mb-0.5 text-[10px] font-medium text-slate-400">{String.fromCharCode(65 + index)}</div>
                    <div className="flex items-center justify-center gap-1">
                      <span>{c.name}</span>
                      <span className="text-[10px] opacity-50">/{c.max_score}</span>
                      <button className="hidden rounded p-0.5 hover:bg-slate-200 group-hover:inline-flex dark:hover:bg-slate-800" onClick={() => openEditCol(c)}><Pencil size={11} /></button>
                      <button className="hidden rounded p-0.5 text-red-500 hover:bg-slate-200 group-hover:inline-flex dark:hover:bg-slate-800" onClick={() => deleteColumn(c.id)}><Trash2 size={11} /></button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {members.map((m, rowIndex) => (
                <tr key={m.athlete_id} className="hover:bg-blue-50/60 dark:hover:bg-blue-950/30">
                  <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center text-slate-500 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-400">{rowIndex + 1}</td>
                  <td className="sticky left-0 z-10 border border-slate-300 bg-white px-2 py-1 font-medium dark:border-slate-700 dark:bg-slate-950">{m.full_name}</td>
                  {columns.map((c) => {
                    const s = getScore(m.athlete_id, c.id);
                    return (
                      <td key={c.id} className="border border-slate-300 p-0 text-center dark:border-slate-700">
                        <input
                          type="number"
                          className="h-8 w-full bg-transparent px-1 text-center outline-none focus:bg-blue-50 focus:ring-2 focus:ring-inset focus:ring-blue-500 dark:focus:bg-blue-950/40"
                          defaultValue={s?.score ?? ''}
                          step="0.1"
                          onBlur={(e) => saveScore(m.athlete_id, c.id, e.target.value)}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {columns && columns.length > 0 && (!members || members.length === 0) && (
        <div className="py-8 text-center text-sm text-[var(--text-muted)]">
          Đội này chưa có thành viên.
        </div>
      )}

      {/* Add/Edit column modal */}
      <Modal open={colModal} onClose={() => setColModal(false)} title={editCol ? 'Sửa cột điểm' : 'Thêm cột điểm'}>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-sm font-medium">Tên cột</label>
            <input className="w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)]" value={colName} onChange={(e) => setColName(e.target.value)} placeholder="VD: Điểm chuyên cần" />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Điểm tối đa</label>
            <input type="number" className="w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)]" value={colMax} onChange={(e) => setColMax(Number(e.target.value))} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setColModal(false)}>Hủy</Button>
            <Button variant="primary" onClick={saveColumn} disabled={!colName.trim()}>{editCol ? 'Lưu' : 'Thêm'}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
