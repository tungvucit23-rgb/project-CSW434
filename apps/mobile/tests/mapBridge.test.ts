import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { createMapPayload, mapMessage, mapUpdateScript } from '../src/map/mapBridge';
import { cities, places } from '../src/api/mocks/fixtures';

test('Android map bridge keeps names as data and preserves route/selection state', () => {
  const name = '</script><script>globalThis.compromised=true</script>\u2028';
  const place = { ...places[0], name };
  const routeSegments = [[{ latitude: place.latitude, longitude: place.longitude }, { latitude: place.latitude + .01, longitude: place.longitude + .01 }]];
  const props = { city: cities[0], places: [place, { ...places[1], geographyVerified: false }], selectedId: place.id, markerLabels: { [place.id]: 1 }, routeSegments, onSelect() {} };
  let received: unknown;
  const context = {
    window: { dispatchEvent: (event: { data: unknown }) => { received = event.data; } },
    MessageEvent: class { data: unknown; constructor(_type: string, options: { data: unknown }) { this.data = options.data; } },
    compromised: false,
  };
  const script = mapUpdateScript(props);
  assert.equal(script.includes('</script>'), false);
  runInNewContext(script, context);
  assert.equal(context.compromised, false);
  assert.deepEqual(JSON.parse(JSON.stringify(received)), JSON.parse(JSON.stringify(createMapPayload(props))));
  const payload = createMapPayload(props);
  assert.equal(payload.places.length, 1);
  assert.equal(payload.places[0].name, name);
  assert.equal(payload.selectedId, place.id);
  assert.equal(payload.markerLabels[place.id], 1);
  assert.deepEqual(payload.routeSegments, routeSegments);
});

test('Android map messages reject malformed events; radar URLs remain allowlisted', () => {
  for (const raw of ['invalid', 'null', '{}', '{"channel":"other","type":"ready"}', '{"channel":"di-chung-map","type":"select","id":42}', '{"channel":"di-chung-map","type":"execute"}']) assert.equal(mapMessage(raw), null);
  assert.equal(mapMessage('{"channel":"di-chung-map","type":"select","id":"dalat-01"}')?.id, 'dalat-01');
  const props = { city: cities[0], places: [], onSelect() {}, radar: { host: 'https://tilecache.rainviewer.com', frames: [{ time: 1, path: '/v2/radar/1' }], maxZoom: 7, attribution: '', coverageUrl: '' } };
  assert.match(createMapPayload(props).radarUrl, /^https:\/\/tilecache\.rainviewer\.com\/v2\/radar\/1\//);
  assert.equal(createMapPayload({ ...props, radar: { ...props.radar, host: 'https://attacker.test' } }).radarUrl, '');
  assert.equal(createMapPayload({ ...props, radar: { ...props.radar, frames: [] } }).radarUrl, '');
});
