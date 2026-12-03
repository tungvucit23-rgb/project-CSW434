import { randomUUID } from "node:crypto";
import { FieldValue, Timestamp, type DocumentData } from "firebase-admin/firestore";
import { firestore } from "../../firebase/admin.js";
import { assert, HttpError } from "../../utils.js";
import { placeDocToRow } from "../catalogue/mapping.js";
import { col, queueEvent, SCHEMA_VERSION, toIso, writeActivity } from "../firestore/common.js";
import { actorOf, usersByIds } from "../users/firestore.js";
import { planConstraintsFs, sameConstraints } from "./constraints.js";
import { majority, VOTE_MESSAGES, type BallotCore, type ItemCore, type PlanCore, type PlansRepository, type VoteOutcome } from "./types.js";
import { buildPlanView, byVoterName } from "./view.js";

/**
 * Plans on Firestore (Backend plan stage 6, DB plan §8–9): plans/{pid} with items inside,
 * plans/{pid}/votes/{uid} as the frozen electorate. Generation runs before the transaction;
 * the transaction only re-checks and writes.
 */
const TX = { maxAttempts: 10 };
const planRef = (pid: string) => col("plans").doc(pid);
const ts = (isoTime: string) => Timestamp.fromDate(new Date(isoTime));

const core = (id: string, p: DocumentData): PlanCore => ({
  id,
  groupId: p.groupId,
  version: p.version,
  basePlanId: p.basePlanId ?? null,
  kind: p.kind,
  status: p.status,
  engine: p.engine,
  demo: !!p.demo,
  summary: p.summary,
  constraints: p.constraints ?? {},
  deadline: toIso(p.deadline)!,
  createdAt: toIso(p.createdAt)!,
});
const itemCores = (p: DocumentData): ItemCore[] =>
  ((p.items as DocumentData[] | undefined) ?? [])
    .map((i) => ({
      id: i.id,
      placeId: i.placeId,
      position: i.position,
      startTime: toIso(i.startTime)!,
      endTime: toIso(i.endTime)!,
      travelMin: i.travelMin,
      costVnd: i.costVnd,
      reason: i.reason,
      factIds: i.factIds ?? [],
    }))
    .sort((a, b) => a.position - b.position);

async function placesById(ids: string[]) {
  const unique = [...new Set(ids)];
  const docs = unique.length ? await firestore().getAll(...unique.map((pid) => col("places").doc(pid))) : [];
  return new Map(docs.filter((d) => d.exists).map((d) => [d.id, placeDocToRow(d.id, d.data()!)]));
}

async function view(id: string, p: DocumentData, userId: string) {
  const items = itemCores(p);
  const [places, votes] = await Promise.all([placesById(items.map((i) => i.placeId)), planRef(id).collection("votes").get()]);
  const users = await usersByIds(votes.docs.map((v) => v.id));
  const ballots: BallotCore[] = votes.docs
    .map((v) => {
      const u = users.get(v.id);
      return { userId: v.id, name: u?.name ?? "", avatarColor: u?.avatarColor ?? "", choice: v.get("choice") ?? null, votedAt: toIso(v.get("votedAt")) ?? null };
    })
    .sort(byVoterName);
  const c = p.constraints ?? {};
  // Imported legacy plans may lack a constraints snapshot: fall back to the group, as SQL does.
  const g = !c.cityId || !c.tripDate ? (await col("groups").doc(p.groupId).get()).data() : undefined;
  return buildPlanView(
    core(id, p),
    items,
    places,
    ballots,
    userId,
    g ? { cityId: g.cityId, tripDate: g.tripDate, startHour: g.startHour, endHour: g.endHour, budgetPerPersonVnd: g.budgetPerPersonVnd } : null,
  );
}

export const firestorePlans: PlansRepository = {
  kind: "firestore",

  async groupIdOf(planId) {
    const snap = await planRef(planId).get();
    return snap.exists ? snap.get("groupId") : null;
  },

  async get(planId, userId) {
    const snap = await planRef(planId).get();
    return snap.exists ? view(snap.id, snap.data()!, userId) : null;
  },

  async listForGroup(groupId, userId) {
    // Index I3: groupId ASC, version DESC.
    const snap = await col("plans").where("groupId", "==", groupId).orderBy("version", "desc").get();
    return Promise.all(snap.docs.map((d) => view(d.id, d.data(), userId)));
  },

  async items(planId) {
    const snap = await planRef(planId).get();
    if (!snap.exists) return [];
    const items = itemCores(snap.data()!);
    const places = await placesById(items.map((i) => i.placeId));
    return items.map((i) => ({
      id: i.id,
      plan_id: planId,
      place_id: i.placeId,
      position: i.position,
      starts_at: i.startTime,
      ends_at: i.endTime,
      travel_from_prev_min: i.travelMin,
      estimated_cost_vnd: i.costVnd,
      reason: i.reason,
      fact_refs: i.factIds,
      latitude: places.get(i.placeId)?.latitude as number,
      longitude: places.get(i.placeId)?.longitude as number,
    }));
  },

  async commitProposal(p) {
    const users = await usersByIds([p.createdBy]);
    const groupRef = col("groups").doc(p.groupId);
    return firestore().runTransaction(async (tx) => {
      // Reads first: group, then the active members who become the electorate.
      const group = await tx.get(groupRef);
      const members = await tx.get(col(`groups/${p.groupId}/members`).where("status", "==", "ACTIVE"));
      assert(group.exists, 404, "Không tìm thấy nhóm hoặc bạn không thuộc nhóm.");
      const g = group.data()!;
      assert((g.currentPlanId ?? null) === p.basePlanId, 409, "Lịch đã thay đổi trong khi tạo phương án. Hãy thử lại.", "STALE_BASE");
      assert(sameConstraints(planConstraintsFs(g), p.constraints), 409, "Ràng buộc chuyến đi đã thay đổi trong khi tạo phương án. Hãy thử lại.", "CONSTRAINTS_CHANGED");
      const version = Number(g.nextPlanVersion ?? 1);
      const now = Timestamp.now();
      const eligible = members.docs.map((m) => m.id);
      tx.create(planRef(p.id), {
        groupId: p.groupId,
        version,
        basePlanId: p.basePlanId,
        kind: p.kind,
        status: "VOTING",
        engine: p.engine,
        demo: p.demo,
        summary: p.summary,
        constraints: p.constraints,
        items: p.items.map((item, position) => ({
          id: randomUUID(),
          placeId: item.placeId,
          position,
          startTime: ts(item.startsAt),
          endTime: ts(item.endsAt),
          travelMin: item.travelMin,
          costVnd: item.costVnd,
          reason: item.reason,
          factIds: item.factIds,
        })),
        eligibleCount: eligible.length,
        requiredYesVotes: majority(eligible.length),
        yesVotes: 0,
        noVotes: 0,
        createdBy: p.createdBy,
        llmRunId: p.llmRunId,
        weatherCheckId: p.weatherCheckId,
        demoRunId: p.demoRunId,
        deadline: ts(p.deadline),
        createdAt: now,
        updatedAt: now,
        schemaVersion: SCHEMA_VERSION,
      });
      // One empty ballot per voter: choice=null means "not answered", never an automatic YES.
      for (const uid of eligible)
        tx.create(planRef(p.id).collection("votes").doc(uid), { groupId: p.groupId, userId: uid, choice: null, votedAt: null, eligibleAt: now, schemaVersion: SCHEMA_VERSION });
      tx.update(groupRef, { nextPlanVersion: FieldValue.increment(1), updatedAt: now });
      const activity = writeActivity(
        tx,
        p.groupId,
        { actor: actorOf(users.get(p.createdBy)), action: "PLAN_PROPOSED", message: p.activityMessage(version), entityType: "plan", entityId: p.id, after: { planId: p.id } },
        now,
      );
      queueEvent(tx, { eventName: "plan:created", groupId: p.groupId, entityId: p.id, payload: { planId: p.id } }, now);
      queueEvent(tx, { eventName: "activity:created", groupId: p.groupId, entityId: activity.id }, now);
      return { version, activity };
    }, TX);
  },

  async castVote(planId, userId, choice) {
    const users = await usersByIds([userId]);
    const ref = planRef(planId);
    return firestore().runTransaction(async (tx): Promise<VoteOutcome> => {
      // 1. Every read before any write (Firestore transaction rule; DB plan "Vote / majority").
      const plan = await tx.get(ref);
      if (!plan.exists) throw new HttpError(404, "Không tìm thấy phương án.");
      const p = plan.data()!;
      const groupId: string = p.groupId;
      const groupRef = col("groups").doc(groupId);
      const [group, member, ballot, competing, alerts] = await Promise.all([
        tx.get(groupRef),
        tx.get(col(`groups/${groupId}/members`).doc(userId)),
        tx.get(ref.collection("votes").doc(userId)),
        // Index I5: groupId, status — proposals that lose when this one is applied.
        tx.get(col("plans").where("groupId", "==", groupId).where("status", "==", "VOTING")),
        tx.get(col(`groups/${groupId}/alerts`).where("planId", "==", planId)),
      ]);
      if (!member.exists || member.get("status") !== "ACTIVE") throw new HttpError(404, "Không tìm thấy nhóm hoặc bạn không thuộc nhóm.");
      const g = group.data()!;
      const now = Timestamp.now();
      const changed = (status: string) => {
        tx.update(ref, { status, updatedAt: now });
        queueEvent(tx, { eventName: "plan:updated", groupId, entityId: planId, payload: { planId } }, now);
      };
      // 2. State, deadline, electorate, base plan and constraints — same order as SQL.
      if (p.status !== "VOTING") return { groupId, error: VOTE_MESSAGES.closed, code: "VOTE_CLOSED" };
      if ((p.deadline as Timestamp).toMillis() <= now.toMillis()) {
        changed("EXPIRED");
        return { groupId, error: VOTE_MESSAGES.expired, code: "VOTE_EXPIRED" };
      }
      if (!ballot.exists) throw new HttpError(403, VOTE_MESSAGES.notEligible, "NOT_ELIGIBLE");
      if ((g.currentPlanId ?? null) !== (p.basePlanId ?? null)) {
        changed("STALE");
        return { groupId, error: VOTE_MESSAGES.staleBase, code: "STALE_BASE" };
      }
      if (!!p.demo !== (g.mode === "DEMO") || !sameConstraints(p.constraints, planConstraintsFs(g))) {
        changed("STALE");
        return { groupId, error: VOTE_MESSAGES.constraints, code: "CONSTRAINTS_CHANGED" };
      }
      // 3. Delta from the previous choice: same choice changes nothing, a switch moves one vote.
      const before = ballot.get("choice") as "YES" | "NO" | null;
      const yes = Number(p.yesVotes) - (before === "YES" ? 1 : 0) + (choice === "YES" ? 1 : 0);
      const no = Number(p.noVotes) - (before === "NO" ? 1 : 0) + (choice === "NO" ? 1 : 0);
      const eligible = Number(p.eligibleCount);
      const required = Number(p.requiredYesVotes ?? majority(eligible));
      if (yes < 0 || no < 0 || yes + no > eligible) throw new HttpError(500, "Số phiếu không nhất quán.", "VOTE_COUNT_INCONSISTENT");
      // 4. Writes: ballot, counters, outcome.
      tx.update(ballot.ref, { choice, votedAt: now });
      const applied = yes >= required,
        rejected = !applied && no > eligible - required;
      tx.update(ref, { yesVotes: yes, noVotes: no, status: applied ? "APPROVED" : rejected ? "REJECTED" : "VOTING", updatedAt: now });
      if (applied) {
        tx.update(groupRef, { currentPlanId: planId, revision: FieldValue.increment(1), updatedAt: now });
        for (const other of competing.docs)
          if (other.id !== planId) {
            tx.update(other.ref, { status: "STALE", updatedAt: now });
            queueEvent(tx, { eventName: "plan:updated", groupId, entityId: other.id, payload: { planId: other.id } }, now);
          }
        for (const alert of alerts.docs) tx.update(alert.ref, { status: "RESOLVED" });
      }
      const activity = writeActivity(
        tx,
        groupId,
        { actor: actorOf(users.get(userId)), action: applied ? "PLAN_APPLIED" : "PLAN_VOTE", message: applied ? VOTE_MESSAGES.applied : VOTE_MESSAGES.voted(choice), entityType: "plan", entityId: planId, after: { planId, choice } },
        now,
      );
      queueEvent(tx, { eventName: "plan:updated", groupId, entityId: planId, payload: { planId } }, now);
      queueEvent(tx, { eventName: "activity:created", groupId, entityId: activity.id }, now);
      if (applied) {
        queueEvent(tx, { eventName: "plan:applied", groupId, entityId: planId, payload: { planId } }, now);
        queueEvent(tx, { eventName: "group:updated", groupId, entityId: groupId }, now);
      }
      return { groupId, applied, rejected, activity };
    }, TX);
  },

  async expireDue() {
    // Index I4: status, deadline. Each plan is re-checked in its own transaction, so a vote
    // that applied it a moment ago wins over the expiry.
    const due = await col("plans").where("status", "==", "VOTING").where("deadline", "<=", Timestamp.now()).limit(100).get();
    const expired: { id: string; groupId: string }[] = [];
    for (const doc of due.docs) {
      const done = await firestore().runTransaction(async (tx) => {
        const fresh = await tx.get(doc.ref);
        const now = Timestamp.now();
        if (fresh.get("status") !== "VOTING" || (fresh.get("deadline") as Timestamp).toMillis() > now.toMillis()) return false;
        tx.update(doc.ref, { status: "EXPIRED", updatedAt: now });
        queueEvent(tx, { eventName: "plan:updated", groupId: fresh.get("groupId"), entityId: doc.id, payload: { planId: doc.id } }, now);
        return true;
      }, TX);
      if (done) expired.push({ id: doc.id, groupId: doc.get("groupId") });
    }
    return expired;
  },
};
