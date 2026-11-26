import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
const STORE_PATH = path.join(DATA_DIR, 'experiment-events.json');

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    fs.writeFileSync(
      STORE_PATH,
      JSON.stringify({ records: {}, quarantinedIds: [] }, null, 2),
      'utf8'
    );
  }
}

export function readStore() {
  ensureStore();
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      records: parsed.records && typeof parsed.records === 'object' ? parsed.records : {},
      quarantinedIds: Array.isArray(parsed.quarantinedIds) ? parsed.quarantinedIds : [],
    };
  } catch {
    return { records: {}, quarantinedIds: [] };
  }
}

export function writeStore(data) {
  ensureStore();
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), 'utf8');
}

/**
 * Records an exposure, fix_applied conversion, or remediation_seconds guardrail.
 * Deduplicates exposures by visitorId and quarantines any identity seen on >1 variant.
 */
export function recordExperimentEvent(payload) {
  const {
    visitorId,
    variant,
    eventType,
    remediationSeconds,
    source = 'real_browser',
  } = payload || {};

  if (
    typeof visitorId !== 'string' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(visitorId) ||
    (variant !== 'control' && variant !== 'inline_patch') ||
    (eventType !== 'exposure' && eventType !== 'conversion') ||
    (source !== 'real_browser' && source !== 'simulated' && source !== 'local_preview') ||
    (remediationSeconds !== undefined &&
      (typeof remediationSeconds !== 'number' ||
        !Number.isFinite(remediationSeconds) ||
        remediationSeconds < 0 ||
        remediationSeconds > 86400))
  ) {
    return { ok: false, error: 'Invalid visitorId, variant, eventType, or remediationSeconds' };
  }

  const store = readStore();
  if (store.quarantinedIds.includes(visitorId)) {
    return { ok: true, quarantined: true };
  }

  const existing = store.records[visitorId];
  if (existing && existing.variant !== variant) {
    // Multi-variant identity detected -> quarantine it just like Flagsmith Warehouse
    delete store.records[visitorId];
    store.quarantinedIds.push(visitorId);
    writeStore(store);
    return { ok: true, quarantined: true };
  }

  if (!existing) {
    store.records[visitorId] = {
      visitorId,
      variant,
      exposedAt: new Date().toISOString(),
      source,
    };
  }

  const rec = store.records[visitorId];
  if (eventType === 'conversion') {
    if (!rec.convertedAt) {
      rec.convertedAt = new Date().toISOString();
    }
    if (
      typeof remediationSeconds === 'number' &&
      Number.isFinite(remediationSeconds) &&
      rec.remediationSeconds === undefined
    ) {
      rec.remediationSeconds = Number(remediationSeconds.toFixed(2));
    }
  }

  writeStore(store);
  return { ok: true, quarantined: false, record: rec };
}

export function getAllExperimentRecords() {
  const store = readStore();
  return {
    records: Object.values(store.records),
    quarantinedCount: store.quarantinedIds.length,
  };
}

export function resetExperimentStore() {
  writeStore({ records: {}, quarantinedIds: [] });
}
