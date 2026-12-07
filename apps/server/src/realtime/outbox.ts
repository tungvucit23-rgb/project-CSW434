import { randomUUID } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { firestore } from "../firebase/admin.js";
import { emitGroup, emitUser } from "../events.js";
import { deliverPush } from '../push.js';
import { col } from "../repositories/firestore/common.js";

/**
 * Outbox publisher (Backend plan stage 5): turns committed outbox/{eventId} documents into
 * Socket.io events. Each event is claimed with a lease inside a transaction, so two
 * publishers never emit the same event at the same time; a crashed publisher's lease
 * expires and the event is retried. Delivery is at-least-once — clients only refetch.
 */
export type Emitter = {
  group: (groupId: string, event: string, payload: Record<string, unknown>) => void;
  user: (userId: string, event: string, payload: Record<string, unknown>) => void;
};
export const socketEmitter: Emitter = { group: emitGroup, user: emitUser };

export const OUTBOX = { batch: 50, leaseMs: 30_000, maxAttempts: 8 };
const backoffMs = (attempts: number) => Math.min(2 ** attempts * 1000, 5 * 60_000);

export async function publishOutboxOnce(emitter: Emitter = socketEmitter, owner: string = randomUUID(), now = Timestamp.now()) {
  // Index I13: status, availableAt.
  const due = (
    await col("outbox").where("status", "in", ["PENDING", "PROCESSING"]).where("availableAt", "<=", now).orderBy("availableAt").limit(OUTBOX.batch).get()
  ).docs;
  const result = { published: 0, failed: 0, skipped: 0 };
  for (const candidate of due) {
    const claimed = await firestore().runTransaction(async (tx) => {
      const doc = await tx.get(candidate.ref);
      const lease = doc.get("leaseUntil") as Timestamp | null;
      const free = doc.get("status") === "PENDING" || (doc.get("status") === "PROCESSING" && (!lease || lease.toMillis() <= now.toMillis()));
      if (!free) return null;
      tx.update(doc.ref, { status: "PROCESSING", leaseOwner: owner, leaseUntil: Timestamp.fromMillis(now.toMillis() + OUTBOX.leaseMs), updatedAt: now });
      return doc.data()!;
    });
    if (!claimed) {
      result.skipped++;
      continue;
    }
    try {
      // The app routes every realtime event by payload.groupId (ApiDataAdapter), as with SQL emits.
      const payload = { ...(claimed.payload ?? {}), entityId: claimed.entityId ?? null, groupId: claimed.groupId ?? null };
      if (claimed.userId) {
        const allowed = !claimed.groupId || (await col('groups/'+claimed.groupId+'/members').doc(claimed.userId).get()).get('status')==='ACTIVE';
        if (allowed) {
          emitter.user(claimed.userId, claimed.eventName, payload);
          if (claimed.eventName==='notification:created') await deliverPush(claimed.userId,claimed.entityId ?? candidate.id);
        }
      }
      else if (claimed.groupId) emitter.group(claimed.groupId, claimed.eventName, payload);
      await candidate.ref.update({ status: "DONE", leaseOwner: null, leaseUntil: null, updatedAt: Timestamp.now() });
      result.published++;
    } catch (error) {
      const attempts = Number(claimed.attempts ?? 0) + 1;
      await candidate.ref.update({
        status: attempts >= OUTBOX.maxAttempts ? "DEAD" : "PENDING",
        attempts,
        availableAt: Timestamp.fromMillis(Date.now() + backoffMs(attempts)),
        leaseOwner: null,
        leaseUntil: null,
        lastError: (error as any)?.code || (error as any)?.name || "Error", // code only, never payload data
        updatedAt: Timestamp.now(),
      });
      result.failed++;
    }
  }
  return result;
}

/** Poll loop for a single server process (MVP). Started only when the core domain is on Firestore. */
export function startOutboxPublisher(intervalMs = 1000) {
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await publishOutboxOnce();
    } catch (error) {
      console.warn(`Outbox: lần phát lỗi (${(error as any)?.code || (error as any)?.name || "Error"}); sẽ thử lại.`);
    } finally {
      busy = false;
    }
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
