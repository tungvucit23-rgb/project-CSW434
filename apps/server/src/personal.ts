import { z } from 'zod';
import { db, one } from './db.js';
import { firestore } from './firebase/admin.js';
import { catalogue, usesFirestoreCore } from './repositories/index.js';
import { assert, HttpError, id, travelMinutes } from './utils.js';
import { getWeather } from './weather.js';
import { placeView } from './places.js';
import { planningPlace, weatherFacts } from './travel-facts.js';
import { makeProposal } from './planner.js';

const stop = z.object({ placeId: z.string().min(1).max(150), durationMin: z.number().int().min(1).max(720), earliestMinute: z.number().int().min(0).max(1439).optional() });
export const personalInput = z.object({
  name: z.string().trim().min(1).max(100), cityId: z.enum(['dalat','vungtau']), tripDate: z.iso.date(),
  startMinute: z.number().int().min(0).max(1439), budgetVnd: z.number().int().min(0).max(100000000),
  items: z.array(stop).max(20).refine(items => new Set(items.map(i => i.placeId)).size === items.length, 'Địa điểm trùng.'),
});
type Input = z.infer<typeof personalInput>;
const collection = (uid: string) => firestore().collection('users').doc(uid).collection('personalItineraries');
const missing = () => new HttpError(404, 'Không tìm thấy lịch cá nhân.');
const conflict = () => new HttpError(409, 'Lịch đã thay đổi. Hãy mở lại trước khi lưu.', 'REVISION_CONFLICT');

export async function composePersonal(input: Input, uid: string, generate: boolean) {
  const group = { id: null, city_id: input.cityId, trip_date: input.tripDate, start_hour: input.startMinute / 60, end_hour: 24, budget_per_person_vnd: input.budgetVnd };
  const rows = await catalogue().listPlaces({ cityId: input.cityId });
  const places = new Map(rows.map(row => [row.id, row]));
  assert(input.items.every(i => places.has(i.placeId)), 422, 'Địa điểm phải thuộc thành phố của lịch.');
  const weather = (await getWeather(group, 'live')).summary;
  let ai: import('./ai-provider.js').AiEvidence | null = null;
  let engine: 'MANUAL' | 'RULE_BASED' | 'LLM' = 'MANUAL';
  let items = input.items;
  if (generate) {
    const selected = items.length ? items.map(i => places.get(i.placeId)!) : rows;
    const candidates = selected.filter(p => placeView(p).geographyVerified).sort((a,b) => a.id.localeCompare(b.id)).slice(0,20);
    assert(candidates.length, 422, 'Chưa có điểm phù hợp để lập lịch.');
    const draft = await makeProposal({ group, places: candidates.map(p => planningPlace(p, input.tripDate)), weather,
      task: 'INITIAL', planningNow: new Date(), currentItems: [], preferences: [], demo: false, userId: uid });
    engine = draft.engine; ai=draft.ai;
    items = draft.items.map(i => ({ placeId:i.placeId, durationMin:i.endMinute-i.startMinute, earliestMinute:i.startMinute }));
  }
  let minute = input.startMinute;
  let knownCostVnd = 0, unknownCosts = 0, totalTravelMin = 0;
  const timeline = items.map((item,index) => {
    const row = places.get(item.placeId)!;
    const view = placeView(row);
    const previous = index ? places.get(items[index-1].placeId)! : null;
    const travelMin = travelMinutes(previous, row);
    totalTravelMin += travelMin;
    const startMinute = Math.max(minute + travelMin, item.earliestMinute ?? 0);
    minute = startMinute + item.durationMin;
    assert(minute <= 1440, 422, 'Lịch vượt quá một ngày.');
    const fee = view.visitorInfo.entranceFeeVnd;
    if (fee == null) unknownCosts++; else knownCostVnd += fee;
    const windows = planningPlace(row, input.tripDate).planning_windows;
    const outsideHours = !windows.some((w: {start:number;end:number}) => w.start <= startMinute && w.end >= minute);
    const assessment = weatherFacts(weather, input.tripDate, startMinute, minute, row.environment);
    return { ...item, name: row.name, startMinute, endMinute:minute, travelMin, fee, outsideHours,
      weather:assessment.status, weatherNote:assessment.explanation, latitude:row.latitude, longitude:row.longitude };
  });
  return { ...input, items, timeline, knownCostVnd, unknownCosts, totalTravelMin, totalMinutes:minute-input.startMinute,
    overBudget:knownCostVnd > input.budgetVnd, engine, ai, weatherCheckedAt:weather.fetchedAt };
}
type Document = Awaited<ReturnType<typeof composePersonal>> & { id:string; revision:number; updatedAt:string };
export async function listPersonal(uid: string): Promise<Document[]> {
  const docs = usesFirestoreCore() ? (await collection(uid).get()).docs.map(s => s.data() as Document)
    : (await db.query('SELECT document FROM personal_itineraries WHERE owner_id=$1',[uid])).rows.map(r => r.document as Document);
  return docs.sort((a,b) => b.updatedAt.localeCompare(a.updatedAt));
}
export async function getPersonal(uid: string, pid: string): Promise<Document> {
  const doc = usesFirestoreCore() ? (await collection(uid).doc(pid).get()).data()
    : (await one('SELECT document FROM personal_itineraries WHERE owner_id=$1 AND id=$2',[uid,pid]))?.document;
  if (!doc) throw missing();
  return doc as Document;
}
export async function writePersonal(uid:string, pid:string | null, expected:number, value:Awaited<ReturnType<typeof composePersonal>> | null) {
  const key = pid ?? id();
  const document = value && { ...value, id:key, revision:expected+1, updatedAt:new Date().toISOString() };
  if (usesFirestoreCore()) {
    const ref = collection(uid).doc(key);
    await firestore().runTransaction(async tx => {
      const existing = await tx.get(ref);
      if (pid && !existing.exists) throw missing();
      if ((existing.get('revision') ?? 0) !== expected) throw conflict();
      if (document) tx.set(ref, document); else tx.delete(ref);
    });
  } else {
    await db.transaction(async tx => {
      if (pid) {
        const row = await one('SELECT revision FROM personal_itineraries WHERE owner_id=$1 AND id=$2 FOR UPDATE',[uid,pid],tx);
        if (!row) throw missing();
        if (row.revision !== expected) throw conflict();
      }
      if (!document) await tx.query('DELETE FROM personal_itineraries WHERE id=$1 AND owner_id=$2',[key,uid]);
      else if (!pid) await tx.query('INSERT INTO personal_itineraries(id,owner_id,revision,document) VALUES($1,$2,$3,$4)',[key,uid,document.revision,JSON.stringify(document)]);
      else await tx.query('UPDATE personal_itineraries SET revision=$3,document=$4 WHERE id=$1 AND owner_id=$2',[key,uid,document.revision,JSON.stringify(document)]);
    });
  }
  return document;
}
