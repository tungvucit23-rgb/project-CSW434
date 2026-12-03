import { distanceKm } from "../../utils.js";
import { REPORT, type NewRainReport, type RainReportRow } from "./types.js";

/**
 * Corroboration rule shared by SQL and Firestore: another member, same condition,
 * same mode (demo vs live), both accurate enough, within 500 m. The time window is
 * applied by the query.
 */
export function corroborating(report: NewRainReport, recent: RainReportRow[]) {
  if (report.accuracyM > REPORT.corroborateAccuracyM) return [];
  return recent.filter(
    (r) =>
      r.userId !== report.userId &&
      r.condition === report.condition &&
      r.accuracyM <= REPORT.corroborateAccuracyM &&
      r.demo === report.demo &&
      distanceKm(report, r) * 1000 <= REPORT.nearM,
  );
}

/** Firestore cache/location key; the same 3-decimal rounding as the SQL cache lookup. */
export const roundCoord = (v: number) => Math.round(v * 1000) / 1000;
export const locationKey = (latitude: number, longitude: number) => `${roundCoord(latitude)}:${roundCoord(longitude)}`;

/** Firestore stores no `undefined`; unknown values are null, never zero. */
export const nullsForUndefined = <T extends Record<string, unknown>>(row: T): T =>
  Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v === undefined ? null : v])) as T;
