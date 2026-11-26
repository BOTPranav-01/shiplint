import type { AuditCategory, AuditFinding, AuditReport, CategoryScore, Severity } from './types.ts';

interface RuleDefinition {
  id: string;
  title: string;
  category: AuditCategory;
  severity: Severity;
  pattern: RegExp;
  whyItMatters: string;
  checklistAdvice: string;
  buildPatch: (match: RegExpMatchArray, fullCode: string) => {
    target: string;
    replacement: string;
    diffBefore: string[];
    diffAfter: string[];
  } | null;
}

const SEVERITY_PENALTY: Record<Severity, number> = {
  critical: 24,
  high: 16,
  medium: 10,
};

const RULES: RuleDefinition[] = [
  // --- Flag Hygiene Rules ---
  {
    id: 'flag-random-identity',
    title: 'Ephemeral Math.random() identity causes SRM & quarantined users',
    category: 'Flag Hygiene',
    severity: 'critical',
    pattern: /const\s+(\w+)\s*=\s*['"`][^'"`]*['"`]\s*\+\s*Math\.random\(\)[^\n;]*/m,
    whyItMatters:
      'Generating a fresh random userId on each session re-buckets returning visitors into different variants. Flagsmith quarantines multi-variant identities and raises a Sample Ratio Mismatch warning.',
    checklistAdvice:
      'Persist an anonymous visitor UUID in localStorage (e.g. localStorage.getItem("visitor_id") || crypto.randomUUID()) before calling flagsmith.identify().',
    buildPatch: (m) => {
      const varName = m[1];
      const fullLine = m[0];
      const replacement =
        `const ${varName} = localStorage.getItem('fs_visitor_id') ?? (() => {\n` +
        `    const id = 'v_' + crypto.randomUUID();\n` +
        `    localStorage.setItem('fs_visitor_id', id);\n` +
        `    return id;\n` +
        `  })()`;
      return {
        target: fullLine,
        replacement,
        diffBefore: [fullLine],
        diffAfter: replacement.split('\n'),
      };
    },
  },
  {
    id: 'flag-events-disabled',
    title: 'enableEvents is set to false — exposures & conversions are silently dropped',
    category: 'Flag Hygiene',
    severity: 'critical',
    pattern: /enableEvents\s*:\s*false\b/,
    whyItMatters:
      'Flagsmith SDKs do not throw when events are disabled; getExperimentFlag() degrades to a plain read and trackEvent() becomes a silent no-op.',
    checklistAdvice:
      'Set enableEvents: true in flagsmith.init(...) so exposures ($flag_exposure) and conversion events reach your warehouse.',
    buildPatch: (m) => ({
      target: m[0],
      replacement: 'enableEvents: true',
      diffBefore: [m[0]],
      diffAfter: ['enableEvents: true'],
    }),
  },
  {
    id: 'flag-missing-flush',
    title: 'Conversion tracked without flushEvents() safety net',
    category: 'Flag Hygiene',
    severity: 'high',
    pattern: /flagsmith\.trackEvent\([^)]+\);(?![\s\S]{0,160}flushEvents)/m,
    whyItMatters:
      'Flagsmith SDKs buffer events for up to 10 seconds by default. If a user navigates away or closes the tab immediately after converting, buffered events can be lost.',
    checklistAdvice:
      'Call void flagsmith.flushEvents() right after critical conversion events and on pagehide/beforeunload.',
    buildPatch: (m) => ({
      target: m[0],
      replacement: `${m[0]}\n  void flagsmith.flushEvents();`,
      diffBefore: [m[0]],
      diffAfter: [m[0], '  void flagsmith.flushEvents();'],
    }),
  },
  {
    id: 'flag-hardcoded-env-key',
    title: 'Hardcoded Flagsmith environment key instead of env var',
    category: 'Flag Hygiene',
    severity: 'medium',
    pattern: /environmentID\s*:\s*(['"`])(?!import\.meta|process\.env)([^'"`]+)\1/,
    whyItMatters:
      'Hardcoding environment keys couples builds to a single Flagsmith environment (staging vs production) and makes rotation painful.',
    checklistAdvice:
      'Read environmentID from import.meta.env.VITE_FLAGSMITH_ENVIRONMENT_KEY (or process.env) with an explicit config check.',
    buildPatch: (m) => ({
      target: m[0],
      replacement: `environmentID: import.meta.env.VITE_FLAGSMITH_ENVIRONMENT_KEY ?? ''`,
      diffBefore: [m[0]],
      diffAfter: [`environmentID: import.meta.env.VITE_FLAGSMITH_ENVIRONMENT_KEY ?? ''`],
    }),
  },

  // --- Security Rules ---
  {
    id: 'sec-hardcoded-secret',
    title: 'Hardcoded production secret fallback in source code',
    category: 'Security',
    severity: 'critical',
    pattern: /(?:const|let|var)\s+(\w*(?:SECRET|TOKEN|KEY|PASSWORD)\w*)\s*=\s*process\.env\.\w+\s*\|\|\s*(['"`])([^'"`]+)\2;?/,
    whyItMatters:
      'Fallback live credentials committed to git expose payment/auth infrastructure to anyone with repo or build-artifact access.',
    checklistAdvice:
      'Remove the hardcoded fallback string and fail fast at startup if the required environment variable is missing.',
    buildPatch: (m) => {
      const varName = m[1];
      const envMatch = m[0].match(/process\.env\.(\w+)/);
      const envName = envMatch ? envMatch[1] : varName;
      const replacement = `const ${varName} = process.env.${envName};\nif (!${varName}) throw new Error('Missing ${envName}');`;
      return {
        target: m[0],
        replacement,
        diffBefore: [m[0]],
        diffAfter: replacement.split('\n'),
      };
    },
  },
  {
    id: 'sec-sql-interpolation',
    title: 'Raw SQL string interpolation enables SQL injection',
    category: 'Security',
    severity: 'critical',
    pattern: /const\s+(\w+)\s*=\s*`SELECT\s+[^`]*\$\{([^}]+)\}[^`]*`;\s*\n\s*const\s+(\w+)\s*=\s*await\s+db\.raw\(\1\);/m,
    whyItMatters:
      'Interpolating request input directly into SQL allows attackers to bypass WHERE clauses, exfiltrate tables, or mutate data.',
    checklistAdvice:
      'Replace string-interpolated db.raw(...) with parameterized bindings (e.g. db.raw("SELECT ... WHERE id = ?", [req.body.orderId])).',
    buildPatch: (m) => {
      const qVar = m[1];
      const expr = m[2];
      const resVar = m[3];
      const sanitizedSql = m[0].split('\n')[0].replace(/`([^`]*)`/, (_, sql) =>
        `'` + sql.replace(`'\${${expr}}'`, '?').replace(`\${${expr}}`, '?') + `'`
      );
      const line1 = sanitizedSql.replace(`const ${qVar} = `, `const ${qVar} = `);
      const replacement = `${line1}\n    const ${resVar} = await db.raw(${qVar}, [${expr}]);`;
      return {
        target: m[0],
        replacement,
        diffBefore: m[0].split('\n'),
        diffAfter: replacement.split('\n'),
      };
    },
  },
  {
    id: 'sec-stack-trace-leak',
    title: 'Internal stack trace & raw error exposed in HTTP 500 JSON',
    category: 'Security',
    severity: 'high',
    pattern: /res\.status\(500\)\.json\(\{\s*error:\s*err\.message,\s*stack:\s*err\.stack\s*\}\)/,
    whyItMatters:
      'Returning err.stack to API callers leaks internal file paths, dependency versions, and database structure.',
    checklistAdvice:
      'Log the full error server-side and return an opaque generic error payload to clients.',
    buildPatch: (m) => ({
      target: m[0],
      replacement: `res.status(500).json({ error: 'Internal server error' })`,
      diffBefore: [m[0]],
      diffAfter: [`res.status(500).json({ error: 'Internal server error' })`],
    }),
  },
  {
    id: 'sec-dangerous-innerhtml',
    title: 'Unsanitized dangerouslySetInnerHTML exposes app to stored XSS',
    category: 'Security',
    severity: 'critical',
    pattern: /<div\s+dangerouslySetInnerHTML=\{\{\s*__html:\s*(\w+)\s*\}\}\s*\/>/,
    whyItMatters:
      'Rendering raw HTML strings from API responses lets malicious payloads execute arbitrary JavaScript in visitors’ browsers.',
    checklistAdvice:
      'Render plain text as React JSX children (auto-escaped) or sanitize explicitly with DOMPurify before rendering.',
    buildPatch: (m) => {
      const expr = m[1];
      return {
        target: m[0],
        replacement: `<div className="prose">{${expr}}</div>`,
        diffBefore: [m[0]],
        diffAfter: [`<div className="prose">{${expr}}</div>`],
      };
    },
  },
  {
    id: 'sec-target-blank',
    title: 'External target="_blank" link missing rel="noopener noreferrer"',
    category: 'Security',
    severity: 'medium',
    pattern: /<a\s+([^>]*target="_blank"(?![^>]*rel=)[^>]*)>/,
    whyItMatters:
      'Older browsers and embedded webviews expose window.opener to external origins, enabling reverse-tabnabbing.',
    checklistAdvice: 'Add rel="noopener noreferrer" to every external anchor with target="_blank".',
    buildPatch: (m) => ({
      target: m[0],
      replacement: `<a ${m[1]} rel="noopener noreferrer">`,
      diffBefore: [m[0]],
      diffAfter: [`<a ${m[1]} rel="noopener noreferrer">`],
    }),
  },

  // --- Reliability & Performance Rules ---
  {
    id: 'rel-effect-abort',
    title: 'Async fetch inside useEffect lacks AbortController cleanup',
    category: 'Reliability',
    severity: 'high',
    pattern: /useEffect\(\(\)\s*=>\s*\{\s*\n\s*fetch\(([^)]+)\)\.then\([\s\S]+?\)\.then\(([^)]+)\);\s*\n\s*\},\s*(\[[^\]]*\])\);/m,
    whyItMatters:
      'Rapid prop changes (like switching userId) cause out-of-order responses to overwrite newer state and trigger race conditions.',
    checklistAdvice:
      'Create an AbortController inside useEffect, pass { signal: controller.signal } to fetch, and abort on cleanup.',
    buildPatch: (m) => {
      const urlExpr = m[1];
      const setter = m[2];
      const deps = m[3];
      const replacement =
        `useEffect(() => {\n` +
        `    const controller = new AbortController();\n` +
        `    fetch(${urlExpr}, { signal: controller.signal })\n` +
        `      .then((r) => r.text())\n` +
        `      .then(${setter})\n` +
        `      .catch((err) => { if (err.name !== 'AbortError') console.error(err); });\n` +
        `    return () => controller.abort();\n` +
        `  }, ${deps});`;
      return {
        target: m[0],
        replacement,
        diffBefore: m[0].split('\n'),
        diffAfter: replacement.split('\n'),
      };
    },
  },
  {
    id: 'perf-array-index-key',
    title: 'React list uses array index as key',
    category: 'Performance',
    severity: 'medium',
    pattern: /<li\s+key=\{idx\}>/,
    whyItMatters:
      'Using array indices as React keys breaks reconciliation state and causes unnecessary DOM re-renders when items are reordered or filtered.',
    checklistAdvice: 'Use a deterministic unique identifier from each item (e.g. key={item.url}) instead of idx.',
    buildPatch: (m) => ({
      target: m[0],
      replacement: '<li key={item.url}>',
      diffBefore: [m[0]],
      diffAfter: ['<li key={item.url}>'],
    }),
  },

  // --- Dockerfile Rules ---
  {
    id: 'docker-latest-tag',
    title: 'Unpinned :latest Docker base image breaks reproducible builds',
    category: 'Reliability',
    severity: 'high',
    pattern: /^FROM\s+node:latest\b/m,
    whyItMatters:
      'Mutable :latest tags silently pull breaking major Node runtime updates during CI builds or autoscaling events.',
    checklistAdvice: 'Pin an explicit LTS slim image such as node:22-bookworm-slim.',
    buildPatch: (m) => ({
      target: m[0],
      replacement: 'FROM node:22-bookworm-slim',
      diffBefore: [m[0]],
      diffAfter: ['FROM node:22-bookworm-slim'],
    }),
  },
  {
    id: 'docker-env-secret',
    title: 'Production secret baked into image layer via ENV',
    category: 'Security',
    severity: 'critical',
    pattern: /^ENV\s+(\w*(?:TOKEN|SECRET|KEY|PASSWORD)\w*)=([^\s\n]+)/m,
    whyItMatters:
      'ENV values persist permanently in image history (`docker history`) and are readable by anyone who pulls the container image.',
    checklistAdvice:
      'Remove the hardcoded secret from the Dockerfile and inject runtime secrets via orchestrator env / secret mounts.',
    buildPatch: (m) => ({
      target: m[0],
      replacement: `# Inject ${m[1]} at runtime via secret manager (never bake into image layers)`,
      diffBefore: [m[0]],
      diffAfter: [`# Inject ${m[1]} at runtime via secret manager (never bake into image layers)`],
    }),
  },
  {
    id: 'docker-npm-install',
    title: 'Using npm install instead of deterministic npm ci',
    category: 'Performance',
    severity: 'medium',
    pattern: /^RUN\s+npm\s+install\b/m,
    whyItMatters:
      'npm install can mutate package-lock.json and skips clean cache verification, slowing builds and risking drift.',
    checklistAdvice: 'Use `RUN npm ci` in Dockerfiles for faster, lockfile-exact installs.',
    buildPatch: (m) => ({
      target: m[0],
      replacement: 'RUN npm ci',
      diffBefore: [m[0]],
      diffAfter: ['RUN npm ci'],
    }),
  },
  {
    id: 'docker-root-user',
    title: 'Container runs as root (missing non-root USER directive)',
    category: 'Security',
    severity: 'high',
    pattern: /^CMD\s+\["node",\s*"dist\/server\.js"\]/m,
    whyItMatters:
      'If an RCE vulnerability is exploited in your Node process, running as root grants full container privileges.',
    checklistAdvice: 'Switch to the built-in non-root `USER node` before the CMD instruction.',
    buildPatch: (m) => ({
      target: m[0],
      replacement: `USER node\n${m[0]}`,
      diffBefore: [m[0]],
      diffAfter: ['USER node', m[0]],
    }),
  },
];

function getLineNumber(code: string, index: number): number {
  return code.slice(0, index).split('\n').length;
}

export function analyzeCode(code: string): AuditReport {
  const findings: AuditFinding[] = [];

  for (const rule of RULES) {
    // Avoid adding docker-root-user if USER already exists
    if (rule.id === 'docker-root-user' && /^\s*USER\s+\w+/m.test(code)) {
      continue;
    }

    const match = code.match(rule.pattern);
    if (!match || match.index === undefined) continue;

    const patch = rule.buildPatch(match, code);
    if (!patch) continue;

    const line = getLineNumber(code, match.index);
    const snippet = match[0].split('\n')[0].trim();

    findings.push({
      id: `${rule.id}-${line}`,
      ruleId: rule.id,
      title: rule.title,
      category: rule.category,
      severity: rule.severity,
      line,
      snippet,
      whyItMatters: rule.whyItMatters,
      checklistAdvice: rule.checklistAdvice,
      patch,
    });
  }

  // Sort by severity then line number
  const rank: Record<Severity, number> = { critical: 0, high: 1, medium: 2 };
  findings.sort((a, b) => rank[a.severity] - rank[b.severity] || a.line - b.line);

  const totalPenalty = findings.reduce((sum, f) => sum + SEVERITY_PENALTY[f.severity], 0);
  const score = Math.max(8, Math.min(100, 100 - totalPenalty));

  const grade: AuditReport['grade'] =
    score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';

  const categories: AuditCategory[] = ['Security', 'Reliability', 'Performance', 'Flag Hygiene'];
  const categoryScores: CategoryScore[] = categories.map((category) => {
    const catFindings = findings.filter((f) => f.category === category);
    const catPenalty = catFindings.reduce((s, f) => s + SEVERITY_PENALTY[f.severity] * 1.35, 0);
    return {
      category,
      score: Math.max(10, Math.round(100 - catPenalty)),
      issues: catFindings.length,
    };
  });

  return {
    score,
    grade,
    findings,
    categoryScores,
    linesScanned: code.split('\n').length,
  };
}

export function applyFindingPatch(code: string, finding: AuditFinding): string {
  if (!code.includes(finding.patch.target)) return code;
  return code.replace(finding.patch.target, finding.patch.replacement);
}

export function applyAllFindingPatches(code: string, findings: AuditFinding[]): string {
  let updated = code;
  for (const f of findings) {
    if (updated.includes(f.patch.target)) {
      updated = updated.replace(f.patch.target, f.patch.replacement);
    }
  }
  return updated;
}
