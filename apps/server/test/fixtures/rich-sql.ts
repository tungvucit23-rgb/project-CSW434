/**
 * Fills every SQL table with data produced by the real features (not hand-written rows where
 * a feature exists), so migration tests cover realistic shapes. Call after db.migrate() + seed().
 */
import { db, one } from "../../src/db.js";
import { membership } from "../../src/auth.js";
import { checkWeather, generatePlan, rainReport, vote } from "../../src/services.js";
import { sqlCollaboration } from "../../src/repositories/collaboration/sql.js";
import { sqlAiExecutions } from "../../src/repositories/ai/executions.js";

export async function buildRichSqlData() {
  const G = "demo-group";
  const personalId='c78dd5ff-12d1-4364-bd55-5e2bd6f82699';
  await db.query('INSERT INTO personal_itineraries(id,owner_id,revision,document) VALUES($1,$2,1,$3)',[personalId,'demo-member',JSON.stringify({id:personalId,revision:1,name:'QA riêng',items:[]})]);
  // A new plan, applied by majority.
  const plan = await generatePlan(G, "demo-leader", "demo", "INITIAL", undefined, { skipNotify: true });
  await vote(plan.id, "demo-leader", "YES");
  await vote(plan.id, "demo-member", "YES");
  // Collaboration.
  const wish = await sqlCollaboration.wishlist(G, "demo-member");
  await db.query("INSERT INTO place_ratings (group_id,place_id,user_id,stars) VALUES ($1,$2,$3,5),($1,$2,$4,3)", [G, wish[0].id, "demo-member", "demo-leader"]);
  await sqlCollaboration.setWishlistNote(G, "demo-member", wish[0].id, "Đi sớm");
  await sqlCollaboration.createComment(G, "demo-member", { planId: plan.id }, "Phương án ổn");
  const deleted = await sqlCollaboration.createComment(G, "demo-third", { placeId: wish[0].id }, "Sẽ xóa");
  await sqlCollaboration.deleteComment(deleted.comment.id, "demo-third");
  // Weather: simulated rain → check, provider facts, samples, alert, RAIN_CHANGE proposal, notifications.
  await checkWeather(G, "demo-leader", "demo", true);
  const group = await membership(G, "demo-member");
  const place = (await sqlCollaboration.wishlistPlaceRows(G))[0];
  await rainReport(group, "demo-member", { latitude: place.latitude, longitude: place.longitude, accuracyM: 30, condition: "RAIN" });
  // Rows the demo path never writes: one LLM run, one live snapshot, request log with identical times.
  await sqlAiExecutions.record({ id: "run-1", groupId: G, userId: null, task: "INITIAL", model: "gpt-test", promptVersion: "planner-v1", inputFacts: { a: 1 }, output: { b: 2 }, validationErrors: [], attemptNo: 1, status: "VALID", engine: "LLM", demoRunId: null });
  await db.query(
    "INSERT INTO weather_snapshots(id,provider,model_name,latitude,longitude,fetched_at,raw_payload,normalized_forecast) VALUES('snap-1','Open-Meteo','best_match',11.940,108.458,now(),$1::jsonb,$2::jsonb)",
    [JSON.stringify({ hourly: { time: [] } }), JSON.stringify([{ time: new Date().toISOString(), rainMmH: null, probabilityPct: 40 }])],
  );
  await db.query("INSERT INTO provider_request_log(provider,requested_at) VALUES('Open-Meteo','2026-12-01T00:00:00Z'),('Open-Meteo','2026-12-01T00:00:00Z'),('WeatherAPI',now())");
  const n = await one<any>("SELECT id FROM notifications WHERE user_id='demo-member' ORDER BY created_at LIMIT 1");
  if (n) await sqlCollaboration.markNotificationRead("demo-member", n.id);
  return { planId: plan.id };
}

export const TABLE_COUNTS = async () =>
  Object.fromEntries(
    await Promise.all(
      ["place_ratings", "plans", "plan_ballots", "comments", "weather_checks", "weather_check_sources", "forecast_verifications", "alerts", "notifications", "rain_reports", "llm_runs", "weather_snapshots", "provider_request_log", "activity_logs"].map(
        async (t) => [t, (await one<any>(`SELECT count(*)::int AS n FROM ${t}`)).n],
      ),
    ),
  );
