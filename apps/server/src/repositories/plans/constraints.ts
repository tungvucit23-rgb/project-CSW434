import { dateOnly } from "../../utils.js";
import type { PlanConstraints } from "./types.js";

/** Constraints snapshot of a SQL group row. */
export function planConstraints(group: any): PlanConstraints {
  return {
    cityId: group.city_id,
    tripDate: dateOnly(group.trip_date),
    startHour: group.start_hour,
    endHour: group.end_hour,
    budgetPerPersonVnd: group.budget_per_person_vnd,
    mode: group.mode,
  };
}
/** Constraints snapshot of a Firestore group document (DB plan §4 field names). */
export function planConstraintsFs(group: Record<string, any>): PlanConstraints {
  return {
    cityId: group.cityId,
    tripDate: group.tripDate,
    startHour: group.startHour,
    endHour: group.endHour,
    budgetPerPersonVnd: group.budgetPerPersonVnd,
    mode: group.mode,
  };
}
/** Structural equality, independent of key order (JSONB may reorder keys). */
export const sameConstraints = (a: any, b: any) => {
  if(!a||!b)return false;
  // Provider evidence is persisted with the snapshot, not a trip constraint.
  const {ai: _left, ...left}=a, {ai: _right, ...right}=b;
  return Object.keys(left).length===Object.keys(right).length && Object.keys(right).every(key=>left[key]===right[key]);
};
