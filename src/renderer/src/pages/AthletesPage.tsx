// Athletes roster: enriched list with avatars, stats + CRUD.
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Search, TrendingDown, Users, Target, Percent } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useCreate, useRemove } from '@/lib/hooks';
import type { AthleteDetailed, AthleteRow } from '@/lib/types';
import {
  Card, PageHeader, Button, Input, Select, Label, Textarea, Modal, Badge, Spinner, EmptyState, Avatar, AvatarUpload, cn,
} from '@/components/ui';
import { fileToAvatarDataUrl } from '@/lib/image';

function ageFrom(dob: string | null): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  const diff = Date.now() - d.getTime();
  return Math.floor(diff / (365.25 * 24 * 3600 * 1000));
}

export function AthletesPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: athletes, isLoading } = useQuery({
    queryKey: ['athletes', 'listDetailed'],
    queryFn: () => ipc<AthleteDetailed[]>('athletes:listDetailed'),
  });
  const create = useCreate<AthleteRow>('athletes');
  const remove = useRemove('athletes');
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const emptyForm = {
    full_name: '', gender: 'male', dob: '', join_date: '', phone: '', status: 'active', notes: '', avatar_path: '' as string,
  };
  const [form, setForm] = useState(emptyForm);
  const [avatarErr, setAvatarErr] = useState<string | null>(null);

  const pickAvatar = async (file: File) => {
    setAvatarErr(null);
    try {
      const dataUrl = await fileToAvatarDataUrl(file);
      setForm((prev) => ({ ...prev, avatar_path: dataUrl }));
    } catch (err) {
      setAvatarErr(err instanceof Error ? err.message : 'Lỗi xử lý ảnh.');
    }
  };

  const submit = async () => {
    if (!form.full_name.trim()) return;
    await create.mutateAsync({
      full_name: form.full_name.trim(),
      gender: form.gender,
      dob: form.dob || null,
      join_date: form.join_date || null,
      phone: form.phone || null,
      status: form.status,
      notes: form.notes || null,
      avatar_path: form.avatar_path || null,
    });
    await qc.invalidateQueries({ queryKey: ['athletes'] });
    setForm(emptyForm);
    setAvatarErr(null);
    setOpen(false);
  };

  const filtered = useMemo(() => {
    if (!athletes) return [];
    return athletes.filter((a) => {
      if (statusFilter !== 'all' && (a.status ?? 'active') !== statusFilter) return false;
      if (q && !a.full_name.toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    });
  }, [athletes, q, statusFilter]);

  const summary = useMemo(() => {
    const list = athletes ?? [];
    const active = list.filter((a) => (a.status ?? 'active') === 'active').length;
    const declining = list.filter((a) => a.declining).length;
    const scored = list.filter((a) => a.avg_score != null);
    const avgAll = scored.length
      ? +(scored.reduce((s, a) => s + (a.avg_score ?? 0), 0) / scored.length).toFixed(1)
      : null;
    const avgAtt = list.length
      ? Math.round(list.reduce((s, a) => s + a.attendance_rate, 0) / list.length)
      : 0;
    return { total: list.length, active, declining, avgAll, avgAtt };
  }, [athletes]);

  if (isLoading) return <Spinner />;

  return (
    <div>
      <PageHeader
        title="Vận động viên"
        subtitle="Hồ sơ, thành tích, chuyên cần và cảnh báo sa sút"
        actions={
          <Button variant="primary" onClick={() => setOpen(true)}>
            <Plus size={16} /> Thêm VĐV
          </Button>
        }
      />

      {/* Summary stat strip */}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <MiniStat icon={Users} color="var(--ring-blue)" label="Tổng VĐV" value={summary.total} />
        <MiniStat icon={Target} color="var(--ring-green)" label="Đang tập" value={summary.active} />
        <MiniStat icon={Percent} color="var(--gold-deep)" label="Chuyên cần TB" value={`${summary.avgAtt}%`} />
        <MiniStat icon={TrendingDown} color="var(--ring-red)" label="Đang sa sút" value={summary.declining} />
      </div>

      {/* Search + filter */}
      <div className="mb-3 flex items-center gap-2">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-faint)]" />
          <Input
            className="pl-9"
            placeholder="Tìm theo tên..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="w-40">
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}>
            <option value="all">Tất cả trạng thái</option>
            <option value="active">Đang tập</option>
            <option value="inactive">Nghỉ</option>
          </Select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={q || statusFilter !== 'all' ? 'Không có VĐV khớp bộ lọc' : 'Chưa có vận động viên'}
          hint={q || statusFilter !== 'all' ? 'Thử đổi từ khóa hoặc bộ lọc.' : 'Thêm VĐV đầu tiên để bắt đầu.'}
        />
      ) : (
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-left text-xs uppercase tracking-wide text-[var(--text-muted)]">
                <th className="px-4 py-2.5 font-semibold">Vận động viên</th>
                <th className="px-4 py-2.5 font-semibold">Mã số</th>
                <th className="px-4 py-2.5 text-center font-semibold">Buổi tập</th>
                <th className="px-4 py-2.5 text-center font-semibold">Chuyên cần</th>
                <th className="px-4 py-2.5 text-right font-semibold">Điểm TB</th>
                <th className="px-4 py-2.5 text-right font-semibold">Tốt nhất</th>
                <th className="px-4 py-2.5 font-semibold">Trạng thái</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => {
                const age = ageFrom(a.dob);
                return (
                  <tr
                    key={a.id}
                    className="cursor-pointer border-b border-[var(--border)] last:border-0 transition-colors hover:bg-[var(--bg-subtle)]"
                    onClick={() => nav(`/athletes/${a.id}`)}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={a.full_name} src={a.avatar_path} size={60} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-semibold text-[var(--text)]">
                            {a.full_name}
                            {a.declining && (
                              <span title="Đang sa sút">
                                <TrendingDown size={13} className="text-[var(--ring-red)]" />
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[var(--text-muted)]">
                            {a.gender === 'female' ? 'Nữ' : 'Nam'}
                            {age != null && ` • ${age} tuổi`}
                            {a.phone && ` • ${a.phone}`}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[var(--text-muted)]">
                      VĐV-{String(a.id).padStart(3, '0')}
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums">{a.session_count}</td>
                    <td className="px-4 py-3 text-center">
                      <AttendancePill rate={a.attendance_rate} />
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {a.avg_score ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--text-muted)]">
                      {a.best_score ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <Badge color={(a.status ?? 'active') === 'active' ? 'green' : 'gray'}>
                        {(a.status ?? 'active') === 'active' ? 'Đang tập' : 'Nghỉ'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        className="text-[var(--text-faint)] transition-colors hover:text-[var(--ring-red)]"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (confirm(`Xóa VĐV "${a.full_name}"?`)) {
                            remove.mutate(a.id, {
                              onSuccess: () => qc.invalidateQueries({ queryKey: ['athletes'] }),
                            });
                          }
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Thêm vận động viên">
        <div className="space-y-3">
          <div className="flex justify-center pb-1">
            <AvatarUpload
              name={form.full_name || 'VĐV'}
              value={form.avatar_path || null}
              onFile={pickAvatar}
              onClear={() => setForm({ ...form, avatar_path: '' })}
              error={avatarErr}
            />
          </div>
          <div>
            <Label>Họ và tên <span className="text-[var(--ring-red)]">*</span></Label>
            <Input
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder="Nguyễn Văn A"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Giới tính</Label>
              <Select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option value="male">Nam</option>
                <option value="female">Nữ</option>
              </Select>
            </div>
            <div>
              <Label>Ngày sinh</Label>
              <Input type="date" value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Ngày vào đội</Label>
              <Input type="date" value={form.join_date} onChange={(e) => setForm({ ...form, join_date: e.target.value })} />
            </div>
            <div>
              <Label>Số điện thoại</Label>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="0912 345 678" />
            </div>
          </div>
          <div>
            <Label>Trạng thái</Label>
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="active">Đang tập</option>
              <option value="inactive">Nghỉ</option>
            </Select>
          </div>
          <div>
            <Label>Ghi chú</Label>
            <Textarea
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Nội dung sở trường, đặc điểm, ghi chú về VĐV..."
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setOpen(false)}>Hủy</Button>
            <Button variant="primary" onClick={submit} disabled={create.isPending}>
              Lưu
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function MiniStat({
  icon: Icon,
  color,
  label,
  value,
}: {
  icon: typeof Users;
  color: string;
  label: string;
  value: string | number;
}) {
  return (
    <Card className="flex items-center gap-3 p-3">
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
        style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}
      >
        <Icon size={18} />
      </div>
      <div>
        <div className="text-xs text-[var(--text-muted)]">{label}</div>
        <div className="text-lg font-bold tabular-nums text-[var(--text)]">{value}</div>
      </div>
    </Card>
  );
}

function AttendancePill({ rate }: { rate: number }) {
  const color = rate >= 90 ? 'var(--ring-green)' : rate >= 75 ? 'var(--gold-deep)' : 'var(--ring-red)';
  return (
    <span
      className={cn('inline-flex min-w-[3rem] justify-center rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums')}
      style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}
    >
      {rate}%
    </span>
  );
}
