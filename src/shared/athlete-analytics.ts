export type AnalyticsSkillGroup = 'group_1' | 'group_2' | 'group_3' | 'unclassified';

export interface AlertSettingsInput {
  skill_group: AnalyticsSkillGroup;
  decline_streak_count: number;
  below_group_median_percentage: number;
  attendance_threshold_percentage: number;
}

export interface AnalyticsAlert {
  code: 'training_decline' | 'selection_decline' | 'below_group_median' | 'low_attendance';
  message: string;
  actual: number | null;
  threshold: number | null;
  streak_count?: number;
}

const SKILL_GROUPS: AnalyticsSkillGroup[] = ['group_1', 'group_2', 'group_3', 'unclassified'];

function finiteValues(values: number[]): number[] {
  return values.filter((value) => Number.isFinite(value));
}

export function median(values: number[]): number | null {
  const sorted = finiteValues(values).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function hasStrictDecline(values: number[], requiredCount: number): boolean {
  if (requiredCount < 2) return false;
  const recent = values.slice(-requiredCount);
  if (recent.length < requiredCount || recent.some((value) => !Number.isFinite(value))) return false;
  return recent.every((value, index) => index === 0 || recent[index - 1] > value);
}

export function validateAlertSettings(input: AlertSettingsInput): AlertSettingsInput {
  if (!SKILL_GROUPS.includes(input.skill_group)) {
    throw new Error('Nhóm kỹ năng không hợp lệ');
  }
  if (!Number.isInteger(input.decline_streak_count) || input.decline_streak_count < 2) {
    throw new Error('Số lượt sa sút phải là số nguyên từ 2 trở lên');
  }
  for (const value of [input.below_group_median_percentage, input.attendance_threshold_percentage]) {
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      throw new Error('Ngưỡng phần trăm phải nằm trong khoảng 0 đến 100');
    }
  }
  return { ...input };
}

export function buildAnalyticsAlerts(input: {
  training_scores: number[];
  selection_percentages: number[];
  average_percentage: number | null;
  group_median_percentage: number | null;
  attendance_rate: number | null;
  settings: AlertSettingsInput;
}): AnalyticsAlert[] {
  const settings = validateAlertSettings(input.settings);
  const alerts: AnalyticsAlert[] = [];
  if (hasStrictDecline(input.training_scores, settings.decline_streak_count)) {
    alerts.push({
      code: 'training_decline',
      message: `Điểm tập luyện giảm liên tiếp ${settings.decline_streak_count} lượt`,
      actual: input.training_scores.at(-1) ?? null,
      threshold: null,
      streak_count: settings.decline_streak_count,
    });
  }
  if (hasStrictDecline(input.selection_percentages, settings.decline_streak_count)) {
    alerts.push({
      code: 'selection_decline',
      message: `Điểm thi tuyển giảm liên tiếp ${settings.decline_streak_count} lượt`,
      actual: input.selection_percentages.at(-1) ?? null,
      threshold: null,
      streak_count: settings.decline_streak_count,
    });
  }
  if (
    input.group_median_percentage !== null
    && input.average_percentage !== null
    && input.group_median_percentage - input.average_percentage >= settings.below_group_median_percentage
  ) {
    alerts.push({
      code: 'below_group_median',
      message: 'Điểm trung bình thấp hơn trung vị nhóm',
      actual: input.average_percentage,
      threshold: settings.below_group_median_percentage,
    });
  }
  if (
    input.attendance_rate !== null
    && input.attendance_rate < settings.attendance_threshold_percentage
  ) {
    alerts.push({
      code: 'low_attendance',
      message: 'Tỷ lệ chuyên cần thấp hơn ngưỡng',
      actual: input.attendance_rate,
      threshold: settings.attendance_threshold_percentage,
    });
  }
  return alerts;
}
