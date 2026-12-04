import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MockDataAdapter } from '../src/api/adapters/MockDataAdapter';
import type { Comment, Group, GroupPlaceActivity, PlaceFeedback } from '../src/types';

const leader = 'mock:mock-leader', member = 'mock:mock-member';
const make = () => new MockDataAdapter(() => new Date('2026-11-17T12:00:00.000Z'), 0);
const groupId = 'mock-dalat', placeId = 'dalat-osm-way-1308586853';
const path = `/groups/${groupId}/places/${placeId}`;
const groupInput = { name: 'Another group', cityId: 'dalat', tripDate: '2026-11-17', startHour: 9, endHour: 18, budgetPerPersonVnd: 500000 };

test('map activity counts ratings and nondeleted place messages only within the authorized group', async () => {
  const api = make();
  await api.request(`${path}/rating`, leader, 'PUT', { rating: 5 });
  const comment = await api.request<Comment>(`/groups/${groupId}/comments`, member, 'POST', { placeId, content: 'Discussion' });
  const get = () => api.request<GroupPlaceActivity>(`/groups/${groupId}/place-activity`, leader);
  assert.deepEqual((await get()).places.find(p => p.placeId === placeId), { placeId, ratingAverage: 5, ratingCount: 1, commentCount: 1 });
  await api.request(`/comments/${comment.id}`, member, 'PATCH', { content: 'Edited' });
  assert.equal((await get()).places.find(p => p.placeId === placeId)?.commentCount, 1);
  await api.request(`/comments/${comment.id}`, member, 'DELETE');
  assert.equal((await get()).places.find(p => p.placeId === placeId)?.commentCount, 0);
  const other = await api.request<Group>('/groups', leader, 'POST', groupInput);
  assert.deepEqual((await api.request<GroupPlaceActivity>(`/groups/${other.id}/place-activity`, leader)).places, []);
  await assert.rejects(api.request(`/groups/${other.id}/place-activity`, member));
});

test('group place ratings aggregate distinct members and replace a previous score', async () => {
  const api = make();
  assert.deepEqual((await api.request<PlaceFeedback>(`${path}/feedback`, leader)).rating, { average: null, count: 0, mine: null });
  await api.request(`${path}/rating`, leader, 'PUT', { rating: 2 });
  await api.request(`${path}/rating`, leader, 'PUT', { rating: 5 });
  await api.request(`${path}/rating`, member, 'PUT', { rating: 3 });
  assert.deepEqual((await api.request<PlaceFeedback>(`${path}/feedback`, member)).rating, { average: 4, count: 2, mine: 3 });
  for (const rating of [0, 6, 2.5, '5', null]) await assert.rejects(api.request(`${path}/rating`, leader, 'PUT', { rating }));
  await assert.rejects(api.request(`${path}/rating`, leader, 'PUT', { rating: 5, userId: 'mock-member' }));
  const other = await api.request<Group>('/groups', leader, 'POST', groupInput);
  assert.equal((await api.request<PlaceFeedback>(`/groups/${other.id}/places/${placeId}/feedback`, leader)).rating.count, 0);
});

test('comments work before wishlisting and are private to the group and editable only by the author', async () => {
  const api = make();
  const newcomer = await api.request<{ token: string }>('/auth/register', null, 'POST', { name: 'New traveler', email: 'new@example.test', password: 'Password123' });
  const comment = await api.request<Comment>(`/groups/${groupId}/comments`, leader, 'POST', { placeId, content: '  Peaceful place  ' });
  assert.equal(comment.content, 'Peaceful place');
  assert.equal((await api.request<PlaceFeedback>(`${path}/feedback`, member)).comments[0].id, comment.id);
  await assert.rejects(api.request(`${path}/feedback`, newcomer.token));
  await assert.rejects(api.request(`${path}/rating`, newcomer.token, 'PUT', { rating: 5 }));
  await assert.rejects(api.request(`/groups/${groupId}/comments`, newcomer.token, 'POST', { placeId, content: 'Not a member' }));
  await assert.rejects(api.request(`/comments/${comment.id}`, member, 'PATCH', { content: 'Forged' }));
  await assert.rejects(api.request(`/comments/${comment.id}`, member, 'DELETE'));
  const other = await api.request<Group>('/groups', leader, 'POST', groupInput);
  assert.equal((await api.request<PlaceFeedback>(`/groups/${other.id}/places/${placeId}/feedback`, leader)).comments.length, 0);
  await api.request(`/comments/${comment.id}`, leader, 'PATCH', { content: 'Updated experience' });
  const edited = (await api.request<PlaceFeedback>(`${path}/feedback`, member)).comments[0];
  assert.equal(edited.content, 'Updated experience'); assert.ok(edited.editedAt);
  await api.request(`/comments/${comment.id}`, leader, 'DELETE');
  assert.equal((await api.request<PlaceFeedback>(`${path}/feedback`, member)).comments.length, 0);
  for (const content of ['', ' ', 'x'.repeat(2001), 123]) await assert.rejects(api.request(`/groups/${groupId}/comments`, leader, 'POST', { placeId, content }));
  await assert.rejects(api.request(`${path}/feedback`, null));
  await assert.rejects(api.request(`/groups/${groupId}/places/vungtau-01/feedback`, leader));
});

test('group place comments paginate without duplicates even when all timestamps match', async () => {
  const api = make();
  for (let i = 0; i < 25; i++) await api.request(`/groups/${groupId}/comments`, leader, 'POST', { placeId, content: `Comment ${i}` });
  const first = await api.request<PlaceFeedback>(`${path}/feedback`, member);
  assert.equal(first.comments.length, 20); assert.ok(first.nextCursor);
  const second = await api.request<PlaceFeedback>(`${path}/feedback?cursor=${encodeURIComponent(first.nextCursor!)}`, member);
  assert.equal(second.comments.length, 5); assert.equal(second.nextCursor, null);
  assert.equal(new Set([...first.comments, ...second.comments].map(c => c.id)).size, 25);
});
