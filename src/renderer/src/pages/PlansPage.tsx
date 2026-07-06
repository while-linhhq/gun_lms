import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2, BookOpen, CalendarRange } from 'lucide-react';
import { useList, useRemove } from '@/lib/hooks';
import { useAppDialog } from '@/lib/app-dialog';
import type { TrainingPlanRow, PlanPeriodRow } from '@/lib/types';
import {
  Card, Button, Badge, Spinner, EmptyState, PageHeader,
} from '@/components/ui';

const PERIOD_LABEL: Record<string, string> = { year: 'Năm', month: 'Tháng', week: 'Tuần' };

const stripHtml = (html: string) => {
  if (!html) return '';
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
};

export function PlansPage() {
  const [tab, setTab] = useState<'library' | 'period'>('library');
  return (
    <div className="space-y-4">
      <PageHeader title="Giáo án & Kế hoạch" subtitle="Thư viện giáo án và kế hoạch năm/tháng/tuần" />
      <div className="mb-4 flex gap-1 border-b border-[var(--border)]">
        <TabBtn active={tab === 'library'} onClick={() => setTab('library')}>Thư viện giáo án</TabBtn>
        <TabBtn active={tab === 'period'} onClick={() => setTab('period')}>Kế hoạch</TabBtn>
      </div>
      {tab === 'library' ? <LibraryTab /> : <PeriodTab />}
    </div>
  );
}

function TabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${active ? 'border-[var(--accent)] text-[var(--text)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'}`}
    >
      {children}
    </button>
  );
}

function LibraryTab() {
  const nav = useNavigate();
  const { confirm } = useAppDialog();
  const { data, isLoading } = useList<TrainingPlanRow>('trainingPlans');
  const remove = useRemove('trainingPlans');

  const handleDelete = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    if (await confirm({ message: 'Bạn có chắc chắn muốn xóa giáo án này?', danger: true, confirmLabel: 'Xóa' })) {
      remove.mutate(id);
    }
  };

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button variant="primary" onClick={() => nav('/plans/library/create')}>
          <Plus size={16} /> Thêm giáo án
        </Button>
      </div>
      {isLoading ? <Spinner /> : !data || data.length === 0 ? (
        <EmptyState title="Chưa có giáo án" hint="Tạo giáo án đầu tiên" />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {data.map((p) => (
            <Card
              key={p.id}
              className="transition-all hover:bg-[var(--bg-subtle)] hover:shadow-sm"
            >
              <div className="cursor-pointer p-4" onClick={() => nav(`/plans/library/${p.id}`)}>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2 font-medium">
                    <BookOpen size={15} className="text-[var(--accent)]" />
                    {p.title}
                  </div>
                  <button
                    className="text-[var(--text-muted)] hover:text-red-600"
                    onClick={(e) => handleDelete(e, p.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                {p.content && (
                  <p className="mt-2 line-clamp-3 text-sm text-[var(--text-muted)]">
                    {stripHtml(p.content)}
                  </p>
                )}
                {p.tags && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {p.tags.split(',').map((t) => (
                      <Badge key={t}>{t.trim()}</Badge>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function PeriodTab() {
  const nav = useNavigate();
  const { confirm } = useAppDialog();
  const { data, isLoading } = useList<PlanPeriodRow>('plansPeriod');
  const remove = useRemove('plansPeriod');

  const handleDelete = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    if (await confirm({ message: 'Bạn có chắc chắn muốn xóa kế hoạch này?', danger: true, confirmLabel: 'Xóa' })) {
      remove.mutate(id);
    }
  };

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button variant="primary" onClick={() => nav('/plans/period/create')}>
          <Plus size={16} /> Thêm kế hoạch
        </Button>
      </div>
      {isLoading ? <Spinner /> : !data || data.length === 0 ? (
        <EmptyState title="Chưa có kế hoạch" hint="Tạo kế hoạch năm/tháng/tuần" />
      ) : (
        <div className="space-y-2">
          {data.map((p) => (
            <Card
              key={p.id}
              className="transition-all hover:bg-[var(--bg-subtle)] hover:shadow-sm"
            >
              <div
                className="flex cursor-pointer items-start justify-between p-4"
                onClick={() => nav(`/plans/period/${p.id}`)}
              >
                <div>
                  <div className="flex items-center gap-2 font-medium">
                    <CalendarRange size={15} className="text-[var(--accent)]" />
                    {p.title}
                    <Badge color="blue">{PERIOD_LABEL[p.period_type] ?? p.period_type}</Badge>
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-muted)]">
                    {p.period_start} → {p.period_end}
                  </div>
                  {p.content && (
                    <p className="mt-2 text-sm text-[var(--text-muted)] line-clamp-2">
                      {stripHtml(p.content)}
                    </p>
                  )}
                </div>
                <button
                  className="text-[var(--text-muted)] hover:text-red-600"
                  onClick={(e) => handleDelete(e, p.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
