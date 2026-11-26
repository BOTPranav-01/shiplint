import flagsmith from '@flagsmith/flagsmith';

export const FLAGSMITH_ENV_KEY = (import.meta.env.VITE_FLAGSMITH_ENVIRONMENT_KEY ?? '').trim();
export const EXPERIMENT_FLAG_NAME =
  (import.meta.env.VITE_FLAGSMITH_EXPERIMENT_FLAG ?? 'remediation_ux_mode').trim() ||
  'remediation_ux_mode';

export const PRIMARY_EVENT_NAME = 'fix_applied';
export const GUARDRAIL_EVENT_NAME = 'remediation_seconds';

export type ExperimentVariant = 'control' | 'inline_patch';

export interface TelemetryLogItem {
  id: string;
  timestamp: string;
  type: 'init' | 'identify' | 'exposure' | 'conversion' | 'guardrail' | 'flush';
  detail: string;
  mode: 'flagsmith-cloud' | 'local-preview';
}

const VISITOR_STORAGE_KEY = 'shiplint_visitor_id';
let memoryVisitorId: string | null = null;

export function isFlagsmithConfigured(): boolean {
  return Boolean(
    FLAGSMITH_ENV_KEY &&
      !FLAGSMITH_ENV_KEY.startsWith('your_') &&
      FLAGSMITH_ENV_KEY.length > 8
  );
}

/**
 * Deterministic persistent anonymous identity so returning visitors always
 * stay in the same experiment arm (prevents SRM and quarantined users).
 */
export function getOrCreateVisitorId(): string {
  if (memoryVisitorId) return memoryVisitorId;

  try {
    const existing = window.localStorage.getItem(VISITOR_STORAGE_KEY);
    if (existing) {
      memoryVisitorId = existing;
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? `sl_${crypto.randomUUID().slice(0, 12)}`
        : `sl_${Math.random().toString(36).slice(2, 14)}`;
    window.localStorage.setItem(VISITOR_STORAGE_KEY, generated);
    memoryVisitorId = generated;
    return generated;
  } catch {
    memoryVisitorId = `sl_mem_${Math.random().toString(36).slice(2, 12)}`;
    return memoryVisitorId;
  }
}

export function resetVisitorId(): string {
  const generated =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? `sl_${crypto.randomUUID().slice(0, 12)}`
      : `sl_${Math.random().toString(36).slice(2, 14)}`;
  memoryVisitorId = generated;
  try {
    window.localStorage.setItem(VISITOR_STORAGE_KEY, generated);
  } catch {
    // ignore storage errors
  }
  return generated;
}

/**
 * Deterministic hash-based 50/50 bucketing used ONLY when VITE_FLAGSMITH_ENVIRONMENT_KEY
 * is not configured yet (local UI preview mode).
 */
export function deterministicPreviewVariant(visitorId: string): ExperimentVariant {
  let hash = 0;
  for (let i = 0; i < visitorId.length; i++) {
    hash = (hash * 31 + visitorId.charCodeAt(i)) >>> 0;
  }
  return hash % 2 === 0 ? 'control' : 'inline_patch';
}

export { flagsmith };
