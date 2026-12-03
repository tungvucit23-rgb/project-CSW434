import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
process.env.PGLITE_DATA_DIR = ":memory:";
process.env.ENABLE_WORKER = "false";
process.env.AUTH_PROVIDER = "legacy";
const { db } = await import("../src/db.js");
const { seed } = await import("../src/seed.js");
const { app } = await import("../src/app.js");
const { normalizeOpenMeteo, normalizeWeatherApi, normalizeTomorrow, aggregateWeather } = await import("../src/weather.js");
const { fromWmo, fromWeatherApi, fromTomorrow, majorityCondition } = await import("../src/weather-conditions.js");
const { atHour } = await import("../src/utils.js");

let server: Server;
let base = "";
before(async () => {
  await db.migrate();
  await seed();
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
after(async () => {
  server.close();
  await db.close();
});
const json = { "content-type": "application/json" };
async function login(persona: string) {
  const body: any = await (await fetch(`${base}/auth/demo`, { method: "POST", headers: json, body: JSON.stringify({ persona }) })).json();
  return { ...json, authorization: `Bearer ${body.token}` };
}
const call = async (h: Record<string, string>, method: string, path: string, body?: unknown) => {
  const r = await fetch(`${base}${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as any };
};
const activities = async (h: Record<string, string>) => (await call(h, "GET", "/groups/demo-group/activity")).body as any[];

// ---------- B3: weather extras ----------
test("each provider's code table maps to the shared conditions; unknown codes stay null", () => {
  assert.equal(fromWmo(3), "CLOUDY");
  assert.equal(fromWmo(95), "THUNDERSTORM");
  assert.equal(fromWmo(65), "HEAVY_RAIN");
  assert.equal(fromWmo(42), null);
  assert.equal(fromWmo("3"), null);
  assert.equal(fromWeatherApi(1003), "PARTLY_CLOUDY");
  assert.equal(fromWeatherApi(1195), "HEAVY_RAIN");
  assert.equal(fromTomorrow(1102), "CLOUDY");
  assert.equal(fromTomorrow(4201), "HEAVY_RAIN");
  assert.equal(fromTomorrow(undefined), null);
  assert.equal(majorityCondition(["CLOUDY", "RAIN", "CLOUDY"]), "CLOUDY");
  assert.equal(majorityCondition(["RAIN", "CLOUDY"]), "RAIN", "tie goes to the first provider");
  assert.equal(majorityCondition([null, undefined]), null);
});

test("normalizers read humidity, feels-like and condition with the right time alignment", () => {
  const t0 = Date.parse("2026-12-05T01:00:00Z") / 1000;
  const om = normalizeOpenMeteo({
    hourly: {
      time: [t0, t0 + 3600],
      precipitation: [0, 0],
      precipitation_probability: [10, 10],
      temperature_2m: [18, 19],
      relative_humidity_2m: [85, 80],
      apparent_temperature: [17, 18],
      weather_code: [3, 61],
    },
  });
  // Instant values come from the previous timestamp = start of the shifted rain interval.
  assert.deepEqual([om[1].humidityPct, om[1].feelsLikeC, om[1].condition], [85, 17, "CLOUDY"]);
  assert.deepEqual([om[0].humidityPct, om[0].feelsLikeC, om[0].condition], [null, null, null]);
  const wa = normalizeWeatherApi({
    forecast: { forecastday: [{ hour: [{ time_epoch: t0, precip_mm: 0, chance_of_rain: 5, temp_c: 18, humidity: 70, feelslike_c: 16.5, condition: { code: 1006 } }] }] },
  });
  assert.deepEqual([wa[0].humidityPct, wa[0].feelsLikeC, wa[0].condition], [70, 16.5, "CLOUDY"]);
  const tm = normalizeTomorrow({
    timelines: { hourly: [{ time: "2026-12-05T01:00:00Z", values: { rainIntensity: 0, precipitationProbability: 0, humidity: 140, temperatureApparent: 15, weatherCode: 1101 } }] },
  });
  assert.deepEqual([tm[0].humidityPct, tm[0].feelsLikeC, tm[0].condition], [null, 15, "PARTLY_CLOUDY"], "out-of-range humidity is rejected");
});

test("summary slot: upper median of humidity/feels-like, majority condition, missing providers ignored", () => {
  const date = "2026-12-05";
  const time = atHour(date, 9);
  const src = (provider: any, status: any, h: any) => ({
    provider, status, fetchedAt: null, message: "", snapshotId: null,
    hours: [{ time, rainMmH: 0, probabilityPct: 10, ...h }],
  });
  const summary = aggregateWeather(date, [
    src("Open-Meteo", "OK", { humidityPct: 80, feelsLikeC: 17, condition: "CLOUDY" }),
    src("WeatherAPI", "OK", { humidityPct: 90, feelsLikeC: 16, condition: "CLOUDY" }),
    src("Tomorrow.io", "MISSING", { humidityPct: 10, feelsLikeC: 40, condition: "CLEAR" }),
  ]);
  const slot = summary.slots[9];
  assert.equal(slot.humidityPct, 90);
  assert.equal(slot.feelsLikeC, 17);
  assert.equal(slot.condition, "CLOUDY");
  assert.equal(slot.providers[2].condition, null, "a MISSING provider contributes nothing");
  const empty = summary.slots[3];
  assert.deepEqual([empty.humidityPct, empty.feelsLikeC, empty.condition], [null, null, null]);
});

// ---------- B1: activity feed ----------
test("activity entries carry the actor; wishlist add/remove are logged once per real change", async () => {
  const leader = await login("leader");
  const before = await activities(leader);
  const wishlist = (await call(leader, "GET", "/groups/demo-group/wishlist")).body as any[];
  const place = (await call(leader, "GET", "/places?cityId=dalat")).body.find(
    (p: any) => !wishlist.some((w) => w.id === p.id),
  );
  assert.equal((await call(leader, "POST", "/groups/demo-group/wishlist", { placeId: place.id })).status, 200);
  assert.equal((await call(leader, "POST", "/groups/demo-group/wishlist", { placeId: place.id })).status, 200);
  assert.equal((await call(leader, "DELETE", `/groups/demo-group/wishlist/${place.id}`)).status, 200);
  assert.equal((await call(leader, "DELETE", `/groups/demo-group/wishlist/${place.id}`)).status, 200);
  const fresh = (await activities(leader)).filter((a) => !before.some((b) => b.id === a.id));
  const actions = fresh.map((a) => a.action).sort();
  assert.deepEqual(actions, ["WISHLIST_ADDED", "WISHLIST_REMOVED"]);
  const added = fresh.find((a) => a.action === "WISHLIST_ADDED")!;
  assert.equal(added.message, `Minh Anh đã thêm ${place.name} vào danh sách muốn đi.`);
  assert.deepEqual(added.actor, { id: "demo-leader", name: "Minh Anh", avatarColor: "#397A68" });
  for (const a of await activities(leader)) assert.ok("actor" in a, "every entry has an actor field (object or null)");
});

test("a comment writes a COMMENT_CREATED entry with a short quote", async () => {
  const member = await login("member");
  const wish = (await call(member, "GET", "/groups/demo-group/wishlist")).body[0];
  const long = "Nên đi buổi chiều nhé, " + "trời mát và ít người hơn ".repeat(6);
  assert.equal((await call(member, "POST", "/groups/demo-group/comments", { placeId: wish.id, content: long })).status, 201);
  const entry = (await activities(member)).find((a) => a.action === "COMMENT_CREATED")!;
  assert.equal(entry.actor.name, "Hoàng Nam");
  assert.ok(entry.message.startsWith(`Hoàng Nam đã bình luận về ${wish.name}: “Nên đi buổi chiều nhé`));
  assert.ok(entry.message.endsWith("…”"), "long comments are shortened");
  assert.ok(entry.message.length < 200);
});

// ---------- B2: voter list ----------
test("plans list the frozen electorate with names and each person's choice", async () => {
  const leader = await login("leader");
  const member = await login("member");
  const plan = (await call(leader, "POST", "/groups/demo-group/plans/generate", { mode: "demo" })).body;
  assert.equal(plan.status, "VOTING");
  assert.equal(plan.ballots.length, plan.eligibleCount);
  assert.ok(plan.ballots.every((b: any) => b.choice === null && b.votedAt === null));
  assert.deepEqual(plan.ballots.map((b: any) => b.name).sort(), ["Hoàng Nam", "Minh Anh", "Thảo Vy"]);
  await call(member, "POST", `/plans/${plan.id}/votes`, { choice: "NO" });
  const seen = (await call(leader, "GET", `/plans/${plan.id}`)).body;
  const nam = seen.ballots.find((b: any) => b.userId === "demo-member");
  assert.equal(nam.choice, "NO");
  assert.ok(nam.votedAt);
  assert.equal(seen.noVotes, 1);
  assert.equal(seen.ballots.filter((b: any) => b.choice === null).length, 2);
});
