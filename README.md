# ShipLint

[![CI](https://github.com/BOTPranav-01/shiplint/actions/workflows/ci.yml/badge.svg)](https://github.com/BOTPranav-01/shiplint/actions/workflows/ci.yml)

ShipLint is a browser-based code-audit demo for the **Flagsmith Toggle Wars — Track 01: Test Something Real**. It compares two ways to help a developer act on a finding: a diagnostic checklist (`control`) and an inline diff with patch actions (`inline_patch`). Flagsmith serves the experiment variants and records exposures and events.

> ShipLint uses a small set of heuristic rules against sample code. Its score is not a security certification, and generated patches need review. The editor runs in the browser; this app does not upload the code being edited.

## The experiment

**Hypothesis:** For developers reviewing the supplied code samples, showing an inline before/after diff with a patch action instead of a checklist will increase the share who apply or copy a fix (`fix_applied`) by at least 20%, without increasing mean time to remediation (`remediation_seconds`).

| Item | Configuration |
|---|---|
| Flag | `remediation_ux_mode` |
| Control | Severity-ranked checklist with a manual *Copy Fix Snippet* action |
| Treatment | Inline diff with *Apply Patch* and *Apply All* actions |
| Primary metric | `fix_applied` — Occurrence, higher is better |
| Guardrail | `remediation_seconds` — Mean, lower is better |
| Allocation | 50/50 while the experiment is running |

Exposure is recorded only when findings are shown. Browser visitors use a persistent anonymous ID so reloads keep the same assignment. The visitor-ID reset control is for demonstration/testing only; it creates a new Flagsmith identity and must not be presented as a new independent real person.

## Run locally

Requirements: Node.js 22+ and npm.

```bash
npm ci
# Create .env.local from .env.example and set the Flagsmith client-side environment key.
npm run dev
```

The client-side environment key is intended for browser SDK use. Never put a Flagsmith management API key in a `VITE_` variable or commit it. The app can run without a key in local-preview mode; preview assignments and events are not Flagsmith experiment results.

### Configure Flagsmith

In the Flagsmith environment used for the demo:

1. Create a multivariate flag named `remediation_ux_mode`. Keep `control` as the default and add the `inline_patch` variation with its variation key set to `inline_patch`.
2. Create and run a 50/50 experiment for that flag.
3. Create an Occurrence metric for the exact event name `fix_applied` and a Mean metric for `remediation_seconds`.
4. Ensure the environment has an Experimentation warehouse connected. Exposures are recorded only for identities enrolled in the running experiment.

The optional `scripts/setup_flagsmith.mjs` provisions these resources using a **management API key**. Put `FLAGSMITH_API_KEY`, `FLAGSMITH_PROJECT_ID`, and `FLAGSMITH_ENVIRONMENT_KEY` in the ignored `.env.local` file, then run `node scripts/setup_flagsmith.mjs --start`. Review the target project/environment before running a provisioning script; never use a management key in the browser.

### Commands

```bash
npm run dev        # Vite development server
npm test           # Analyzer, patch, Bayesian and SRM checks
npm run lint       # Oxlint
npm run build      # Type-check and create dist/
npm start          # Serve dist/ and the /api/experiment/* endpoints
```

## Traffic and results integrity

The Inspector's `r` count means live Flagsmith browser events, `s` means the explicitly labeled local simulator cohort, and `p` means local-preview events. The local scorecard is a lightweight explanatory calculation, not Flagsmith's results engine. Any aggregate that includes `s` or `p` is labeled **Validation Only — Not Rollout Evidence**. Use Flagsmith Experimentation's results for the experiment decision, and disclose any simulated traffic in the demo.

`node scripts/simulate_traffic.mjs --count=200 --seed=12345 --reset` evaluates generated identities against the configured Flagsmith flag but writes only to the local validation store by default. Both arms have the same neutral simulated conversion/time model; these generated outcomes do not show that either UI works better.

Adding `--send-flagsmith-events` explicitly sends simulated exposures and conversions to the Flagsmith Events API. Those events cannot be separated from real events by the configured metrics, so they contaminate the Flagsmith experiment results. Use that option only for a clearly disclosed instrumentation test, never to claim real-user impact. `--reset` clears the local JSON store only; it does not delete or reset Flagsmith data.

## Deploy

For the shared Inspector scorecard, deploy the Node server (`npm run build`, then `npm start`) and set `VITE_FLAGSMITH_ENVIRONMENT_KEY` at **build time**. `render.yaml` configures a `$0` Render Free web service (`plan: free`) in Singapore with `DATA_DIR=/tmp/shiplint-data`; the Blueprint prompts for the browser-safe Flagsmith environment key. Create the service from the public GitHub repo using Render's **New → Blueprint** flow, then deploy. (Note: Render's free tier uses ephemeral storage and spins down on idle; for permanent retention across restarts, upgrade to a persistent disk or external database.) A Render API credential is not configured in this workspace, so the service must be created from the Render dashboard.

The JSON store is suitable only for this small demo on one server instance with persistent disk. Ephemeral filesystems lose data on restart, and multiple replicas/serverless deployments do not share this store. Use a shared database before scaling. A static-only deployment can serve the UI, but this repository does not include serverless handlers for `/api/experiment/*`; its scorecard will be browser-local rather than shared.

After deployment, verify the Flagsmith connection indicator, variant assignment, event stream, API-backed Inspector counts, and that data survives a server restart. Do not publish `.env.local`, a management key, or `data/experiment-events.json`.

## Hackathon demo and submission

The official [Toggle Wars page and judging scorecard](https://www.wemakedevs.org/hackathons/flagsmith) prioritizes Flagsmith's role, impact, creativity, and a clear demo. Track 01 specifically looks for one well-designed experiment, a clear hypothesis, versions behind a flag, metrics from events, and explainable results. The [rules](https://www.wemakedevs.org/hackathons/flagsmith/rules) require registration, a public GitHub repository, a README with setup and Flagsmith usage, and a short video of the working project; simulated traffic is permitted when disclosed.

| Judge criterion | What the demo shows |
|---|---|
| Use of Flagsmith | One live multivariate flag serves the two remediation UIs; the SDK records exposure and metric events. |
| Impact | A developer-facing workflow aims to reduce friction between finding and applying a fix; the experiment tests, rather than assumes, that impact. |
| Creativity | The variants compare two remediation interactions in a code-audit workflow, not unrelated feature toggles. |
| Demo video | Show the problem, flag/experiment configuration, both variants, real event instrumentation, and the actual result with its uncertainty. |

Suggested 2m30s demo outline:

1. Show **Express Payment API** and explain the fix-adoption problem and hypothesis.
2. Show the Flagsmith flag, the 50/50 experiment, its two variations, and the two event metrics.
3. Switch to **Flagsmith Experiment** preset. Show the same assigned visitor's `control` checklist or `inline_patch` diff, apply/copy one fix, and show the SDK event stream.
4. In the Inspector, explain the `r`, `s`, and `p` counts, minimum sample floor, uncertainty interval, mean-time guardrail, and SRM check. Do not call a simulated/mixed cohort a real winner; show Flagsmith's experiment results and explain the sample source.
5. If real results meet your predeclared decision rule, show the winner being rolled out in Flagsmith. Otherwise say the result is inconclusive rather than claiming a win.

Before submitting, register every team member, confirm the public repo and live URL work without local files, record and upload the short demo video, explain Flagsmith setup in this README, and submit the repo, deployed URL, and video on the official hackathon page by **November 29, 2026 at 8:00 PM IST**.
