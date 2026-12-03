/** DTO shapes fixed by the API contract (apps/mobile/src/types.ts: Group, Member). */
export type GroupDto = {
  id: string;
  name: string;
  cityId: string;
  cityName: string;
  tripDate: string;
  startHour: number;
  endHour: number;
  budgetPerPersonVnd: number;
  inviteCode: string;
  currentPlanId: string | null;
  memberCount: number;
  role: "LEADER" | "MEMBER";
  mode: "DEMO" | "LIVE";
  revision: number;
};
/** Worker input: SQL row field names, kept for the existing worker code. */
export type LiveTrip = { id: string; trip_date: string; start_hour: number; end_hour: number; user_id: string };
export type MemberDto = { id: string; name: string; email: string; avatarColor: string; role: "LEADER" | "MEMBER" };
export type PreferencesDto = {
  categories: string[];
  environmentPreference: "ANY" | "INDOOR" | "OUTDOOR";
  travelStyles: string[];
};
export type CreateGroupInput = {
  name: string;
  cityId: string;
  tripDate: string;
  startHour: number;
  endHour: number;
  budgetPerPersonVnd: number;
  mode?: "DEMO" | "LIVE";
};
export type GroupPatch = {
  name?: string;
  budgetPerPersonVnd?: number;
  mode?: "DEMO" | "LIVE";
  tripDate?: string;
  startHour?: number;
  endHour?: number;
  expectedRevision?: number;
};
export type PreferencesPatch = {
  categories: string[];
  environmentPreference?: PreferencesDto["environmentPreference"];
  travelStyles?: string[];
};
/** Activity entry created by a mutation; routes emit it as `activity:created`. */
export type ActivityItem = { id: string; groupId: string; action: string; message: string; createdAt: string } & Record<string, unknown>;
export type Page = { limit?: number; cursor?: string };

/**
 * Group management (Backend plan stage 4). Errors keep the legacy status codes/messages:
 * 404 not a member or bad invite, 403 LEADER_REQUIRED, 400/422 validation.
 */
export interface GroupsRepository {
  readonly kind: "sql" | "firestore";
  /** Caller's active groups, newest membership first. `nextCursor` is null on the last page. */
  listForUser(uid: string, page?: Page): Promise<{ groups: GroupDto[]; nextCursor: string | null }>;
  create(uid: string, input: CreateGroupInput): Promise<{ group: GroupDto; activity: ActivityItem | null }>;
  /** Idempotent: re-entering a code as an ACTIVE member changes nothing (`joined: false`). */
  joinByCode(uid: string, code: string): Promise<{ group: GroupDto; joined: boolean; activity: ActivityItem | null }>;
  /** Throws 404 unless the caller is an ACTIVE member (403 LEADER_REQUIRED when `leader`). */
  getForMember(groupId: string, uid: string, leader?: boolean): Promise<GroupDto>;
  members(groupId: string): Promise<MemberDto[]>;
  /** Leader only. Last write wins; an outdated expectedRevision is logged as an overwrite (C17). */
  update(groupId: string, uid: string, patch: GroupPatch): Promise<{ group: GroupDto; activity: ActivityItem }>;
  getPreferences(groupId: string, uid: string): Promise<PreferencesDto>;
  /** Preferences of all ACTIVE members ordered by user ID (planning and discovery input; no membership check). */
  activePreferences(groupId: string): Promise<PreferencesDto[]>;
  /** LIVE groups travelling today (Vietnam date) with an approved plan, and their leader (weather worker). */
  liveTripsToday(): Promise<LiveTrip[]>;
  setPreferences(groupId: string, uid: string, patch: PreferencesPatch): Promise<{ preferences: PreferencesDto; activity: ActivityItem }>;
}
