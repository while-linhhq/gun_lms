import { Select, Label } from '@/components/ui';
import { TIME_SLOTS, formatTime12 } from './calendar-time';

/** Chọn giờ gọn — dropdown 15 phút, dùng trong modal chi tiết. */
export function TimeSelect({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div>
      <Label>{label}</Label>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        {TIME_SLOTS.map((slot) => (
          <option key={slot} value={slot}>{formatTime12(slot)}</option>
        ))}
      </Select>
    </div>
  );
}
