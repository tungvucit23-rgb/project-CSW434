import type { HourForecast, Provider } from "../../weather.js";

/**
 * Storage for the weather domain (Backend plan stage 7). Fetching, normalization,
 * aggregation and the rain rule stay in weather.ts/services.ts and are shared by both
 * implementations; the repository only persists and reads facts.
 */
export type SnapshotRef = { id: string; fetchedAt: string; hours: HourForecast[] };
export type NewSnapshot = { provider: Provider; modelName: string | null; latitude: number; longitude: number; raw: unknown; hours: HourForecast[] };

/** Internal request budget per provider (not the provider's plan quota). */
export type QuotaLimits = { hour: number; day: number; month: number };
export const QUOTA: Record<Provider, QuotaLimits> = {
  "Tomorrow.io": { hour: 20, day: 450, month: 12000 },
  WeatherAPI: { hour: 500, day: 3000, month: 90000 },
  "Open-Meteo": { hour: 800, day: 9500, month: 280000 },
};
/** Rolling windows; "month" is the last 31 days, not a calendar month. */
export const QUOTA_WINDOW_MS = { hour: 3600_000, day: 86400_000, month: 31 * 86400_000 };

export type SourceFact = {
  provider: string;
  snapshotId: string | null;
  selectedFacts: Record<string, unknown>;
  isUsable: boolean;
  isRainRisk: boolean;
  unusableReason: string | null;
};
export type VerificationSample = { provider: string; targetFrom: string; targetTo: string; dueAt: string; predictedRain: boolean | null };
export type NewCheck = {
  id: string;
  groupId: string;
  planItemId: string | null;
  targetFrom: string;
  targetTo: string;
  ruleVersion: string;
  decision: string;
  demoRunId: string | null;
  sources: SourceFact[];
  verifications: VerificationSample[];
};

export type AlertDto = { id: string; groupId: string; message: string; demo: boolean; planId: string | null; createdAt: string; status: string };
export type NewAlert = { id: string; groupId: string; weatherCheckId: string; dedupeKey: string; message: string; demoRunId: string | null };

export type RainCondition = "RAIN" | "DRY";
export type NewRainReport = {
  id: string;
  groupId: string;
  userId: string;
  latitude: number;
  longitude: number;
  accuracyM: number;
  observedAt: string;
  condition: RainCondition;
  /** Group is in DEMO mode: the report gets a demo run ID and only matches demo reports. */
  demo: boolean;
  /** Accurate GPS near a wishlist place: verified on its own. */
  trustedGps: boolean;
};
export type RainReportRow = { id: string; userId: string; latitude: number; longitude: number; accuracyM: number; condition: RainCondition; demo: boolean };
export type RainReportResult = { verified: boolean; method: "GPS_NEAR_PLACE" | "TWO_DISTINCT_MEMBERS" | null };

export type DueVerification = { id: string; checkId: string; groupId: string; planItemId: string | null; provider: string; targetFrom: string; targetTo: string; predictedRain: boolean | null };
export type Outcome = "TP" | "FP" | "TN" | "FN" | "UNKNOWN";
export type VerificationResult = { observedRain: boolean | null; outcome: Outcome; evidence: Record<string, unknown> };
export type VerificationCounts = { total: number; correct: number; incorrect: number; unknown: number };

export interface WeatherRepository {
  readonly kind: "sql" | "firestore";
  /** Newest live snapshot at the rounded location (demo snapshots never enter the cache). */
  latestSnapshot(provider: Provider, latitude: number, longitude: number): Promise<SnapshotRef | null>;
  saveSnapshot(snapshot: NewSnapshot): Promise<SnapshotRef>;
  /** Atomically checks the rolling hour/day/31-day budget and records one request. */
  reserveQuota(provider: Provider, now?: Date): Promise<boolean>;
  /** Check, its per-provider facts and its verification samples, all or nothing. */
  recordCheck(check: NewCheck): Promise<void>;
  /** One alert per dedupe key; the second caller gets the existing alert and created=false. */
  createAlertOnce(alert: NewAlert): Promise<{ alert: AlertDto; created: boolean }>;
  setAlertProposal(groupId: string, alertId: string, planId: string): Promise<void>;
  listAlerts(groupId: string): Promise<AlertDto[]>;
  /** Stores the report; corroborates matching recent reports of other members in the same transaction. */
  submitRainReport(report: NewRainReport, now?: Date): Promise<RainReportResult>;
  /** Live samples whose window closed at least 5 minutes ago and that are not finalized yet, oldest first. */
  dueVerifications(now: Date, limit: number): Promise<DueVerification[]>;
  /** Coordinates of the plan item's place, or null if it can no longer be resolved. */
  targetLocation(v: DueVerification): Promise<{ latitude: number; longitude: number } | null>;
  /** Live VERIFIED reports of the group observed inside [from, to]. */
  verifiedReports(groupId: string, from: string, to: string): Promise<(RainReportRow & { observedAt: string })[]>;
  /** Writes the result only if the sample is still unfinalized (idempotent across workers). */
  finishVerification(id: string, result: VerificationResult): Promise<void>;
  /** CONSENSUS samples of live checks of the group. */
  verificationCounts(groupId: string): Promise<VerificationCounts>;
  /** Worker lease with a fencing token; null while another owner holds it. */
  acquireLease(jobKey: string, owner: string, ttlMs: number, now?: Date): Promise<number | null>;
}

export const REPORT = {
  /** A report must describe the last five minutes. */
  maxAgeMs: 5 * 60_000,
  /** Accuracy for a report to be trusted alone near a wishlist place. */
  trustedAccuracyM: 100,
  /** Accuracy for a report to corroborate or be corroborated. */
  corroborateAccuracyM: 200,
  /** Distance for "same place". */
  nearM: 500,
  /** Another member's report counts if observed within this window. */
  corroborateWindowMs: 10 * 60_000,
};
