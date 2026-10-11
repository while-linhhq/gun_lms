import { useState } from 'react';
import { Monitor } from 'lucide-react';
import { PageHeader, Card, Select } from '@/components/ui';
import {
  UI_SCALE_OPTIONS,
  getUiScale,
  setUiScale,
  type UiScalePercent,
} from '@/lib/ui-scale';

export function SettingsPage() {
  const [scale, setScale] = useState<UiScalePercent>(() => getUiScale());

  const onScaleChange = (value: string) => {
    const next = Number(value) as UiScalePercent;
    if (!(UI_SCALE_OPTIONS as readonly number[]).includes(next)) return;
    setScale(next);
    setUiScale(next);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Cài đặt"
        subtitle="Tuỳ chỉnh giao diện và trải nghiệm chung của ứng dụng"
      />

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-[var(--text)]">Tỷ lệ & bố cục</h2>
        <Card className="flex flex-wrap items-center gap-4 p-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)]/10 text-[var(--accent)]">
            <Monitor size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[var(--text)]">Tỷ lệ giao diện</p>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Thay đổi kích thước chữ, nút và các thành phần trên toàn ứng dụng.
              Nên dùng 90–125% để dễ đọc.
            </p>
          </div>
          <Select
            className="w-28 shrink-0"
            value={String(scale)}
            onChange={(e) => onScaleChange(e.target.value)}
            aria-label="Tỷ lệ giao diện"
          >
            {UI_SCALE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>{opt}%</option>
            ))}
          </Select>
        </Card>
      </section>
    </div>
  );
}
