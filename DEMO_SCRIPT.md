# ShipLint — Demo Video Script (2m 30s)

> Mapped to the official Toggle Wars judging scorecard and Track 01 criteria. Do not claim a winner unless the displayed Flagsmith results support it.

---

## 0:00 – 0:25 | The Problem & Hypothesis
- **Visual:** Open the deployed **ShipLint** URL and select **Express Payment API** (expected heuristic score: `36/100`).
- **Voiceover:**
  > *"ShipLint is a browser-based code-audit demo. We are testing one product hypothesis with Flagsmith: showing an inline diff and patch action (`inline_patch`) instead of a checklist (`control`) will increase fix adoption (`fix_applied`) by at least 20%, without increasing mean remediation time (`remediation_seconds`). Its score is based on sample-code heuristics, not a security certification."*

## 0:25 – 0:55 | Flagsmith Experiment Setup (Versions Behind a Flag)
- **Visual:** Show the actual Flagsmith environment → Flag `remediation_ux_mode` → variation key `inline_patch` → `fix_applied` Occurrence + `remediation_seconds` Mean → running 50/50 experiment.
- **Voiceover:**
  > *"Flagsmith serves both versions through `remediation_ux_mode`. The browser uses a persistent anonymous identity, and the experiment component mounts only when findings are visible, so a clean sample is not counted as an exposure."*

## 0:55 – 1:40 | Live Control vs Variant A/B Demo + Real Events
- **Visual:**
  1. Open **Experiment Inspector** and show the visitor ID and assigned variant. For a test identity only, use **New Visitor ID** if you need to show the other arm; do not describe repeated test IDs as independent real visitors.
  2. Select the **Flagsmith Experiment** preset. In `control`, click *Copy Fix Snippet*; in `inline_patch`, preview a diff and apply a patch. Show the code change and the corresponding conversion/guardrail events.

## 1:40 – 2:15 | Reading Results & Deciding What to Do
- **Visual:** Show the actual Flagsmith Experiment Results page (exposures, metrics, lift, credible interval, win probability, mean-time guardrail, and SRM status). If discussing the local Inspector, explain `r` (live), `s` (simulated), and `p` (preview) labels.
- **Voiceover:**
  > *"We check sample counts, the uncertainty interval, win probability, and sample-ratio health together. Synthetic identities are labeled separately and are not evidence of real user impact. [State the actual observed result; if it is inconclusive, say so.]"*

## 2:15 – 2:30 | Wrap-up
- **Visual:** Live URL + public GitHub repo + submission link.
- **Voiceover:** *"One focused experiment, explicit event instrumentation, and results we can explain. Try ShipLint and inspect how Flagsmith controls the experience."*
