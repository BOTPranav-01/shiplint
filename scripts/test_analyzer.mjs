import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  analyzeCode,
  applyAllFindingPatches,
  applyFindingPatch,
} from '../src/analyzer/engine.ts';
import { AUDIT_PRESETS } from '../src/analyzer/presets.ts';
import { computeBayesianScorecard } from '../src/experiment/bayesian.ts';

console.log('Running ShipLint analyzer & patch verification across all presets...\n');

for (const preset of AUDIT_PRESETS) {
  const initialReport = analyzeCode(preset.code);
  assert.ok(
    initialReport.findings.length >= 3,
    `Expected >= 3 findings for ${preset.id}, got ${initialReport.findings.length}`
  );
  assert.ok(initialReport.score < 80, `Expected vulnerable preset ${preset.id} score < 80, got ${initialReport.score}`);

  // Verify single patch reduces finding count
  const firstFinding = initialReport.findings[0];
  const afterOne = applyFindingPatch(preset.code, firstFinding);
  const midReport = analyzeCode(afterOne);
  assert.ok(
    midReport.findings.length < initialReport.findings.length,
    `Single patch for ${firstFinding.ruleId} did not reduce findings on ${preset.id}`
  );

  // Verify applying all patches clears 100% of findings
  const fullyPatched = applyAllFindingPatches(preset.code, initialReport.findings);
  const finalReport = analyzeCode(fullyPatched);
  assert.equal(
    finalReport.findings.length,
    0,
    `Expected 0 findings after full patch on ${preset.id}, still found: ${finalReport.findings.map((f) => f.ruleId).join(', ')}`
  );
  assert.equal(finalReport.score, 100, `Expected score 100 after full patch on ${preset.id}`);
  assert.equal(finalReport.grade, 'A');

  console.log(
    `PASS [${preset.id}] initial=${initialReport.findings.length} issues (${initialReport.score}/100) → patched=0 issues (100/100)`
  );
}

// Verify Bayesian & SRM engine with synthetic fixtures; these are not experiment results.
const smallSample = computeBayesianScorecard(
  Array.from({ length: 20 }, (_, i) => ({
    visitorId: `u_${i}`,
    variant: i % 2 === 0 ? 'control' : 'inline_patch',
    exposedAt: new Date().toISOString(),
    source: 'local_preview',
  }))
);
assert.equal(smallSample.verdict, 'VALIDATION_ONLY');
assert.equal(smallSample.control.previewExposures + smallSample.treatment.previewExposures, 20);

const winningRecords = [
  ...Array.from({ length: 120 }, (_, i) => ({
    visitorId: `c_${i}`,
    variant: 'control',
    exposedAt: new Date().toISOString(),
    convertedAt: i < 34 ? new Date().toISOString() : undefined,
    remediationSeconds: i < 34 ? 18.0 : undefined,
    source: 'real_browser',
  })),
  ...Array.from({ length: 120 }, (_, i) => ({
    visitorId: `t_${i}`,
    variant: 'inline_patch',
    exposedAt: new Date().toISOString(),
    convertedAt: i < 62 ? new Date().toISOString() : undefined,
    remediationSeconds: i < 62 ? 7.2 : undefined,
    source: 'real_browser',
  })),
];
const winCard = computeBayesianScorecard(winningRecords, 0);
assert.equal(winCard.srmWarning, false);
assert.equal(winCard.verdict, 'WINNING');
assert.ok((winCard.chanceToBeatControl ?? 0) >= 95);
assert.ok((winCard.ciLowPercent ?? 0) > 0);
console.log('\nPASS [bayesian synthetic positive-control] positive fixture is detected (not experiment data)');

const worseGuardrail = computeBayesianScorecard(
  winningRecords.map((record) =>
    record.variant === 'inline_patch' ? { ...record, remediationSeconds: 30 } : record
  )
);
assert.equal(worseGuardrail.verdict, 'GUARDRAIL_WARNING');
const missingGuardrail = computeBayesianScorecard(
  winningRecords.map((record) => ({ ...record, remediationSeconds: undefined }))
);
assert.equal(missingGuardrail.verdict, 'INCONCLUSIVE');
console.log('PASS [bayesian guardrail] worse or missing remediation-time data blocks rollout verdicts');

const simulatedOnly = computeBayesianScorecard(winningRecords.map((record) => ({
  ...record,
  source: 'simulated',
})));
assert.equal(simulatedOnly.verdict, 'VALIDATION_ONLY');
assert.match(simulatedOnly.verdictReason, /not rollout decisions/i);
console.log('PASS [bayesian simulation guard] synthetic-only data cannot produce a rollout verdict');

const srmRecords = Array.from({ length: 200 }, (_, i) => ({
  visitorId: `srm_${i}`,
  variant: i < 136 ? 'control' : 'inline_patch',
  exposedAt: new Date().toISOString(),
  source: 'real_browser',
}));
const srmCard = computeBayesianScorecard(srmRecords);
assert.equal(srmCard.srmWarning, true);
console.log('PASS [bayesian SRM] imbalanced split flagged');

const tempDataDir = mkdtempSync(join(tmpdir(), 'shiplint-store-test-'));
const previousDataDir = process.env.DATA_DIR;
process.env.DATA_DIR = tempDataDir;
try {
  const store = await import('../server/store.mjs');
  assert.equal(
    store.recordExperimentEvent({
      visitorId: 'test_visitor',
      variant: 'control',
      eventType: 'exposure',
      source: 'simulated',
    }).ok,
    true
  );
  assert.equal(
    store.recordExperimentEvent({
      visitorId: 'invalid visitor',
      variant: 'control',
      eventType: 'exposure',
    }).ok,
    false
  );
  const stored = store.getAllExperimentRecords();
  assert.equal(stored.records.length, 1);
  assert.equal(stored.records[0].source, 'simulated');
  assert.equal(
    store.recordExperimentEvent({
      visitorId: 'invalid_source',
      variant: 'control',
      eventType: 'exposure',
      source: 'unknown',
    }).ok,
    false
  );
  console.log('PASS [event store] validates identity and preserves the simulated source');
} finally {
  if (previousDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previousDataDir;
  rmSync(tempDataDir, { recursive: true, force: true });
}

console.log('\nAll ShipLint analyzer, patch, and Bayesian scorecard tests passed!');
