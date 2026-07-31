import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';

// Register custom numeric font sizes (pt)
const SizeStyle = ReactQuill.Quill.import('attributors/style/size') as any;
SizeStyle.whitelist = [
  '8pt', '9pt', '10pt', '11pt', '12pt', '13pt', '14pt', '15pt',
  '16pt', '18pt', '20pt', '22pt', '24pt', '28pt', '32pt', '36pt', '42pt', '48pt', '60pt', '72pt',
];
(ReactQuill.Quill as any).register('attributors/style/size', SizeStyle, true);
import { ArrowLeft, Save, Printer } from 'lucide-react';
import { useCreate, useGet, useList, useUpdate } from '@/lib/hooks';
import type { DisciplineRow, TeamRow, TrainingPlanRow } from '@/lib/types';
import { Button, Card, Input, Label, PageHeader, Select, Spinner } from '@/components/ui';
import { resolvePlanBack, type TeamNavState } from '@/lib/team-nav';
import { isPlanCalendarNavState, type PlanFormNavState } from '@/lib/plan-nav';
import { PlanFileList } from '@/components/plan-files/PlanFileList';
import { PlanPrintDialog } from '@/components/plan-files/PlanPrintDialog';

const quillModules = {
  toolbar: {
    container: [
      [{ font: [] }],
      [{ size: ['8pt', '9pt', '10pt', '11pt', '12pt', false, '14pt', '16pt', '18pt', '20pt', '24pt', '28pt', '32pt', '36pt', '42pt', '48pt', '60pt', '72pt'] }],
      ['bold', 'italic', 'underline', 'strike'],
      [{ color: [] }, { background: [] }],
      [{ script: 'super' }, { script: 'sub' }],
      [{ header: [1, 2, 3, false] }],
      [{ list: 'ordered' }, { list: 'bullet' }],
      [{ indent: '-1' }, { indent: '+1' }],
      [{ align: [] }],
      ['blockquote', 'code-block'],
      ['table'],
      ['link', 'image', 'video'],
      ['clean'],
    ],
    handlers: {
      table(this: { quill: any }) {
        const cols = prompt('Số cột:', '3');
        const rows = prompt('Số dòng:', '3');
        if (rows && cols) {
          const t = this.quill.getModule('table');
          if (t) t.insertTable(parseInt(rows, 10), parseInt(cols, 10));
        }
      },
      image(this: { quill: any }) {
        const url = prompt('Nhập URL hình ảnh:', '');
        if (url) this.quill.format('image', url);
      },
      video(this: { quill: any }) {
        const url = prompt('Nhập URL video:', '');
        if (url) this.quill.format('video', url);
      },
    },
  },
  table: true,
};

const quillFormats = [
  'font', 'size',
  'bold', 'italic', 'underline', 'strike',
  'color', 'background',
  'script',
  'header',
  'list', 'bullet',
  'indent',
  'align',
  'blockquote', 'code-block',
  'table',
  'link', 'image', 'video',
];

export function PlanFormPage() {
  const nav = useNavigate();
  const location = useLocation();
  const returnState = (location.state as PlanFormNavState | null) ?? null;
  const queryYearId = Number(new URLSearchParams(location.search).get('yearId'));
  const { id } = useParams();
  const planId = id ? Number(id) : null;
  const isEdit = Number.isFinite(planId ?? NaN);

  const { data: plan, isLoading } = useGet<TrainingPlanRow>('trainingPlans', planId);
  const { data: disciplines = [] } = useList<DisciplineRow>('disciplines');
  const { data: teams = [] } = useList<TeamRow>('teams');
  const create = useCreate<TrainingPlanRow>('trainingPlans');
  const update = useUpdate<TrainingPlanRow>('trainingPlans');
  const [saveError, setSaveError] = useState('');
  const [printOpen, setPrintOpen] = useState(false);

  const [form, setForm] = useState({
    title: '',
    team_id: 0,
    discipline_id: 0,
    tags: '',
    content: '',
  });

  useEffect(() => {
    if (!plan) return;
    setForm({
      title: plan.title ?? '',
      team_id: plan.team_id ?? 0,
      discipline_id: plan.discipline_id ?? 0,
      tags: plan.tags ?? '',
      content: plan.content ?? '',
    });
  }, [plan]);

  const title = useMemo(() => (isEdit ? 'Chỉnh sửa giáo án' : 'Tạo giáo án mới'), [isEdit]);
  const backLabel = isPlanCalendarNavState(returnState) ? 'Quay lại xem giáo án' : 'Quay lại';

  const teamMap = useMemo(() => new Map(teams.map((t) => [t.id, t.name])), [teams]);

  const teamDiscs = useMemo(
    () => disciplines.filter(
      (d) => !form.team_id || d.team_id == null || Number(d.team_id) === Number(form.team_id),
    ),
    [disciplines, form.team_id],
  );

  const disciplineLabel = (d: DisciplineRow) => {
    if (form.team_id) return d.name;
    const teamName = teamMap.get(Number(d.team_id ?? 0));
    return teamName ? `${d.name} — ${teamName}` : d.name;
  };

  const printTeamName = form.team_id ? teamMap.get(form.team_id) ?? null : null;
  const printDiscName = form.discipline_id
    ? teamDiscs.find((d) => d.id === form.discipline_id)?.name ?? null
    : null;
  const printTags = form.tags.split(',').map((t) => t.trim()).filter(Boolean);
  const printPlan: TrainingPlanRow | null = isEdit && plan
    ? {
      ...plan,
      title: form.title.trim() || plan.title,
      team_id: form.team_id || null,
      discipline_id: form.discipline_id || null,
      tags: form.tags.trim() || null,
      content: form.content,
    }
    : null;

  const effectiveYearId = plan?.year_id ?? (Number.isInteger(queryYearId) ? queryYearId : null);
  const goBack = () => {
    if (isPlanCalendarNavState(returnState)) {
      nav(`/plans/year/${returnState.yearId}`, {
        state: {
          reopenCalendar: {
            stageId: returnState.stageId,
            athleteId: returnState.athleteId,
            viewPlanId: returnState.planId,
          },
        },
      });
      return;
    }
    if (returnState?.from === 'team') {
      resolvePlanBack(returnState as TeamNavState, nav);
      return;
    }
    nav(effectiveYearId ? `/plans/year/${effectiveYearId}` : '/plans');
  };

  const save = async () => {
    setSaveError('');
    if (!form.title.trim()) {
      setSaveError('Tiêu đề giáo án là bắt buộc');
      return;
    }
    if (!effectiveYearId) {
      setSaveError('Không xác định được năm — hãy mở giáo án từ trang Kế hoạch theo năm.');
      return;
    }
    const payload = {
      year_id: effectiveYearId,
      title: form.title.trim(),
      team_id: form.team_id || null,
      discipline_id: form.discipline_id || null,
      tags: form.tags.trim() || null,
      content: form.content,
    };

    try {
      if (isEdit && planId) {
        await update.mutateAsync({ id: planId, payload });
        goBack();
        return;
      }
      const created = await create.mutateAsync(payload);
      if (returnState?.from === 'team') {
        nav(`/plans/library/${created.id}`, { state: returnState });
      } else {
        nav(`/plans/library/${created.id}?yearId=${effectiveYearId}`);
      }
    } catch (err) {
      setSaveError((err as Error).message || 'Không lưu được giáo án');
    }
  };

  if (isEdit && isLoading) return <Spinner />;

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title={title}
        actions={
          <div className="flex gap-2">
            <Button onClick={goBack}>
              <ArrowLeft size={16} /> {backLabel}
            </Button>
            {isEdit && planId && (
              <Button onClick={() => setPrintOpen(true)}>
                <Printer size={16} /> In giáo án
              </Button>
            )}
            <Button variant="primary" onClick={() => { void save(); }} disabled={create.isPending || update.isPending}>
              <Save size={16} /> Lưu giáo án
            </Button>
          </div>
        }
      />

      {saveError && (
        <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{saveError}</p>
      )}

      <Card className="p-5">
        <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
          <div className="space-y-4">
            <div>
              <Label>Tiêu đề giáo án</Label>
              <Input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Ví dụ: Giáo án kiểm soát cò 10m súng ngắn hơi"
              />
            </div>

            <PlanFileList planId={isEdit ? planId : null} />

            <div>
              <Label>Ghi chú (tuỳ chọn)</Label>
              <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-white [&_.ql-container]:min-h-[280px] [&_.ql-editor]:min-h-[280px]">
                <ReactQuill
                  theme="snow"
                  value={form.content}
                  onChange={(content) => setForm({ ...form, content })}
                  modules={quillModules}
                  formats={quillFormats}
                  placeholder="Ghi chú HLV, mục tiêu buổi… (không bắt buộc nếu đã đính kèm file)"
                />
              </div>
            </div>
          </div>

          <aside className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
            <div>
              <Label>Đội áp dụng</Label>
              <Select value={form.team_id} onChange={(e) => setForm({ ...form, team_id: Number(e.target.value), discipline_id: 0 })}>
                <option value={0}>— Không gắn đội —</option>
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>{team.name}</option>
                ))}
              </Select>
            </div>

            <div>
              <Label>Nội dung áp dụng</Label>
              <Select value={form.discipline_id} onChange={(e) => setForm({ ...form, discipline_id: Number(e.target.value) })}>
                <option value={0}>— Không gắn nội dung —</option>
                {teamDiscs.length > 0
                  ? teamDiscs.map((d) => (
                    <option key={d.id} value={d.id}>{disciplineLabel(d)}</option>
                  ))
                  : <option disabled>— Chưa có nội dung bắn —</option>}
              </Select>
              {!form.team_id && teamDiscs.length > 0 && (
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Đang hiển thị tất cả nội dung bắn. Chọn đội để lọc theo đội.
                </p>
              )}
              {form.team_id && teamDiscs.length === 0 && (
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Đội này chưa có nội dung bắn. Tạo tại mục Nội dung bắn.
                </p>
              )}
            </div>

            <div>
              <Label>Thẻ (tag)</Label>
              <Input
                value={form.tags}
                onChange={(e) => setForm({ ...form, tags: e.target.value })}
                placeholder="cơ bản, cò, tâm lý, khởi động"
              />
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Phân cách bằng dấu phẩy. Dùng để lọc khi gán giáo án vào giai đoạn trên board Kế hoạch.
              </p>
            </div>
          </aside>
        </div>
      </Card>

      <PlanPrintDialog
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        plan={printPlan}
        teamName={printTeamName}
        disciplineName={printDiscName}
        tags={printTags}
      />
    </div>
  );
}
