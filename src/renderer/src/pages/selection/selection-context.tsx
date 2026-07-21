// Shared navigation context for Thi tuyển hierarchy (URL search params).
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';

export interface SelectionNavState {
  gender: 'male' | 'female' | null;
  year: number | null;
  seasonId: number | null;
  competitionId: number | null;
  contentId: number | null;
  view: 'form' | 'scoring';
}

interface SelectionNavContextValue extends SelectionNavState {
  setGender: (g: 'male' | 'female' | null) => void;
  setYear: (y: number | null, seasonId?: number | null, gender?: 'male' | 'female' | null) => void;
  setCompetition: (id: number | null) => void;
  setContent: (id: number | null) => void;
  setView: (v: 'form' | 'scoring') => void;
  selectSeason: (s: { id: number; year: number; gender: string }) => void;
  selectCompetition: (c: { id: number; season_id: number }, season: { id: number; year: number; gender: string }) => void;
  selectContent: (
    c: { id: number; competition_id: number },
    competition: { id: number; season_id: number },
    season: { id: number; year: number; gender: string },
  ) => void;
  clearBelow: (level: 'gender' | 'year' | 'competition' | 'content') => void;
}

const SelectionNavContext = createContext<SelectionNavContextValue | null>(null);

export function SelectionNavProvider({ children }: { children: ReactNode }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();

  const gender = (params.get('gender') === 'female' ? 'female' : params.get('gender') === 'male' ? 'male' : null);
  const yearRaw = params.get('year');
  const year = yearRaw ? Number(yearRaw) : null;
  const seasonIdRaw = params.get('seasonId');
  const seasonId = seasonIdRaw ? Number(seasonIdRaw) : null;
  const competitionIdRaw = params.get('competitionId');
  const competitionId = competitionIdRaw ? Number(competitionIdRaw) : null;
  const contentIdRaw = params.get('contentId');
  const contentId = contentIdRaw ? Number(contentIdRaw) : null;
  const viewRaw = params.get('view');
  const view: 'form' | 'scoring' = viewRaw === 'scoring' ? 'scoring' : 'form';

  const patch = useCallback((next: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v == null || v === '') p.delete(k);
      else p.set(k, v);
    }
    const qs = p.toString();
    if (/\/selection\/setup\/scoring\/\d+/.test(location.pathname)) {
      navigate({ pathname: '/selection/setup', search: qs ? `?${qs}` : '' }, { replace: true });
      return;
    }
    setParams(p, { replace: true });
  }, [params, setParams, navigate, location.pathname]);

  const value = useMemo<SelectionNavContextValue>(() => ({
    gender,
    year: Number.isFinite(year) ? year : null,
    seasonId: Number.isFinite(seasonId) ? seasonId : null,
    competitionId: Number.isFinite(competitionId) ? competitionId : null,
    contentId: Number.isFinite(contentId) ? contentId : null,
    view,
    setGender: (g) => patch({
      gender: g,
      year: null,
      seasonId: null,
      competitionId: null,
      contentId: null,
      view: null,
    }),
    setYear: (y, sid, g?: 'male' | 'female' | null) => patch({
      ...(g ? { gender: g } : {}),
      year: y != null ? String(y) : null,
      seasonId: sid != null ? String(sid) : null,
      competitionId: null,
      contentId: null,
      view: null,
    }),
    setCompetition: (id) => patch({
      competitionId: id != null ? String(id) : null,
      contentId: null,
      view: null,
    }),
    setContent: (id) => patch({
      contentId: id != null ? String(id) : null,
      view: id != null ? 'form' : null,
    }),
    setView: (v) => patch({ view: v }),
    selectSeason: (s) => patch({
      gender: s.gender,
      year: String(s.year),
      seasonId: String(s.id),
      competitionId: null,
      contentId: null,
      view: null,
    }),
    selectCompetition: (c, season) => patch({
      gender: season.gender,
      year: String(season.year),
      seasonId: String(season.id),
      competitionId: String(c.id),
      contentId: null,
      view: null,
    }),
    selectContent: (c, _comp, season) => patch({
      gender: season.gender,
      year: String(season.year),
      seasonId: String(season.id),
      competitionId: String(c.competition_id),
      contentId: String(c.id),
      view: 'form',
    }),
    clearBelow: (level) => {
      if (level === 'gender') patch({ gender: null, year: null, seasonId: null, competitionId: null, contentId: null, view: null });
      if (level === 'year') patch({ year: null, seasonId: null, competitionId: null, contentId: null, view: null });
      if (level === 'competition') patch({ competitionId: null, contentId: null, view: null });
      if (level === 'content') patch({ contentId: null, view: null });
    },
  }), [gender, year, seasonId, competitionId, contentId, view, patch]);

  return (
    <SelectionNavContext.Provider value={value}>{children}</SelectionNavContext.Provider>
  );
}

export function useSelectionNav() {
  const ctx = useContext(SelectionNavContext);
  if (!ctx) throw new Error('useSelectionNav must be used within SelectionNavProvider');
  return ctx;
}

export function buildSelectionSearch(params: Record<string, string | number | null | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v != null && v !== '') sp.set(k, String(v));
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}
