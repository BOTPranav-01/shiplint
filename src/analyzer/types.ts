export type AuditCategory = 'Security' | 'Reliability' | 'Performance' | 'Flag Hygiene';

export type Severity = 'critical' | 'high' | 'medium';

export interface PatchSpec {
  /** Exact substring in the source to replace */
  target: string;
  /** Replacement code */
  replacement: string;
  /** Human-readable unified diff lines for preview */
  diffBefore: string[];
  diffAfter: string[];
}

export interface AuditFinding {
  id: string;
  ruleId: string;
  title: string;
  category: AuditCategory;
  severity: Severity;
  line: number;
  snippet: string;
  whyItMatters: string;
  checklistAdvice: string;
  patch: PatchSpec;
}

export interface CategoryScore {
  category: AuditCategory;
  score: number;
  issues: number;
}

export interface AuditReport {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  findings: AuditFinding[];
  categoryScores: CategoryScore[];
  linesScanned: number;
}

export interface AuditPreset {
  id: string;
  label: string;
  filename: string;
  badge: string;
  description: string;
  code: string;
}
