import { test } from 'node:test';
import assert from 'node:assert/strict';
import { v4HealthMarker } from '../../src/server/v4-mounted-release-mode.js';
const sha='1'.repeat(40), baseline={JA02_TAG:sha,TOWN_RELEASE:sha,PRESENCE_HOST:'127.0.0.1',PRESENCE_SECURE_GUEST_COOKIE:'on'};
test('ordinary smoke retains its distinct SHA marker; matching mounted rehearsal uses the installed switcher contract',()=>{
  assert.equal(v4HealthMarker(baseline),'v4-slice ja02 '+sha);
  assert.equal(v4HealthMarker({...baseline,UW4_MOUNTED_RELEASE:'on'}),'town-preview '+sha);
});
test('rejects unpinned identity, disagreement, insecure or public listener, or a preparation-only world',()=>{
  for(const bad of [{JA02_TAG:undefined},{JA02_TAG:'x',TOWN_RELEASE:'x'},{TOWN_RELEASE:'2'.repeat(40)},{PRESENCE_HOST:'0.0.0.0'},{PRESENCE_SECURE_GUEST_COOKIE:'off'},{UW4_PREPARATION_ONLY:'on'},{UW4_CANDIDATE_PREPARE:'on'}])
    assert.throws(()=>v4HealthMarker({...baseline,UW4_MOUNTED_RELEASE:'on',...bad}),/Mounted 4.0 requires/);
});
