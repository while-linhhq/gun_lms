// AthletesPage.tsx — Tab Nam / Nữ thay vì dropdown giới tính

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Search, TrendingDown, Users, Target, Percent } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useCreate, useList, useRemove } from '@/lib/hooks';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import type { AthleteDetailed, AthleteRow, TeamRow } from '@/lib/types';
import {
  Card, PageHeader, Button, Input, Select, Label, Textarea, Modal, Badge, Spinner, EmptyState, Avatar, AvatarUpload, cn,
} from '@/components/ui';
import { fileToAvatarDataUrl } from '@/lib/image';
import { useAppDialog } from '@/lib/app-dialog';
import { DatePicker } from '@/components/DatePicker';
import { genderDisplay, genderFilterLabel, matchesGenderFilter, type GenderFilter } from '@/lib/gender';
import { skillGroupLabel, type SkillGroup } from '@/lib/skill-group';

function ageFrom(dob: string | null): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  const diff = Date.now() - d.getTime();
  return Math.floor(diff / (365.25 * 24 * 3600 * 1000));
}

type GenderTab = 'all' | 'male' | 'female';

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

export function AthletesPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { confirm } = useAppDialog();

  const { data: athletes, isLoading } = useQuery({
    queryKey: ['athletes', 'listDetailed'],
    queryFn: () => ipc<AthleteDetailed[]>('athletes:listDetailed'),
  });

  const create = useCreate<AthleteRow>('athletes');
  const remove = useRemove('athletes');
  const { data: teams } = useList<TeamRow>('teams');

  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [genderTab, setGenderTab] = useState<GenderTab>('all');

  const emptyForm = {
    full_name: '', gender: 'male', dob: '', join_date: '', phone: '', status: 'active', notes: '', avatar_path: '' as string,
    athlete_code: '', ethnic_group: '', id_card: '', id_card_issue_date: '', id_card_issue_place: '',
    email: '', address: '', temporary_address: '', dormitory: '',
    height_cm: '', weight_kg: '', skill_group: 'unclassified' as SkillGroup, team_id: 0,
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
    if (form.gender !== 'male' && form.gender !== 'female') return;

    const payload: Record<string, any> = {
      full_name: form.full_name.trim(),
      gender: form.gender,
      dob: form.dob || null,
      join_date: form.join_date || null,
      phone: form.phone || null,
      status: form.status,
      notes: form.notes || null,
      avatar_path: form.avatar_path || null,
      athlete_code: form.athlete_code || null,
      ethnic_group: form.ethnic_group || null,
      id_card: form.id_card || null,
      id_card_issue_date: form.id_card_issue_date || null,
      id_card_issue_place: form.id_card_issue_place || null,
      email: form.email || null,
      address: form.address || null,
      temporary_address: form.temporary_address || null,
      dormitory: form.dormitory || null,
      height_cm: form.height_cm ? Number(form.height_cm) : null,
      weight_kg: form.weight_kg ? Number(form.weight_kg) : null,
      skill_group: form.skill_group,
    };

    const newAthlete = await create.mutateAsync(payload);
    const athleteId = (newAthlete as any).id ?? (newAthlete as any).lastInsertRowid;

    if (form.team_id && athleteId) {
      await ipc('teams:addMember', form.team_id, athleteId, 'member');
    }

    await invalidateEntityDomain(qc, 'athletes');

    setForm(emptyForm);
    setAvatarErr(null);
    setOpen(false);
  };

  const filtered = useMemo(() => {
    if (!athletes) return [];
    return athletes.filter((a) => {
      if (statusFilter !== 'all' && (a.status ?? 'active') !== statusFilter) return false;
      if (genderTab !== 'all' && a.gender !== genderTab) return false;
      if (q && !a.full_name.toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    });
  }, [athletes, q, statusFilter, genderTab]);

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

      {/* Tab Nam / Nữ */}
      <div className="mb-3 flex gap-1 border-b border-[var(--border)]">
        <button
          onClick={() => setGenderTab('all')}
          className={cn(
            'px-4 py-2 text-sm font-medium transition-colors border-b-2',
            genderTab === 'all' ? 'border-[var(--accent)] text-[var(--text)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]',
          )}
        >
          Tất cả
        </button>
        <button
          onClick={() => setGenderTab('male')}
          className={cn(
            'px-4 py-2 text-sm font-medium transition-colors border-b-2',
            genderTab === 'male' ? 'border-[var(--accent)] text-[var(--text)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]',
          )}
        >
          Nam
        </button>
        <button
          onClick={() => setGenderTab('female')}
          className={cn(
            'px-4 py-2 text-sm font-medium transition-colors border-b-2',
            genderTab === 'female' ? 'border-[var(--accent)] text-[var(--text)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]',
          )}
        >
          Nữ
        </button>
      </div>

      {/* Search + filter */}
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-faint)]" />
          <Input
            className="pl-9"
            placeholder="Tìm theo tên..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="w-full sm:w-40">
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}>
            <option value="all">Tất cả trạng thái</option>
            <option value="active">Đang tập</option>
            <option value="inactive">Nghỉ</option>
          </Select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={q || statusFilter !== 'all' || genderTab !== 'all' ? 'Không có VĐV khớp bộ lọc' : 'Chưa có vận động viên'}
          hint={q || statusFilter !== 'all' || genderTab !== 'all' ? 'Thử đổi từ khóa hoặc bộ lọc.' : 'Thêm VĐV đầu tiên để bắt đầu.'}
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-left text-xs uppercase tracking-wide text-[var(--text-muted)]">
                <th className="px-4 py-2.5 font-semibold">Vận động viên</th>
                <th className="px-4 py-2.5 font-semibold">Mã số</th>
                <th className="px-4 py-2.5 font-semibold">Đẳng cấp</th>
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
                            {genderDisplay(a.gender)}
                            {age != null && ` • ${age} tuổi`}
                            {a.phone && ` • ${a.phone}`}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[var(--text-muted)]">
                      {a.athlete_code || `VĐV-${String(a.id).padStart(3, '0')}`}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge color={a.skill_group === 'group_1' ? 'gold' : a.skill_group === 'group_2' ? 'blue' : a.skill_group === 'group_3' ? 'green' : 'gray'}>
                        {skillGroupLabel(a.skill_group)}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-center tabular-nums">{a.session_count}</td>
                    <td className="px-4 py-2.5 text-center">
                      <AttendancePill rate={a.attendance_rate} />
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                      {a.avg_score ?? '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-[var(--text-muted)]">
                      {a.best_score ?? '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge color={(a.status ?? 'active') === 'active' ? 'green' : 'gray'}>
                        {(a.status ?? 'active') === 'active' ? 'Đang tập' : 'Nghỉ'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        className="text-[var(--text-faint)] transition-colors hover:text-[var(--ring-red)]"
                        onClick={(e) => {
                          e.stopPropagation();
                          void (async () => {
                            if (await confirm({
                              message: `Xóa VĐV "${a.full_name}"?`,
                              danger: true,
                              confirmLabel: 'Xóa',
                            })) {
                              remove.mutate(a.id, {
                                onSuccess: () => qc.invalidateQueries({ queryKey: ['athletes'] }),
                              });
                            }
                          })();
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

      {/* Big modal with full athlete info */}
      <Modal open={open} onClose={() => setOpen(false)} title="Thêm vận động viên" wide>
        <div className="-mx-4 -mt-2 max-h-[calc(100vh-18rem)] overflow-y-auto px-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Left column: avatar */}
            <div className="sticky top-0 flex flex-col items-center gap-2 self-start bg-[var(--bg)] py-2 md:h-[calc(100vh-18rem)]">
              <AvatarUpload
                name={form.full_name || 'VĐV'}
                value={form.avatar_path || null}
                onFile={pickAvatar}
                onClear={() => setForm({ ...form, avatar_path: '' })}
                error={avatarErr}
              />
              <span className="text-xs text-[var(--text-muted)]">Ảnh đại diện</span>
              <div className="mt-auto flex w-full flex-col gap-2 pt-4">
                <Button variant="primary" className="w-full" onClick={submit} disabled={create.isPending || (form.gender !== 'male' && form.gender !== 'female')}>
                  Lưu VĐV
                </Button>
                <Button className="w-full" onClick={() => setOpen(false)}>Hủy</Button>
              </div>
            </div>

            {/* Middle + right columns: fields */}
            <div className="space-y-3 md:col-span-2">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>Mã số VĐV</Label>
                  <Input value={form.athlete_code} onChange={e => setForm({...form, athlete_code: e.target.value})} placeholder="VDV-001" />
                </div>
                <div>
                  <Label>Tên đầy đủ <span className="text-[var(--ring-red)]">*</span></Label>
                  <Input value={form.full_name} onChange={e => setForm({...form, full_name: e.target.value})} placeholder="Nguyễn Văn A" />
                </div>
                <div>
                  <Label>Giới tính</Label>
                  <Select value={form.gender} onChange={e => setForm({...form, gender: e.target.value as 'male' | 'female'})}>
                    <option value="male">Nam</option>
                    <option value="female">Nữ</option>
                  </Select>
                </div>
                <div>
                  <Label>Ngày sinh</Label>
                  <DatePicker format="short" value={form.dob} onChange={(dob) => setForm({...form, dob})} />
                </div>
                <div>
                  <Label>Ngày vào đội</Label>
                  <DatePicker format="short" value={form.join_date} onChange={(join_date) => setForm({...form, join_date})} />
                </div>
                <div>
                  <Label>Số điện thoại</Label>
                  <Input value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} placeholder="0912 345 678" />
                </div>
                <div>
                  <Label>CMND/CCCD</Label>
                  <Input value={form.id_card} onChange={e => setForm({...form, id_card: e.target.value})} placeholder="001234567890" />
                </div>
                <div>
                  <Label>Ngày cấp CMND/CCCD</Label>
                  <DatePicker format="short" value={form.id_card_issue_date} onChange={(id_card_issue_date) => setForm({...form, id_card_issue_date})} />
                </div>
                <div>
                  <Label>Nơi cấp CMND/CCCD</Label>
                  <Input value={form.id_card_issue_place} onChange={e => setForm({...form, id_card_issue_place: e.target.value})} placeholder="Công an quận/huyện..." />
                </div>
                <div>
                  <Label>Email</Label>
                  <Input value={form.email} onChange={e => setForm({...form, email: e.target.value})} placeholder="email@example.com" />
                </div>
                <div>
                  <Label>Dân tộc</Label>
                  <Input value={form.ethnic_group} onChange={e => setForm({...form, ethnic_group: e.target.value})} placeholder="Kinh" />
                </div>
                <div>
                  <Label>Đẳng cấp</Label>
                  <Select value={form.skill_group} onChange={e => setForm({...form, skill_group: e.target.value as SkillGroup})}>
                    <option value="group_1">Nhóm 1</option>
                    <option value="group_2">Nhóm 2</option>
                    <option value="group_3">Nhóm 3</option>
                    <option value="unclassified">Chưa phân cấp</option>
                  </Select>
                </div>
                <div>
                  <Label>Chiều cao (cm)</Label>
                  <Input type="number" value={form.height_cm} onChange={e => setForm({...form, height_cm: e.target.value})} placeholder="170" />
                </div>
                <div>
                  <Label>Cân nặng (kg)</Label>
                  <Input type="number" value={form.weight_kg} onChange={e => setForm({...form, weight_kg: e.target.value})} placeholder="65" />
                </div>
                <div>
                  <Label>Trạng thái</Label>
                  <Select value={form.status} onChange={e => setForm({...form, status: e.target.value})}>
                    <option value="active">Đang tập</option>
                    <option value="inactive">Nghỉ</option>
                  </Select>
                </div>
                <div>
                  <Label>Đội</Label>
                  <Select value={form.team_id} onChange={e => setForm({...form, team_id: Number(e.target.value)})}>
                    <option value={0}>— Chưa chọn —</option>
                    {teams?.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </Select>
                </div>
              </div>
              <div>
                <Label>Địa chỉ thường trú</Label>
                <Input value={form.address} onChange={e => setForm({...form, address: e.target.value})} placeholder="Số nhà, đường, quận/huyện..." />
              </div>
              <div>
                <Label>Địa chỉ tạm trú</Label>
                <Input value={form.temporary_address} onChange={e => setForm({...form, temporary_address: e.target.value})} placeholder="Nơi ở hiện tại (nếu khác thường trú)..." />
              </div>
              <div>
                <Label>Ký túc xá</Label>
                <Input value={form.dormitory} onChange={e => setForm({...form, dormitory: e.target.value})} placeholder="Phòng, tầng, khu..." />
              </div>
              <div>
                <Label>Ghi chú</Label>
                <Textarea rows={3} value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} placeholder="Nội dung sở trường, đặc điểm, ghi chú về VĐV..." />
              </div>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
