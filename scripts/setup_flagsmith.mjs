/**
 * Idempotent Flagsmith Experimentation provisioning script for ShipLint.
 * Creates:
 *  1. Multivariate flag `remediation_ux_mode` (control + inline_patch with key!)
 *  2. Occurrence goal metric `fix_applied` + Mean guardrail metric `remediation_seconds`
 *  3. Experiment linking flag + metrics at 50/50 split (100% rollout)
 *
 * Usage:
 *   node scripts/setup_flagsmith.mjs [--start]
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
const PROJECT_ID = process.env.FLAGSMITH_PROJECT_ID;
const ENV_KEY = process.env.FLAGSMITH_ENVIRONMENT_KEY;
const FLAG_NAME = process.env.VITE_FLAGSMITH_EXPERIMENT_FLAG || 'remediation_ux_mode';
const SHOULD_START = process.argv.includes('--start');

if (!API_KEY || !PROJECT_ID || !ENV_KEY) {
  console.error('Missing required env vars: FLAGSMITH_API_KEY, FLAGSMITH_PROJECT_ID, FLAGSMITH_ENVIRONMENT_KEY');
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
  let json;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (!res.ok) {
    throw new Error(`${options.method || 'GET'} ${endpoint} failed (${res.status}): ${JSON.stringify(json)}`);
  }
  return json;
}

async function main() {
  console.log('1. Checking Flagsmith warehouse connection...');
  const warehouses = await api(`environments/${ENV_KEY}/warehouse-connections/`);
  const warehouseList = Array.isArray(warehouses) ? warehouses : warehouses?.results ?? [];
  if (warehouseList.length === 0) {
    console.error('No data warehouse connected to this environment.');
    console.error('Enable the managed warehouse at https://docs.flagsmith.com/experimentation/connect-a-warehouse');
    process.exit(1);
  }
  console.log(`   Warehouse connected (${warehouseList.length} connection).`);

  console.log(`2. Ensuring multivariate flag "${FLAG_NAME}" exists with keyed variation...`);
  const featuresResp = await api(`projects/${PROJECT_ID}/features/?search=${encodeURIComponent(FLAG_NAME)}`);
  const existingFeature = (featuresResp?.results ?? []).find((f) => f.name === FLAG_NAME);

  let feature;
  if (existingFeature) {
    feature = existingFeature;
    console.log(`   Found existing feature id=${feature.id}`);
  } else {
    feature = await api(`projects/${PROJECT_ID}/features/`, {
      method: 'POST',
      body: JSON.stringify({
        name: FLAG_NAME,
        type: 'MULTIVARIATE',
        initial_value: 'control',
        default_enabled: true,
        description: 'ShipLint Experiment: checklist (control) vs interactive unified diff (inline_patch)',
        multivariate_options: [
          {
            type: 'unicode',
            string_value: 'inline_patch',
            key: 'inline_patch',
            default_percentage_allocation: 0,
          },
        ],
      }),
    });
    console.log(`   Created multivariate feature id=${feature.id}`);
  }

  const featureDetail = await api(`projects/${PROJECT_ID}/features/${feature.id}/`);
  const inlineOption = (featureDetail.multivariate_options || []).find(
    (o) => o.string_value === 'inline_patch' || o.key === 'inline_patch'
  );
  if (!inlineOption) {
    throw new Error('Could not find multivariate option "inline_patch" on feature.');
  }
  if (!inlineOption.key) {
    throw new Error('Variation "inline_patch" is missing a key — Flagsmith requires a key to record exposures.');
  }

  console.log('3. Ensuring metrics exist...');
  const metricsResp = await api(`environments/${ENV_KEY}/experiment-metrics/`);
  const metricsList = Array.isArray(metricsResp) ? metricsResp : metricsResp?.results ?? [];

  let goalMetric = metricsList.find((m) => m.definition?.event === 'fix_applied');
  if (!goalMetric) {
    goalMetric = await api(`environments/${ENV_KEY}/experiment-metrics/`, {
      method: 'POST',
      body: JSON.stringify({
        name: 'Fix Applied Rate',
        aggregation: 'occurrence',
        direction: 'up',
        definition: { version: 1, event: 'fix_applied' },
      }),
    });
    console.log(`   Created goal metric id=${goalMetric.id} (fix_applied)`);
  } else {
    console.log(`   Found goal metric id=${goalMetric.id} (fix_applied)`);
  }

  let guardrailMetric = metricsList.find((m) => m.definition?.event === 'remediation_seconds');
  if (!guardrailMetric) {
    guardrailMetric = await api(`environments/${ENV_KEY}/experiment-metrics/`, {
      method: 'POST',
      body: JSON.stringify({
        name: 'Time to First Fix (sec)',
        aggregation: 'mean',
        direction: 'down',
        definition: { version: 1, event: 'remediation_seconds' },
      }),
    });
    console.log(`   Created guardrail metric id=${guardrailMetric.id} (remediation_seconds)`);
  } else {
    console.log(`   Found guardrail metric id=${guardrailMetric.id} (remediation_seconds)`);
  }

  console.log('4. Creating or locating experiment...');
  const expsResp = await api(`environments/${ENV_KEY}/experiments/`);
  const expsList = Array.isArray(expsResp) ? expsResp : expsResp?.results ?? [];
  let experiment = expsList.find((e) => e.feature === feature.id && e.status !== 'ended');

  if (!experiment) {
    experiment = await api(`environments/${ENV_KEY}/experiments/`, {
      method: 'POST',
      body: JSON.stringify({
        feature: feature.id,
        name: 'ShipLint Remediation UX: Checklist vs Inline Patch',
        hypothesis:
          'Showing an interactive before/after unified diff with 1-click patch application (inline_patch) instead of a diagnostic checklist (control) will increase developer fix_applied conversion rate by at least 20% while keeping remediation_seconds lower.',
        metrics: [
          { metric: goalMetric.id, expected_direction: 'increase' },
          { metric: guardrailMetric.id, expected_direction: 'should_not_increase' },
        ],
        experiment_rollout: {
          enabled: true,
          rollout_percentage: 100,
          feature_state_value: { type: 'string', value: 'control' },
          multivariate_feature_state_values: [
            {
              multivariate_feature_option: inlineOption.id,
              percentage_allocation: 50,
            },
          ],
        },
      }),
    });
    console.log(`   Created experiment id=${experiment.id} (status=${experiment.status})`);
  } else {
    console.log(`   Found existing experiment id=${experiment.id} (status=${experiment.status})`);
  }

  if (SHOULD_START && experiment.status !== 'running') {
    const started = await api(`environments/${ENV_KEY}/experiments/${experiment.id}/start/`, {
      method: 'POST',
    });
    console.log(`   Started experiment id=${experiment.id} → status=${started.status}`);
  } else if (experiment.status !== 'running') {
    console.log(`   Experiment ready (draft). Run with --start to launch it.`);
  }

  console.log(`\nDashboard URL: https://app.flagsmith.com/project/${PROJECT_ID}/environment/${ENV_KEY}/experiments/${experiment.id}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
