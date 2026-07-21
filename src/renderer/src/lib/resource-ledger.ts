import type { ResourceLedgerRow, ResourceMilestoneRow } from '@/lib/types';

export function ledgerTxnLabel(row: ResourceLedgerRow): string {
  const note = row.note ?? '';
  if (note.includes('Tồn khởi tạo')) return 'Tồn khởi tạo';
  if (note.startsWith('Chốt buổi')) return 'Chốt buổi';
  if (note.startsWith('Mượn buổi')) return 'Mượn súng';
  if (note.startsWith('Hoàn tác')) return 'Hoàn tác';
  if (note.startsWith('Trả buổi')) return 'Hoàn tác ghi mượn';
  if (row.txn_type === 'in') return 'Nhập kho';
  if (row.txn_type === 'out') return 'Xuất kho';
  return row.txn_type;
}

export function ledgerTxnColor(label: string): 'green' | 'red' | 'blue' | 'amber' | 'gray' {
  if (label === 'Tồn khởi tạo' || label === 'Nhập kho' || label === 'Hoàn tác' || label === 'Hoàn tác ghi mượn') return 'green';
  if (label === 'Chốt buổi' || label === 'Xuất kho' || label === 'Mượn súng') return 'red';
  if (label === 'Hoàn tác') return 'amber';
  return 'gray';
}

export function milestoneStatusColor(status: string): 'green' | 'red' | 'blue' | 'amber' | 'gray' {
  if (
    status === 'Tồn đầu'
    || status === 'Nhập kho'
    || status === 'Hoàn thành'
    || status === 'Hoàn tác'
    || status === 'Ghi sổ mượn'
  ) return 'green';
  if (status === 'Hoàn tác ghi mượn') return 'amber';
  if (status === 'Xuất kho' || status === 'Đang mượn' || status === 'Đã trả') return 'red';
  return 'gray';
}

export function formatMilestoneQty(row: ResourceMilestoneRow): string {
  if (row.quantity_change == null) return '—';
  const abs = Math.abs(row.quantity_change);
  if (row.quantity_kind === 'allocation') {
    if (row.milestone_kind === 'gun_return') return `·${abs} (hủy)`;
    return `·${abs}`;
  }
  const sign = row.quantity_change > 0 ? '+' : row.quantity_change < 0 ? '−' : '';
  return `${sign}${abs}`;
}

export function milestoneQtyClassName(row: ResourceMilestoneRow): string {
  if (row.quantity_kind === 'allocation') {
    return row.milestone_kind === 'gun_return'
      ? 'text-[var(--text-muted)]'
      : 'text-violet-700';
  }
  if (row.quantity_change == null) return '';
  if (row.quantity_change < 0) return 'text-red-600';
  if (row.quantity_change > 0) return 'text-green-700';
  return '';
}
