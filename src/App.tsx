import { useCallback, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  FlaskConical,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  analyzeCode,
  applyAllFindingPatches,
  applyFindingPatch,
} from './analyzer/engine';
import { AUDIT_PRESETS } from './analyzer/presets';
import type { AuditFinding } from './analyzer/types';
import { ExperimentInspectorDrawer } from './components/ExperimentInspectorDrawer';
import {
  LiveFlagsmithRemediation,
  PreviewRemediation,
} from './components/RemediationExperimentPanel';
import { ScoreGauge } from './components/ScoreGauge';
import {
  EXPERIMENT_FLAG_NAME,
  type ExperimentVariant,
  flagsmith,
  GUARDRAIL_EVENT_NAME,
  isFlagsmithConfigured,
  PRIMARY_EVENT_NAME,
  resetVisitorId,
  type TelemetryLogItem,
} from './experiment/flagsmithClient';
import { recordExperimentTelemetry } from './experiment/telemetryStore';

interface AppProps {
  initialVisitorId: string;
}

function nowTime(): string {
  return new Date().toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function App({ initialVisitorId }: AppProps) {
  const isLiveCloud = isFlagsmithConfigured();

  const [visitorId, setVisitorId] = useState<string>(initialVisitorId);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(AUDIT_PRESETS[0].id);
  const [code, setCode] = useState<string>(AUDIT_PRESETS[0].code);
  const [copiedCode, setCopiedCode] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);

  const [activeVariant, setActiveVariant] = useState<ExperimentVariant>('control');
  const [inExperiment, setInExperiment] = useState<boolean>(false);
  const [eligibleForTracking, setEligibleForTracking] = useState<boolean>(false);
  const [exposureSent, setExposureSent] = useState<boolean>(false);
  const [conversionSent, setConversionSent] = useState<boolean>(false);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const [telemetryLog, setTelemetryLog] = useState<TelemetryLogItem[]>(() => [
    {
      id: 'boot-1',
      timestamp: nowTime(),
      type: 'init',
      detail: isLiveCloud
        ? `flagsmith.init({ enableEvents: true }) + identify("${initialVisitorId}")`
        : `Local preview initialized for identity "${initialVisitorId}"`,
      mode: isLiveCloud ? 'flagsmith-cloud' : 'local-preview',
    },
  ]);

  const appendLog = useCallback(
    (type: TelemetryLogItem['type'], detail: string) => {
      setTelemetryLog((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowTime(),
          type,
          detail,
          mode: isLiveCloud ? 'flagsmith-cloud' : 'local-preview',
        },
        ...prev.slice(0, 29),
      ]);
    },
    [isLiveCloud]
  );

  const activePreset = useMemo(
    () => AUDIT_PRESETS.find((p) => p.id === selectedPresetId) ?? AUDIT_PRESETS[0],
    [selectedPresetId]
  );

  const report = useMemo(() => analyzeCode(code), [code]);
  const lines = useMemo(() => code.split('\n'), [code]);

  const handleSelectPreset = (presetId: string) => {
    const preset = AUDIT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setCode(preset.code);
    setBannerMessage(null);
  };

  const handleResetPreset = () => {
    setCode(activePreset.code);
    setBannerMessage(null);
  };

  const handleCopyFullCode = () => {
    void navigator.clipboard?.writeText(code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleExposureResolved = useCallback(
    (variant: ExperimentVariant, enrolled: boolean, isEligible: boolean) => {
      setActiveVariant(variant);
      setInExperiment(enrolled);
      setEligibleForTracking(isEligible);
      setExposureSent(!isLiveCloud || isEligible);
      if (!isLiveCloud || isEligible) {
        void recordExperimentTelemetry({
          visitorId,
          variant,
          eventType: 'exposure',
          source: isLiveCloud ? 'real_browser' : 'local_preview',
        });
      }
      appendLog(
        'exposure',
        isLiveCloud
          ? enrolled
            ? `useExperiment("${EXPERIMENT_FLAG_NAME}") → variant="${variant}", inExperiment=true`
            : isEligible
              ? `Flagsmith multivariate split ("${EXPERIMENT_FLAG_NAME}") → variant="${variant}" (Free Plan)`
              : `Identity is not enrolled in "${EXPERIMENT_FLAG_NAME}"; no exposure counted`
          : `Local preview assignment → variant="${variant}" (not a Flagsmith exposure)`
      );
    },
    [appendLog, isLiveCloud, visitorId]
  );

  const recordConversionEvents = useCallback(
    (elapsedSeconds: number, actionLabel: string) => {
      if (isLiveCloud && !eligibleForTracking) {
        appendLog('conversion', `Not recorded: identity is not enrolled (${actionLabel})`);
        return false;
      }

      setConversionSent(true);

      if (isLiveCloud) {
        flagsmith.trackEvent(PRIMARY_EVENT_NAME, {
          metadata: { action: actionLabel, preset: selectedPresetId },
        });
        flagsmith.trackEvent(GUARDRAIL_EVENT_NAME, {
          value: elapsedSeconds,
          metadata: { action: actionLabel },
        });
        void flagsmith.flushEvents();
      }

      void recordExperimentTelemetry({
        visitorId,
        variant: activeVariant,
        eventType: 'conversion',
        remediationSeconds: elapsedSeconds,
        source: isLiveCloud ? 'real_browser' : 'local_preview',
      });

      appendLog(
        'conversion',
        isLiveCloud
          ? `trackEvent("${PRIMARY_EVENT_NAME}") via ${actionLabel}`
          : `Local preview recorded "${PRIMARY_EVENT_NAME}" via ${actionLabel}`
      );
      appendLog(
        'guardrail',
        isLiveCloud
          ? `trackEvent("${GUARDRAIL_EVENT_NAME}", { value: ${elapsedSeconds} })`
          : `Local preview recorded "${GUARDRAIL_EVENT_NAME}" (${elapsedSeconds}s)`
      );
      if (isLiveCloud) appendLog('flush', 'flushEvents() requested');
      return true;
    },
    [isLiveCloud, eligibleForTracking, selectedPresetId, appendLog, visitorId, activeVariant]
  );

  const handleCopyFixChecklist = (
    finding: AuditFinding,
    elapsedSeconds: number
  ) => {
    if (!recordConversionEvents(elapsedSeconds, `checklist_copy:${finding.ruleId}`)) {
      setBannerMessage('This identity is outside the running experiment; this action was not counted.');
      return;
    }
    setBannerMessage(`Copied fix snippet for "${finding.title}" — tracked ${PRIMARY_EVENT_NAME}.`);
  };

  const handleApplySinglePatch = (
    finding: AuditFinding,
    elapsedSeconds: number
  ) => {
    const patched = applyFindingPatch(code, finding);
    setCode(patched);
    void navigator.clipboard?.writeText(patched);
    if (!recordConversionEvents(elapsedSeconds, `inline_patch:${finding.ruleId}`)) {
      setBannerMessage('This identity is outside the running experiment; this action was not counted.');
      return;
    }
    setBannerMessage(`Applied patch for "${finding.title}" & copied updated code.`);
  };

  const handleApplyAllPatches = (elapsedSeconds: number) => {
    const patched = applyAllFindingPatches(code, report.findings);
    setCode(patched);
    void navigator.clipboard?.writeText(patched);
    if (!recordConversionEvents(elapsedSeconds, `inline_patch_all:${report.findings.length}`)) {
      setBannerMessage('This identity is outside the running experiment; this action was not counted.');
      return;
    }
    setBannerMessage(
      `Applied all ${report.findings.length} patches & copied updated code. Review before using.`
    );
  };

  const handleRotateIdentity = async () => {
    const nextId = resetVisitorId();
    setVisitorId(nextId);
    setInExperiment(false);
    setEligibleForTracking(false);
    setExposureSent(false);
    setConversionSent(false);
    if (isLiveCloud) {
      await flagsmith.identify(nextId);
    }
    appendLog('identify', `Rotated persistent visitor ID → "${nextId}"`);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#09090b] text-zinc-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/90 bg-zinc-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-violet-500/40 bg-violet-500/15 text-violet-300">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">ShipLint</h1>
                <span className="rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                  Toggle Wars • Track 01
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Heuristic sample-code checks (not a security certification) — testing checklist vs.
                inline patch remediation
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setInspectorOpen(true)}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-violet-500/50 hover:bg-zinc-800"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isLiveCloud ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <FlaskConical className="h-3.5 w-3.5 text-violet-400" />
              <span>Experiment Inspector</span>
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-violet-300">
                {activeVariant}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Preset Bar */}
      <div className="border-b border-zinc-800/70 bg-zinc-950/50">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Audit Presets:
            </span>
            {AUDIT_PRESETS.map((preset) => {
              const active = preset.id === selectedPresetId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? 'border-violet-500/50 bg-violet-500/15 text-violet-200'
                      : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  <Code2 className="h-3.5 w-3.5" />
                  {preset.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-zinc-500">{activePreset.description}</p>
        </div>
      </div>

      {/* Main Two-Column Workbench */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-12">
        {/* Left: Code Editor */}
        <section className="flex flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/50 lg:col-span-6">
          <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-medium text-zinc-200">
                {activePreset.filename}
              </span>
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                {lines.length} lines
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetPreset}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-[11px] text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-200"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
              <button
                type="button"
                onClick={handleCopyFullCode}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-zinc-700"
              >
                {copiedCode ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy Code
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="relative flex flex-1 overflow-auto bg-[#0c0c0f]">
            <div
              aria-hidden="true"
              className="select-none border-r border-zinc-800/80 bg-zinc-950/60 px-3 py-4 text-right font-mono text-xs leading-6 text-zinc-600"
            >
              {lines.map((_, idx) => (
                <div key={idx}>{idx + 1}</div>
              ))}
            </div>
            <textarea
              value={code}
              onChange={(e) => setCode(e.target.value)}
              spellCheck={false}
              aria-label="Source code editor"
              className="code-editor min-h-[430px] w-full flex-1 resize-none bg-transparent p-4 text-xs leading-6 text-zinc-200 outline-none"
            />
          </div>
        </section>

        {/* Right: Readiness Score + Flagsmith-Controlled Remediation UX */}
        <section className="flex flex-col gap-4 lg:col-span-6">
          <ScoreGauge report={report} />

          {bannerMessage && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300">
              <span>{bannerMessage}</span>
              <span className="shrink-0 font-mono text-[10px] uppercase">event tracked</span>
            </div>
          )}

          {report.findings.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-white">
                100 / 100 — No Matching Findings
              </h2>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-400">
                No configured checks matched this sample. ShipLint uses heuristic rules and its
                score is not a security certification or proof that code is production-ready.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyFullCode}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy                   Checked Code
                </button>
                <button
                  type="button"
                  onClick={handleResetPreset}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore Vulnerable Sample
                </button>
              </div>
            </div>
          ) : isLiveCloud ? (
            <LiveFlagsmithRemediation
              findings={report.findings}
              visitorId={visitorId}
              onApplySinglePatch={(f, sec) => handleApplySinglePatch(f, sec)}
              onApplyAllPatches={(sec) => handleApplyAllPatches(sec)}
              onCopyFix={(f, sec) => handleCopyFixChecklist(f, sec)}
              onExposureResolved={handleExposureResolved}
            />
          ) : (
            <PreviewRemediation
              findings={report.findings}
              visitorId={visitorId}
              onApplySinglePatch={(f, sec) => handleApplySinglePatch(f, sec)}
              onApplyAllPatches={(sec) => handleApplyAllPatches(sec)}
              onCopyFix={(f, sec) => handleCopyFixChecklist(f, sec)}
              onExposureResolved={handleExposureResolved}
            />
          )}
        </section>
      </main>

      {/* Transparent Experiment Footer */}
      <footer className="border-t border-zinc-800/80 bg-zinc-950 px-4 py-3 text-xs text-zinc-500 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              Flagsmith Flag:{' '}
              <code className="font-mono text-zinc-300">{EXPERIMENT_FLAG_NAME}</code>
            </span>
            <span>•</span>
            <span>
              Variant: <code className="font-mono text-violet-300">{activeVariant}</code>
            </span>
            <span>•</span>
            <span>
              Visitor: <code className="font-mono text-zinc-400">{visitorId}</code>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setInspectorOpen(true)}
            className="cursor-pointer text-violet-400 underline-offset-4 hover:underline"
          >
            Inspect Experiment Telemetry &amp; Hypothesis →
          </button>
        </div>
      </footer>

      <ExperimentInspectorDrawer
        open={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        isLiveCloud={isLiveCloud}
        visitorId={visitorId}
        activeVariant={activeVariant}
        inExperiment={inExperiment}
        exposureSent={exposureSent}
        conversionSent={conversionSent}
        telemetryLog={telemetryLog}
        onRotateIdentity={handleRotateIdentity}
      />
    </div>
  );
}

export default App;
