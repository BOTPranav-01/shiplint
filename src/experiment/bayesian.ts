export interface ExperimentRecord {
  visitorId: string;
  variant: 'control' | 'inline_patch';
  exposedAt: string;
  convertedAt?: string;
  remediationSeconds?: number;
  source: 'real_browser' | 'simulated' | 'local_preview';
}

export interface ArmStats {
  variant: 'control' | 'inline_patch';
  exposures: number;
  conversions: number;
  conversionRate: number;
  meanSeconds: number | null;
  realExposures: number;
  simulatedExposures: number;
  previewExposures: number;
}

export interface BayesianScorecard {
  totalEnrolled: number;
  quarantinedCount: number;
  control: ArmStats;
  treatment: ArmStats;
  liftPercent: number | null;
  ciLowPercent: number | null;
  ciHighPercent: number | null;
  chanceToBeatControl: number | null;
  srmChecked: boolean;
  srmPValue: number | null;
  srmWarning: boolean;
  guardrailDeltaSeconds: number | null;
  verdict:
    | 'COLLECTING_DATA'
    | 'SRM_WARNING'
    | 'WINNING'
    | 'GUARDRAIL_WARNING'
    | 'LOSING'
    | 'INCONCLUSIVE'
    | 'VALIDATION_ONLY';
  verdictReason: string;
}

// Deterministic Mulberry32 PRNG + Box-Muller + Marsaglia-Tsang Gamma sampler
// so Bayesian credible intervals are reproducible for a given dataset.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleStandardNormal(rand: () => number): number {
  const u1 = Math.max(1e-12, rand());
  const u2 = rand();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

function sampleGamma(alpha: number, rand: () => number): number {
  if (alpha < 1) {
    return sampleGamma(alpha + 1, rand) * Math.pow(Math.max(1e-12, rand()), 1 / alpha);
  }
  const d = alpha - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = sampleStandardNormal(rand);
    const v = Math.pow(1 + c * x, 3);
    if (v <= 0) continue;
    const u = Math.max(1e-12, rand());
    if (u < 1 - 0.0331 * Math.pow(x, 4)) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

function sampleBeta(alpha: number, beta: number, rand: () => number): number {
  const x = sampleGamma(alpha, rand);
  const y = sampleGamma(beta, rand);
  return x / (x + y);
}

/** Approximation of erfc(x) for 1-df chi-square SRM p-value */
function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const ans =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))
    );
  return x >= 0 ? ans : 2 - ans;
}

export function computeBayesianScorecard(
  records: ExperimentRecord[],
  quarantinedCount = 0
): BayesianScorecard {
  const buildArm = (variant: 'control' | 'inline_patch'): ArmStats => {
    const list = records.filter((r) => r.variant === variant);
    const conversions = list.filter((r) => Boolean(r.convertedAt)).length;
    const times = list
      .map((r) => r.remediationSeconds)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const meanSeconds =
      times.length > 0 ? Number((times.reduce((a, b) => a + b, 0) / times.length).toFixed(2)) : null;

    return {
      variant,
      exposures: list.length,
      conversions,
      conversionRate: list.length > 0 ? conversions / list.length : 0,
      meanSeconds,
      realExposures: list.filter((r) => r.source === 'real_browser').length,
      simulatedExposures: list.filter((r) => r.source === 'simulated').length,
      previewExposures: list.filter((r) => r.source === 'local_preview').length,
    };
  };

  const control = buildArm('control');
  const treatment = buildArm('inline_patch');
  const totalEnrolled = control.exposures + treatment.exposures;

  // Chi-square SRM check for 50/50 split when total >= 100 (p < 0.001 triggers warning, matching Flagsmith)
  let srmChecked = false;
  let srmPValue: number | null = null;
  let srmWarning = false;
  if (totalEnrolled >= 100) {
    srmChecked = true;
    const expected = totalEnrolled / 2;
    const chi2 =
      Math.pow(control.exposures - expected, 2) / expected +
      Math.pow(treatment.exposures - expected, 2) / expected;
    const pValue = erfc(Math.sqrt(chi2 / 2));
    srmPValue = Number(pValue.toFixed(4));
    srmWarning = pValue < 0.001;
  }

  const guardrailDeltaSeconds =
    control.meanSeconds !== null && treatment.meanSeconds !== null
      ? Number((treatment.meanSeconds - control.meanSeconds).toFixed(2))
      : null;

  const minFloorMet =
    control.exposures >= 50 &&
    treatment.exposures >= 50 &&
    control.conversions >= 5 &&
    treatment.conversions >= 5;

  if (!minFloorMet) {
    const hasValidationData =
      control.simulatedExposures +
        treatment.simulatedExposures +
        control.previewExposures +
        treatment.previewExposures >
      0;
    return {
      totalEnrolled,
      quarantinedCount,
      control,
      treatment,
      liftPercent: null,
      ciLowPercent: null,
      ciHighPercent: null,
      chanceToBeatControl: null,
      srmChecked,
      srmPValue,
      srmWarning,
      guardrailDeltaSeconds,
      verdict: srmWarning
        ? 'SRM_WARNING'
        : hasValidationData
          ? 'VALIDATION_ONLY'
          : 'COLLECTING_DATA',
      verdictReason: srmWarning
        ? `Sample Ratio Mismatch detected (p=${srmPValue}). Investigate bucketing before reading results.`
        : hasValidationData
        ? 'This cohort includes simulated or local-preview identities and is for instrumentation validation only, not rollout decisions. Flagsmith requires >= 50 identities and >= 5 conversions per arm.'
          : `Collecting data — Flagsmith requires >= 50 identities and >= 5 conversions per arm before reporting results.`,
    };
  }

  // Conjugate Beta(1 + k, 1 + n - k) posterior Monte Carlo (10,000 draws)
  const DRAWS = 10000;
  const rand = mulberry32(42 + totalEnrolled * 131 + control.conversions * 17 + treatment.conversions);
  const lifts: number[] = [];
  let wins = 0;

  const alphaC = 1 + control.conversions;
  const betaC = 1 + (control.exposures - control.conversions);
  const alphaT = 1 + treatment.conversions;
  const betaT = 1 + (treatment.exposures - treatment.conversions);

  for (let i = 0; i < DRAWS; i++) {
    const pC = sampleBeta(alphaC, betaC, rand);
    const pT = sampleBeta(alphaT, betaT, rand);
    if (pT > pC) wins += 1;
    lifts.push(((pT - pC) / Math.max(1e-6, pC)) * 100);
  }

  lifts.sort((a, b) => a - b);
  const ciLowPercent = Number(lifts[Math.floor(DRAWS * 0.025)].toFixed(1));
  const ciHighPercent = Number(lifts[Math.floor(DRAWS * 0.975)].toFixed(1));
  const chanceToBeatControl = Number(((wins / DRAWS) * 100).toFixed(1));
  const liftPercent = Number(
    (((treatment.conversionRate - control.conversionRate) / Math.max(1e-6, control.conversionRate)) * 100).toFixed(1)
  );

  let verdict: BayesianScorecard['verdict'] = 'INCONCLUSIVE';
  let verdictReason =
    'Primary metric is uncertain or the observed guardrail data is missing — keep collecting traffic.';
  const primaryMetricWins = chanceToBeatControl >= 95 && ciLowPercent > 0;

  if (srmWarning) {
    verdict = 'SRM_WARNING';
    verdictReason = `Sample Ratio Mismatch detected (p=${srmPValue}). Do not roll out until traffic split is fixed.`;
  } else if (primaryMetricWins && guardrailDeltaSeconds === null) {
    verdict = 'INCONCLUSIVE';
    verdictReason =
      'The primary metric clears its threshold, but remediation-time data is missing for one or both arms. Do not roll out until the guardrail can be evaluated.';
  } else if (primaryMetricWins && guardrailDeltaSeconds !== null && guardrailDeltaSeconds > 0) {
    verdict = 'GUARDRAIL_WARNING';
    verdictReason = `The primary metric clears its threshold, but inline_patch has a worse observed mean remediation time (+${guardrailDeltaSeconds}s). Keep collecting data and do not roll out.`;
  } else if (primaryMetricWins) {
    verdict = 'WINNING';
    verdictReason = `inline_patch has ${chanceToBeatControl}% chance to beat control with a 95% CI strictly above 0% (+${ciLowPercent}% to +${ciHighPercent}%), and its observed mean remediation time is not higher. Verify Flagsmith's results before rollout.`;
  } else if (chanceToBeatControl <= 5 && ciHighPercent < 0) {
    verdict = 'LOSING';
    verdictReason = `inline_patch is underperforming control (${chanceToBeatControl}% chance to win). Keep control.`;
  }

  const validationExposures =
    control.simulatedExposures +
    treatment.simulatedExposures +
    control.previewExposures +
    treatment.previewExposures;
  if (validationExposures > 0 && !srmWarning) {
    verdict = 'VALIDATION_ONLY';
    verdictReason =
      'This aggregate includes simulated or local-preview identities and is for validation only, not rollout decisions. Use Flagsmith Experimentation results for conclusions from your real experiment.';
  }

  return {
    totalEnrolled,
    quarantinedCount,
    control,
    treatment,
    liftPercent,
    ciLowPercent,
    ciHighPercent,
    chanceToBeatControl,
    srmChecked,
    srmPValue,
    srmWarning,
    guardrailDeltaSeconds,
    verdict,
    verdictReason,
  };
}
