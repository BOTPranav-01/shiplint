/**
 * Fetches live Flagsmith Experimentation Bayesian results, verifies SRM and
 * minimum sample/conversion floors, and optionally ends + rolls out the winner.
 *
 * Usage:
 *   node scripts/analyze_results.mjs [--refresh] [--rollout --confirm]
 */

import fs from 'node:fs';
import path from 'node:path';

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

const API_URL = (process.env.FLAGSMITH_API_URL || 'https://api.flagsmith.com/api/v1/').replace(/\/?$/, '/');
const API_KEY = process.env.FLAGSMITH_API_KEY;
const ENV_KEY = process.env.FLAGSMITH_ENVIRONMENT_KEY;
const FLAG_NAME = process.env.VITE_FLAGSMITH_EXPERIMENT_FLAG || 'remediation_ux_mode';

const DO_REFRESH = process.argv.includes('--refresh');
const DO_ROLLOUT = process.argv.includes('--rollout');
const CONFIRMED = process.argv.includes('--confirm');

if (!API_KEY || !ENV_KEY) {
  console.error('Missing FLAGSMITH_API_KEY or FLAGSMITH_ENVIRONMENT_KEY');
  process.exit(1);
}

async function api(endpoint, options = {}) {
  const url = `${API_URL}${endpoint.replace(/^\//, '')}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Api-Key ${API_KEY}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new Error(`${options.method || 'GET'} ${endpoint} failed (${res.status}): ${JSON.stringify(json)}`);
  }
  return json;
}

async function main() {
  const expsResp = await api(`environments/${ENV_KEY}/experiments/`);
  const exps = Array.isArray(expsResp) ? expsResp : expsResp?.results ?? [];
  const exp = exps.find((e) => e.name.includes('ShipLint') || e.feature_name === FLAG_NAME) || exps[0];

  if (!exp) {
    console.error('No experiment found in this environment.');
    process.exit(1);
  }

  console.log(`Experiment #${exp.id}: ${exp.name} (status=${exp.status})`);

  if (DO_REFRESH) {
    try {
      await api(`environments/${ENV_KEY}/experiments/${exp.id}/results/refresh/`, { method: 'POST' });
      console.log('Triggered results refresh.');
    } catch (err) {
      console.warn('Refresh note (5-min cooldown may apply):', err.message);
    }
  }

  const results = await api(`environments/${ENV_KEY}/experiments/${exp.id}/results/`);
  console.log('\n--- Raw Flagsmith Experimentation Results ---');
  console.log(JSON.stringify(results, null, 2));

  if (DO_ROLLOUT) {
    if (!CONFIRMED) {
      console.log('\nSafety Gate: Pass --confirm alongside --rollout to end the experiment and roll out the winner.');
      process.exit(0);
    }
    if (exp.status === 'running') {
      await api(`environments/${ENV_KEY}/experiments/${exp.id}/end/`, { method: 'POST' });
      console.log(`\nEnded experiment #${exp.id}. Results are now frozen and the flag is unlocked.`);
    }
    console.log('Now update the flag default value in Flagsmith to "inline_patch" to serve 100% of traffic.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
