import type { ActivityItem } from "../groups/types.js";

/** Snapshot of the group's trip settings stored on every plan (DB plan "Constraints snapshot"). */
export type PlanConstraints = {
  cityId: string;
  tripDate: string;
  startHour: number;
  endHour: number;
  budgetPerPersonVnd: number;
  mode: "DEMO" | "LIVE";
};

/**
 * Plan item in the row shape the planner and weather check already consume
 * (SQL column names, times as Date or ISO string), plus the place coordinates.
 */
export type PlanItemRow = {
  id: string;
  place_id: string;
  position: number;
  starts_at: Date | string;
  ends_at: Date | string;
  travel_from_prev_min: number;
  estimated_cost_vnd: number;
  reason: string;
  fact_refs: string[];
  latitude: number;
  longitude: number;
};

export type NewPlanItem = {
  placeId: string;
  startsAt: string;
  endsAt: string;
  travelMin: number;
  costVnd: number;
  reason: string;
  factIds: string[];
};
export type NewProposal = {
  id: string;
  groupId: string;
  createdBy: string;
  /** currentPlanId the proposal was generated against; must still match at commit. */
  basePlanId: string | null;
  /** Constraints the proposal was generated for; must still match at commit. */
  constraints: PlanConstraints;
  kind: "INITIAL" | "RAIN_CHANGE";
  engine: "LLM" | "RULE_BASED";
  demo: boolean;
  summary: string;
  llmRunId: string | null;
  weatherCheckId: string | null;
  demoRunId: string | null;
  deadline: string;
  items: NewPlanItem[];
  activityMessage: (version: number) => string;
};

export interface PlansRepository {
  readonly kind: "sql" | "firestore";
  /** Group of the plan (for the membership check before reading it), or null. */
  groupIdOf(planId: string): Promise<string | null>;
  /** Plan DTO for the caller (myVote), or null. */
  get(planId: string, userId: string): Promise<PlanDto | null>;
  /** All plans of the group, newest version first. */
  listForGroup(groupId: string, userId: string): Promise<PlanDto[]>;
  /** Items of a plan with place coordinates, in position order. */
  items(planId: string): Promise<PlanItemRow[]>;
  /**
   * Atomically re-checks base plan and constraints (409 STALE_BASE / CONSTRAINTS_CHANGED),
   * takes the next version, writes the plan in VOTING with its items and one empty ballot
   * per active member (the frozen electorate), and records PLAN_PROPOSED.
   */
  commitProposal(p: NewProposal): Promise<{ version: number; activity: ActivityItem }>;
}

// ---- DTO (unchanged API shape) ----
export type PlanCore = {
  id: string;
  groupId: string;
  version: number;
  basePlanId: string | null;
  kind: string;
  status: string;
  engine: string;
  demo: boolean;
  summary: string;
  constraints: Partial<PlanConstraints>;
  deadline: string;
  createdAt: string;
};
export type ItemCore = {
  id: string;
  placeId: string;
  position: number;
  startTime: string;
  endTime: string;
  travelMin: number;
  costVnd: number;
  reason: string;
  factIds: string[];
};
export type BallotCore = { userId: string; name: string; avatarColor: string; choice: "YES" | "NO" | null; votedAt: string | null };
/** Trip settings of the group, used only for legacy plans saved without a constraints snapshot. */
export type GroupFallback = { cityId: string; tripDate: string; startHour: number; endHour: number; budgetPerPersonVnd: number } | null;
export type PlanDto = Awaited<ReturnType<typeof import("./view.js").buildPlanView>>;
