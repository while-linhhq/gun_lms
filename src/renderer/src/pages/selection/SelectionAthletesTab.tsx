// Pool VĐV thi tuyển — import from master athletes list (filter by gender when locked).
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, UserPlus, Search, ChevronRight } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useAppDialog } from '@/lib/app-dialog';
import { useList } from '@/lib/hooks';
import { genderDisplay, genderFilterLabel, matchesGenderFilter, type GenderFilter } from '@/lib/gender';
import type { AthleteRow } from '@/lib/types';
import {
  Avatar, Badge, Button, Card, EmptyState, Input, Modal, Select, Spinner,
} from '@/components/ui';

interface PoolRow {
  id: number;
  athlete_id: number;
  full_name: string;
  gender: string | null;
  athlete_code: string | null;
  avatar_path: string | null;
  status: string;
  note: string | null;
}

function openAthleteDetail(
  nav: ReturnType<typeof useNavigate>,
  athleteId: number,
  genderLock?: 'male' | 'female',
) {
  const sp = new URLSearchParams({ from: 'selection' });
  if (genderLock) sp.set('gender', genderLock);
  nav(`/athletes/${athleteId}?${sp.toString()}`, { state: { from: 'selection', gender: genderLock } });
}

export function SelectionAthletesTab({
  genderLock,
}: {
  /** When set (Nam/Nữ node), hide gender filter and only show that pool. */
  genderLock?: 'male' | 'female';
} = {}) {
  const nav = useNavigate();
  const [searchParams] = useSearchParams();
  const qc = useQueryClient();
  const { confirm } = useAppDialog();
  const locked = genderLock
    ?? (searchParams.get('gender') === 'female' ? 'female' as const
      : searchParams.get('gender') === 'male' ? 'male' as const
        : undefined);
  const [genderFilter, setGenderFilter] = useState<GenderFilter>(locked ?? 'all');
  const [q, setQ] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const effectiveGender: GenderFilter = locked ?? genderFilter;
  const filterArg = effectiveGender === 'all' ? undefined : { gender: effectiveGender };
  const { data: pool, isLoading } = useQuery({
    queryKey: ['selectionPool', 'listDetailed', filterArg],
    queryFn: () => ipc<PoolRow[]>('selectionPool:listDetailed', filterArg),
  });

  const { data: allAthletes } = useList<AthleteRow>('athletes');

  const poolIds = useMemo(() => new Set(pool?.map((p) => p.athlete_id) ?? []), [pool]);

  const available = useMemo(() => {
    return (allAthletes ?? []).filter((a) => {
      if (poolIds.has(a.id)) return false;
      if (!matchesGenderFilter(a.gender, effectiveGender)) return false;
      if (effectiveGender === 'all' && !matchesGenderFilter(a.gender, 'male') && !matchesGenderFilter(a.gender, 'female')) {
        return false;
      }
      return true;
    });
  }, [allAthletes, poolIds, effectiveGender]);

  const filteredPool = useMemo(() => {
    if (!pool) return [];
    if (!q.trim()) return pool;
    const ql = q.trim().toLowerCase();
    return pool.filter((p) =>
      `${p.full_name} ${p.athlete_code ?? ''}`.toLowerCase().includes(ql),
    );
  }, [pool, q]);

  const removeFromPool = async (id: number) => {
    if (!(await confirm({ message: 'Xóa VĐV khỏi pool thi tuyển? (Không xóa hồ sơ gốc)', danger: true, confirmLabel: 'Xóa' }))) return;
    await ipc('selectionPool:delete', id);
    await qc.invalidateQueries({ queryKey: ['selectionPool'] });
  };

  const importSelected = async () => {
    setErr(null);
    const ids = [...picked];
    if (!ids.length) return;
    setSaving(true);
    try {
      await ipc('selectionPool:addAthletes', ids);
      await qc.invalidateQueries({ queryKey: ['selectionPool'] });
      setImportOpen(false);
      setPicked(new Set());
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Lỗi thêm VĐV');
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge color="blue">Pool thi tuyển</Badge>
          {locked && (
            <Badge color="purple">{genderDisplay(locked)}</Badge>
          )}
        </div>
        <Button onClick={() => { setImportOpen(true); setPicked(new Set()); setErr(null); }}>
          <UserPlus size={16} /> Thêm từ danh sách VĐV
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <Input className="pl-9" placeholder="Tìm tên, mã VĐV…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {!locked && (
          <Select value={genderFilter} onChange={(e) => setGenderFilter(e.target.value as GenderFilter)} className="w-40">
            <option value="all">{genderFilterLabel('all')}</option>
            <option value="male">{genderFilterLabel('male')}</option>
            <option value="female">{genderFilterLabel('female')}</option>
          </Select>
        )}
      </div>

      {filteredPool.length === 0 ? (
        <>
          <EmptyState
            title={locked ? `Chưa có VĐV ${genderDisplay(locked).toLowerCase()} trong pool` : 'Chưa có VĐV trong pool'}
            hint="Thêm VĐV từ danh sách chính để bắt đầu thi tuyển."
          />
          <div className="flex justify-center">
            <Button onClick={() => setImportOpen(true)}><Plus size={16} /> Thêm VĐV</Button>
          </div>
        </>
      ) : (
        <Card className="overflow-hidden p-0">
          <table className="w-full text-sm">
            <thead className="bg-[var(--bg-subtle)] text-left text-xs uppercase tracking-wide text-[var(--text-muted)]">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Vận động viên</th>
                <th className="px-4 py-2.5 font-semibold">Mã số</th>
                <th className="px-4 py-2.5 font-semibold">Trạng thái</th>
                <th className="px-4 py-2.5 w-24" />
              </tr>
            </thead>
            <tbody>
              {filteredPool.map((p) => (
                <tr
                  key={p.id}
                  className="cursor-pointer border-t border-[var(--border)] transition-colors hover:bg-[var(--bg-subtle)]"
                  onClick={() => openAthleteDetail(nav, p.athlete_id, locked)}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={p.full_name} src={p.avatar_path} size={44} />
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-[var(--text)]">{p.full_name}</div>
                        <div className="text-xs text-[var(--text-muted)]">{genderDisplay(p.gender)}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-[var(--text-muted)]">
                    {p.athlete_code ?? `VĐV-${String(p.athlete_id).padStart(3, '0')}`}
                  </td>
                  <td className="px-4 py-3">
                    <Badge color={p.status === 'active' ? 'green' : 'gray'}>
                      {p.status === 'active' ? 'Đang tập' : 'Nghỉ'}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--primary)]"
                        title="Xóa khỏi pool"
                        onClick={(e) => {
                          e.stopPropagation();
                          void removeFromPool(p.id);
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                      <ChevronRight size={16} className="text-[var(--text-faint)]" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Thêm VĐV vào pool thi tuyển">
        <div className="space-y-3">
          <p className="text-sm text-[var(--text-muted)]">
            {locked
              ? `Chọn VĐV ${genderDisplay(locked).toLowerCase()} (chưa có trong pool).`
              : 'Chọn VĐV đã phân loại Nam/Nữ (chưa có trong pool).'}
          </p>
          {err && <p className="text-sm text-red-500">{err}</p>}
          <div className="max-h-64 overflow-y-auto rounded-lg border border-[var(--border)]">
            {available.length === 0 ? (
              <p className="p-4 text-sm text-[var(--text-muted)]">Không còn VĐV phù hợp để thêm.</p>
            ) : (
              available.map((a) => (
                <label key={a.id} className="flex cursor-pointer items-center gap-3 border-b border-[var(--border)] px-3 py-2.5 last:border-0 hover:bg-[var(--bg-subtle)]">
                  <input
                    type="checkbox"
                    checked={picked.has(a.id)}
                    onChange={(e) => {
                      setPicked((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(a.id);
                        else next.delete(a.id);
                        return next;
                      });
                    }}
                  />
                  <Avatar name={a.full_name} src={a.avatar_path} size={32} />
                  <span className="min-w-0 flex-1 truncate">{a.full_name}</span>
                  <span className="text-xs text-[var(--text-muted)]">{genderDisplay(a.gender)}</span>
                </label>
              ))
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setImportOpen(false)}>Hủy</Button>
            <Button onClick={importSelected} disabled={saving || picked.size === 0}>
              {saving ? 'Đang thêm…' : `Thêm ${picked.size} VĐV`}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
