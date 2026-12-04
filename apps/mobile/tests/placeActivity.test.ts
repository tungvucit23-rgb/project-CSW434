import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityMarker, activityPriority, prioritizePlaces } from '../src/map/placeActivity';
import { conversationOrder } from '../src/components/chatModel';
import { places } from '../src/api/mocks/fixtures';
import type { PlaceComment } from '../src/types';

test('higher ratings or more comments increase visibility without unbounded marker growth', () => {
  const low = { placeId: places[0].id, ratingAverage: 2, ratingCount: 2, commentCount: 0 };
  const high = { ...low, ratingAverage: 5 };
  const discussed = { ...low, ratingAverage: null, ratingCount: 0, commentCount: 12 };
  assert.ok(activityMarker(high).size > activityMarker(low).size);
  assert.ok(activityMarker(discussed).size > activityMarker().size);
  assert.ok(activityPriority({ ...discussed, commentCount: 15 }) > activityPriority(discussed));
  assert.ok(activityMarker({ ...high, commentCount: 1e9 }).size <= 56);
  assert.equal(activityMarker({ ...low, ratingAverage: NaN, ratingCount: -1, commentCount: Infinity }).size, 36);
  const ordered = prioritizePlaces(places.slice(0, 3), { [places[1].id]: high, [places[2].id]: discussed });
  assert.notEqual(ordered[0].id, places[0].id);
  assert.equal(new Set(ordered.map(p => p.id)).size, 3);
  assert.deepEqual(prioritizePlaces(places.slice(0, 3), {}), places.slice(0, 3));
});

test('chat displays older messages before newer ones without changing API page order', () => {
  const base = { groupId: 'group', userId: 'member', userName: 'Member', avatarColor: '#123', placeId: 'place', planId: null, content: 'Message', editedAt: null };
  const newest = { ...base, id: 'c', createdAt: '2026-11-17T12:01:00Z' };
  const older = { ...base, id: 'a', createdAt: '2026-11-17T12:00:00Z' };
  const input: PlaceComment[] = [newest, older];
  assert.deepEqual(conversationOrder(input).map(c => c.id), ['a', 'c']);
  assert.deepEqual(input.map(c => c.id), ['c', 'a']);
});
