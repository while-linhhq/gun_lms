// Explorer tree: Nam/Nữ → Năm → Giải → Nội dung.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown, ChevronRight, Plus, Calendar, Trophy, Crosshair,
  PanelLeftClose, PanelLeftOpen,
} from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { genderDisplay } from '@/lib/gender';
import { useSelectionNav } from './selection-context';
import {
  Button, Input, Label, Modal, Select, Spinner, cn,
} from '@/components/ui';

interface SeasonRow {
  id: number;
  gender: string;
  year: number;
  note: string | null;
  competition_count: number;
}

interface CompetitionRow {
  id: number;
  season_id: number;
  name: string;
  sort_order: number;
  is_active: number;
  content_count: number;
}

interface ContentRow {
  id: number;
  competition_id: number;
  name: string;
  code: string | null;
  scoring_template: string;
  is_active: number;
}

interface TreeData {
  seasons: SeasonRow[];
  competitions: CompetitionRow[];
  contents: ContentRow[];
}

const GENDERS = ['male', 'female'] as const;

function TreeNode({
  depth,
  label,
  icon,
  active,
  expanded,
  hasChildren,
  onToggle,
  onSelect,
  suffix,
}: {
  depth: number;
  label: string;
  icon: ReactNode;
  active?: boolean;
  expanded?: boolean;
  hasChildren?: boolean;
  onToggle?: () => void;
  onSelect: () => void;
  suffix?: ReactNode;
}) {
  return (
    <div
      className={cn(
        'group flex min-w-0 items-center gap-1 rounded-md border py-1.5 pr-2 text-sm transition-colors',
        active
          ? 'border-[var(--accent)]/35 bg-[var(--accent)]/12 font-bold text-[var(--accent)] shadow-[inset_3px_0_0_var(--accent)]'
          : 'border-transparent text-[var(--text-muted)] hover:border-[var(--border)] hover:bg-[var(--surface)] hover:text-[var(--text)]',
      )}
      style={{ paddingLeft: `${8 + depth * 14}px` }}
    >
      <button
        type="button"
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-[var(--bg)]"
        onClick={(e) => {
          e.stopPropagation();
          if (hasChildren) onToggle?.();
        }}
        aria-label={expanded ? 'Thu gọn' : 'Mở rộng'}
      >
        {hasChildren ? (
          expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />
        ) : (
          <span className="w-3.5" />
        )}
      </button>
      <button
        type="button"
        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
        onClick={onSelect}
        aria-current={active ? 'true' : undefined}
      >
        <span className="shrink-0 opacity-70">{icon}</span>
        <span className="truncate">{label}</span>
        {suffix}
      </button>
    </div>
  );
}

export function SelectionTree({
  collapsed = false,
  onToggle,
}: {
  collapsed?: boolean;
  onToggle?: () => void;
} = {}) {
  const nav = useSelectionNav();
  const qc = useQueryClient();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(['male', 'female']));
  const [addOpen, setAddOpen] = useState(false);
  const [addGender, setAddGender] = useState<'male' | 'female'>('male');
  const [yearInput, setYearInput] = useState(String(new Date().getFullYear()));
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['selectionNav', 'getTree'],
    queryFn: () => ipc<TreeData>('selectionNav:getTree'),
  });

  const seasons = data?.seasons ?? [];
  const competitions = data?.competitions ?? [];
  const contents = data?.contents ?? [];

  const compsBySeason = useMemo(() => {
    const map = new Map<number, CompetitionRow[]>();
    for (const c of competitions) {
      const list = map.get(c.season_id) ?? [];
      list.push(c);
      map.set(c.season_id, list);
    }
    return map;
  }, [competitions]);

  const contentsByComp = useMemo(() => {
    const map = new Map<number, ContentRow[]>();
    for (const c of contents) {
      const list = map.get(c.competition_id) ?? [];
      list.push(c);
      map.set(c.competition_id, list);
    }
    return map;
  }, [contents]);

  useEffect(() => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (nav.gender) next.add(nav.gender);
      if (nav.seasonId) next.add(`s-${nav.seasonId}`);
      if (nav.competitionId) next.add(`c-${nav.competitionId}`);
      return next;
    });
  }, [nav.gender, nav.seasonId, nav.competitionId]);

  const toggle = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const createSeason = async () => {
    const year = Number(yearInput);
    if (!Number.isFinite(year) || year < 2000 || year > 2100) {
      setErr('Năm không hợp lệ.');
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      const row = await ipc<SeasonRow>('selectionSeasons:create', {
        gender: addGender,
        year,
        note: note.trim() || null,
      });
      await qc.invalidateQueries({ queryKey: ['selectionNav', 'getTree'] });
      await qc.invalidateQueries({ queryKey: ['selectionSeasons'] });
      setAddOpen(false);
      setNote('');
      nav.selectSeason(row);
      setExpanded((prev) => new Set([...prev, addGender, `s-${row.id}`]));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Không tạo được năm');
    } finally {
      setSaving(false);
    }
  };

  if (collapsed) {
    return (
      <div className="flex h-full min-h-0 flex-col items-center overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)]/40 py-2">
        <button
          type="button"
          onClick={onToggle}
          className="rounded-md p-2 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
          title="Mở cây thi tuyển"
          aria-label="Mở cây thi tuyển"
        >
          <PanelLeftOpen size={18} />
        </button>
        <span
          className="mt-3 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]"
          style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
        >
          Thi tuyển
        </span>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex h-48 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)]/40">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)]/40">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Thi tuyển
        </p>
        {onToggle && (
          <button
            type="button"
            onClick={onToggle}
            className="rounded-md p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
            title="Thu gọn cây thi tuyển"
            aria-label="Thu gọn cây thi tuyển"
          >
            <PanelLeftClose size={16} />
          </button>
        )}
      </div>

      <div className="selection-scroll min-h-0 flex-1 overflow-y-auto py-2">
        {GENDERS.map((gender) => {
            const genderSeasons = seasons.filter((s) => s.gender === gender);
            const genderOpen = expanded.has(gender);
            const genderActive = nav.gender === gender && !nav.seasonId;

            return (
              <div key={gender}>
                <TreeNode
                  depth={0}
                  label={genderDisplay(gender)}
                  icon={<span className="text-[10px] font-bold">{gender === 'male' ? '♂' : '♀'}</span>}
                  active={genderActive}
                  expanded={genderOpen}
                  hasChildren
                  onToggle={() => toggle(gender)}
                  onSelect={() => {
                    nav.setGender(gender);
                    setExpanded((p) => new Set([...p, gender]));
                  }}
                />
                {genderOpen && (
                  genderSeasons.length === 0 ? (
                    <p className="px-3 py-2 text-[11px] text-[var(--text-muted)]" style={{ paddingLeft: 36 }}>
                      Chưa có nhóm — thêm nhóm Môn/Năm bên dưới
                    </p>
                  ) : genderSeasons.map((season) => {
                    const seasonKey = `s-${season.id}`;
                    const seasonOpen = expanded.has(seasonKey);
                    const seasonComps = compsBySeason.get(season.id) ?? [];
                    const seasonActive = nav.seasonId === season.id && !nav.competitionId;

                    return (
                      <div key={season.id}>
                        <TreeNode
                          depth={1}
                          label={String(season.year)}
                          icon={<Calendar size={13} />}
                          active={seasonActive}
                          expanded={seasonOpen}
                          hasChildren={seasonComps.length > 0}
                          onToggle={() => toggle(seasonKey)}
                          onSelect={() => {
                            nav.selectSeason(season);
                            if (seasonComps.length > 0) setExpanded((p) => new Set([...p, gender, seasonKey]));
                          }}
                          suffix={
                            season.note ? (
                              <span className="truncate text-[10px] opacity-60">· {season.note}</span>
                            ) : undefined
                          }
                        />
                        {seasonOpen && seasonComps.map((comp) => {
                          const compKey = `c-${comp.id}`;
                          const compOpen = expanded.has(compKey);
                          const compContents = contentsByComp.get(comp.id) ?? [];
                          const compActive = nav.competitionId === comp.id && !nav.contentId;

                          return (
                            <div key={comp.id}>
                              <TreeNode
                                depth={2}
                                label={comp.name}
                                icon={<Trophy size={13} className="text-[var(--gold)]" />}
                                active={compActive}
                                expanded={compOpen}
                                hasChildren={compContents.length > 0}
                                onToggle={() => toggle(compKey)}
                                onSelect={() => {
                                  nav.selectCompetition(comp, season);
                                  if (compContents.length > 0) {
                                    setExpanded((p) => new Set([...p, gender, seasonKey, compKey]));
                                  }
                                }}
                              />
                              {compOpen && compContents.map((content) => (
                                <TreeNode
                                  key={content.id}
                                  depth={3}
                                  label={content.name}
                                  icon={<Crosshair size={13} className="text-[var(--primary)]" />}
                                  active={nav.contentId === content.id}
                                  hasChildren={false}
                                  onSelect={() => nav.selectContent(content, comp, season)}
                                  suffix={
                                    <span className="shrink-0 rounded bg-[var(--bg)] px-1 text-[10px] font-medium">
                                      {content.scoring_template}
                                    </span>
                                  }
                                />
                              ))}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })
                )}
              </div>
            );
          })}
      </div>

      <div className="border-t border-[var(--border)] p-2">
        <Button size="sm" variant="ghost" className="w-full justify-start" onClick={() => { setAddOpen(true); setErr(null); }}>
          <Plus size={14} /> Thêm nhóm Môn/Năm
        </Button>
      </div>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Thêm nhóm Môn/Năm">
        <div className="space-y-3">
          {err && <p className="text-sm text-red-500">{err}</p>}
          <div>
            <Label>Chuyên môn</Label>
            <Select value={addGender} onChange={(e) => setAddGender(e.target.value as 'male' | 'female')}>
              <option value="male">Nam</option>
              <option value="female">Nữ</option>
            </Select>
          </div>
          <div>
            <Label>Năm dương lịch</Label>
            <Input type="number" value={yearInput} onChange={(e) => setYearInput(e.target.value)} />
          </div>
          <div>
            <Label>Ghi chú (tuỳ chọn)</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: Mùa tuyển chọn 2026" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAddOpen(false)}>Hủy</Button>
            <Button onClick={() => void createSeason()} disabled={saving}>
              {saving ? 'Đang lưu…' : 'Tạo'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
