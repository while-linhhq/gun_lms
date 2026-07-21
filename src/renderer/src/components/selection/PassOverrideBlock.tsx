import { Badge, Input, Select } from '@/components/ui';

export function PassOverrideBlock({
  autoPassed,
  passOverride,
  passReason,
  effective,
  onOverrideChange,
  onReasonChange,
}: {
  autoPassed: boolean;
  passOverride: boolean | null;
  passReason: string;
  effective: unknown;
  onOverrideChange: (v: boolean | null) => void;
  onReasonChange: (v: string) => void;
}) {
  return (
    <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold">Kết quả</span>
        <Badge color={autoPassed ? 'green' : 'red'}>
          Tự tính: {autoPassed ? 'Đạt' : 'Không đạt'}
        </Badge>
        {passOverride != null && (
          <Badge color="blue">HLV điều chỉnh: {passOverride ? 'Đạt' : 'Không đạt'}</Badge>
        )}
        {effective != null && (
          <Badge color={effective ? 'green' : 'red'}>
            Hiệu lực: {effective ? 'Đạt' : 'Không đạt'}
          </Badge>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Điều chỉnh Đạt/Không đạt</span>
          <Select
            value={passOverride === null ? '' : passOverride ? 'pass' : 'fail'}
            onChange={(e) => {
              const v = e.target.value;
              onOverrideChange(v === '' ? null : v === 'pass');
            }}
          >
            <option value="">Theo tự tính</option>
            <option value="pass">Ép Đạt</option>
            <option value="fail">Ép Không đạt</option>
          </Select>
        </div>
        {passOverride != null && (
          <div>
            <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
              Lý do điều chỉnh <span className="text-[var(--ring-red)]">*</span>
            </span>
            <Input
              value={passReason}
              onChange={(e) => onReasonChange(e.target.value)}
              placeholder="Bắt buộc khi điều chỉnh"
            />
          </div>
        )}
      </div>
    </div>
  );
}
