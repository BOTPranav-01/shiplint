/**
 * Validation-only simulator using @flagsmith/nodejs.
 * Evaluates simulated identities against Flagsmith and records them locally as
 * source="simulated". Synthetic events are sent to Flagsmith only with explicit opt-in.
 *
 * Usage:
 *   node scripts/simulate_traffic.mjs --count=200 [--seed=12345] [--reset]
 *   node scripts/simulate_traffic.mjs --count=200 --send-flagsmith-events
 */

import fs from 'node:fs';
import path from 'node:path';
import { Flagsmith } from '@flagsmith/nodejs';
import {
  getAllExperimentRecords,
  recordExperimentEvent,
  resetExperimentStore,
} from '../server/store.mjs';

function loadDotEnv() {
  for (const file of ['.env.local', '.env']) {
    const p = path.resolve(process.cwd(), file);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim();
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

loadDotEnv();

const ENV_KEY =
  process.env.FLAGSMITH_ENVIRONMENT_KEY || process.env.VITE_FLAGSMITH_ENVIRONMENT_KEY;
const FLAG_NAME = process.env.VITE_FLAGSMITH_EXPERIMENT_FLAG || 'remediation_ux_mode';

const countArg = process.argv.find((arg) => arg.startsWith('--count='));
const totalUsers = countArg ? Number(countArg.split('=')[1]) : 200;
const seedArg = process.argv.find((arg) => arg.startsWith('--seed='));
const seed = seedArg ? Number(seedArg.split('=')[1]) : Date.now() >>> 0;
const shouldReset = process.argv.includes('--reset');
const sendFlagsmithEvents = process.argv.includes('--send-flagsmith-events');

if (!ENV_KEY || ENV_KEY.startsWith('your_')) {
  console.error('Set FLAGSMITH_ENVIRONMENT_KEY in .env.local before running simulation.');
  process.exit(1);
}
if (!Number.isSafeInteger(totalUsers) || totalUsers < 1 || totalUsers > 10000) {
  console.error('--count must be a whole number between 1 and 10000.');
  process.exit(1);
}
if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) {
  console.error('--seed must be a whole number between 0 and 4294967295.');
  process.exit(1);
}

if (shouldReset) {
  resetExperimentStore();
  console.log('Reset local data/experiment-events.json.');
}

const flagsmith = new Flagsmith({
  environmentKey: ENV_KEY,
  enableEvents: sendFlagsmithEvents,
  enableAnalytics: false,
});

function createRandom(seedValue) {
  let state = seedValue >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const random = createRandom(seed);
const runTag = Date.now().toString(36);
const conversionRate = 0.3;
let unenrolledUsers = 0;

async function simulateUser(index) {
  const identifier = `sim_${runTag}_${seed}_${index}`;
  const flags = await flagsmith.getIdentityFlags(identifier);
  const flag = flags.getFlag(FLAG_NAME);
  const eligible = flag.experiment ? Boolean(flag.experiment.inExperiment) : Boolean(flag.enabled);
  if (!eligible) {
    unenrolledUsers += 1;
    return;
  }

  const variant =
    flag.variant === 'inline_patch' || flag.value === 'inline_patch'
      ? 'inline_patch'
      : flag.variant === 'control' || flag.value === 'control'
        ? 'control'
        : null;
  if (!variant) {
    throw new Error(`Flagsmith returned an unknown variant for "${FLAG_NAME}" (${identifier}).`);
  }

  if (sendFlagsmithEvents) {
    flagsmith.trackExposureEvent(FLAG_NAME, {
      identifier,
      value: flag.variant ?? String(flag.value),
      metadata: { source: 'simulated', seed },
    });
  }

  const exposure = recordExperimentEvent({
    visitorId: identifier,
    variant,
    eventType: 'exposure',
    source: 'simulated',
  });
  if (!exposure.ok) throw new Error(`Could not record simulated exposure for ${identifier}.`);

  // Both arms use the same neutral model; synthetic outcomes are not evidence of impact.
  if (random() < conversionRate) {
    const elapsedSec = Number((5 + random() * 10).toFixed(2));

    if (sendFlagsmithEvents) {
      flagsmith.trackEvent('fix_applied', {
        identifier,
        metadata: { source: 'simulated', variant, seed },
      });
      flagsmith.trackEvent('remediation_seconds', {
        identifier,
        value: elapsedSec,
        metadata: { source: 'simulated', variant, seed },
      });
    }

    const conversion = recordExperimentEvent({
      visitorId: identifier,
      variant,
      eventType: 'conversion',
      remediationSeconds: elapsedSec,
      source: 'simulated',
    });
    if (!conversion.ok) throw new Error(`Could not record simulated conversion for ${identifier}.`);
  }
}

async function main() {
  console.log(
    'Validation-only simulation: generated outcomes are synthetic, not real user behavior or rollout evidence.'
  );
  console.log(
    `Model: equal 30% conversion probability and equal 5–15 second remediation time in both arms (seed=${seed}).`
  );
  console.log(
    `Flagsmith Cloud event ingestion: ${sendFlagsmithEvents ? 'ENABLED — synthetic events will mix into experiment results' : 'disabled — local validation cohort only'}.`
  );
  if (sendFlagsmithEvents) {
    console.warn(
      'Do not present Flagsmith results containing this cohort as real-user outcomes. Synthetic events are not filterable from the configured metrics.'
    );
  }
  console.log(`Evaluating ${totalUsers} simulated identities against "${FLAG_NAME}"...`);

  const batchSize = 20;
  for (let i = 0; i < totalUsers; i += batchSize) {
    const batch = [];
    for (let j = i; j < Math.min(i + batchSize, totalUsers); j++) {
      batch.push(simulateUser(j + 1));
    }
    await Promise.all(batch);
  }

  const { records, quarantinedCount } = getAllExperimentRecords();
  const control = records.filter((record) => record.variant === 'control');
  const patch = records.filter((record) => record.variant === 'inline_patch');
  const controlConversions = control.filter((record) => record.convertedAt).length;
  const patchConversions = patch.filter((record) => record.convertedAt).length;

  console.log('\n--- Local validation cohort (simulated; not production evidence) ---');
  console.log(
    `Enrolled: ${records.length}; not enrolled: ${unenrolledUsers}; quarantined: ${quarantinedCount}`
  );
  console.log(`Simulation seed: ${seed}`);
  console.log(
    `control      : ${control.length} exposed, ${controlConversions} converted (${((controlConversions / Math.max(1, control.length)) * 100).toFixed(1)}%)`
  );
  console.log(
    `inline_patch : ${patch.length} exposed, ${patchConversions} converted (${((patchConversions / Math.max(1, patch.length)) * 100).toFixed(1)}%)`
  );
  if (records.length === 0) {
    console.error(
      `No identities were enrolled. Confirm that "${FLAG_NAME}" has a running experiment and includes the simulated traffic.`
    );
    process.exitCode = 1;
  }
  console.log(
    '\nUse the local scorecard only to validate instrumentation. Use Flagsmith Experimentation and transparently disclosed real traffic for conclusions.'
  );
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await flagsmith.close();
}
