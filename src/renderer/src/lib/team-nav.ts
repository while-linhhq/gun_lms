export interface TeamNavState {
  from?: 'team';
  teamId?: number;
  teamTab?: string;
  sessionId?: number;
}

export function teamBackUrl(teamId: number, tab?: string | null): string {
  const resolved = tab === 'training-content' ? 'sessions' : tab;
  const t = resolved && resolved !== 'sessions' ? `?tab=${resolved}` : '';
  return `/teams/${teamId}${t}`;
}

export function planReturnState(opts: {
  teamId: number;
  teamTab: string;
  sessionId?: number;
}): TeamNavState {
  return {
    from: 'team',
    teamId: opts.teamId,
    teamTab: opts.teamTab,
    sessionId: opts.sessionId,
  };
}

export function resolvePlanBack(
  state: TeamNavState | null | undefined,
  nav: (path: string, opts?: { state?: unknown }) => void,
): void {
  if (state?.sessionId) {
    nav(`/sessions/${state.sessionId}`, {
      state: { from: 'team', teamTab: state.teamTab, teamId: state.teamId },
    });
    return;
  }
  if (state?.from === 'team' && state.teamId) {
    nav(teamBackUrl(state.teamId, state.teamTab));
    return;
  }
  nav('/plans');
}
