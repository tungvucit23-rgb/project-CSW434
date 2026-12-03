import { db, one } from "../../db.js";
import { alertView } from "../../store.js";
import { id, iso, json } from "../../utils.js";
import { corroborating, roundCoord } from "./rules.js";
import { QUOTA, QUOTA_WINDOW_MS, REPORT, type WeatherRepository } from "./types.js";

/** Weather storage on SQL/PGlite: the queries previously inline in weather.ts and services.ts. */
export const sqlWeather: WeatherRepository = {
  kind: "sql",

  async latestSnapshot(provider, latitude, longitude) {
    const row = await one<any>(
      "SELECT * FROM weather_snapshots WHERE provider=$1 AND latitude=$2 AND longitude=$3 AND demo_run_id IS NULL ORDER BY fetched_at DESC LIMIT 1",
      [provider, roundCoord(latitude), roundCoord(longitude)],
    );
    return row ? { id: row.id, fetchedAt: iso(row.fetched_at), hours: row.normalized_forecast } : null;
  },

  async saveSnapshot(s) {
    const snapshotId = id(),
      fetchedAt = new Date().toISOString();
    await db.query(
      `INSERT INTO weather_snapshots(id,provider,model_name,latitude,longitude,fetched_at,raw_payload,normalized_forecast)
       VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb)`,
      [snapshotId, s.provider, s.modelName, roundCoord(s.latitude), roundCoord(s.longitude), fetchedAt, json(s.raw), json(s.hours)],
    );
    return { id: snapshotId, fetchedAt, hours: s.hours };
  },

  async reserveQuota(provider, now = new Date()) {
    const limits = QUOTA[provider];
    return db.transaction(async (tx) => {
      // Serialize quota reservations across workers using a row lock on the city record.
      await tx.query("SELECT id FROM cities WHERE id=$1 FOR UPDATE", ["dalat"]);
      const at = (ms: number) => new Date(now.getTime() - ms).toISOString();
      const row = await one<any>(
        `SELECT count(*) FILTER(WHERE requested_at>$2) AS hour,
         count(*) FILTER(WHERE requested_at>$3) AS day,count(*) AS month
         FROM provider_request_log WHERE provider=$1 AND requested_at>$4 AND requested_at<=$5`,
        [provider, at(QUOTA_WINDOW_MS.hour), at(QUOTA_WINDOW_MS.day), at(QUOTA_WINDOW_MS.month), now.toISOString()],
        tx,
      );
      if (Number(row.hour) >= limits.hour || Number(row.day) >= limits.day || Number(row.month) >= limits.month) return false;
      await tx.query("INSERT INTO provider_request_log(provider,requested_at) VALUES($1,$2)", [provider, now.toISOString()]);
      return true;
    });
  },

  async recordCheck(c) {
    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO weather_checks(id,group_id,plan_item_id,target_from,target_to,rule_version,decision,demo_run_id)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
        [c.id, c.groupId, c.planItemId, c.targetFrom, c.targetTo, c.ruleVersion, c.decision, c.demoRunId],
      );
      for (const s of c.sources)
        await tx.query(
          `INSERT INTO weather_check_sources(check_id,provider,snapshot_id,selected_facts,is_usable,is_rain_risk,unusable_reason)
           VALUES($1,$2,$3,$4::jsonb,$5,$6,$7)`,
          [c.id, s.provider, s.snapshotId, json(s.selectedFacts), s.isUsable, s.isRainRisk, s.unusableReason],
        );
      for (const v of c.verifications)
        await tx.query(
          `INSERT INTO forecast_verifications(id,check_id,provider,target_from,target_to,due_at,predicted_rain,demo_run_id)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
          [id(), c.id, v.provider, v.targetFrom, v.targetTo, v.dueAt, v.predictedRain, c.demoRunId],
        );
    });
  },

  async createAlertOnce(a) {
    const existing = await one<any>("SELECT * FROM alerts WHERE dedupe_key=$1", [a.dedupeKey]);
    if (existing) return { alert: alertView(existing), created: false };
    const row = (
      await db.query(
        `INSERT INTO alerts(id,group_id,weather_check_id,dedupe_key,message,demo_run_id)
         VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(dedupe_key) DO NOTHING RETURNING *`,
        [a.id, a.groupId, a.weatherCheckId, a.dedupeKey, a.message, a.demoRunId],
      )
    ).rows[0];
    if (row) return { alert: alertView(row), created: true };
    return { alert: alertView(await one<any>("SELECT * FROM alerts WHERE dedupe_key=$1", [a.dedupeKey])), created: false };
  },

  async setAlertProposal(groupId, alertId, planId) {
    await db.query("UPDATE alerts SET proposal_plan_id=$1 WHERE id=$2 AND group_id=$3", [planId, alertId, groupId]);
  },

  async listAlerts(groupId) {
    return (await db.query("SELECT * FROM alerts WHERE group_id=$1 ORDER BY created_at DESC LIMIT 100", [groupId])).rows.map(alertView);
  },

  async submitRainReport(r, now = new Date()) {
    let verified = r.trustedGps,
      method: "GPS_NEAR_PLACE" | "TWO_DISTINCT_MEMBERS" | null = r.trustedGps ? "GPS_NEAR_PLACE" : null;
    await db.transaction(async (tx) => {
      // Serialize simultaneous reports for one group, so two concurrent first reports
      // can corroborate each other on PostgreSQL as well as on the embedded engine.
      await tx.query("SELECT id FROM groups WHERE id=$1 FOR UPDATE", [r.groupId]);
      const recent = (
        await tx.query(
          `SELECT * FROM rain_reports WHERE group_id=$1 AND user_id<>$2 AND condition=$3
           AND reported_at>$4 AND gps_accuracy_m<=$5`,
          [r.groupId, r.userId, r.condition, new Date(now.getTime() - REPORT.corroborateWindowMs).toISOString(), REPORT.corroborateAccuracyM],
        )
      ).rows.map((x: any) => ({ id: x.id, userId: x.user_id, latitude: x.latitude, longitude: x.longitude, accuracyM: x.gps_accuracy_m, condition: x.condition, demo: !!x.demo_run_id }));
      const matches = corroborating(r, recent);
      if (matches.length) {
        verified = true;
        method = "TWO_DISTINCT_MEMBERS";
        await tx.query(
          "UPDATE rain_reports SET validation_status='VERIFIED',verification_method='TWO_DISTINCT_MEMBERS' WHERE id=ANY($1::text[])",
          [matches.map((m) => m.id)],
        );
      }
      await tx.query(
        `INSERT INTO rain_reports(id,group_id,user_id,latitude,longitude,gps_accuracy_m,reported_at,condition,validation_status,verification_method,demo_run_id)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [r.id, r.groupId, r.userId, r.latitude, r.longitude, r.accuracyM, r.observedAt, r.condition, verified ? "VERIFIED" : "PENDING", method, r.demo ? `demo-report:${r.id}` : null],
      );
    });
    return { verified, method };
  },

  async dueVerifications(now, limit) {
    const rows = (
      await db.query(
        `SELECT v.*,c.group_id,c.plan_item_id FROM forecast_verifications v JOIN weather_checks c ON c.id=v.check_id
         WHERE v.outcome='UNKNOWN' AND v.verified_at IS NULL AND v.target_to+interval '5 minutes'<=$1 AND v.demo_run_id IS NULL
         ORDER BY v.due_at LIMIT $2`,
        [now.toISOString(), limit],
      )
    ).rows;
    return rows.map((v: any) => ({
      id: v.id,
      checkId: v.check_id,
      groupId: v.group_id,
      planItemId: v.plan_item_id,
      provider: v.provider,
      targetFrom: iso(v.target_from),
      targetTo: iso(v.target_to),
      predictedRain: v.predicted_rain,
    }));
  },

  async targetLocation(v) {
    if (!v.planItemId) return null;
    return (
      (await one<any>("SELECT p.latitude,p.longitude FROM places p JOIN plan_items i ON i.place_id=p.id WHERE i.id=$1", [v.planItemId])) ?? null
    );
  },

  async verifiedReports(groupId, from, to) {
    return (
      await db.query(
        "SELECT * FROM rain_reports WHERE group_id=$1 AND validation_status='VERIFIED' AND demo_run_id IS NULL AND reported_at BETWEEN $2 AND $3",
        [groupId, from, to],
      )
    ).rows.map((x: any) => ({ id: x.id, userId: x.user_id, latitude: x.latitude, longitude: x.longitude, accuracyM: x.gps_accuracy_m, condition: x.condition, demo: false, observedAt: iso(x.reported_at) }));
  },

  async finishVerification(vid, result) {
    await db.query(
      "UPDATE forecast_verifications SET observed_rain=$1,outcome=$2,verified_at=now(),evidence=$3::jsonb WHERE id=$4 AND verified_at IS NULL",
      [result.observedRain, result.outcome, json(result.evidence), vid],
    );
  },

  async verificationCounts(groupId) {
    const row = await one<any>(
      `SELECT count(*) AS total,count(*) FILTER(WHERE outcome IN ('TP','TN')) AS correct,
       count(*) FILTER(WHERE outcome IN ('FP','FN')) AS incorrect,count(*) FILTER(WHERE outcome='UNKNOWN') AS unknown
       FROM forecast_verifications v JOIN weather_checks c ON c.id=v.check_id WHERE c.group_id=$1 AND v.provider='CONSENSUS' AND v.demo_run_id IS NULL`,
      [groupId],
    );
    return { total: Number(row.total), correct: Number(row.correct), incorrect: Number(row.incorrect), unknown: Number(row.unknown) };
  },

  /** The SQL server runs one worker process (MVP); duplicates are still stopped by alert dedupe keys. */
  async acquireLease() {
    return 1;
  },
};
