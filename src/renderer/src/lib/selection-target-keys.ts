// Nhãn + danh sách assignment key theo template — dùng chung cho picker gán bia.
import type { TargetAssignmentKey } from '@shared/selection-target-assignments';

export const TARGET_PICKER_LABEL: Record<TargetAssignmentKey, string> = {
  APM: 'APM · 10m hơi',
  SPP_S1: 'SPP · Stage 1',
  SPP_S2: 'SPP · Stage 2',
  STP: 'STP · Standard 25m',
  RFP: 'RFP · Rapid 25m',
  PAIR: 'PAIR · Bắn cặp 25m',
};

export function targetKeysForTemplate(template: string): TargetAssignmentKey[] {
  switch (template) {
    case 'SPP': return ['SPP_S1', 'SPP_S2'];
    case 'STP': return ['STP'];
    case 'RFP': return ['RFP'];
    case 'PAIR': return ['PAIR'];
    default: return ['APM'];
  }
}
