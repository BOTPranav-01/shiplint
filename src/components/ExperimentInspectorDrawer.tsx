import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  FlaskConical,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { BayesianScorecard } from '../experiment/bayesian';
import {
  EXPERIMENT_FLAG_NAME,
  type ExperimentVariant,
  GUARDRAIL_EVENT_NAME,
  PRIMARY_EVENT_NAME,
  type TelemetryLogItem,
} from '../experiment/flagsmithClient';
import { fetchBayesianScorecard } from '../experiment/telemetryStore';

interface ExperimentInspectorDrawerProps {
  open: boolean;
  onClose: () => void;
  isLiveCloud: boolean;
  visitorId: string;
  activeVariant: ExperimentVariant;
  inExperiment: boolean;
  exposureSent: boolean;
  conversionSent: boolean;
  telemetryLog: TelemetryLogItem[];
  onRotateIdentity: () => void;
}

const VERDICT_BADGE: Record<BayesianScorecard['verdict'], { label: string; style: string }> = {
  COLLECTING_DATA: {
    label: 'Collecting Data',
    style: 'border-amber-500/30 bg-amber-500/15 text-amber-300',
  },
  SRM_WARNING: {
    label: 'SRM Warning',
    style: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  },
  WINNING: {
    label: 'Winner Ready (>=95%)',
    style: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
  GUARDRAIL_WARNING: {
    label: 'Guardrail Warning',
    style: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  },
  LOSING: {
    label: 'Underperforming',
    style: 'border-rose-500/30 bg-rose-500/15 text-rose-300',
  },
  INCONCLUSIVE: {
    label: 'Inconclusive',
    style: 'border-sky-500/30 bg-sky-500/15 text-sky-300',
  },
  VALIDATION_ONLY: {
    label: 'Validation Only — Not Rollout Evidence',
    style: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
  },
};

export const ExperimentInspectorDrawer: React.FC<ExperimentInspectorDrawerProps> = ({
  open,
  onClose,
  isLiveCloud,
  visitorId,
  activeVariant,
  inExperiment,
  exposureSent,
  conversionSent,
  telemetryLog,
  onRotateIdentity,
}) => {
  const [scorecard, setScorecard] = useState<BayesianScorecard | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadScorecard = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await fetchBayesianScorecard();
      setScorecard(data);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void fetchBayesianScorecard().then((data) => {
      if (active) setScorecard(data);
    });
    return () => {
      active = false;
    };
  }, [open, exposureSent, conversionSent]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-zinc-800 bg-zinc-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <FlaskConical className="h-5 w-5 text-violet-400" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Flagsmith Experiment Inspector &amp; Bayesian Scorecard
              </h2>
              <p className="text-xs text-zinc-400">
                Flagsmith assignment, local event log, and explanatory scorecard
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
            aria-label="Close inspector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
          {/* Connection Status */}
          <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-zinc-200">Flagsmith Cloud Connection</span>
              {isLiveCloud ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Flagsmith Cloud Live
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                  Local Preview
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
                <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                  Persistent Identity
                </p>
                <p className="mt-1 truncate font-mono text-zinc-200">{visitorId}</p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
                <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                  Assigned Variant
                </p>
                <p className="mt-1 font-mono font-semibold text-violet-300">{activeVariant}</p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
                <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                  Multivariate Flag
                </p>
                <p className="mt-1 font-mono text-zinc-200">
                  {EXPERIMENT_FLAG_NAME} (exp={String(inExperiment)})
                </p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
                <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                  Session Funnel
                </p>
                <p className="mt-1 flex items-center gap-2 text-zinc-200">
                  <span>{exposureSent ? 'Exposed ✓' : 'Waiting'}</span>
                  <span className="text-zinc-600">→</span>
                  <span className={conversionSent ? 'text-emerald-400' : 'text-zinc-400'}>
                    {conversionSent ? 'Converted ✓' : 'Pending'}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-zinc-500">
                Test deterministic bucketing with a new anonymous identity:
              </span>
              <button
                type="button"
                onClick={onRotateIdentity}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-zinc-700"
              >
                <RefreshCw className="h-3 w-3" />
                New Visitor ID
              </button>
            </div>
          </div>

          {/* Live Bayesian Scorecard */}
          <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-semibold text-zinc-200">
                <BarChart3 className="h-4 w-4 text-violet-400" />
                Bayesian Results Scorecard
              </h3>
              <div className="flex items-center gap-2">
                {scorecard && (
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${VERDICT_BADGE[scorecard.verdict].style}`}
                  >
                    {VERDICT_BADGE[scorecard.verdict].label}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void loadScorecard()}
                  className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-700"
                >
                  {refreshing ? '...' : 'Refresh'}
                </button>
              </div>
            </div>

            {scorecard ? (
              <>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500">
                      Enrolled
                    </span>
                    <p className="mt-1 text-base font-bold text-zinc-100">
                      {scorecard.totalEnrolled}
                    </p>
                    <p className="text-[10px] text-zinc-500">
                      Quarantined: {scorecard.quarantinedCount}
                    </p>
                  </div>

                  <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500">
                      Chance to Beat
                    </span>
                    <p className="mt-1 text-base font-bold text-emerald-400">
                      {scorecard.chanceToBeatControl !== null
                        ? `${scorecard.chanceToBeatControl}%`
                        : '—'}
                    </p>
                    <p className="text-[10px] text-zinc-500">
                      Lift:{' '}
                      {scorecard.liftPercent !== null
                        ? `${scorecard.liftPercent >= 0 ? '+' : ''}${scorecard.liftPercent}%`
                        : 'pending'}
                    </p>
                  </div>

                  <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500">
                      95% Credible Int.
                    </span>
                    <p className="mt-1 font-mono text-xs font-semibold text-zinc-200">
                      {scorecard.ciLowPercent !== null && scorecard.ciHighPercent !== null
                          ? `[${scorecard.ciLowPercent > 0 ? '+' : ''}${scorecard.ciLowPercent}%, ${scorecard.ciHighPercent > 0 ? '+' : ''}${scorecard.ciHighPercent}%]`
                        : 'Collecting...'}
                    </p>
                    <p className="text-[10px] text-zinc-500">
                      SRM:{' '}
                      {scorecard.srmChecked
                        ? scorecard.srmWarning
                          ? `FAIL (p=${scorecard.srmPValue})`
                          : `PASS (p=${scorecard.srmPValue})`
                        : 'Need >= 100'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500">
                      Mean Time Δ
                    </span>
                    <p
                      className={`mt-1 text-base font-bold ${
                        scorecard.guardrailDeltaSeconds !== null &&
                        scorecard.guardrailDeltaSeconds > 0
                          ? 'text-rose-400'
                          : 'text-emerald-400'
                      }`}
                    >
                      {scorecard.guardrailDeltaSeconds !== null
                        ? `${scorecard.guardrailDeltaSeconds > 0 ? '+' : ''}${scorecard.guardrailDeltaSeconds}s`
                        : '—'}
                    </p>
                    <p className="text-[10px] text-zinc-500">inline_patch − control</p>
                  </div>
                </div>

                {/* Per-arm table */}
                <div className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
                  <table className="w-full text-left font-mono text-[11px]">
                    <thead className="border-b border-zinc-800 text-zinc-500">
                      <tr>
                        <th className="px-3 py-2">Arm</th>
                        <th className="px-3 py-2">Exposures</th>
                        <th className="px-3 py-2">Fixes</th>
                        <th className="px-3 py-2">Rate</th>
                        <th className="px-3 py-2">Mean Sec</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/80 text-zinc-200">
                      {[scorecard.control, scorecard.treatment].map((arm) => (
                        <tr key={arm.variant}>
                          <td className="px-3 py-2 font-semibold">
                            {arm.variant === 'inline_patch' ? (
                              <span className="text-violet-300">inline_patch</span>
                            ) : (
                              'control'
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {arm.exposures}{' '}
                            <span className="text-[10px] text-zinc-500">
                              ({arm.realExposures}r/{arm.simulatedExposures}s/{arm.previewExposures}p)
                            </span>
                          </td>
                          <td className="px-3 py-2">{arm.conversions}</td>
                          <td className="px-3 py-2">
                            {(arm.conversionRate * 100).toFixed(1)}%
                          </td>
                          <td className="px-3 py-2">
                            {arm.meanSeconds !== null ? `${arm.meanSeconds}s` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <p className="rounded-lg border border-zinc-800 bg-zinc-950/90 px-3 py-2 text-[11px] leading-relaxed text-zinc-300">
                  {scorecard.verdictReason}
                </p>
              </>
            ) : (
              <p className="text-zinc-500">Loading scorecard...</p>
            )}
          </div>

          {/* Hypothesis & Metrics */}
          <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
            <h3 className="flex items-center gap-2 font-semibold text-zinc-200">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Experiment Design &amp; Hypothesis
            </h3>
            <p className="leading-relaxed text-zinc-300">
              “Showing an interactive before/after unified diff with 1-click patch application (
              <code className="text-violet-300">inline_patch</code>) instead of a static diagnostic
              checklist (<code className="text-zinc-200">control</code>) will increase developer
              fix-adoption rate (<code className="text-emerald-300">{PRIMARY_EVENT_NAME}</code>) by
              at least 20% while keeping time-to-remediation (
              <code className="text-sky-300">{GUARDRAIL_EVENT_NAME}</code>) lower.”
            </p>
          </div>

          {/* Live Event Timeline */}
          <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
            <h3 className="flex items-center gap-2 font-semibold text-zinc-200">
              <Activity className="h-4 w-4 text-amber-400" />
              SDK Event Call Log ({telemetryLog.length})
            </h3>
            <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1 font-mono text-[11px]">
              {telemetryLog.length === 0 ? (
                <p className="text-zinc-500">No event calls recorded yet.</p>
              ) : (
                telemetryLog.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-2 rounded border border-zinc-800/80 bg-zinc-950 px-2.5 py-1.5"
                  >
                    <div className="space-y-0.5">
                      <span className="text-violet-300">[{item.type}]</span>{' '}
                      <span className="text-zinc-300">{item.detail}</span>
                    </div>
                    <span className="shrink-0 text-[10px] text-zinc-500">{item.timestamp}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-zinc-500">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
            <span>r = live browser, s = simulated, p = local-preview events (validation only)</span>
          </div>
        </div>
      </div>
    </div>
  );
};
