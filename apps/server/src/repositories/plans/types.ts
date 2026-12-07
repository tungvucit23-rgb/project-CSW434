import type { ActivityItem } from "../groups/types.js";

/** Snapshot of the group's trip settings stored on every plan (DB plan "Constraints snapshot"). */
export type PlanConstraints = {
  ai?: import('../../ai-provider.js').AiEvidence;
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
  plan_id: string;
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
  /**
   * One ballot change in one transaction (Backend plan stage 8). Order of checks:
   * VOTING → deadline (persist EXPIRED) → caller's ballot (403 NOT_ELIGIBLE) → base plan
   * (persist STALE) → constraints/mode (persist STALE). Majority applies the plan, makes it
   * the group's current plan and stales competing proposals; an unreachable majority rejects it.
   * Persisted outcomes are returned, not thrown, so the status change commits; the caller
   * throws the 409 after the transaction.
   */
  castVote(planId: string, userId: string, choice: "YES" | "NO"): Promise<VoteOutcome>;
  /** Marks VOTING plans past their deadline EXPIRED (worker; read/vote also check the deadline). */
  expireDue(): Promise<{ id: string; groupId: string }[]>;
}

export type VoteError = "VOTE_CLOSED" | "VOTE_EXPIRED" | "STALE_BASE" | "CONSTRAINTS_CHANGED";
export type VoteOutcome =
  | { groupId: string; error: string; code: VoteError }
  | { groupId: string; applied: boolean; rejected: boolean; activity: ActivityItem };
/** Vote rule shared by both backends: floor(eligible/2)+1 YES applies; too many NO rejects. */
export const majority = (eligible: number) => Math.floor(eligible / 2) + 1;
export const VOTE_MESSAGES = {
  closed: "Biểu quyết này đã kết thúc.",
  expired: "Biểu quyết đã hết hạn.",
  notEligible: "Bạn tham gia sau khi mở biểu quyết nên không thuộc danh sách cử tri.",
  staleBase: "Lịch nền đã thay đổi. Cần tạo phương án mới.",
  constraints: "Ràng buộc hoặc chế độ chuyến đi đã thay đổi. Cần tạo phương án mới.",
  applied: "Đa số cử tri đã đồng ý; lịch chính thức được cập nhật.",
  voted: (choice: "YES" | "NO") => `Một thành viên đã chọn ${choice === "YES" ? "Đồng ý" : "Từ chối"}.`,
};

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
