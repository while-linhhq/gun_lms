import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import type { AmmoPlanTemplate, ResourceRow } from '@/lib/types';
import { Button, Input, Label, Modal, Select } from '@/components/ui';

type LineDraft = { resource_id: number; quantity: string };

function emptyLine(resources: ResourceRow[]): LineDraft {
  return { resource_id: resources[0]?.id ?? 0, quantity: '1' };
}

export function AmmoPlanTemplateEditorModal({
  open,
  onClose,
  yearId,
  template,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  yearId: number;
  template?: AmmoPlanTemplate | null;
  onSaved: () => void;
}) {
  const isNew = !template;
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState<LineDraft[]>([]);
  const initTokenRef = useRef(0);
  const savingRef = useRef(false);

  const { data: ammoResources = [] } = useQuery({
    queryKey: ['resources', 'listAmmo'],
    queryFn: () => ipc<ResourceRow[]>('resources:listAmmo'),
    enabled: open,
  });

  // Init form once per open — do NOT reset when ammoResources identity changes
  // (that was wiping the form / inviting double-submit races).
  useEffect(() => {
    if (!open) {
      savingRef.current = false;
      return;
    }
    const token = ++initTokenRef.current;
    if (template) {
      setName(template.name);
      setDescription(template.description ?? '');
      setLines(template.lines.map((l) => ({ resource_id: l.resource_id, quantity: String(l.quantity) })));
      return;
    }
    setName('');
    setDescription('');
    // Prefer cached resources; if still empty, fill when they first arrive (once).
    if (ammoResources.length) {
      setLines([emptyLine(ammoResources)]);
    } else {
      setLines([]);
    }
    return () => {
      // invalidate in-flight init if modal closed mid-flight
      if (initTokenRef.current === token) savingRef.current = false;
    };
  }, [open, template]); // eslint-disable-line react-hooks/exhaustive-deps -- intentional: init on open only

  useEffect(() => {
    if (!open || template || lines.length || !ammoResources.length) return;
    setLines([emptyLine(ammoResources)]);
  }, [open, template, ammoResources, lines.length]);

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        description: description.trim() || null,
        lines: lines.map((l) => ({ resource_id: l.resource_id, quantity: Number(l.quantity) })),
      };
      if (isNew) return ipc('ammoPlanTemplates:create', yearId, payload);
      return ipc('ammoPlanTemplates:update', template!.id, payload);
    },
    onSuccess: () => {
      onSaved();
      onClose();
    },
    onSettled: () => {
      savingRef.current = false;
    },
  });

  const handleSave = () => {
    if (savingRef.current || save.isPending) return;
    if (!name.trim() || !lines.length) return;
    savingRef.current = true;
    save.mutate();
  };

  const addLine = () => {
    const used = new Set(lines.map((l) => l.resource_id));
    const next = ammoResources.find((r) => !used.has(r.id));
    if (!next) return;
    setLines((prev) => [...prev, { resource_id: next.id, quantity: '1' }]);
  };

  const canAddLine = lines.length < ammoResources.length;

  return (
    <Modal open={open} onClose={onClose} title={isNew ? 'Thêm mẫu kế hoạch đạn' : 'Sửa mẫu kế hoạch đạn'}>
      <div className="space-y-3">
        <div><Label>Tên hiển thị</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Kế hoạch đạn A" /></div>
        <div><Label>Mô tả</Label><Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Tùy chọn" /></div>
        <div>
          <Label>Loại đạn & số lượng mặc định</Label>
          <div className="mt-1 space-y-2">
            {lines.map((line, index) => (
              <div key={index} className="flex gap-2">
                <Select className="flex-1" value={line.resource_id} onChange={(e) => {
                  setLines((prev) => prev.map((l, i) => (i === index ? { ...l, resource_id: Number(e.target.value) } : l)));
                }}>
                  {ammoResources.map((r) => <option key={r.id} value={r.id}>{r.name}{r.unit ? ` · ${r.unit}` : ''}</option>)}
                </Select>
                <Input className="w-24" type="text" inputMode="numeric" pattern="[0-9]*" value={line.quantity} onChange={(e) => {
                  const raw = e.target.value.trim();
                  if (raw !== '' && !/^\d+$/.test(raw)) return;
                  setLines((prev) => prev.map((l, i) => (i === index ? { ...l, quantity: raw === '' ? '' : raw } : l)));
                }} />
                <Button variant="ghost" disabled={lines.length <= 1} onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))}><Trash2 size={14} /></Button>
              </div>
            ))}
            <Button variant="ghost" disabled={!canAddLine} onClick={addLine}><Plus size={14} /> Thêm loại đạn</Button>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" disabled={!name.trim() || !lines.length || save.isPending} onClick={handleSave}>
            {save.isPending ? 'Đang lưu…' : 'Lưu'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
