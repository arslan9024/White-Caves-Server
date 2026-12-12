export interface SimHealthRecord {
  digits: string;
  sentToday: number;
  ackedToday: number;
  failedToday: number;
  consecutiveErrors: number;
  noLidErrorsToday: number;
  lastAckAtMs: number | null;
  lastErrorAtMs: number | null;
  lastErrorReason: string | null;
  healthScore: number;
  quotaDayKey: string;
}

export interface SimCandidateScore {
  digits: string;
  healthScore: number;
  hourlyUsed: number;
  hourlyLimit: number;
  dailyUsed: number;
  dailyLimit: number;
  compositeScore: number;
  eligible: boolean;
  ineligibleReason?: string;
}

export interface SimFleetHealthSummary {
  totalTracked: number;
  healthyCount: number;
  degradedCount: number;
  dailyCappedCount: number;
  averageHealthScore: number;
  records: SimHealthRecord[];
}
