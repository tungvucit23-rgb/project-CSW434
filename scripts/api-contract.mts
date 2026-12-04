/**
 * npm run test:api-contract                 (SQL backend)
 * firebase emulators:exec --only firestore,auth --project demo-di-chung "npm run test:api-contract:firebase"
 *
 * Backend plan stage 9 step 2: every operation in the mobile manifest
 * (apps/mobile/src/api/contracts/endpoints.ts) is called against a real server, and each
 * response must match the type the app compiles against (apps/mobile/src/types.ts):
 * enums, null vs missing, ISO date strings, YYYY-MM-DD trip dates and caller-specific fields.
 * Errors must use a status listed for that endpoint and the {error, code?} shape.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { endpointContracts } from "../apps/mobile/src/api/contracts/endpoints.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const firestoreMode = process.argv.includes("--firestore");
const port = Number(process.env.CONTRACT_PORT || 4200);
const base = `http://127.0.0.1:${port}/api`;
const artifactDir = path.join(root, "artifacts");
await mkdir(artifactDir, { recursive: true });

// ---------- Schemas (transcribed from apps/mobile/src/types.ts) ----------
const iso = z.iso.datetime({ offset: true });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const nullable = <T extends z.ZodType>(t: T) => t.nullable();
const User = z.object({ id: z.string().min(1), name: z.string(), email: z.string(), avatarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/) });
const City = z.object({ id: z.string(), name: z.string(), latitude: z.number(), longitude: z.number(), imageUrl: z.string() });
const Place = z.object({
  id: z.string(), cityId: z.string(), name: z.string(), category: z.string(), environment: z.enum(["INDOOR", "OUTDOOR"]),
  latitude: z.number(), longitude: z.number(), priceVnd: z.number(), durationMin: z.number(), openHour: z.number(), closeHour: z.number(),
  imageUrl: z.string(), description: z.string(), dataQuality: z.string().optional(), geographyVerified: z.boolean().optional(),
  sourceUrl: z.string().optional(), note: z.string().optional(),
  visitorInfo: z.object({ entranceFeeVnd: nullable(z.number()), openingHours: nullable(z.string()), visitDurationMin: nullable(z.number()), environmentEstimated: z.boolean(), verifiedAt: nullable(z.string()) }).optional(),
});
const WishlistPlace = Place.extend({ note: z.string() });
const Role = z.enum(["LEADER", "MEMBER"]);
const Group = z.object({
  id: z.string(), name: z.string(), cityId: z.string(), cityName: z.string(), tripDate: day, startHour: z.number().int(), endHour: z.number().int(),
  budgetPerPersonVnd: z.number().int(), inviteCode: z.string(), currentPlanId: nullable(z.string()), memberCount: z.number().int().min(1),
  role: Role, mode: z.enum(["DEMO", "LIVE"]), revision: z.number().int().min(1),
});
const Member = User.extend({ role: Role });
const Choice = nullable(z.enum(["YES", "NO"]));
const PlanItem = z.object({ id: z.string(), placeId: z.string(), place: Place, position: z.number().int(), startTime: iso, endTime: iso, travelMin: z.number(), costVnd: z.number(), reason: z.string(), factIds: z.array(z.string()) });
const Plan = z.object({
  id: z.string(), groupId: z.string(),
  tripContext: z.object({ cityId: z.string(), tripDate: day, startHour: z.number(), endHour: z.number(), budgetPerPersonVnd: z.number() }).optional(),
  totalDurationMin: z.number().optional(), totalTravelMin: z.number().optional(), unknownCostCount: z.number().optional(),
  route: z.object({ kind: z.literal("STRAIGHT_LINE"), straightLineKm: z.number(), unmappedPlaceIds: z.array(z.string()), travelTimePolicy: z.string() }).optional(),
  version: z.number().int().min(1), basePlanId: nullable(z.string()), kind: z.enum(["INITIAL", "RAIN_CHANGE", "MANUAL_CHANGE"]),
  status: z.enum(["DRAFT", "VOTING", "APPROVED", "REJECTED", "EXPIRED", "STALE"]), engine: z.enum(["LLM", "RULE_BASED"]), demo: z.boolean(),
  summary: z.string(), items: z.array(PlanItem), totalCostVnd: z.number(), yesVotes: z.number().int().min(0), noVotes: z.number().int().min(0),
  eligibleCount: z.number().int().min(0), requiredYesVotes: z.number().int(), myVote: Choice,
  ballots: z.array(z.object({ userId: z.string(), name: z.string(), avatarColor: z.string(), choice: Choice, votedAt: nullable(iso) })).optional(),
  deadline: iso, createdAt: iso,
}).refine((p) => p.yesVotes + p.noVotes <= p.eligibleCount && p.requiredYesVotes === Math.floor(p.eligibleCount / 2) + 1, "vote counters consistent");
const GroupDetail = z.object({ group: Group, members: z.array(Member), wishlist: z.array(WishlistPlace), plans: z.array(Plan), currentPlan: nullable(Plan) });
const Preferences = z.object({ categories: z.array(z.string()), environmentPreference: z.enum(["ANY", "INDOOR", "OUTDOOR"]), travelStyles: z.array(z.string()) });
const Comment = z.object({ id: z.string(), groupId: z.string(), userId: z.string(), userName: z.string(), avatarColor: z.string(), placeId: nullable(z.string()), planId: nullable(z.string()), content: z.string(), createdAt: iso, editedAt: nullable(iso) });
const Condition = z.enum(["CLEAR", "PARTLY_CLOUDY", "CLOUDY", "FOG", "DRIZZLE", "RAIN", "HEAVY_RAIN", "THUNDERSTORM", "SNOW"]);
const WeatherSummary = z.object({
  demo: z.boolean(), fetchedAt: iso,
  providers: z.array(z.object({ provider: z.string(), status: z.enum(["OK", "MISSING", "ERROR", "STALE"]), fetchedAt: nullable(iso), message: z.string() })),
  slots: z.array(z.object({
    time: iso, rainMmH: nullable(z.number()), probabilityPct: nullable(z.number()), temperatureC: nullable(z.number()).optional(), windKmh: nullable(z.number()).optional(),
    humidityPct: nullable(z.number()).optional(), feelsLikeC: nullable(z.number()).optional(), condition: nullable(Condition).optional(),
    level: z.enum(["NONE", "LIGHT", "MODERATE", "HEAVY", "UNKNOWN"]), rainVotes: z.number().int(), validSources: z.number().int(),
    providers: z.array(z.object({ provider: z.string(), rainMmH: nullable(z.number()), probabilityPct: nullable(z.number()), risk: z.boolean(), usable: z.boolean() })),
  })),
  rainWindows: z.array(z.object({ start: iso, end: iso, rainVotes: z.number() })), confidenceText: z.string(),
});
const Alert = z.object({ id: z.string(), groupId: z.string(), message: z.string(), demo: z.boolean(), planId: nullable(z.string()), createdAt: iso, status: z.string() });
const Notification = z.object({ id: z.string(), groupId: nullable(z.string()), title: z.string(), message: z.string(), type: z.string(), readAt: nullable(iso), createdAt: iso, planId: nullable(z.string()) });
const Verification = z.object({ verified: z.number(), correct: z.number(), incorrect: z.number(), unknown: z.number(), accuracyPct: nullable(z.number()), note: z.string() });
const Activity = z.object({ id: z.string(), action: z.string(), message: z.string(), createdAt: iso, actor: nullable(z.object({ id: z.string(), name: z.string(), avatarColor: z.string() })).optional() });
const RadarData = z.object({ host: z.string(), frames: z.array(z.object({ time: z.number(), path: z.string() })), maxZoom: z.number(), attribution: z.string(), coverageUrl: z.string() });
const RecWeather = z.object({ status: z.enum(["RISK", "UNKNOWN", "SUITABLE"]), explanation: z.string(), adverse: z.boolean(), missing: z.boolean(), temperatureAvailable: z.boolean(), windAvailable: z.boolean(), fetchedAt: z.string(), demo: z.boolean(), slots: z.array(z.object({ time: iso, rainMmH: nullable(z.number()), probabilityPct: nullable(z.number()), validSources: z.number(), rainVotes: z.number(), temperatureC: nullable(z.number()), windKmh: nullable(z.number()) })) });
const Recommendation = z.object({
  placeId: z.string(), rank: z.number().int().min(1), reason: z.string(), preferenceReasons: z.array(z.string()), weatherExplanation: z.string(), weather: RecWeather,
  budgetStatus: z.enum(["SOURCE_RECORDED", "UNKNOWN"]), missingInformation: z.array(z.string()),
  visit: z.object({ startMinute: z.number(), endMinute: z.number(), durationMin: z.number(), travelFromCityMin: z.number(), estimated: z.boolean() }),
  distanceFromCityKm: z.number(), factIds: z.array(z.string()), facts: z.record(z.string(), z.unknown()), place: Place, alternativePlaceIds: z.array(z.string()),
});
const RecommendationResult = z.object({
  requestId: z.string(), engine: z.enum(["LLM", "RULE_BASED"]), demo: z.boolean(), model: nullable(z.string()), fallbackReason: nullable(z.string()),
  cityId: z.string(), groupId: nullable(z.string()), input: z.object({}).passthrough(), recommendations: z.array(Recommendation), candidateCount: z.number(),
  groupPreferenceCount: z.number(), weather: WeatherSummary, generatedAt: iso, cached: z.boolean(), warnings: z.array(z.string()),
  weatherAlternatives: z.object({ engine: z.literal("RULE_BASED"), outsideFilters: z.boolean(), recommendations: z.array(Recommendation) }).optional(),
});
const AuthResult = z.object({ token: z.string().min(10), user: User });
const ActionResult = z.object({ ok: z.literal(true), message: z.string() });
const Health = z.object({ status: z.string(), database: z.string(), llmConfigured: z.boolean(), demoEnabled: z.boolean() });
const WeatherCheck = z.object({ weather: WeatherSummary, alert: nullable(Alert), proposal: nullable(Plan) });
const SCHEMAS: Record<string, z.ZodType> = {
  GroupPlaceActivity: z.object({
    groupId: z.string(),
    places: z.array(z.object({ placeId: z.string(), ratingAverage: z.number().min(1).max(5).nullable(), ratingCount: z.number().int().nonnegative(), commentCount: z.number().int().nonnegative() })),
  }),
  PlaceFeedback: z.object({
    groupId: z.string(), placeId: z.string(), nextCursor: z.string().nullable(),
    rating: z.object({ average: z.number().min(1).max(5).nullable(), count: z.number().int().nonnegative(), mine: z.number().int().min(1).max(5).nullable() }),
    comments: z.array(Comment.extend({ placeId: z.string() })),
  }),
  "{ok:true;rating:number}": z.object({ ok: z.literal(true), rating: z.number().int().min(1).max(5) }),
  "{status:string;database:string;llmConfigured:boolean;demoEnabled:boolean}": Health,
  AuthResult, ActionResult, User, "City[]": z.array(City), "Place[]": z.array(Place), Place, "Group[]": z.array(Group), Group, GroupDetail,
  "Preferences (current user)": Preferences, Preferences, RecommendationResult, "Plan[]": z.array(Plan), Plan, WeatherSummary,
  "{weather:WeatherSummary;alert:Alert|null;proposal:Plan|null}": WeatherCheck,
  "{weather:WeatherSummary;alert:Alert;proposal:Plan}": WeatherCheck.extend({ alert: Alert, proposal: Plan }),
  "Alert[]": z.array(Alert), RadarData, "{id:string;verified:boolean;message:string}": z.object({ id: z.string(), verified: z.boolean(), message: z.string() }),
  Verification, "Comment[]": z.array(Comment), Comment, "{ok:true}": z.object({ ok: z.literal(true) }), "Notification[]": z.array(Notification),
  Notification, "Activity[]": z.array(Activity),
};
const ErrorBody = z.object({ error: z.string().min(1), code: z.string().optional() });

// ---------- Contract lookup ----------
const key = (method: string, template: string) => `${method} ${template.split("?")[0]}`;
const contracts = new Map(endpointContracts.map((c) => [key(c.method, c.path), c]));
for (const c of endpointContracts) assert.ok(SCHEMAS[c.responseType], `no schema for response type ${c.responseType} (${key(c.method, c.path)})`);
const covered = new Map<string, number>();
const checks: string[] = [];

// ---------- Server ----------
if (firestoreMode) {
  const fsHost = process.env.FIRESTORE_EMULATOR_HOST, authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const project = process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT;
  if (!fsHost || !authHost || !project?.startsWith("demo-")) {
    console.error('--firestore needs the emulators on a demo-* project: firebase emulators:exec --only firestore,auth --project demo-di-chung "npm run test:api-contract:firebase"');
    process.exit(2);
  }
  await fetch(`http://${fsHost}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: "DELETE" });
  await fetch(`http://${authHost}/emulator/v1/projects/${project}/accounts`, { method: "DELETE" });
  const migrate = spawnSync(process.execPath, [path.join(root, "node_modules", "tsx", "dist", "cli.mjs"), "src/firebase/migrate-cli.ts", "--demo", "--manifest", path.join(artifactDir, "api-contract-manifest.json")], { cwd: path.join(root, "apps", "server"), env: { ...process.env, GOOGLE_CLOUD_PROJECT: project }, encoding: "utf8" });
  if (migrate.status !== 0) { console.error(migrate.stdout + migrate.stderr); process.exit(1); }
  Object.assign(process.env, { FIRESTORE_DOMAINS: "catalogue,core", AUTH_PROVIDER: "firebase", GOOGLE_CLOUD_PROJECT: project });
}
const child = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
  cwd: path.join(root, "apps", "server"), windowsHide: true,
  env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", PGLITE_DATA_DIR: path.join(artifactDir, `contract-db-${randomUUID()}`), DATABASE_URL: "", ALLOW_DEMO: "true", SEED_DEMO: "true", ENABLE_WORKER: "false", OPENAI_API_KEY: "", WEATHERAPI_KEY: "", TOMORROW_API_KEY: "", JWT_SECRET: "api-contract-secret-unique-for-local-verification-only" },
  stdio: ["ignore", "pipe", "pipe"],
});
let logs = "";
child.stdout.on("data", (c) => (logs += c));
child.stderr.on("data", (c) => (logs += c));

async function call(method: string, template: string, token: string | null, body?: unknown, actual = template, expectError?: number) {
  const contract = contracts.get(key(method, template));
  assert.ok(contract, `not in the manifest: ${key(method, template)}`);
  const res = await fetch(base + actual, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  const label = `${key(method, template)} → ${res.status}`;
  if (res.ok) {
    assert.equal(expectError, undefined, `${label}: expected ${expectError}`);
    const parsed = SCHEMAS[contract!.responseType].safeParse(json);
    assert.ok(parsed.success, `${label}: response does not match ${contract!.responseType}: ${parsed.success ? "" : JSON.stringify(parsed.error.issues.slice(0, 5))}`);
  } else {
    assert.ok(contract!.errors.includes(res.status), `${label}: status not listed for this endpoint (${contract!.errors.join(",")}): ${text.slice(0, 300)}`);
    assert.ok(ErrorBody.safeParse(json).success, `${label}: error body must be {error, code?}: ${text.slice(0, 300)}`);
    if (expectError !== undefined) assert.equal(res.status, expectError, label);
  }
  covered.set(key(method, template), (covered.get(key(method, template)) ?? 0) + 1);
  checks.push(label);
  return json;
}

let failure: unknown = null;
try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + "/health")).ok) break; } catch { /* starting */ }
    if (child.exitCode !== null || child.signalCode !== null) throw new Error("server exited before becoming ready");
    if (i >= 480) throw new Error("server did not become healthy within 120 seconds");
    await new Promise((r) => setTimeout(r, 250));
  }
  await call("GET", "/health", null);
  const leader = await call("POST", "/auth/demo", null, { persona: "leader" });
  const member = await call("POST", "/auth/demo", null, { persona: "member" });
  const third = await call("POST", "/auth/demo", null, { persona: "third" });
  const email = `contract-${randomUUID().slice(0, 8)}@example.test`, password = "Contract-Pass-1";
  const outsider = await call("POST", "/auth/register", null, { email, password, name: "Người kiểm thử" });
  await call("POST", "/auth/register", null, { email, password, name: "Trùng" }, "/auth/register", 409);
  const login = await call("POST", "/auth/login", null, { email, password });
  await call("POST", "/auth/login", null, { email, password: "wrong-password-1" }, "/auth/login", 401);
  assert.equal(login.user.id, outsider.user.id);
  assert.equal((await call("GET", "/auth/me", member.token)).id, member.user.id, "me = caller");
  await call("GET", "/auth/me", null, undefined, "/auth/me", 401);
  assert.equal((await call("PATCH", "/auth/me", login.token, { name: "Người kiểm thử 2" })).name, "Người kiểm thử 2");
  await call("POST", "/auth/forgot-password", null, { email });

  await call("GET", "/cities", leader.token);
  const places = await call("GET", "/places?cityId=dalat&q=&environment=&category=", leader.token, undefined, "/places?cityId=dalat");
  await call("GET", "/places/:id", leader.token, undefined, "/places/dalat-08");
  await call("GET", "/places/:id", leader.token, undefined, "/places/no-such-place", 404);

  const myGroups = await call("GET", "/groups", leader.token);
  const gid: string = myGroups[0].id;
  assert.equal(myGroups[0].role, "LEADER");
  const detailM = await call("GET", "/groups/:id", member.token, undefined, `/groups/${gid}`);
  assert.equal(detailM.group.role, "MEMBER", "role is the caller's");
  await call("GET", "/groups/:id", login.token, undefined, `/groups/${gid}`, 404);
  const category = places.find((p: any) => p.cityId === "dalat").category;
  await call("PATCH", "/groups/:id/preferences", member.token, { categories: [category] }, `/groups/${gid}/preferences`);
  assert.deepEqual((await call("GET", "/groups/:id/preferences", member.token, undefined, `/groups/${gid}/preferences`)).categories, [category]);
  assert.deepEqual((await call("GET", "/groups/:id/preferences", third.token, undefined, `/groups/${gid}/preferences`)).categories.includes(category) ? "x" : "ok", "ok", "preferences are per caller");

  const wish = await call("GET", "/groups/:id/wishlist", member.token, undefined, `/groups/${gid}/wishlist`);
  const extra = places.find((p: any) => p.cityId === "dalat" && p.geographyVerified && !wish.some((w: any) => w.id === p.id));
  await call("POST", "/groups/:id/wishlist", member.token, { placeId: extra.id }, `/groups/${gid}/wishlist`);
  const noted = await call("PATCH", "/groups/:id/wishlist/:placeId", member.token, { note: "Đi sớm" }, `/groups/${gid}/wishlist/${extra.id}`);
  assert.equal(noted.find((p: any) => p.id === extra.id).note, "Đi sớm");
  await call("DELETE", "/groups/:id/wishlist/:placeId", member.token, undefined, `/groups/${gid}/wishlist/${extra.id}`);

  const g = detailM.group;
  await call("POST", "/ai/recommendations", leader.token, { cityId: g.cityId, tripDate: g.tripDate, budgetPerPersonVnd: g.budgetPerPersonVnd, categories: [], environmentPreference: "ANY", travelStyles: [], durationHours: g.endHour - g.startHour, startHour: g.startHour, preferredPlaceIds: [], groupId: gid, mode: g.mode.toLowerCase(), limit: 5 });

  const proposal = await call("POST", "/groups/:id/plans/generate", leader.token, { mode: "demo" }, `/groups/${gid}/plans/generate`);
  await call("POST", "/groups/:id/plans/generate", member.token, { mode: "demo" }, `/groups/${gid}/plans/generate`, 403);
  await call("GET", "/groups/:id/plans", member.token, undefined, `/groups/${gid}/plans`);
  const voted = await call("POST", "/plans/:id/votes", member.token, { choice: "YES" }, `/plans/${proposal.id}/votes`);
  assert.equal(voted.myVote, "YES");
  assert.equal((await call("GET", "/plans/:id", leader.token, undefined, `/plans/${proposal.id}`)).myVote, null, "myVote is the caller's");
  await call("POST", "/plans/:id/votes", member.token, { choice: "MAYBE" }, `/plans/${proposal.id}/votes`, 400);
  await call("GET", "/plans/:id", member.token, undefined, "/plans/no-such-plan", 404);

  await call("GET", "/groups/:id/weather?mode=demo|live", member.token, undefined, `/groups/${gid}/weather?mode=demo`);
  await call("POST", "/groups/:id/weather/check", member.token, { mode: "demo" }, `/groups/${gid}/weather/check`);
  const rain = await call("POST", "/groups/:id/demo/rain", leader.token, {}, `/groups/${gid}/demo/rain`);
  assert.ok(rain.alert && rain.proposal);
  await call("GET", "/groups/:id/alerts", member.token, undefined, `/groups/${gid}/alerts`);
  await call("GET", "/radar", member.token); // offline: 502 is a listed, honest answer
  const at = wish[0];
  const placePath = `/groups/${gid}/places/${at.id}`;
  const rating = await call("PUT", "/groups/:id/places/:placeId/rating", member.token, { rating: 4 }, placePath + "/rating", firestoreMode ? 501 : undefined);
  const feedback = await call("GET", "/groups/:id/places/:placeId/feedback", member.token, undefined, placePath + "/feedback", firestoreMode ? 501 : undefined);
  const activity = await call("GET", "/groups/:id/place-activity", member.token, undefined, `/groups/${gid}/place-activity`, firestoreMode ? 501 : undefined);
  if (firestoreMode) {
    for (const result of [rating, feedback, activity]) assert.equal(result.code, "PLACE_FEEDBACK_UNAVAILABLE");
  } else {
    assert.equal(rating.rating, 4);
    assert.equal(feedback.rating.mine, 4);
    assert.ok(activity.places.some((p: {placeId: string}) => p.placeId === at.id));
  }
  await call("POST", "/groups/:id/rain-reports", member.token, { latitude: at.latitude, longitude: at.longitude, accuracyM: 30, condition: "RAIN" }, `/groups/${gid}/rain-reports`);
  await call("GET", "/groups/:id/verification", member.token, undefined, `/groups/${gid}/verification`);

  const comment = await call("POST", "/groups/:id/comments", member.token, { placeId: at.id, content: "Kiểm tra hợp đồng API" }, `/groups/${gid}/comments`);
  await call("GET", "/groups/:id/comments?placeId=:placeId", third.token, undefined, `/groups/${gid}/comments?placeId=${at.id}`);
  await call("PATCH", "/comments/:id", member.token, { content: "Đã sửa" }, `/comments/${comment.id}`);
  await call("PATCH", "/comments/:id", third.token, { content: "Không phải của tôi" }, `/comments/${comment.id}`, 403);
  await call("DELETE", "/comments/:id", member.token, undefined, `/comments/${comment.id}`);

  const notes = await call("GET", "/notifications", member.token);
  assert.ok(notes.length > 0, "a proposal and a rain alert notified the member");
  const read = await call("PATCH", "/notifications/:id/read", member.token, undefined, `/notifications/${notes[0].id}/read`);
  assert.ok(read.readAt);
  await call("GET", "/groups/:id/activity", member.token, undefined, `/groups/${gid}/activity`);

  const created = await call("POST", "/groups", login.token, { name: "Nhóm hợp đồng", cityId: "dalat", tripDate: g.tripDate, startHour: 8, endHour: 18, budgetPerPersonVnd: 500000, mode: "DEMO" });
  assert.equal(created.role, "LEADER");
  const joined = await call("POST", "/groups/join", member.token, { code: created.inviteCode });
  assert.equal(joined.role, "MEMBER", "role is the caller's");
  await call("PATCH", "/groups/:id", login.token, { name: "Nhóm hợp đồng 2" }, `/groups/${created.id}`);
  await call("PATCH", "/groups/:id", member.token, { name: "Không được" }, `/groups/${created.id}`, 403);
  // Last: Firebase revokes the session after a password change.
  await call("POST", "/auth/change-password", login.token, { currentPassword: password, newPassword: "Contract-Pass-2" });

  const missing = endpointContracts.map((c) => key(c.method, c.path)).filter((k) => !covered.has(k));
  assert.deepEqual(missing, [], "every operation in the manifest was exercised");
  console.log(`${contracts.size} operations, ${checks.length} calls: every response matches apps/mobile/src/types.ts (${firestoreMode ? "Firestore core" : "SQL"} backend).`);
} catch (error) {
  failure = error;
  console.error(error);
  console.error(logs.slice(-8000));
} finally {
  child.kill();
  await writeFile(path.join(artifactDir, `api-contract-${firestoreMode ? "firestore" : "sql"}.json`), JSON.stringify({ at: new Date().toISOString(), backend: firestoreMode ? "firestore" : "sql", calls: checks, failure: failure ? String(failure) : null }, null, 2));
}
if (failure) process.exitCode = 1;
