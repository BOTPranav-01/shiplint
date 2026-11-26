import React from 'react';
import type { AuditReport } from '../analyzer/types';

interface ScoreGaugeProps {
  report: AuditReport;
}

export const ScoreGauge: React.FC<ScoreGaugeProps> = ({ report }) => {
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (report.score / 100) * circumference;

  const tone =
    report.score >= 90
      ? { stroke: '#10b981', text: 'text-emerald-400', badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' }
      : report.score >= 70
        ? { stroke: '#f59e0b', text: 'text-amber-400', badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30' }
        : { stroke: '#ef4444', text: 'text-rose-400', badge: 'bg-rose-500/15 text-rose-300 border-rose-500/30' };

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
          <svg className="h-24 w-24 -rotate-90" viewBox="0 0 96 96">
            <circle
              cx="48"
              cy="48"
              r={radius}
              fill="none"
              stroke="#27272a"
              strokeWidth="8"
            />
            <circle
              cx="48"
              cy="48"
              r={radius}
              fill="none"
              stroke={tone.stroke}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              className="transition-all duration-500 ease-out"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className={`text-2xl font-bold tracking-tight ${tone.text}`}>{report.score}</span>
            <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
              / 100
            </span>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Ship Readiness Score
              </p>
              <p className="text-sm text-zinc-300">
                {report.findings.length === 0
                  ? 'All checks passed — ready to ship.'
                  : `${report.findings.length} production issue${report.findings.length === 1 ? '' : 's'} detected across ${report.linesScanned} lines`}
              </p>
            </div>
            <span className={`rounded-md border px-2.5 py-0.5 text-xs font-semibold ${tone.badge}`}>
              Grade {report.grade}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-2">
            {report.categoryScores.map((cat) => (
              <div key={cat.category} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-400">{cat.category}</span>
                  <span className="font-mono text-zinc-300">{cat.score}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      cat.score >= 90
                        ? 'bg-emerald-500'
                        : cat.score >= 70
                          ? 'bg-amber-500'
                          : 'bg-rose-500'
                    }`}
                    style={{ width: `${cat.score}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
