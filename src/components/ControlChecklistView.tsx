import React, { useState } from 'react';
import { AlertTriangle, Check, Copy, Info, ShieldAlert } from 'lucide-react';
import type { AuditFinding } from '../analyzer/types';

interface ControlChecklistViewProps {
  findings: AuditFinding[];
  onCopyFix: (finding: AuditFinding) => void;
}

const SEVERITY_STYLE = {
  critical: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
  high: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  medium: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
};

export const ControlChecklistView: React.FC<ControlChecklistViewProps> = ({
  findings,
  onCopyFix,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = (finding: AuditFinding) => {
    void navigator.clipboard?.writeText(finding.patch.replacement);
    setCopiedId(finding.id);
    onCopyFix(finding);
    setTimeout(() => setCopiedId((prev) => (prev === finding.id ? null : prev)), 2000);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900/50 px-3.5 py-2 text-xs text-zinc-400">
        <span className="flex items-center gap-2">
          <Info className="h-3.5 w-3.5 text-zinc-400" />
          Diagnostic Checklist View — review each finding and copy remediation snippets manually.
        </span>
        <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-300">
          control
        </span>
      </div>

      <div className="space-y-2.5">
        {findings.map((finding) => {
          const isCopied = copiedId === finding.id;
          return (
            <div
              key={finding.id}
              className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 transition-colors hover:border-zinc-700"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  {finding.severity === 'critical' ? (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  )}
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-100">{finding.title}</h3>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono uppercase ${SEVERITY_STYLE[finding.severity]}`}
                      >
                        {finding.severity}
                      </span>
                      <span className="text-zinc-400">{finding.category}</span>
                      <span className="font-mono text-zinc-500">Line {finding.line}</span>
                    </div>
                  </div>
                </div>
              </div>

              <p className="mt-2.5 text-xs leading-relaxed text-zinc-400">{finding.whyItMatters}</p>

              <div className="mt-3 rounded-lg border border-zinc-800 bg-zinc-950/70 p-2.5 text-xs text-zinc-300">
                <span className="font-semibold text-zinc-200">Recommendation: </span>
                {finding.checklistAdvice}
              </div>

              <div className="mt-3 flex items-center justify-between gap-2">
                <code className="max-w-[70%] truncate rounded bg-zinc-950 px-2 py-1 text-[11px] text-zinc-400">
                  {finding.snippet}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy(finding)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-700"
                >
                  {isCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Copied Snippet
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Fix Snippet
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
