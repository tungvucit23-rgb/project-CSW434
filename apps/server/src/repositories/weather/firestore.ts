import { createHash, randomUUID } from "node:crypto";
import { FieldPath, Timestamp, type DocumentData } from "firebase-admin/firestore";
import { firestore } from "../../firebase/admin.js";
import { col, queueEvent, SCHEMA_VERSION, toIso, uniqueKeyId } from "../firestore/common.js";
import { corroborating, locationKey, nullsForUndefined, roundCoord } from "./rules.js";
import { QUOTA, QUOTA_WINDOW_MS, REPORT, type AlertDto, type RainReportRow, type WeatherRepository } from "./types.js";

/**
 * Weather storage on Firestore (Backend plan stage 7, DB plan §12–16, 19–21, 23).
 * Network I/O never happens inside a transaction: callers fetch first, then persist.
 */
const TX = { maxAttempts: 10 };
const ts = (isoTime: string) => Timestamp.fromDate(new Date(isoTime));
/** Raw provider payloads above this size keep only their checksum (document limit 1 MiB). */
export const RAW_PAYLOAD_BUDGET = 400_000;
/** Document ID of a verification sample: natural key check + provider (DB plan §16). */
export const verificationId = (checkId: string, provider: string) => `${checkId}_${provider}`;

const alertDto = (id: string, a: DocumentData): AlertDto => ({
  id,
  groupId: a.groupId,
  message: a.message,
  demo: !!a.demoRunId,
  planId: a.planId ?? null,
  createdAt: toIso(a.createdAt)!,
  status: a.status,
});
const reportRow = (id: string, r: DocumentData): RainReportRow => ({
  id,
  userId: r.userId,
  latitude: r.latitude,
  longitude: r.longitude,
  accuracyM: r.accuracyM,
  condition: r.condition,
  demo: !!r.demoRunId,
});

export const firestoreWeather: WeatherRepository = {
  kind: "firestore",

  async latestSnapshot(provider, latitude, longitude) {
    // Index I8: provider, locationKey, demoRunId, fetchedAt DESC.
    const snap = await col("weatherSnapshots")
      .where("provider", "==", provider)
      .where("locationKey", "==", locationKey(latitude, longitude))
      .where("demoRunId", "==", null)
      .orderBy("fetchedAt", "desc")
      .limit(1)
      .get();
    const doc = snap.docs[0];
    return doc ? { id: doc.id, fetchedAt: toIso(doc.get("fetchedAt"))!, hours: doc.get("normalizedForecast") } : null;
  },

  async saveSnapshot(s) {
    const ref = col("weatherSnapshots").doc(randomUUID());
    const fetchedAt = Timestamp.now();
    const rawText = JSON.stringify(s.raw ?? {});
    const hours = s.hours.map((h) => nullsForUndefined(h));
    await ref.create({
      provider: s.provider,
      modelName: s.modelName,
      latitude: roundCoord(s.latitude),
      longitude: roundCoord(s.longitude),
      locationKey: locationKey(s.latitude, s.longitude),
      fetchedAt,
      issuedAt: null,
      normalizedForecast: hours,
      // Small payloads are kept; larger ones keep the checksum only (no archive storage yet).
      ...(Buffer.byteLength(rawText) <= RAW_PAYLOAD_BUDGET ? { rawPayload: JSON.parse(rawText) } : {}),
      payloadSha256: createHash("sha256").update(rawText).digest("hex"),
      demoRunId: null,
      schemaVersion: SCHEMA_VERSION,
    });
    return { id: ref.id, fetchedAt: fetchedAt.toDate().toISOString(), hours };
  },

  async reserveQuota(provider, now = new Date()) {
    const limits = QUOTA[provider];
    const lockRef = col("quotaLocks").doc(provider);
    const at = (ms: number) => Timestamp.fromMillis(now.getTime() - ms);
    // Index I12: provider, requestedAt. The lock document serializes reservations even
    // when the window queries return nothing.
    const window = (ms: number) =>
      col("providerRequestLog").where("provider", "==", provider).where("requestedAt", ">", at(ms)).where("requestedAt", "<=", Timestamp.fromDate(now)).count();
    return firestore().runTransaction(async (tx) => {
      const lock = await tx.get(lockRef);
      const [hour, day, month] = await Promise.all([tx.get(window(QUOTA_WINDOW_MS.hour)), tx.get(window(QUOTA_WINDOW_MS.day)), tx.get(window(QUOTA_WINDOW_MS.month))]);
      if (hour.data().count >= limits.hour || day.data().count >= limits.day || month.data().count >= limits.month) return false;
      const requestedAt = Timestamp.fromDate(now);
      tx.create(col("providerRequestLog").doc(randomUUID()), {
        provider,
        requestedAt,
        expiresAt: Timestamp.fromMillis(now.getTime() + QUOTA_WINDOW_MS.month + 86400_000),
        schemaVersion: SCHEMA_VERSION,
      });
      tx.set(lockRef, { provider, revision: Number(lock.get("revision") ?? 0) + 1, updatedAt: requestedAt, schemaVersion: SCHEMA_VERSION });
      return true;
    }, TX);
  },

  async recordCheck(c) {
    const batch = firestore().batch();
    const checkedAt = Timestamp.now();
    batch.create(col("weatherChecks").doc(c.id), {
      groupId: c.groupId,
      planItemId: c.planItemId,
      targetFrom: ts(c.targetFrom),
      targetTo: ts(c.targetTo),
      checkedAt,
      ruleVersion: c.ruleVersion,
      decision: c.decision,
      // Provider names contain dots, so the map is written whole, never by dotted path.
      sources: Object.fromEntries(
        c.sources.map((s) => [
          s.provider,
          { snapshotId: s.snapshotId, selectedFacts: nullsForUndefined(s.selectedFacts), isUsable: s.isUsable, isRainRisk: s.isRainRisk, unusableReason: s.unusableReason },
        ]),
      ),
      demoRunId: c.demoRunId,
      schemaVersion: SCHEMA_VERSION,
    });
    for (const v of c.verifications)
      batch.create(col("forecastVerifications").doc(verificationId(c.id, v.provider)), {
        checkId: c.id,
        provider: v.provider,
        targetFrom: ts(v.targetFrom),
        targetTo: ts(v.targetTo),
        dueAt: ts(v.dueAt),
        verifiedAt: null,
        predictedRain: v.predictedRain,
        observedRain: null,
        evidence: {},
        outcome: "UNKNOWN",
        demoRunId: c.demoRunId,
        schemaVersion: SCHEMA_VERSION,
      });
    await batch.commit(); // one atomic write: check, facts and samples
  },

  async createAlertOnce(a) {
    const keyRef = col("uniqueKeys").doc(uniqueKeyId("ALERT_DEDUPE", a.dedupeKey));
    const alertRef = col(`groups/${a.groupId}/alerts`).doc(a.id);
    return firestore().runTransaction(async (tx) => {
      const key = await tx.get(keyRef);
      if (key.exists) {
        const existing = await tx.get(firestore().doc(key.get("targetPath")));
        return { alert: alertDto(existing.id, existing.data()!), created: false };
      }
      const now = Timestamp.now();
      const doc = { groupId: a.groupId, weatherCheckId: a.weatherCheckId, planId: null, dedupeKey: a.dedupeKey, status: "OPEN", message: a.message, demoRunId: a.demoRunId, createdAt: now, schemaVersion: SCHEMA_VERSION };
      tx.create(alertRef, doc);
      tx.create(keyRef, { kind: "ALERT_DEDUPE", targetPath: alertRef.path, groupId: a.groupId, expiresAt: null, createdAt: now, schemaVersion: SCHEMA_VERSION });
      queueEvent(tx, { eventName: "alert:created", groupId: a.groupId, entityId: a.id, payload: { id: a.id } }, now);
      return { alert: alertDto(a.id, doc), created: true };
    }, TX);
  },

  async setAlertProposal(groupId, alertId, planId) {
    await col(`groups/${groupId}/alerts`).doc(alertId).update({ planId });
  },

  async listAlerts(groupId) {
    const snap = await col(`groups/${groupId}/alerts`).orderBy("createdAt", "desc").orderBy(FieldPath.documentId(), "desc").limit(100).get();
    return snap.docs.map((d) => alertDto(d.id, d.data()));
  },

  async submitRainReport(r, now = new Date()) {
    const groupRef = col("groups").doc(r.groupId);
    const reportRef = col("rainReports").doc(r.id);
    return firestore().runTransaction(async (tx) => {
      // Reading and touching the group document serializes reports of one group, so two
      // simultaneous first reports still corroborate each other (like the SQL row lock).
      await tx.get(groupRef);
      // Index I10: groupId, reportedAt.
      const recent = await tx.get(
        col("rainReports").where("groupId", "==", r.groupId).where("reportedAt", ">", Timestamp.fromMillis(now.getTime() - REPORT.corroborateWindowMs)),
      );
      const matches = corroborating(r, recent.docs.map((d) => reportRow(d.id, d.data())));
      let verified = r.trustedGps,
        method: "GPS_NEAR_PLACE" | "TWO_DISTINCT_MEMBERS" | null = r.trustedGps ? "GPS_NEAR_PLACE" : null;
      if (matches.length) {
        verified = true;
        method = "TWO_DISTINCT_MEMBERS";
        for (const m of matches) tx.update(col("rainReports").doc(m.id), { validationStatus: "VERIFIED", verificationMethod: "TWO_DISTINCT_MEMBERS" });
      }
      const createdAt = Timestamp.fromDate(now);
      tx.create(reportRef, {
        groupId: r.groupId,
        userId: r.userId,
        latitude: r.latitude,
        longitude: r.longitude,
        accuracyM: r.accuracyM,
        reportedAt: ts(r.observedAt),
        condition: r.condition,
        validationStatus: verified ? "VERIFIED" : "PENDING",
        verificationMethod: method,
        demoRunId: r.demo ? `demo-report:${r.id}` : null,
        createdAt,
        schemaVersion: SCHEMA_VERSION,
      });
      tx.set(groupRef, {}, { merge: true });
      queueEvent(tx, { eventName: "weather:updated", groupId: r.groupId, entityId: r.id, payload: { reportId: r.id, verified } }, createdAt);
      return { verified, method };
    }, TX);
  },

  async dueVerifications(now, limit) {
    // A sample is due when targetTo + 5 min <= now; targetTo = dueAt + 5 min, so dueAt <= now - 10 min.
    // Index I11: outcome, verifiedAt, demoRunId, dueAt (finalized UNKNOWN samples drop out).
    const snap = await col("forecastVerifications")
      .where("outcome", "==", "UNKNOWN")
      .where("verifiedAt", "==", null)
      .where("demoRunId", "==", null)
      .where("dueAt", "<=", Timestamp.fromMillis(now.getTime() - 10 * 60_000))
      .orderBy("dueAt")
      .limit(limit)
      .get();
    const ready = snap.docs.filter((d) => (d.get("targetTo") as Timestamp).toMillis() + 5 * 60_000 <= now.getTime());
    const checkIds = [...new Set(ready.map((d) => d.get("checkId") as string))];
    const checks = checkIds.length ? await firestore().getAll(...checkIds.map((cid) => col("weatherChecks").doc(cid))) : [];
    const byId = new Map(checks.filter((c) => c.exists).map((c) => [c.id, c]));
    return ready.flatMap((d) => {
      const check = byId.get(d.get("checkId"));
      if (!check) return [];
      return [{
        id: d.id,
        checkId: d.get("checkId"),
        groupId: check.get("groupId"),
        planItemId: check.get("planItemId") ?? null,
        provider: d.get("provider"),
        targetFrom: toIso(d.get("targetFrom"))!,
        targetTo: toIso(d.get("targetTo"))!,
        predictedRain: d.get("predictedRain") ?? null,
      }];
    });
  },

  async targetLocation(v) {
    if (!v.planItemId) return null;
    // Plans keep their items inside plans/{pid}.items (DB plan §8); a group has few plans.
    const plans = await col("plans").where("groupId", "==", v.groupId).get();
    const item = plans.docs.flatMap((p) => (p.get("items") as any[] | undefined) ?? []).find((i) => i?.id === v.planItemId);
    if (!item?.placeId) return null;
    const place = await col("places").doc(item.placeId).get();
    return place.exists ? { latitude: place.get("latitude"), longitude: place.get("longitude") } : null;
  },

  async verifiedReports(groupId, from, to) {
    const snap = await col("rainReports").where("groupId", "==", groupId).where("reportedAt", ">=", ts(from)).where("reportedAt", "<=", ts(to)).get();
    return snap.docs
      .filter((d) => d.get("validationStatus") === "VERIFIED" && d.get("demoRunId") === null)
      .map((d) => ({ ...reportRow(d.id, d.data()), observedAt: toIso(d.get("reportedAt"))! }));
  },

  async finishVerification(vid, result) {
    const ref = col("forecastVerifications").doc(vid);
    await firestore().runTransaction(async (tx) => {
      const v = await tx.get(ref);
      if (!v.exists || v.get("verifiedAt") !== null) return; // another worker finished it
      tx.update(ref, { observedRain: result.observedRain, outcome: result.outcome, verifiedAt: Timestamp.now(), evidence: result.evidence });
    }, TX);
  },

  async verificationCounts(groupId) {
    // Index I9: groupId, checkedAt. Verification samples are read by natural key.
    const checks = await col("weatherChecks").where("groupId", "==", groupId).where("demoRunId", "==", null).select().get();
    const counts = { total: 0, correct: 0, incorrect: 0, unknown: 0 };
    for (let i = 0; i < checks.docs.length; i += 300) {
      const refs = checks.docs.slice(i, i + 300).map((c) => col("forecastVerifications").doc(verificationId(c.id, "CONSENSUS")));
      for (const v of await firestore().getAll(...refs)) {
        if (!v.exists || v.get("demoRunId") !== null) continue;
        counts.total++;
        const outcome = v.get("outcome");
        if (outcome === "TP" || outcome === "TN") counts.correct++;
        else if (outcome === "FP" || outcome === "FN") counts.incorrect++;
        else counts.unknown++;
      }
    }
    return counts;
  },

  async acquireLease(jobKey, owner, ttlMs, now = new Date()) {
    const ref = col("workerLeases").doc(jobKey);
    return firestore().runTransaction(async (tx) => {
      const lease = await tx.get(ref);
      const at = Timestamp.fromDate(now);
      const held = lease.exists && lease.get("owner") !== owner && (lease.get("expiresAt") as Timestamp).toMillis() > now.getTime();
      if (held) return null;
      // A new owner gets a higher fencing token; the same owner renews and keeps its token.
      const token = lease.exists && lease.get("owner") === owner ? Number(lease.get("fencingToken")) : Number(lease.get("fencingToken") ?? 0) + 1;
      tx.set(ref, { owner, fencingToken: token, expiresAt: Timestamp.fromMillis(now.getTime() + ttlMs), heartbeatAt: at, updatedAt: at, schemaVersion: SCHEMA_VERSION });
      return token;
    }, TX);
  },
};
