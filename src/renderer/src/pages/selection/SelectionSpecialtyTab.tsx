// Chuyên môn: tổng quan Nam + Nữ → click năm chuyển tab Giải ngay.
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import { Plus, Calendar } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { genderDisplay } from '@/lib/gender';
import { buildSelectionSearch, useSelectionNav } from './selection-context';
import {
  Badge, Button, Card, EmptyState, Input, Label, Modal, Select, Spinner, cn,
} from '@/components/ui';

interface SeasonRow {
  id: number;
  gender: string;
  year: number;
  note: string | null;
  competition_count: number;
}

function YearGrid({
  gender,
  seasons,
  selectedSeasonId,
  onPick,
}: {
  gender: 'male' | 'female';
  seasons: SeasonRow[];
  selectedSeasonId: number | null;
  onPick: (s: SeasonRow) => void;
}) {
  const list = seasons.filter((s) => s.gender === gender).sort((a, b) => b.year - a.year);

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">{genderDisplay(gender)}</h3>
      {list.length === 0 ? (
        <p className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-6 text-center text-xs text-[var(--text-muted)]">
          Chưa có năm
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {list.map((s) => (
            <Card
              key={s.id}
              className={cn(
                'cursor-pointer p-3 transition hover:border-[var(--primary)] hover:shadow-sm',
                selectedSeasonId === s.id && 'border-[var(--primary)] bg-[var(--primary)]/5 ring-1 ring-[var(--primary)]/30',
              )}
              onClick={() => onPick(s)}
            >
              <div className="flex items-center gap-2">
                <Calendar size={14} className="text-[var(--text-muted)]" />
                <span className="text-xl font-bold tabular-nums">{s.year}</span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {s.competition_count} giải{s.note ? ` · ${s.note}` : ''}
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function SelectionSpecialtyTab() {
  const qc = useQueryClient();
  const nav = useSelectionNav();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [addGender, setAddGender] = useState<'male' | 'female'>('male');
  const [yearInput, setYearInput] = useState(String(new Date().getFullYear()));
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const { data: seasons, isLoading } = useQuery({
    queryKey: ['selectionSeasons', 'listWithStats'],
    queryFn: () => ipc<SeasonRow[]>('selectionSeasons:listWithStats'),
  });

  const allSeasons = seasons ?? [];

  const pickSeason = (s: SeasonRow) => {
    nav.setYear(s.year, s.id, s.gender as 'male' | 'female');
    navigate(`/selection/competitions${buildSelectionSearch({
      gender: s.gender,
      year: s.year,
      seasonId: s.id,
    })}`);
  };

  const createSeason = async () => {
    const year = Number(yearInput);
    if (!Number.isFinite(year) || year < 2000 || year > 2100) {
      setErr('Năm không hợp lệ.');
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      const row = await ipc<SeasonRow>('selectionSeasons:create', {
        gender: addGender,
        year,
        note: note.trim() || null,
      });
      invalidateEntityDomain(qc, 'selectionSeasons');
      setOpen(false);
      setNote('');
      pickSeason(row);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Không tạo được năm');
    } finally {
      setSaving(false);
    }
  };

  const counts = useMemo(() => ({
    male: allSeasons.filter((s) => s.gender === 'male').length,
    female: allSeasons.filter((s) => s.gender === 'female').length,
  }), [allSeasons]);

  if (isLoading) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Badge color="purple">Chuyên môn</Badge>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Tổng quan năm Nam/Nữ — click vào năm để sang tab Giải
          </p>
        </div>
        <Button size="sm" onClick={() => { setOpen(true); setErr(null); }}>
          <Plus size={14} /> Thêm nhóm Môn/Năm
        </Button>
      </div>

      {allSeasons.length === 0 ? (
        <EmptyState title="Chưa có nhóm nào" hint="Thêm nhóm Môn/Năm cho Nam hoặc Nữ." />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <YearGrid
            gender="male"
            seasons={allSeasons}
            selectedSeasonId={nav.seasonId}
            onPick={pickSeason}
          />
          <YearGrid
            gender="female"
            seasons={allSeasons}
            selectedSeasonId={nav.seasonId}
            onPick={pickSeason}
          />
        </div>
      )}

      <p className="text-xs text-[var(--text-muted)]">
        Nam: {counts.male} năm · Nữ: {counts.female} năm
      </p>

      <Modal open={open} onClose={() => setOpen(false)} title="Thêm nhóm Môn/Năm">
        <div className="space-y-3">
          {err && <p className="text-sm text-red-500">{err}</p>}
          <div>
            <Label>Chuyên môn</Label>
            <Select value={addGender} onChange={(e) => setAddGender(e.target.value as 'male' | 'female')}>
              <option value="male">Nam</option>
              <option value="female">Nữ</option>
            </Select>
          </div>
          <div>
            <Label>Năm dương lịch</Label>
            <Input type="number" value={yearInput} onChange={(e) => setYearInput(e.target.value)} />
          </div>
          <div>
            <Label>Ghi chú (tuỳ chọn)</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: Mùa tuyển chọn 2026" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Hủy</Button>
            <Button onClick={createSeason} disabled={saving}>{saving ? 'Đang lưu…' : 'Tạo & sang Giải'}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
