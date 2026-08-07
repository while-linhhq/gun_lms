import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';

// Register custom numeric font sizes (pt)
const SizeStyle = ReactQuill.Quill.import('attributors/style/size') as any;
SizeStyle.whitelist = [
  '8pt', '9pt', '10pt', '11pt', '12pt', '13pt', '14pt', '15pt',
  '16pt', '18pt', '20pt', '22pt', '24pt', '28pt', '32pt', '36pt', '42pt', '48pt', '60pt', '72pt',
];
(ReactQuill.Quill as any).register('attributors/style/size', SizeStyle, true);
import { ArrowLeft, Save } from 'lucide-react';
import { useCreate, useGet, useList, useUpdate } from '@/lib/hooks';
import type { TeamRow, PlanPeriodRow } from '@/lib/types';
import { Button, Card, Input, Label, PageHeader, Select, Spinner } from '@/components/ui';
import { DatePicker } from '@/components/DatePicker';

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

export function PeriodFormPage() {
  const nav = useNavigate();
  const location = useLocation();
  const queryYearId = Number(new URLSearchParams(location.search).get('yearId'));
  const { id } = useParams();
  const periodId = id ? Number(id) : null;
  const isEdit = Number.isFinite(periodId ?? NaN);

  const { data: plan, isLoading } = useGet<PlanPeriodRow>('plansPeriod', periodId);
  const { data: teams = [] } = useList<TeamRow>('teams');
  const create = useCreate<PlanPeriodRow>('plansPeriod');
  const update = useUpdate<PlanPeriodRow>('plansPeriod');

  const [form, setForm] = useState({
    title: '',
    team_id: 0,
    period_type: 'month',
    period_start: '',
    period_end: '',
    content: '',
  });

  useEffect(() => {
    if (!plan) return;
    setForm({
      title: plan.title ?? '',
      team_id: plan.team_id ?? 0,
      period_type: plan.period_type ?? 'month',
      period_start: plan.period_start ?? '',
      period_end: plan.period_end ?? '',
      content: plan.content ?? '',
    });
  }, [plan]);

  const title = useMemo(() => (isEdit ? 'Chỉnh sửa kế hoạch' : 'Tạo kế hoạch mới'), [isEdit]);
  const effectiveYearId = plan?.year_id ?? (Number.isInteger(queryYearId) ? queryYearId : null);
  const goBack = () => nav(effectiveYearId ? `/plans/year/${effectiveYearId}` : '/plans');

  const save = async () => {
    if (!form.title.trim() || !effectiveYearId) return;

    const payload = {
      year_id: effectiveYearId,
      title: form.title.trim(),
      team_id: form.team_id || null,
      period_type: form.period_type,
      period_start: form.period_start,
      period_end: form.period_end || null,
      content: form.content,
    };

    if (isEdit && periodId) {
      await update.mutateAsync({ id: periodId, payload });
      goBack();
      return;
    }

    const created = await create.mutateAsync(payload);
    nav(`/plans/period/${created.id}?yearId=${effectiveYearId}`);
  };

  if (isEdit && isLoading) return <Spinner />;

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title={title}
        actions={
          <div className="flex gap-2">
            <Button onClick={goBack}>
              <ArrowLeft size={16} /> Quay lại
            </Button>
            <Button variant="primary" onClick={save} disabled={create.isPending || update.isPending}>
              <Save size={16} /> Lưu kế hoạch
            </Button>
          </div>
        }
      />

      <Card className="p-5">
        <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
          <div className="space-y-4">
            <div>
              <Label>Tiêu đề kế hoạch</Label>
              <Input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Ví dụ: Kế hoạch huấn luyện tháng 8"
              />
            </div>

            <div>
              <Label>Nội dung kế hoạch</Label>
              <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-white [&_.ql-container]:min-h-[520px] [&_.ql-editor]:min-h-[520px]">
                <ReactQuill
                  theme="snow"
                  value={form.content}
                  onChange={(content) => setForm({ ...form, content })}
                  modules={quillModules}
                  formats={quillFormats}
                  placeholder="Soạn nội dung: Chỉ tiêu thành tích, mục tiêu kỹ thuật, kế hoạch bắn đạn thật, chuẩn bị giải đấu..."
                />
              </div>
            </div>
          </div>

          <aside className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
            <div>
              <Label>Đội áp dụng</Label>
              <Select value={form.team_id} onChange={(e) => setForm({ ...form, team_id: Number(e.target.value) })}>
                <option value={0}>— Không gắn đội —</option>
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>{team.name}</option>
                ))}
              </Select>
            </div>

            <div>
              <Label>Loại kỳ</Label>
              <Select value={form.period_type} onChange={(e) => setForm({ ...form, period_type: e.target.value })}>
                <option value="week">Tuần</option>
                <option value="month">Tháng</option>
                <option value="year">Năm</option>
              </Select>
            </div>

            <div>
              <Label>Từ ngày</Label>
              <DatePicker value={form.period_start} onChange={(period_start) => setForm({ ...form, period_start })} />
            </div>

            <div>
              <Label>Đến ngày</Label>
              <DatePicker value={form.period_end} onChange={(period_end) => setForm({ ...form, period_end })} />
            </div>
          </aside>
        </div>
      </Card>
    </div>
  );
}
