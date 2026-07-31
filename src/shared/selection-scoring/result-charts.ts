import type {
  ApmScorePayload,
  RfpScorePayload,
  ScoringTemplateId,
  SppScorePayload,
  StpScorePayload,
} from './types';
import { getTemplate } from './registry';
import { effectiveApmInnerTens } from './templates/apm';
import { normalizeApmPayload } from './templates/apm';
import { normalizeRfpPayload, rfpSlotScore } from './templates/rfp';
import { normalizeSppPayload } from './templates/spp';
import { normalizeStpPayload } from './templates/stp';
import { parseApmConfig, APM_SERIES_COUNT } from './templates/apm';
import { parseSppConfig, SPP_SERIES_PER_STAGE } from './templates/spp';
import { parseStpConfig, STP_SERIES_PER_PHASE } from './templates/stp';

export interface ChartPoint {
  label: string;
  value: number;
  sub?: number;
}

export interface ApmChartData {
  type: 'APM';
  series: ChartPoint[];
  totalInnerTens: number;
}

export interface RfpChartData {
  type: 'RFP';
  rounds: { label: string; total: number; strings: ChartPoint[] }[];
}

export interface SppChartData {
  type: 'SPP';
  stages: { label: string; total: number; series: ChartPoint[] }[];
}

export interface StpChartData {
  type: 'STP';
  phases: ChartPoint[];
  totalInnerTens: number;
}

export type TemplateChartData = ApmChartData | RfpChartData | SppChartData | StpChartData | null;

function rfpRoundTotal(round: RfpScorePayload['rounds'][0]): number {
  return (
    rfpSlotScore(round.s8.l1) + rfpSlotScore(round.s8.l2)
    + rfpSlotScore(round.s6.l1) + rfpSlotScore(round.s6.l2)
    + rfpSlotScore(round.s4.l1) + rfpSlotScore(round.s4.l2)
  );
}

export function extractChartDataFromPayload(
  templateId: string,
  payloadRaw: unknown,
  configJson: string | null | undefined,
): TemplateChartData {
  switch (templateId as ScoringTemplateId) {
    case 'APM': {
      const cfg = parseApmConfig(configJson);
      const payload = normalizeApmPayload(payloadRaw, cfg.series_count ?? APM_SERIES_COUNT);
      const series = payload.series.map((s, i) => ({
        label: `C${i + 1}`,
        value: s.score ?? 0,
        sub: effectiveApmInnerTens(s),
      }));
      return {
        type: 'APM',
        series,
        totalInnerTens: series.reduce((sum, p) => sum + (p.sub ?? 0), 0),
      };
    }
    case 'RFP': {
      const payload = normalizeRfpPayload(payloadRaw);
      return {
        type: 'RFP',
        rounds: payload.rounds.map((r, i) => ({
          label: `Đợt ${i + 1}`,
          total: rfpRoundTotal(r),
          strings: [
            { label: '8-L1', value: rfpSlotScore(r.s8.l1) },
            { label: '8-L2', value: rfpSlotScore(r.s8.l2) },
            { label: '6-L1', value: rfpSlotScore(r.s6.l1) },
            { label: '6-L2', value: rfpSlotScore(r.s6.l2) },
            { label: '4-L1', value: rfpSlotScore(r.s4.l1) },
            { label: '4-L2', value: rfpSlotScore(r.s4.l2) },
          ],
        })),
      };
    }
    case 'SPP': {
      const cfg = parseSppConfig(configJson);
      const n = cfg.series_per_stage ?? SPP_SERIES_PER_STAGE;
      const payload = normalizeSppPayload(payloadRaw, n);
      return {
        type: 'SPP',
        stages: payload.stages.map((st, i) => ({
          label: `Stage ${i + 1}`,
          total: st.series.reduce((s, r) => s + (r.score ?? 0), 0),
          series: st.series.map((r, j) => ({
            label: `L${j + 1}`,
            value: r.score ?? 0,
          })),
        })),
      };
    }
    case 'STP': {
      const cfg = parseStpConfig(configJson);
      const n = cfg.series_per_phase ?? STP_SERIES_PER_PHASE;
      const payload = normalizeStpPayload(payloadRaw, n);
      const phases: ChartPoint[] = [];
      let totalInnerTens = 0;
      const phaseKeys = ['phase1', 'phase2', 'phase3'] as const;
      for (const pk of phaseKeys) {
        payload[pk].forEach((s, i) => {
          phases.push({
            label: `${pk === 'phase1' ? 'GĐ1' : pk === 'phase2' ? 'GĐ2' : 'GĐ3'}-L${i + 1}`,
            value: s.score ?? 0,
            sub: s.inner_tens ?? 0,
          });
          totalInnerTens += s.inner_tens ?? 0;
        });
      }
      return { type: 'STP', phases, totalInnerTens };
    }
    default:
      return null;
  }
}

export function rankValueFromPayload(
  templateId: string,
  payloadRaw: unknown,
  configJson: string | null | undefined,
): number {
  const tpl = getTemplate(templateId);
  if (!tpl) return 0;
  const computed = tpl.compute(tpl.normalizePayload(payloadRaw, configJson), configJson);
  return tpl.rankValue(computed);
}
