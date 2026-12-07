import test from 'node:test';
import assert from 'node:assert/strict';
import { vungtauCatalog } from '../src/vungtau-catalog.js';
import { placeView } from '../src/places.js';

test('Vung Tau correction keeps reviewed unique legacy IDs and attributed coordinates',()=>{
  assert.equal(vungtauCatalog.length,23);
  assert.equal(new Set(vungtauCatalog.map(p=>p.id)).size,23);
  assert.equal(new Set(vungtauCatalog.map(p=>p.sourceId)).size,23);
  for(const place of vungtauCatalog) {
    assert.match(place.id,/^vungtau-\d{2}$/);
    assert.equal(place.sourceUrl,'https://www.openstreetmap.org/'+place.sourceId);
    const view=placeView({...place,city_id:place.cityId});
    assert.equal(view.geographyVerified,true);
    assert.equal(view.visitorInfo.entranceFeeVnd,null);
    assert.equal(view.visitorInfo.openingHours,null);
  }
});
test('Changed coordinates and another city never inherit Vung Tau source verification',()=>{
  const place=vungtauCatalog[0];
  assert.equal(placeView({...place,city_id:'vungtau',latitude:0}).geographyVerified,false);
  assert.equal(placeView({...place,city_id:'dalat'}).geographyVerified,false);
});
