// Spreadsheet đánh giá VĐV theo cột điểm (dùng trong Cột điểm & tab Điểm của Quản lý đội).
import { useState, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, Download } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useAppDialog } from '@/lib/app-dialog';
import { exportScoreExcel, exportScorePdf } from '@/lib/score-export';
import { Button, Modal, Spinner } from '@/components/ui';
import type { TeamScoreColumnRow, AthleteScoreRow, TeamMemberRow } from '@/lib/types';

interface TeamScoreSheetProps {
  formId: number;
  teamId: number;
  formTitle: string;
  formNote?: string | null;
  teamName?: string;
}

export function TeamScoreSheet({ formId, teamId, formTitle, formNote, teamName }: TeamScoreSheetProps) {
  const qc = useQueryClient();
  const { confirm, alert } = useAppDialog();

  const { data: columns, isLoading: colsLoading } = useQuery<TeamScoreColumnRow[]>({
    queryKey: ['scoreForms:columns', formId],
    queryFn: () => ipc('scoreForms:columns', formId),
    enabled: formId > 0,
  });

  const { data: members, isLoading: membersLoading } = useQuery<TeamMemberRow[]>({
    queryKey: ['teams', 'members', teamId],
    queryFn: () => ipc('teams:members', teamId),
    enabled: teamId > 0,
  });

  const now = new Date();
  const defaultStart = `${now.getFullYear()}-01-01`;
  const defaultEnd = `${now.getFullYear()}-12-31`;
  const [periodStart, setPeriodStart] = useState(defaultStart);
  const [periodEnd, setPeriodEnd] = useState(defaultEnd);

  const colIds = columns?.map((c) => c.id) ?? [];
  const { data: allScores } = useQuery<AthleteScoreRow[]>({
    queryKey: ['athleteScores:list'],
    queryFn: () => ipc('athleteScores:list'),
  });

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
        form_id: formId, team_id: teamId,
        name: colName.trim(), max_score: colMax, display_order: order,
      });
    }
    await qc.invalidateQueries({ queryKey: ['scoreForms:columns', formId] });
    await qc.invalidateQueries({ queryKey: ['scoreForms'] });
    setColModal(false);
  };

  const deleteColumn = async (colId: number) => {
    if (!(await confirm({ message: 'Xóa cột điểm này?', danger: true, confirmLabel: 'Xóa' }))) return;
    await ipc('teamScoreColumns:delete', colId);
    await qc.invalidateQueries({ queryKey: ['scoreForms:columns', formId] });
    await qc.invalidateQueries({ queryKey: ['scoreForms'] });
  };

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

  const buildExportData = () => {
    if (!columns?.length || !members?.length) return null;
    return {
      formTitle,
      teamName,
      columnNames: columns.map((c) => c.name),
      rows: members.map((m) => ({
        athleteName: m.full_name ?? '',
        scores: columns.map((c) => String(getScore(m.athlete_id, c.id)?.score ?? '')),
      })),
    };
  };

  const exportExcel = async () => {
    const data = buildExportData();
    if (!data) return;
    try {
      await exportScoreExcel(data);
    } catch (err) {
      console.error('[exportExcel]', err);
      await alert({ title: 'Lỗi', message: 'Xuất Excel thất bại. Vui lòng thử lại.' });
    }
  };

  const exportPdf = async () => {
    const data = buildExportData();
    if (!data) return;
    try {
      await exportScorePdf(data);
    } catch (err) {
      console.error('[exportPdf]', err);
      await alert({ title: 'Lỗi', message: 'Xuất PDF thất bại. Vui lòng thử lại.' });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold text-[var(--text)]">{formTitle}</h3>
          {teamName && <p className="text-xs text-[var(--text-muted)]">{teamName}</p>}
          {formNote && <p className="mt-0.5 text-xs italic text-[var(--text-muted)]">{formNote}</p>}
        </div>
        <div className="flex flex-wrap gap-1">
          <Button variant="ghost" onClick={exportExcel} disabled={!columns?.length || !members?.length}>
            <Download size={14} /> Excel
          </Button>
          <Button variant="ghost" onClick={exportPdf} disabled={!columns?.length || !members?.length}>
            <Download size={14} /> PDF
          </Button>
          <Button onClick={openAddCol}><Plus size={14} /> Thêm cột</Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium">Từ</label>
          <input
            type="date"
            className="rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-2 py-1 text-xs outline-none focus:border-[var(--primary)]"
            value={periodStart}
            onChange={(e) => setPeriodStart(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium">Đến</label>
          <input
            type="date"
            className="rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-2 py-1 text-xs outline-none focus:border-[var(--primary)]"
            value={periodEnd}
            onChange={(e) => setPeriodEnd(e.target.value)}
          />
        </div>
        <span className="text-xs text-[var(--text-muted)]">
          {columns?.length ?? 0} cột &middot; {members?.length ?? 0} VĐV
        </span>
      </div>

      {(colsLoading || membersLoading) && <Spinner />}

      {!colsLoading && !membersLoading && members && members.length > 0 && (
        <div className="overflow-auto rounded-lg border border-[var(--border)] bg-white shadow-sm dark:bg-slate-950">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 dark:bg-slate-900 dark:text-slate-200">
              <tr>
                <th className="border border-slate-300 px-2 py-1 text-center font-semibold text-slate-500 dark:border-slate-700 dark:text-slate-400" style={{ width: 42 }}>#</th>
                <th className="sticky left-0 z-20 whitespace-nowrap border border-slate-300 bg-slate-100 px-2 py-1.5 font-semibold dark:border-slate-700 dark:bg-slate-900" style={{ minWidth: 180 }}>VĐV</th>
                {columns && columns.length > 0 ? (
                  columns.map((c, index) => (
                    <th key={c.id} className="group relative whitespace-nowrap border border-slate-300 bg-slate-100 px-2 py-1.5 text-center font-semibold dark:border-slate-700 dark:bg-slate-900" style={{ minWidth: 96 }}>
                      <div className="mb-0.5 text-[10px] font-medium text-slate-400">{String.fromCharCode(65 + index)}</div>
                      <div className="flex items-center justify-center gap-1">
                        <span>{c.name}</span>
                        <span className="text-[10px] opacity-50">/{c.max_score}</span>
                        <button type="button" className="hidden rounded p-0.5 hover:bg-slate-200 group-hover:inline-flex dark:hover:bg-slate-800" onClick={() => openEditCol(c)}><Pencil size={11} /></button>
                        <button type="button" className="hidden rounded p-0.5 text-red-500 hover:bg-slate-200 group-hover:inline-flex dark:hover:bg-slate-800" onClick={() => deleteColumn(c.id)}><Trash2 size={11} /></button>
                      </div>
                    </th>
                  ))
                ) : (
                  <th className="border border-slate-300 bg-slate-100 px-2 py-1.5 text-center font-medium italic text-slate-400 dark:border-slate-700 dark:bg-slate-900" style={{ minWidth: 200 }}>
                    Chưa có cột điểm nào
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {members.map((m, rowIndex) => (
                <tr key={m.athlete_id} className="hover:bg-blue-50/60 dark:hover:bg-blue-950/30">
                  <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center text-slate-500 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-400">{rowIndex + 1}</td>
                  <td className="sticky left-0 z-10 border border-slate-300 bg-white px-2 py-1 font-medium dark:border-slate-700 dark:bg-slate-950">{m.full_name}</td>
                  {columns && columns.length > 0 ? (
                    columns.map((c) => {
                      const s = getScore(m.athlete_id, c.id);
                      return (
                        <td key={c.id} className="border border-slate-300 p-0 text-center dark:border-slate-700">
                          <input
                            type="number"
                            className="h-8 w-full bg-transparent px-1 text-center outline-none focus:bg-blue-50 focus:ring-2 focus:ring-inset focus:ring-blue-500 dark:focus:bg-blue-950/40"
                            defaultValue={s?.score ?? ''}
                            step="0.1"
                            onBlur={(e) => void saveScore(m.athlete_id, c.id, e.target.value)}
                          />
                        </td>
                      );
                    })
                  ) : (
                    <td className="border border-slate-300 px-2 py-1 text-center text-slate-300 dark:border-slate-700 dark:text-slate-600">—</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!colsLoading && !membersLoading && (!members || members.length === 0) && (
        <div className="py-8 text-center text-sm text-[var(--text-muted)]">
          Đội này chưa có thành viên.
        </div>
      )}

      <Modal open={colModal} onClose={() => setColModal(false)} title={editCol ? 'Sửa cột điểm' : 'Thêm cột điểm'}>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-sm font-medium">Tên cột</label>
            <input className="w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)]" value={colName} onChange={(e) => setColName(e.target.value)} placeholder="VD: Chuyên cần" />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Điểm tối đa</label>
            <input type="number" className="w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)]" value={colMax} onChange={(e) => setColMax(Number(e.target.value))} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setColModal(false)}>Hủy</Button>
            <Button variant="primary" onClick={() => void saveColumn()} disabled={!colName.trim()}>{editCol ? 'Lưu' : 'Thêm'}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
