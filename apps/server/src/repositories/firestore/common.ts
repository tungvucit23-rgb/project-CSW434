import { createHash, randomUUID } from "node:crypto";
import { Timestamp, type Transaction } from "firebase-admin/firestore";
import { firestore } from "../../firebase/admin.js";

/** Field conventions from docs/team/examples/firestore-model.json. */
export const SCHEMA_VERSION = 1;
export const col = (path: string) => firestore().collection(path);
export const toIso = (v: unknown) =>
  v instanceof Timestamp ? v.toDate().toISOString() : typeof v === "string" ? v : null;

/** uniqueKeys/{KIND_sha256}: replaces a SQL UNIQUE constraint; the document key is the guarantee. */
export const uniqueKeyId = (kind: "INVITE" | "ALERT_DEDUPE" | "VERIFICATION", value: string) =>
  `${kind}_${createHash("sha256").update(`${kind}:${value}`).digest("hex")}`;

export type Actor = { id: string; name: string; avatarColor: string } | null;

/** groups/{gid}/activity/{aid}, written inside the same transaction as the change it records. */
export function writeActivity(
  tx: Transaction,
  groupId: string,
  entry: {
    actor: Actor;
    action: string;
    message: string;
    entityType?: string | null;
    entityId?: string | null;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
  },
  now: Timestamp,
) {
  const ref = col(`groups/${groupId}/activity`).doc(randomUUID());
  tx.create(ref, {
    actorId: entry.actor?.id ?? null,
    action: entry.action,
    message: entry.message,
    entityType: entry.entityType ?? null,
    entityId: entry.entityId ?? null,
    beforeData: entry.before ?? null,
    afterData: entry.after ?? null,
    createdAt: now,
    schemaVersion: SCHEMA_VERSION,
  });
  return {
    id: ref.id,
    groupId,
    action: entry.action,
    message: entry.message,
    createdAt: now.toDate().toISOString(),
    actor: entry.actor,
  };
}

/**
 * outbox/{eventId}: durable intent to emit a Socket.io event after commit (stage 5 adds
 * the publisher). Duplicate delivery is harmless because clients refetch over REST.
 */
export function queueEvent(
  tx: Transaction,
  event: { eventName: string; groupId?: string | null; userId?: string | null; entityId?: string | null; payload?: Record<string, unknown> },
  now: Timestamp,
) {
  tx.create(col("outbox").doc(randomUUID()), {
    eventName: event.eventName,
    groupId: event.groupId ?? null,
    userId: event.userId ?? null,
    entityId: event.entityId ?? null,
    payload: event.payload ?? {},
    status: "PENDING",
    attempts: 0,
    availableAt: now,
    leaseOwner: null,
    leaseUntil: null,
    lastError: null,
    createdAt: now,
    updatedAt: now,
    schemaVersion: SCHEMA_VERSION,
  });
}
