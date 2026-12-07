import { createHash } from "node:crypto";
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import type { Queryable } from "../db.js";
import { dateOnly } from "../utils.js";
import { SCHEMA_VERSION, uniqueKeyId } from "../repositories/firestore/common.js";
import { locationKey, nullsForUndefined, roundCoord } from "../repositories/weather/rules.js";
import { verificationId, RAW_PAYLOAD_BUDGET } from "../repositories/weather/firestore.js";
import { AI_PAYLOAD_BUDGET } from "../repositories/ai/executions.js";
import { majority } from "../repositories/plans/types.js";
import { seedCatalogue } from "./seed-catalogue.js";

/**
 * SQL/PGlite → Firestore migration (DB plan §6, Backend plan stage 9).
 *
 * - Reads every table, validates relationships first and refuses to write if anything is
 *   orphaned or inconsistent (no record is silently dropped or "fixed").
 * - Deterministic document IDs (legacy IDs, natural keys, hashed ordinals), so a re-run
 *   overwrites the same documents instead of creating new versions, votes or notifications.
 * - Writes no outbox events (old notifications are not re-sent) and no credentials:
 *   users/{uid} holds the profile; Firebase Auth accounts are provisioned separately.
 * - Afterwards reads everything back and checks counts and cross-document links.
 */
export type MigrationReport = {
  dryRun: boolean;
  source: Record<string, number>;
  documents: Record<string, number>;
  problems: string[];
  notes: string[];
  manifest: { wishlist: Record<string, string>; forecastVerifications: Record<string, string>; providerRequestLog: Record<string, string> };
  verification?: { missing: string[]; mismatches: string[] };
};

const ts = (v: unknown) => (v == null ? null : Timestamp.fromDate(v instanceof Date ? v : new Date(String(v))));
const plain = (v: unknown) => (v == null ? null : JSON.parse(JSON.stringify(v)));
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
function bounded(value: unknown, budget: number) {
  const text = JSON.stringify(value ?? null);
  if (Buffer.byteLength(text) <= budget) return plain(value);
  return { omitted: true, bytes: Buffer.byteLength(text), sha256: sha(text) };
}
const prefsOf = (p: any) => ({
  categories: Array.isArray(p?.categories) ? p.categories : [],
  environmentPreference: p?.environmentPreference || "ANY",
  travelStyles: Array.isArray(p?.travelStyles) ? p.travelStyles : [],
});

const TABLES = [
  "users", "cities", "places", "groups", "group_members", "wishlist_items", "llm_runs", "plans", "plan_items", "plan_ballots",
  "place_ratings", "comments", "weather_snapshots", "weather_checks", "weather_check_sources", "rain_reports", "forecast_verifications",
  "alerts", "notifications", "activity_logs", "provider_request_log", "personal_itineraries", "group_invitations",
] as const;

export async function migrateCore(db: Queryable, fs: Firestore, options: { dryRun: boolean }): Promise<MigrationReport> {
  const rows = {} as Record<(typeof TABLES)[number], any[]>;
  for (const t of TABLES) rows[t] = (await db.query(`SELECT * FROM ${t}`)).rows;
  const report: MigrationReport = {
    dryRun: options.dryRun,
    source: Object.fromEntries(TABLES.map((t) => [t, rows[t].length])),
    documents: {},
    problems: [],
    notes: [],
    manifest: { wishlist: {}, forecastVerifications: {}, providerRequestLog: {} },
  };
  const has = (list: any[], key = "id") => new Set(list.map((r) => r[key]));
  const users = has(rows.users), groups = has(rows.groups), places = has(rows.places), plans = has(rows.plans);
  const planGroup = new Map(rows.plans.map((p) => [p.id, p.group_id]));
  const problem = (msg: string) => report.problems.push(msg);

  // ---- 1. Validate before any write ----
  for (const m of rows.group_members) {
    if (!groups.has(m.group_id)) problem(`group_members ${m.group_id}/${m.user_id}: group missing`);
    if (!users.has(m.user_id)) problem(`group_members ${m.group_id}/${m.user_id}: user missing`);
  }
  for (const g of rows.groups) {
    const leaders = rows.group_members.filter((m) => m.group_id === g.id && m.role === "LEADER" && m.status === "ACTIVE");
    if (g.dissolved_at) {
      if (rows.group_members.some(m=>m.group_id===g.id && m.status==='ACTIVE')) problem('Dissolved group still has active members: '+g.id);
    } else if (leaders.length !== 1) problem(`groups ${g.id}: ${leaders.length} active leaders (need exactly 1)`);
    if (g.current_plan_id && planGroup.get(g.current_plan_id) !== g.id) problem(`groups ${g.id}: current plan ${g.current_plan_id} missing or in another group`);
  }
  for (const w of rows.wishlist_items) if (!places.has(w.place_id) || !groups.has(w.group_id)) problem(`wishlist_items ${w.id}: place or group missing`);
  for (const i of rows.plan_items) if (!places.has(i.place_id) || !plans.has(i.plan_id)) problem(`plan_items ${i.id}: place or plan missing`);
  for (const b of rows.plan_ballots) if (!users.has(b.user_id) || !plans.has(b.plan_id)) problem(`plan_ballots ${b.plan_id}/${b.user_id}: user or plan missing`);
  for (const p of rows.plans) if (!groups.has(p.group_id)) problem(`plans ${p.id}: group missing`);
  for (const c of rows.comments) if (!!c.place_id === !!c.proposal_plan_id) problem(`comments ${c.id}: needs exactly one of place/plan`);
  for (const n of rows.notifications) if (!users.has(n.user_id)) problem(`notifications ${n.id}: user missing`);
  for (const a of rows.alerts) if (!groups.has(a.group_id)) problem(`alerts ${a.id}: group missing`);
  for (const a of rows.activity_logs) if (!groups.has(a.group_id)) problem(`activity_logs ${a.id}: group missing`);
  const legacyAuth = rows.users.filter((u) => !String(u.password_hash).startsWith("!") && !String(u.email).endsWith("@dichung.demo"));
  if (legacyAuth.length)
    report.notes.push(`${legacyAuth.length} legacy password account(s) need a Firebase Auth account (reset/claim flow, DB plan §6 step 3); passwords are never copied.`);
  report.notes.push("DEMO personas get their Auth emulator account on first custom-token sign-in.");

  // ---- 2. Transform into documents (path → data) ----
  const docs = new Map<string, Record<string, unknown>>();
  const put = (path: string, data: Record<string, unknown>) => docs.set(path, { ...data, schemaVersion: SCHEMA_VERSION });

  for (const u of rows.users)
    put(`users/${u.id}`, { name: u.name, email: String(u.email).toLowerCase().trim(), avatarColor: u.avatar_color, status: "ACTIVE", createdAt: ts(u.created_at), updatedAt: ts(u.updated_at) });

  for (const g of rows.groups) {
    const members = rows.group_members.filter((m) => m.group_id === g.id);
    const active = members.filter((m) => m.status === "ACTIVE");
    const leader = active.find((m) => m.role === "LEADER");
    const versions = rows.plans.filter((p) => p.group_id === g.id).map((p) => Number(p.version_no));
    put(`groups/${g.id}`, {
      name: g.name, cityId: g.city_id, tripDate: dateOnly(g.trip_date), startHour: g.start_hour, endHour: g.end_hour,
      budgetPerPersonVnd: g.budget_per_person_vnd, inviteCode: g.invite_code, inviteExpiresAt: ts(g.invite_expires_at),
      currentPlanId: g.current_plan_id ?? null, mode: g.mode, revision: g.revision, leaderId: leader?.user_id ?? null,
      dissolvedAt:ts(g.dissolved_at), memberCount: active.length, membershipRevision: 1, preferencesRevision: 0,
      nextPlanVersion: (versions.length ? Math.max(...versions) : 0) + 1, createdAt: ts(g.created_at), updatedAt: ts(g.updated_at),
    });
    if (!g.dissolved_at) put(`uniqueKeys/${uniqueKeyId("INVITE", g.invite_code)}`, { kind: "INVITE", targetPath: `groups/${g.id}`, groupId: g.id, expiresAt: ts(g.invite_expires_at), createdAt: ts(g.created_at) });
    for (const m of members) {
      put(`groups/${g.id}/members/${m.user_id}`, { groupId: g.id, userId: m.user_id, role: m.role, status: m.status, joinedAt: ts(m.joined_at), updatedAt: ts(m.joined_at) });
      put(`groups/${g.id}/preferences/${m.user_id}`, { userId: m.user_id, ...prefsOf(m.preferences), updatedAt: ts(m.joined_at) });
    }
  }
  for (const p of rows.personal_itineraries) {
    if (!users.has(p.owner_id) || p.document?.id!==p.id || p.document?.revision!==p.revision) problem('Invalid personal itinerary owner or revision: '+p.id);
    else put('users/'+p.owner_id+'/personalItineraries/'+p.id,plain(p.document));
  }
  for (const i of rows.group_invitations) {
    const group=rows.groups.find(g=>g.id===i.group_id);
    if (!group || group.dissolved_at || !users.has(i.user_id)) problem('Invalid invitation: '+i.group_id+'/'+i.user_id);
    else put('groups/'+i.group_id+'/invitations/'+i.user_id,{groupId:i.group_id,userId:i.user_id,groupName:group.name});
  }
  const ratingTotals = new Map<string, { cityId: string; sum: number; count: number }>();
  const placeCities = new Map(rows.places.map(place => [place.id, place.city_id]));
  for (const rating of rows.place_ratings) {
    const cityId = placeCities.get(rating.place_id);
    const stars = Number(rating.stars);
    if (!groups.has(rating.group_id) || !users.has(rating.user_id) || !cityId || !Number.isInteger(stars) || stars < 1 || stars > 5) {
      problem("place_ratings: invalid reference or score");
      continue;
    }
    const path = `groups/${rating.group_id}/placeRatings/${rating.place_id}`;
    const total = ratingTotals.get(path) ?? { cityId, sum: 0, count: 0 };
    total.sum += stars;
    total.count++;
    ratingTotals.set(path, total);
    put(`${path}/votes/${rating.user_id}`, { stars, updatedAt: ts(rating.updated_at) });
  }
  for (const [path, total] of ratingTotals) put(path, total);

  for (const w of rows.wishlist_items) {
    put(`groups/${w.group_id}/wishlist/${w.place_id}`, { placeId: w.place_id, addedBy: w.added_by, note: w.note ?? "", createdAt: ts(w.created_at) });
    report.manifest.wishlist[w.id] = `groups/${w.group_id}/wishlist/${w.place_id}`;
  }
  for (const p of rows.plans) {
    const items = rows.plan_items.filter((i) => i.plan_id === p.id).sort((a, b) => a.position - b.position);
    const ballots = rows.plan_ballots.filter((b) => b.plan_id === p.id);
    put(`plans/${p.id}`, {
      groupId: p.group_id, version: p.version_no, basePlanId: p.base_plan_id ?? null, kind: p.kind, status: p.status, engine: p.engine,
      demo: !!p.demo, summary: p.summary, constraints: plain(p.constraints_json) ?? {},
      items: items.map((i) => ({ id: i.id, placeId: i.place_id, position: i.position, startTime: ts(i.starts_at), endTime: ts(i.ends_at), travelMin: i.travel_from_prev_min, costVnd: i.estimated_cost_vnd, reason: i.reason, factIds: plain(i.fact_refs) ?? [] })),
      // Counters are derived from the ballots, which stay the source of truth.
      eligibleCount: ballots.length, requiredYesVotes: majority(ballots.length),
      yesVotes: ballots.filter((b) => b.choice === "YES").length, noVotes: ballots.filter((b) => b.choice === "NO").length,
      createdBy: p.created_by, llmRunId: p.llm_run_id ?? null, weatherCheckId: p.weather_check_id ?? null, demoRunId: p.demo_run_id ?? null,
      deadline: ts(p.vote_deadline), createdAt: ts(p.created_at), updatedAt: ts(p.created_at),
    });
    // Every ballot, including choice=null: the electorate is part of the record.
    for (const b of ballots)
      put(`plans/${p.id}/votes/${b.user_id}`, { groupId: p.group_id, userId: b.user_id, choice: b.choice ?? null, votedAt: ts(b.voted_at), eligibleAt: ts(p.created_at) });
  }
  for (const c of rows.comments)
    put(`comments/${c.id}`, { groupId: c.group_id, userId: c.author_id, placeId: c.place_id ?? null, planId: c.proposal_plan_id ?? null, content: c.content, createdAt: ts(c.created_at), editedAt: ts(c.edited_at), deletedAt: ts(c.deleted_at) });
  for (const n of rows.notifications)
    put(`users/${n.user_id}/notifications/${n.id}`, { userId: n.user_id, groupId: n.group_id ?? null, title: n.title, message: n.message, type: n.type, planId: n.plan_id ?? null, alertId: n.alert_id ?? null, payload: plain(n.payload) ?? {}, readAt: ts(n.read_at), createdAt: ts(n.created_at) });
  for (const a of rows.activity_logs)
    put(`groups/${a.group_id}/activity/${a.id}`, { actorId: a.actor_id ?? null, action: a.action, message: a.message, entityType: a.entity_type ?? null, entityId: a.entity_id ?? null, beforeData: plain(a.before_data), afterData: plain(a.after_data), createdAt: ts(a.created_at) });
  for (const a of rows.alerts) {
    put(`groups/${a.group_id}/alerts/${a.id}`, { groupId: a.group_id, weatherCheckId: a.weather_check_id ?? null, planId: a.proposal_plan_id ?? null, dedupeKey: a.dedupe_key, status: a.status, message: a.message, demoRunId: a.demo_run_id ?? null, createdAt: ts(a.created_at) });
    put(`uniqueKeys/${uniqueKeyId("ALERT_DEDUPE", a.dedupe_key)}`, { kind: "ALERT_DEDUPE", targetPath: `groups/${a.group_id}/alerts/${a.id}`, groupId: a.group_id, expiresAt: null, createdAt: ts(a.created_at) });
  }
  for (const s of rows.weather_snapshots) {
    const rawText = JSON.stringify(s.raw_payload ?? {});
    put(`weatherSnapshots/${s.id}`, {
      provider: s.provider, modelName: s.model_name ?? null, latitude: roundCoord(s.latitude), longitude: roundCoord(s.longitude),
      locationKey: locationKey(s.latitude, s.longitude), fetchedAt: ts(s.fetched_at), issuedAt: ts(s.issued_at),
      normalizedForecast: (plain(s.normalized_forecast) ?? []).map((h: any) => nullsForUndefined(h)),
      ...(Buffer.byteLength(rawText) <= RAW_PAYLOAD_BUDGET ? { rawPayload: JSON.parse(rawText) } : {}),
      payloadSha256: sha(rawText), demoRunId: s.demo_run_id ?? null,
    });
  }
  for (const c of rows.weather_checks) {
    const sources = rows.weather_check_sources.filter((s) => s.check_id === c.id);
    put(`weatherChecks/${c.id}`, {
      groupId: c.group_id, planItemId: c.plan_item_id ?? null, targetFrom: ts(c.target_from), targetTo: ts(c.target_to), checkedAt: ts(c.checked_at),
      ruleVersion: c.rule_version, decision: c.decision, demoRunId: c.demo_run_id ?? null,
      sources: Object.fromEntries(sources.map((s) => [s.provider, { snapshotId: s.snapshot_id ?? null, selectedFacts: plain(s.selected_facts) ?? {}, isUsable: s.is_usable, isRainRisk: s.is_rain_risk, unusableReason: s.unusable_reason ?? null }])),
    });
  }
  for (const v of rows.forecast_verifications) {
    const docId = verificationId(v.check_id, v.provider);
    report.manifest.forecastVerifications[v.id] = docId;
    put(`forecastVerifications/${docId}`, {
      checkId: v.check_id, provider: v.provider, targetFrom: ts(v.target_from), targetTo: ts(v.target_to), dueAt: ts(v.due_at), verifiedAt: ts(v.verified_at),
      predictedRain: v.predicted_rain ?? null, observedRain: v.observed_rain ?? null, evidence: plain(v.evidence) ?? {}, outcome: v.outcome, demoRunId: v.demo_run_id ?? null,
    });
  }
  for (const r of rows.rain_reports)
    // Validation status is kept as it was: never upgraded to VERIFIED by the import.
    put(`rainReports/${r.id}`, { groupId: r.group_id, userId: r.user_id, latitude: r.latitude, longitude: r.longitude, accuracyM: r.gps_accuracy_m, reportedAt: ts(r.reported_at), condition: r.condition, validationStatus: r.validation_status, verificationMethod: r.verification_method ?? null, demoRunId: r.demo_run_id ?? null, createdAt: ts(r.created_at) });
  for (const l of rows.llm_runs)
    put(`aiExecutions/${l.id}`, {
      groupId: l.group_id ?? null, userId: null, task: l.task, model: l.model ?? null, promptVersion: l.prompt_version,
      inputFacts: bounded(l.input_json, AI_PAYLOAD_BUDGET), output: l.output_json == null ? null : bounded(l.output_json, AI_PAYLOAD_BUDGET),
      validationErrors: plain(l.validation_errors) ?? [], attemptNo: l.attempt_no, status: l.status, engine: "LLM", demoRunId: l.demo_run_id ?? null, createdAt: ts(l.created_at),
    });
  // provider_request_log has no key: ID = hash(provider, time, ordinal among identical rows).
  const seen = new Map<string, number>();
  for (const q of [...rows.provider_request_log].sort((a, b) => String(a.provider).localeCompare(String(b.provider)) || new Date(a.requested_at).getTime() - new Date(b.requested_at).getTime())) {
    const at = new Date(q.requested_at).toISOString();
    const base = `${q.provider}|${at}`;
    const ordinal = (seen.get(base) ?? 0) + 1;
    seen.set(base, ordinal);
    const docId = `legacy-${sha(`${base}|${ordinal}`).slice(0, 32)}`;
    report.manifest.providerRequestLog[`${base}|${ordinal}`] = docId;
    put(`providerRequestLog/${docId}`, { provider: q.provider, requestedAt: ts(at), expiresAt: Timestamp.fromMillis(new Date(at).getTime() + 32 * 86400_000) });
  }
  for (const path of docs.keys()) {
    const top = path.split("/").slice(0, -1).map((part, i) => i % 2 ? "*" : part).join("/");
    report.documents[top] = (report.documents[top] ?? 0) + 1;
  }
  if (options.dryRun || report.problems.length) return report;

  // ---- 3. Write: catalogue first (keeps operator-maintained places), then everything else ----
  const catalogue = await seedCatalogue(fs, rows.cities, rows.places);
  report.notes.push(`catalogue: ${JSON.stringify(catalogue)}`);
  const writer = fs.bulkWriter();
  writer.onWriteError((e) => e.failedAttempts < 5);
  for (const [path, data] of docs) void writer.set(fs.doc(path), data);
  await writer.close();

  // ---- 4. Verify: every document exists, counters and links agree ----
  const missing: string[] = [], mismatches: string[] = [];
  const paths = [...docs.keys()];
  for (let i = 0; i < paths.length; i += 300) {
    const snaps = await fs.getAll(...paths.slice(i, i + 300).map((p) => fs.doc(p)));
    for (const s of snaps) if (!s.exists) missing.push(s.ref.path);
  }
  for (const g of rows.groups) {
    const doc = (await fs.doc(`groups/${g.id}`).get()).data();
    if (doc?.currentPlanId) {
      const plan = (await fs.doc(`plans/${doc.currentPlanId}`).get()).data();
      if (plan?.groupId !== g.id) mismatches.push(`groups/${g.id}: current plan not in group`);
    }
  }
  for (const p of rows.plans) {
    const doc = (await fs.doc(`plans/${p.id}`).get()).data()!;
    const votes = await fs.collection(`plans/${p.id}/votes`).get();
    if (votes.size !== doc.eligibleCount) mismatches.push(`plans/${p.id}: ${votes.size} ballots vs eligibleCount ${doc.eligibleCount}`);
    const yes = votes.docs.filter((v) => v.get("choice") === "YES").length;
    if (yes !== doc.yesVotes) mismatches.push(`plans/${p.id}: yesVotes ${doc.yesVotes} vs ballots ${yes}`);
  }
  report.verification = { missing, mismatches };
  return report;
}
