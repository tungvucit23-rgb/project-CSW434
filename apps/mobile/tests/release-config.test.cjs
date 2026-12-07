const assert = require('node:assert/strict');
const test = require('node:test');
const { checkRelease } = require('../scripts/release-config.cjs');

const web = { EXPO_PUBLIC_APP_ENV: 'production', EXPO_PUBLIC_DATA_SOURCE: 'api', EXPO_PUBLIC_API_URL: 'https://api.example.org', EXPO_PUBLIC_FIREBASE_PROJECT_ID:'test-cloud-project', EXPO_PUBLIC_FIREBASE_API_KEY:'test-public-app-id' };
test('production web config accepts an HTTPS origin', () => assert.doesNotThrow(() => checkRelease(web)));
test('explicit preview permits emulator HTTP', () => assert.doesNotThrow(() => checkRelease({ EXPO_PUBLIC_APP_ENV:'preview', EXPO_PUBLIC_API_URL:'http://10.0.2.2:4000' }, true)));
test('undeclared Android release profile fails closed', () => assert.throws(() => checkRelease({}, true)));
test('production never uses mock or cleartext', () => {
  assert.throws(() => checkRelease({...web, EXPO_PUBLIC_DATA_SOURCE:'mock'}));
  assert.throws(() => checkRelease({...web, ALLOW_HTTP_DEMO:'true'}));
});
test('production requires a deployment URL and rejects local endpoints', () => {
  for(const url of ['', 'http://api.example.org', 'https://10.0.2.2', 'https://127.0.0.1', 'https://localhost', 'https://192.168.1.5', 'https://example.test']) {
    assert.throws(() => checkRelease({...web, EXPO_PUBLIC_API_URL:url}));
  }
});
test('configuration rejects credentials, query and fragment in an API URL', () => {
  for(const url of ['https://qa@example.org', 'https://example.org/?q=1', 'https://example.org/#path']) assert.throws(() => checkRelease({...web,EXPO_PUBLIC_API_URL:url}));
});
test('production Android requires a distribution keystore', () => assert.throws(() => checkRelease(web, true)));
