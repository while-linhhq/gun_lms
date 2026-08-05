import type { GunFieldKey } from '@shared/gun-field-suggestions';
import { GUN_FIELD_LABELS } from '@shared/gun-field-suggestions';
import { GunFieldCombobox } from '@/components/GunFieldCombobox';

type GunMetaForm = Record<GunFieldKey, string>;

export function GunMetaFields({
  value,
  onChange,
  suggestions,
  disabled,
}: {
  value: GunMetaForm;
  onChange: (next: GunMetaForm) => void;
  suggestions: Partial<Record<GunFieldKey, string[]>>;
  disabled?: boolean;
}) {
  const setField = (key: GunFieldKey, fieldValue: string) => {
    onChange({ ...value, [key]: fieldValue });
  };

  const fields: Array<{ key: GunFieldKey; placeholder: string }> = [
    { key: 'gun_kind', placeholder: 'Súng trường hơi...' },
    { key: 'gun_serial', placeholder: 'Serial / số khẩu' },
    { key: 'gun_caliber', placeholder: '4.5mm, 5.6mm...' },
    { key: 'gun_model', placeholder: 'Feinwerkbau 800X...' },
    { key: 'gun_manufacturer', placeholder: 'Feinwerkbau, Anschütz...' },
    { key: 'gun_origin', placeholder: 'Đức, Ý...' },
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map(({ key, placeholder }) => (
        <GunFieldCombobox
          key={key}
          label={GUN_FIELD_LABELS[key]}
          value={value[key]}
          onChange={(next) => setField(key, next)}
          options={suggestions[key] ?? []}
          placeholder={placeholder}
          disabled={disabled}
        />
      ))}
    </div>
  );
}
