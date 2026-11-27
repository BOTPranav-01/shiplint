import React, { useEffect, useRef } from 'react';
import { useExperiment, useFlagsmith } from '@flagsmith/flagsmith/react';
import type { AuditFinding } from '../analyzer/types';
import {
  deterministicPreviewVariant,
  EXPERIMENT_FLAG_NAME,
  type ExperimentVariant,
} from '../experiment/flagsmithClient';
import { ControlChecklistView } from './ControlChecklistView';
import { InlinePatchView } from './InlinePatchView';

interface RemediationPanelBaseProps {
  findings: AuditFinding[];
  visitorId: string;
  onApplySinglePatch: (finding: AuditFinding, elapsedSeconds: number, variant: ExperimentVariant) => void;
  onApplyAllPatches: (elapsedSeconds: number, variant: ExperimentVariant) => void;
  onCopyFix: (finding: AuditFinding, elapsedSeconds: number, variant: ExperimentVariant) => void;
  onExposureResolved: (variant: ExperimentVariant, inExperiment: boolean, isEligible: boolean) => void;
}

/**
 * Live Flagsmith-backed experiment panel. Only mounted when findings.length > 0
 * so useExperiment() fires the $flag_exposure event strictly at the moment
 * the user actually sees the remediation UX.
 */
export const LiveFlagsmithRemediation: React.FC<RemediationPanelBaseProps> = ({
  findings,
  visitorId,
  onApplySinglePatch,
  onApplyAllPatches,
  onCopyFix,
  onExposureResolved,
}) => {
  const flagsmith = useFlagsmith();
  const flag = useExperiment(EXPERIMENT_FLAG_NAME);
  const exposedAtRef = useRef<number>(0);
  const reportedRef = useRef<string | null>(null);

  const isInlinePatch =
    Boolean(flag?.enabled) &&
    (flag?.variant === 'inline_patch' || flag?.value === 'inline_patch');
  const activeVariant: ExperimentVariant = isInlinePatch ? 'inline_patch' : 'control';
  const inExperiment = Boolean(flag?.experiment?.inExperiment);
  // If Flagsmith native Experimentation metadata exists, enforce inExperiment;
  // on Flagsmith Free Plan (no experiment object), allow active multivariate flags.
  const isEligible = flag?.experiment ? Boolean(flag.experiment.inExperiment) : Boolean(flag?.enabled);

  useEffect(() => {
    if (exposedAtRef.current === 0) {
      exposedAtRef.current = performance.now();
    }
    if (!flag) return;
    const key = `${visitorId}:${activeVariant}:${inExperiment}:${isEligible}`;
    if (reportedRef.current !== key) {
      reportedRef.current = key;
      exposedAtRef.current = performance.now();
      onExposureResolved(activeVariant, inExperiment, isEligible);
      void flagsmith.flushEvents();
    }
  }, [flag, activeVariant, inExperiment, isEligible, flagsmith, onExposureResolved, visitorId]);

  const getElapsedSeconds = () => {
    const start = exposedAtRef.current || performance.now();
    return Number(Math.max(0.1, (performance.now() - start) / 1000).toFixed(2));
  };

  if (activeVariant === 'inline_patch') {
    return (
      <InlinePatchView
        findings={findings}
        onApplySinglePatch={(f) => onApplySinglePatch(f, getElapsedSeconds(), activeVariant)}
        onApplyAllPatches={() => onApplyAllPatches(getElapsedSeconds(), activeVariant)}
      />
    );
  }

  return (
    <ControlChecklistView
      findings={findings}
      onCopyFix={(f) => onCopyFix(f, getElapsedSeconds(), activeVariant)}
    />
  );
};

/**
 * Local UI preview fallback used only when VITE_FLAGSMITH_ENVIRONMENT_KEY is not set.
 */
export const PreviewRemediation: React.FC<RemediationPanelBaseProps> = ({
  findings,
  visitorId,
  onApplySinglePatch,
  onApplyAllPatches,
  onCopyFix,
  onExposureResolved,
}) => {
  const exposedAtRef = useRef<number>(0);
  const reportedRef = useRef<string | null>(null);
  const activeVariant = deterministicPreviewVariant(visitorId);

  useEffect(() => {
    if (reportedRef.current !== `${visitorId}:${activeVariant}`) {
      reportedRef.current = `${visitorId}:${activeVariant}`;
      exposedAtRef.current = performance.now();
      onExposureResolved(activeVariant, false, false);
    }
  }, [visitorId, activeVariant, onExposureResolved]);

  const getElapsedSeconds = () => {
    const start = exposedAtRef.current || performance.now();
    return Number(Math.max(0.1, (performance.now() - start) / 1000).toFixed(2));
  };

  if (activeVariant === 'inline_patch') {
    return (
      <InlinePatchView
        findings={findings}
        onApplySinglePatch={(f) => onApplySinglePatch(f, getElapsedSeconds(), activeVariant)}
        onApplyAllPatches={() => onApplyAllPatches(getElapsedSeconds(), activeVariant)}
      />
    );
  }

  return (
    <ControlChecklistView
      findings={findings}
      onCopyFix={(f) => onCopyFix(f, getElapsedSeconds(), activeVariant)}
    />
  );
};
