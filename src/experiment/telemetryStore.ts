import {
  computeBayesianScorecard,
  type BayesianScorecard,
  type ExperimentRecord,
} from './bayesian';
import type { ExperimentVariant } from './flagsmithClient';

const FALLBACK_KEY = 'shiplint_local_records_v1';

function readLocalFallback(): { records: ExperimentRecord[]; quarantinedCount: number } {
  try {
    const raw = window.localStorage.getItem(FALLBACK_KEY);
    if (!raw) return { records: [], quarantinedCount: 0 };
    const parsed = JSON.parse(raw) as {
      records?: Record<string, ExperimentRecord>;
      quarantinedIds?: string[];
    };
    return {
      records: Object.values(parsed.records ?? {}),
      quarantinedCount: parsed.quarantinedIds?.length ?? 0,
    };
  } catch {
    return { records: [], quarantinedCount: 0 };
  }
}

function writeLocalFallback(payload: {
  visitorId: string;
  variant: ExperimentVariant;
  eventType: 'exposure' | 'conversion';
  remediationSeconds?: number;
  source: ExperimentRecord['source'];
}) {
  try {
    const raw = window.localStorage.getItem(FALLBACK_KEY);
    const parsed: {
      records: Record<string, ExperimentRecord>;
      quarantinedIds: string[];
    } = raw ? JSON.parse(raw) : { records: {}, quarantinedIds: [] };

    if (parsed.quarantinedIds.includes(payload.visitorId)) return;
    const existing = parsed.records[payload.visitorId];
    if (existing && existing.variant !== payload.variant) {
      delete parsed.records[payload.visitorId];
      parsed.quarantinedIds.push(payload.visitorId);
      window.localStorage.setItem(FALLBACK_KEY, JSON.stringify(parsed));
      return;
    }

    if (!existing) {
      parsed.records[payload.visitorId] = {
        visitorId: payload.visitorId,
        variant: payload.variant,
        exposedAt: new Date().toISOString(),
        source: payload.source,
      };
    }
    const rec = parsed.records[payload.visitorId];
    if (payload.eventType === 'conversion') {
      if (!rec.convertedAt) rec.convertedAt = new Date().toISOString();
      if (payload.remediationSeconds !== undefined && rec.remediationSeconds === undefined) {
        rec.remediationSeconds = payload.remediationSeconds;
      }
    }
    window.localStorage.setItem(FALLBACK_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage errors
  }
}

export async function recordExperimentTelemetry(payload: {
  visitorId: string;
  variant: ExperimentVariant;
  eventType: 'exposure' | 'conversion';
  remediationSeconds?: number;
  source: ExperimentRecord['source'];
}): Promise<void> {
  writeLocalFallback(payload);
  try {
    await fetch('/api/experiment/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // Static deploy fallback already persisted in localStorage
  }
}

export async function fetchBayesianScorecard(): Promise<BayesianScorecard> {
  try {
    const res = await fetch('/api/experiment/results');
    if (res.ok) {
      const data = (await res.json()) as {
        records: ExperimentRecord[];
        quarantinedCount: number;
      };
      return computeBayesianScorecard(data.records, data.quarantinedCount);
    }
  } catch {
    // fallback below
  }
  const local = readLocalFallback();
  return computeBayesianScorecard(local.records, local.quarantinedCount);
}
