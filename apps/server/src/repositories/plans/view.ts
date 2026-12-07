import { placeView } from "../../places.js";
import { distanceKm } from "../../utils.js";
import { majority, type BallotCore, type GroupFallback, type ItemCore, type PlanCore } from "./types.js";

/**
 * Builds the Plan DTO from storage-neutral parts. Both SQL and Firestore call this, so the
 * response (totals, route, votes, trip context) cannot drift between the two backends.
 * `placesById` holds catalogue rows (SQL-shaped, as placeView expects).
 */
export function buildPlanView(p: PlanCore, itemCores: ItemCore[], placesById: Map<string, any>, ballots: BallotCore[], userId: string, group: GroupFallback) {
  const items = itemCores.map((i) => ({
    id: i.id,
    placeId: i.placeId,
    place: placeView(placesById.get(i.placeId)),
    position: i.position,
    startTime: i.startTime,
    endTime: i.endTime,
    travelMin: i.travelMin,
    costVnd: i.costVnd,
    reason: i.reason,
    factIds: i.factIds,
  }));
  const c = p.constraints || {};
  const tripContext = {
    cityId: c.cityId || group?.cityId,
    tripDate: c.tripDate || (items[0] ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(items[0].startTime)) : group?.tripDate),
    startHour: c.startHour ?? group?.startHour,
    endHour: c.endHour ?? group?.endHour,
    budgetPerPersonVnd: c.budgetPerPersonVnd ?? group?.budgetPerPersonVnd,
  };
  let straightLineKm = 0;
  for (let i = 1; i < items.length; i++)
    if (items[i - 1].place.geographyVerified && items[i].place.geographyVerified) straightLineKm += distanceKm(items[i - 1].place, items[i].place);
  return {
    id: p.id,
    groupId: p.groupId,
    tripContext,
    totalDurationMin: items.length ? Math.round((Date.parse(items.at(-1)!.endTime) - Date.parse(items[0].startTime)) / 60000) : 0,
    totalTravelMin: items.reduce((sum, item) => sum + item.travelMin, 0),
    unknownCostCount: items.filter((item) => item.place.visitorInfo.entranceFeeVnd == null).length,
    route: {
      kind: "STRAIGHT_LINE",
      straightLineKm: Math.round(straightLineKm * 100) / 100,
      unmappedPlaceIds: items.filter((item) => !item.place.geographyVerified).map((item) => item.placeId),
      travelTimePolicy: "Haversine*1.3;25km/h;+5min;rounded5;not live driving directions",
    },
    version: p.version,
    basePlanId: p.basePlanId,
    kind: p.kind,
    status: p.status,
    engine: p.engine,
    ...(c.ai ? { ai:c.ai } : {}),
    demo: p.demo,
    summary: p.summary,
    items,
    totalCostVnd: items.reduce((n, i) => n + i.costVnd, 0),
    // Counts come from the frozen electorate itself, never from current membership.
    yesVotes: ballots.filter((b) => b.choice === "YES").length,
    noVotes: ballots.filter((b) => b.choice === "NO").length,
    eligibleCount: ballots.length,
    requiredYesVotes: majority(ballots.length),
    myVote: ballots.find((b) => b.userId === userId)?.choice || null,
    ballots,
    deadline: p.deadline,
    createdAt: p.createdAt,
  };
}

/** Ballot order of the API: by voter name, then user ID. */
export const byVoterName = (a: BallotCore, b: BallotCore) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0);
