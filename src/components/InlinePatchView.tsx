import React, { useState } from 'react';
import { Check, Sparkles, Wand2, Zap } from 'lucide-react';
import type { AuditFinding } from '../analyzer/types';

interface InlinePatchViewProps {
  findings: AuditFinding[];
  onApplySinglePatch: (finding: AuditFinding) => void;
  onApplyAllPatches: () => void;
}

const SEVERITY_BADGE = {
  critical: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
  high: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  medium: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
};

export const InlinePatchView: React.FC<InlinePatchViewProps> = ({
  findings,
  onApplySinglePatch,
  onApplyAllPatches,
}) => {
  const [appliedAll, setAppliedAll] = useState(false);

  const handleApplyAll = () => {
    setAppliedAll(true);
    onApplyAllPatches();
    setTimeout(() => setAppliedAll(false), 1800);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-500/30 bg-violet-500/10 px-4 py-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-violet-300" />
            <span className="text-xs font-semibold text-violet-100">
              Interactive Unified Diff Mode
            </span>
            <span className="rounded bg-violet-500/20 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-violet-200">
              inline_patch
            </span>
          </div>
          <p className="text-xs text-violet-200/80">
            Preview exact before/after diffs and apply verified patches directly into your editor.
          </p>
        </div>

        <button
          type="button"
          onClick={handleApplyAll}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-violet-600/20 transition hover:bg-violet-500"
        >
          {appliedAll ? (
            <>
              <Check className="h-3.5 w-3.5" />
              Applied &amp; Copied
            </>
          ) : (
            <>
              <Zap className="h-3.5 w-3.5" />
              Apply All {findings.length} Patches &amp; Copy
            </>
          )}
        </button>
      </div>

      <div className="space-y-3">
        {findings.map((finding, idx) => (
          <div
            key={finding.id}
            className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/80 transition hover:border-violet-500/40"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {idx === 0 && (
                    <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-violet-300">
                      Top Priority
                    </span>
                  )}
                  <span
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${SEVERITY_BADGE[finding.severity]}`}
                  >
                    {finding.severity}
                  </span>
                  <span className="text-[11px] text-zinc-400">{finding.category}</span>
                  <span className="font-mono text-[11px] text-zinc-500">L{finding.line}</span>
                </div>
                <h3 className="text-sm font-semibold text-zinc-100">{finding.title}</h3>
              </div>

              <button
                type="button"
                onClick={() => onApplySinglePatch(finding)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Apply Patch &amp; Copy
              </button>
            </div>

            <div className="bg-zinc-950/90 px-3 py-2.5 font-mono text-xs leading-5">
              {finding.patch.diffBefore.map((line, i) => (
                <div
                  key={`b-${i}`}
                  className="flex gap-2 rounded bg-rose-500/10 px-2 py-0.5 text-rose-300"
                >
                  <span className="select-none text-rose-400">-</span>
                  <span className="whitespace-pre-wrap break-all">{line}</span>
                </div>
              ))}
              {finding.patch.diffAfter.map((line, i) => (
                <div
                  key={`a-${i}`}
                  className="mt-0.5 flex gap-2 rounded bg-emerald-500/10 px-2 py-0.5 text-emerald-300"
                >
                  <span className="select-none text-emerald-400">+</span>
                  <span className="whitespace-pre-wrap break-all">{line}</span>
                </div>
              ))}
            </div>

            <p className="border-t border-zinc-800/80 px-4 py-2 text-[11px] text-zinc-400">
              {finding.whyItMatters}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};
