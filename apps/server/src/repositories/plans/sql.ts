import { db, one } from "../../db.js";
import { recordActivity } from "../../store.js";
import { assert, dateOnly, id, iso, json } from "../../utils.js";
import { planConstraints, sameConstraints } from "./constraints.js";
import { majority, VOTE_MESSAGES, type BallotCore, type PlanCore, type PlansRepository, type VoteOutcome } from "./types.js";
import { buildPlanView } from "./view.js";

/** Plans on PostgreSQL/PGlite: queries moved unchanged from store.ts and services.generatePlan. */
async function view(p: any, userId: string) {
  const itemRows = (await db.query("SELECT * FROM plan_items WHERE plan_id=$1 ORDER BY position", [p.id])).rows;
  const places = (await db.query("SELECT * FROM places WHERE id=ANY($1::text[])", [itemRows.map((i) => i.place_id)])).rows;
  // The frozen electorate with each voter's current name.
  const ballots: BallotCore[] = (
    await db.query("SELECT b.*,u.name,u.avatar_color FROM plan_ballots b JOIN users u ON u.id=b.user_id WHERE b.plan_id=$1 ORDER BY u.name,b.user_id", [p.id])
  ).rows.map((b) => ({ userId: b.user_id, name: b.name, avatarColor: b.avatar_color, choice: b.choice ?? null, votedAt: b.voted_at ? iso(b.voted_at) : null }));
  const constraints = p.constraints_json || {};
  const g = !constraints.cityId || !constraints.tripDate ? await one<any>("SELECT * FROM groups WHERE id=$1", [p.group_id]) : null;
  const core: PlanCore = {
    id: p.id,
    groupId: p.group_id,
    version: p.version_no,
    basePlanId: p.base_plan_id,
    kind: p.kind,
    status: p.status,
    engine: p.engine,
    demo: p.demo,
    summary: p.summary,
    constraints,
    deadline: iso(p.vote_deadline),
    createdAt: iso(p.created_at),
  };
  return buildPlanView(
    core,
    itemRows.map((i) => ({
      id: i.id,
      placeId: i.place_id,
      position: i.position,
      startTime: iso(i.starts_at),
      endTime: iso(i.ends_at),
      travelMin: i.travel_from_prev_min,
      costVnd: i.estimated_cost_vnd,
      reason: i.reason,
      factIds: i.fact_refs,
    })),
    new Map(places.map((r) => [r.id, r])),
    ballots,
    userId,
    g ? { cityId: g.city_id, tripDate: dateOnly(g.trip_date), startHour: g.start_hour, endHour: g.end_hour, budgetPerPersonVnd: g.budget_per_person_vnd } : null,
  );
}

export const sqlPlans: PlansRepository = {
  kind: "sql",

  async groupIdOf(planId) {
    return (await one<any>("SELECT group_id FROM plans WHERE id=$1", [planId]))?.group_id ?? null;
  },

  async get(planId, userId) {
    const p = await one<any>("SELECT * FROM plans WHERE id=$1", [planId]);
    return p ? view(p, userId) : null;
  },

  async listForGroup(groupId, userId) {
    const rows = (await db.query("SELECT * FROM plans WHERE group_id=$1 ORDER BY version_no DESC", [groupId])).rows;
    return Promise.all(rows.map((p) => view(p, userId)));
  },

  async items(planId) {
    return (
      await db.query("SELECT i.*,p.latitude,p.longitude FROM plan_items i JOIN places p ON p.id=i.place_id WHERE i.plan_id=$1 ORDER BY position", [planId])
    ).rows;
  },

  async commitProposal(p) {
    let version = 0,
      activity: any;
    await db.transaction(async (tx) => {
      const latest = await one<any>("SELECT * FROM groups WHERE id=$1 FOR UPDATE", [p.groupId], tx);
      assert(latest.current_plan_id === p.basePlanId, 409, "Lịch đã thay đổi trong khi tạo phương án. Hãy thử lại.", "STALE_BASE");
      assert(
        sameConstraints(planConstraints(latest), p.constraints),
        409,
        "Ràng buộc chuyến đi đã thay đổi trong khi tạo phương án. Hãy thử lại.",
        "CONSTRAINTS_CHANGED",
      );
      version = (await one<any>("SELECT COALESCE(MAX(version_no),0)+1 AS next FROM plans WHERE group_id=$1", [p.groupId], tx)).next;
      await tx.query(
        `INSERT INTO plans(id,group_id,version_no,base_plan_id,kind,status,engine,demo,summary,created_by,llm_run_id,weather_check_id,vote_deadline,demo_run_id,constraints_json)
         VALUES($1,$2,$3,$4,$5,'VOTING',$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb)`,
        [p.id, p.groupId, version, p.basePlanId, p.kind, p.engine, p.demo, p.summary, p.createdBy, p.llmRunId, p.weatherCheckId, p.deadline, p.demoRunId, json(p.constraints)],
      );
      for (let i = 0; i < p.items.length; i++) {
        const item = p.items[i];
        await tx.query(
          `INSERT INTO plan_items(id,plan_id,place_id,position,starts_at,ends_at,travel_from_prev_min,estimated_cost_vnd,reason,fact_refs)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)`,
          [id(), p.id, item.placeId, i, item.startsAt, item.endsAt, item.travelMin, item.costVnd, item.reason, json(item.factIds)],
        );
      }
      await tx.query("INSERT INTO plan_ballots(plan_id,user_id) SELECT $1,user_id FROM group_members WHERE group_id=$2 AND status='ACTIVE'", [p.id, p.groupId]);
      activity = await recordActivity(p.groupId, p.createdBy, "PLAN_PROPOSED", p.activityMessage(version), null, { planId: p.id }, tx);
    });
    return { version, activity };
  },

  async castVote(planId, userId, choice) {
    const groupId = (await one<any>("SELECT group_id FROM plans WHERE id=$1", [planId])).group_id;
    return db.transaction(async (tx): Promise<VoteOutcome> => {
      const group = await one<any>("SELECT * FROM groups WHERE id=$1 FOR UPDATE", [groupId], tx);
      const plan = await one<any>("SELECT * FROM plans WHERE id=$1 FOR UPDATE", [planId], tx);
      if (plan.status !== "VOTING") return { groupId, error: VOTE_MESSAGES.closed, code: "VOTE_CLOSED" };
      if (new Date(plan.vote_deadline).getTime() <= Date.now()) {
        await tx.query("UPDATE plans SET status='EXPIRED' WHERE id=$1", [planId]);
        return { groupId, error: VOTE_MESSAGES.expired, code: "VOTE_EXPIRED" };
      }
      const ballot = await one<any>("SELECT * FROM plan_ballots WHERE plan_id=$1 AND user_id=$2", [planId, userId], tx);
      assert(ballot, 403, VOTE_MESSAGES.notEligible, "NOT_ELIGIBLE");
      if (group.current_plan_id !== plan.base_plan_id) {
        await tx.query("UPDATE plans SET status='STALE' WHERE id=$1", [planId]);
        return { groupId, error: VOTE_MESSAGES.staleBase, code: "STALE_BASE" };
      }
      if (plan.demo !== (group.mode === "DEMO") || !sameConstraints(plan.constraints_json, planConstraints(group))) {
        await tx.query("UPDATE plans SET status='STALE' WHERE id=$1", [planId]);
        return { groupId, error: VOTE_MESSAGES.constraints, code: "CONSTRAINTS_CHANGED" };
      }
      await tx.query("UPDATE plan_ballots SET choice=$1,voted_at=now() WHERE plan_id=$2 AND user_id=$3", [choice, planId, userId]);
      const tally = await one<any>(
        "SELECT count(*) AS eligible,count(*) FILTER(WHERE choice='YES') AS yes,count(*) FILTER(WHERE choice='NO') AS no FROM plan_ballots WHERE plan_id=$1",
        [planId],
        tx,
      );
      const required = majority(Number(tally.eligible));
      let applied = false,
        rejected = false;
      if (Number(tally.yes) >= required) {
        await tx.query("UPDATE plans SET status='APPROVED' WHERE id=$1", [planId]);
        await tx.query("UPDATE groups SET current_plan_id=$1,revision=revision+1,updated_at=now() WHERE id=$2", [planId, group.id]);
        await tx.query("UPDATE plans SET status='STALE' WHERE group_id=$1 AND id<>$2 AND status='VOTING'", [group.id, planId]);
        await tx.query("UPDATE alerts SET status='RESOLVED' WHERE proposal_plan_id=$1", [planId]);
        applied = true;
      } else if (Number(tally.no) > Number(tally.eligible) - required) {
        await tx.query("UPDATE plans SET status='REJECTED' WHERE id=$1", [planId]);
        rejected = true;
      }
      const activity = await recordActivity(group.id, userId, applied ? "PLAN_APPLIED" : "PLAN_VOTE", applied ? VOTE_MESSAGES.applied : VOTE_MESSAGES.voted(choice), null, { planId, choice }, tx);
      return { groupId, applied, rejected, activity };
    });
  },

  async expireDue() {
    return (await db.query("UPDATE plans SET status='EXPIRED' WHERE status='VOTING' AND vote_deadline<=now() RETURNING id,group_id")).rows.map((r) => ({ id: r.id, groupId: r.group_id }));
  },
};
