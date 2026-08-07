import type { ReactNode } from 'react';

import { useMemo } from 'react';

import { computeScoreSheet } from '@shared/selection-scoring/compute';

import { getTemplate } from '@shared/selection-scoring/registry';

import type { ScoringTemplateId } from '@shared/selection-scoring/types';

import { parseContentTargetOverrides } from '@shared/selection-target-assignments';

import { ApmScoreForm } from '@/components/selection/ApmScoreForm';

import { SppScoreForm } from '@/components/selection/SppScoreForm';

import { StpScoreForm } from '@/components/selection/StpScoreForm';

import { RfpScoreForm } from '@/components/selection/RfpScoreForm';

import { emptyPairMember } from '@shared/selection-scoring/templates/pair';

import type { ApmScorePayload, SppScorePayload, StpScorePayload, RfpScorePayload, RfpRoundInput } from '@shared/selection-scoring/types';



interface Props {

  templateId: string;

  configJson: string | null | undefined;

  payload: unknown;

  onChange: (payload: unknown) => void;

  /** Saved computed from server; live preview overrides when payload changes. */

  savedComputed?: Record<string, unknown> | null;

  livePreview?: boolean;

  /** View-only: block interaction (APM uses native disabled; others pointer-events). */

  readOnly?: boolean;

  /** Content id — enables per-content target override (SPP inline picker). */

  contentId?: number | null;

}



export function SelectionScoreForm({

  templateId,

  configJson,

  payload,

  onChange,

  savedComputed,

  livePreview = true,

  readOnly = false,

  contentId,

}: Props) {

  const simTargets = useMemo(() => parseContentTargetOverrides(configJson), [configJson]);

  const tpl = getTemplate(templateId);

  if (!tpl?.implemented) return null;



  const computed = livePreview

    ? computeScoreSheet(templateId, payload, configJson)

    : (savedComputed ?? computeScoreSheet(templateId, payload, configJson));



  let form: ReactNode = null;

  switch (templateId as ScoringTemplateId) {

    case 'APM':

      form = (

        <ApmScoreForm

          payload={payload as ApmScorePayload}

          configJson={configJson}

          computed={computed}

          onChange={onChange as (p: ApmScorePayload) => void}

          readOnly={readOnly}

          simTargets={simTargets}

        />

      );

      break;

    case 'SPP':

      form = (

        <SppScoreForm

          payload={payload as SppScorePayload}

          configJson={configJson}

          computed={computed}

          onChange={onChange as (p: SppScorePayload) => void}

          readOnly={readOnly}

          simTargets={simTargets}

          contentId={contentId}

        />

      );

      break;

    case 'STP':

      form = (

        <div className={readOnly ? 'pointer-events-none select-none' : undefined}>

          <StpScoreForm

            payload={payload as StpScorePayload}

            configJson={configJson}

            computed={computed}

            onChange={onChange as (p: StpScorePayload) => void}

            readOnly={readOnly}

            simTargets={simTargets}

          />

        </div>

      );

      break;

    case 'RFP':

      form = (

        <RfpScoreForm

          payload={payload as RfpScorePayload}

          configJson={configJson}

          computed={computed}

          onChange={onChange as (p: RfpScorePayload) => void}

          readOnly={readOnly}

          simTargets={simTargets}

        />

      );

      break;

    case 'PAIR': {

      // Preview-only: 1 người = 1 RFP round. onChange unwrap round 0.
      const member = payload as RfpRoundInput;
      const wrapped: RfpScorePayload = { rounds: [member, emptyPairMember()], note: null };
      form = (
        <RfpScoreForm
          payload={wrapped}
          configJson={configJson}
          computed={computed}
          onChange={(p: RfpScorePayload) => onChange(p.rounds[0])}
          readOnly={readOnly}
          simTargets={simTargets}
          pairMode={{ memberNames: ['Người 1', 'Người 2'], columnLabels: ['Cột 1', 'Cột 2', 'Cột 3'] }}
        />
      );
      break;
    }

    default:

      return null;

  }



  return form;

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

