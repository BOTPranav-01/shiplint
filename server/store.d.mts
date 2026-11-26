export function getAllExperimentRecords(): {
  records: unknown[];
  quarantinedCount: number;
};

export function recordExperimentEvent(payload: unknown): {
  ok: boolean;
  quarantined?: boolean;
  error?: string;
};

export function resetExperimentStore(): void;
