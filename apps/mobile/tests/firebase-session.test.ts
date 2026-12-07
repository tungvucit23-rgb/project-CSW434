import test from 'node:test';
import assert from 'node:assert/strict';
import { sessionRequest } from '../src/api/client/sessionRequest';
test('expired token refreshes once and retries with the issued credential', async () => {
  const used: string[] = [];
  await sessionRequest(async force => force ? 'renewed' : 'expired', async value => {
    used.push(value);
    if (value === 'expired') throw 401;
  }, error => error === 401);
  assert.deepEqual(used, ['expired','renewed']);
});
test('revocation and transient failures terminate without a refresh loop', async () => {
  for (const status of [401,503]) {
    let attempts = 0;
    await assert.rejects(sessionRequest(async () => 'token', async () => { attempts++; throw Error(String(status)); }, () => status === 401));
    assert.equal(attempts, status === 401 ? 2 : 1);
  }
});
