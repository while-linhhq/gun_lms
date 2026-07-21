import { computeScoreSheet } from '@shared/selection-scoring/compute';
import { getTemplate } from '@shared/selection-scoring/registry';
import type { ScoringTemplateId } from '@shared/selection-scoring/types';
import { ApmScoreForm } from '@/components/selection/ApmScoreForm';
import { SppScoreForm } from '@/components/selection/SppScoreForm';
import { StpScoreForm } from '@/components/selection/StpScoreForm';
import { RfpScoreForm } from '@/components/selection/RfpScoreForm';
import type { ApmScorePayload, SppScorePayload, StpScorePayload, RfpScorePayload } from '@shared/selection-scoring/types';

interface Props {
  templateId: string;
  configJson: string | null | undefined;
  payload: unknown;
  onChange: (payload: unknown) => void;
  /** Auto-save hook after target image upload/crop/rotate. */
  onImageSaved?: () => void;
  /** Saved computed from server; live preview overrides when payload changes. */
  savedComputed?: Record<string, unknown> | null;
  livePreview?: boolean;
}

export function SelectionScoreForm({
  templateId,
  configJson,
  payload,
  onChange,
  onImageSaved,
  savedComputed,
  livePreview = true,
}: Props) {
  const tpl = getTemplate(templateId);
  if (!tpl?.implemented) return null;

  const computed = livePreview
    ? computeScoreSheet(templateId, payload, configJson)
    : (savedComputed ?? computeScoreSheet(templateId, payload, configJson));

  switch (templateId as ScoringTemplateId) {
    case 'APM':
      return (
        <ApmScoreForm
          payload={payload as ApmScorePayload}
          configJson={configJson}
          computed={computed}
          onChange={onChange as (p: ApmScorePayload) => void}
          onImageSaved={onImageSaved}
        />
      );
    case 'SPP':
      return (
        <SppScoreForm
          payload={payload as SppScorePayload}
          configJson={configJson}
          computed={computed}
          onChange={onChange as (p: SppScorePayload) => void}
          onImageSaved={onImageSaved}
        />
      );
    case 'STP':
      return (
        <StpScoreForm
          payload={payload as StpScorePayload}
          configJson={configJson}
          computed={computed}
          onChange={onChange as (p: StpScorePayload) => void}
        />
      );
    case 'RFP':
      return (
        <RfpScoreForm
          payload={payload as RfpScorePayload}
          configJson={configJson}
          computed={computed}
          onChange={onChange as (p: RfpScorePayload) => void}
          onImageSaved={onImageSaved}
        />
      );
    default:
      return null;
  }
}

export function normalizePayloadForTemplate(
  templateId: string,
  raw: unknown,
  configJson: string | null | undefined,
): unknown {
  const tpl = getTemplate(templateId);
  if (!tpl) return raw;
  return tpl.normalizePayload(raw, configJson);
}
