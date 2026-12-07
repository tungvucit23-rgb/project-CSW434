import { FieldPath, Timestamp } from 'firebase-admin/firestore';
import { firestore } from '../../firebase/admin.js';
import { assert } from '../../utils.js';
import { activeMember, firestoreGroups } from '../groups/firestore.js';
import { col, queueEvent, SCHEMA_VERSION } from '../firestore/common.js';
import { decodeCursor, encodeCursor } from '../paging.js';
import { commentsDto } from './firestore.js';

const ratings = (gid: string) => col(`groups/${gid}/placeRatings`);
const average = (sum: number, count: number) => count ? Math.round(10 * sum / count) / 10 : null;

export async function saveFirestoreRating(gid: string, pid: string, uid: string, stars: number) {
  const summary = ratings(gid).doc(pid);
  const vote = summary.collection('votes').doc(uid);
  await firestore().runTransaction(async tx => {
    const { group } = await activeMember(tx, gid, uid, false);
    const [place, totals, prior] = await tx.getAll(col('places').doc(pid), summary, vote);
    assert(place.exists && place.get('cityId') === group.get('cityId'), 404, 'Địa điểm không thuộc thành phố của nhóm.');
    if (prior.get('stars') === stars) return;
    const now = Timestamp.now();
    const count = (totals.get('count') ?? 0) + (prior.exists ? 0 : 1);
    const sum = (totals.get('sum') ?? 0) + stars - (prior.get('stars') ?? 0);
    tx.set(vote, { stars, updatedAt: now, schemaVersion: SCHEMA_VERSION });
    tx.set(summary, { sum, count, cityId: place.get('cityId'), schemaVersion: SCHEMA_VERSION });
    queueEvent(tx, { eventName: 'place:feedback', groupId: gid, entityId: pid, payload: { placeId: pid } }, now);
  });
}

export async function firestoreFeedback(gid: string, pid: string, uid: string, cursor?: string) {
  const group = await firestoreGroups.getForMember(gid, uid);
  const place = await col('places').doc(pid).get();
  assert(place.exists && place.get('cityId') === group.cityId, 404, 'Địa điểm không thuộc thành phố của nhóm.');
  const after = decodeCursor(cursor);
  let query = col('comments').where('groupId', '==', gid).where('placeId', '==', pid)
    .where('deletedAt', '==', null).orderBy('createdAt', 'desc').orderBy(FieldPath.documentId(), 'desc').limit(21);
  if (after) query = query.startAfter(Timestamp.fromDate(new Date(after.t)), after.g);
  const summary = ratings(gid).doc(pid);
  const [totals, own, page] = await Promise.all([summary.get(), summary.collection('votes').doc(uid).get(), query.get()]);
  const count = totals.get('count') ?? 0;
  const docs = page.docs.slice(0, 20);
  const last = docs.at(-1);
  return { groupId: gid, placeId: pid, rating: { count, average: average(totals.get('sum') ?? 0, count), mine: own.get('stars') ?? null },
    comments: await commentsDto(docs), nextCursor: last && page.size > docs.length ? encodeCursor(last.get('createdAt').toDate().toISOString(), last.id) : null };
}

export async function firestorePlaceActivity(gid: string, cityId: string) {
  const [scores, comments, city] = await Promise.all([
    ratings(gid).where('cityId', '==', cityId).get(),
    col('comments').where('groupId', '==', gid).where('deletedAt', '==', null).select('placeId').get(),
    col('places').where('cityId', '==', cityId).select().get(),
  ]);
  const counts = new Map<string, number>();
  for (const doc of comments.docs) {
    const id = doc.get('placeId');
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const byPlace = new Map(scores.docs.map(doc => [doc.id, doc.data()]));
  return { groupId: gid, places: city.docs.flatMap(({ id }) => {
    const score = byPlace.get(id);
    const commentCount = counts.get(id) ?? 0;
    return score || commentCount ? [{ placeId: id, ratingAverage: average(score?.sum ?? 0, score?.count ?? 0), ratingCount: score?.count ?? 0, commentCount }] : [];
  }) };
}
