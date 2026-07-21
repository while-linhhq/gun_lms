export type SessionEquipmentStatus = 'configuring' | 'configured' | 'completed';

export interface SessionEquipmentStatusInput {
  inventory_finalized_at?: string | null;
  default_live_ammo_per_athlete?: number | null;
  equipment_gun_count?: number | null;
}

export interface SessionEquipmentStatusMeta {
  status: SessionEquipmentStatus;
  label: string;
  color: 'amber' | 'blue' | 'green';
}

const META: Record<SessionEquipmentStatus, Omit<SessionEquipmentStatusMeta, 'status'>> = {
  configuring: { label: 'Đang cấu hình', color: 'amber' },
  configured: { label: 'Đã cấu hình', color: 'blue' },
  completed: { label: 'Hoàn thành', color: 'green' },
};

export function getSessionEquipmentStatus(input: SessionEquipmentStatusInput): SessionEquipmentStatusMeta {
  if (input.inventory_finalized_at) {
    return { status: 'completed', ...META.completed };
  }
  const configured = (input.equipment_gun_count ?? 0) > 0
    && (input.default_live_ammo_per_athlete ?? 0) > 0;
  const status: SessionEquipmentStatus = configured ? 'configured' : 'configuring';
  return { status, ...META[status] };
}

export type SessionEquipmentFilter = 'all' | 'configuring' | 'not_finalized' | 'completed';

export function matchesEquipmentFilter(
  status: SessionEquipmentStatus,
  filter: SessionEquipmentFilter,
): boolean {
  if (filter === 'all') return true;
  if (filter === 'configuring') return status === 'configuring';
  if (filter === 'not_finalized') return status !== 'completed';
  if (filter === 'completed') return status === 'completed';
  return true;
}

/** Viền trái hàng buổi tập theo trạng thái thiết bị */
export const EQUIPMENT_BORDER: Record<SessionEquipmentStatus, string> = {
  configuring: '#f59e0b',
  configured: '#3b82f6',
  completed: '#16a34a',
};
