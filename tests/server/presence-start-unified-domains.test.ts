import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unifiedPresenceDomainEndpoints, unifiedPresenceModeEnabled } from '../../src/presence/start.js';

test('unified domains stay opt-in and expose only registered legacy endpoint aliases', () => {
  assert.equal(unifiedPresenceModeEnabled({} as NodeJS.ProcessEnv), false);
  assert.equal(unifiedPresenceModeEnabled({ PRESENCE_UNIFIED_DOMAINS: 'off' } as NodeJS.ProcessEnv), false);
  assert.equal(unifiedPresenceModeEnabled({ PRESENCE_UNIFIED_DOMAINS: 'on' } as NodeJS.ProcessEnv), true);
  assert.deepEqual(unifiedPresenceDomainEndpoints, [
    { path: '/presence-mountain', domainId: 'mountain' },
    { path: '/presence-west', domainId: 'west' },
    { path: '/presence-summit', domainId: 'summit' },
    { path: '/presence-sky', domainId: 'sky' },
    { path: '/presence-mine', domainId: 'mine' },
    { path: '/presence-mine-2', domainId: 'underground/mine-2' },
  ]);
});

test('unified domain mode rejects legacy room ports before creating a second authority', () => {
  for (const portName of ['PRESENCE_MOUNTAIN_PORT', 'PRESENCE_WEST_PORT', 'PRESENCE_SUMMIT_PORT',
    'PRESENCE_SKY_PORT', 'PRESENCE_MINE_PORT', 'PRESENCE_MINE2_PORT']) {
    assert.throws(() => unifiedPresenceModeEnabled({
      PRESENCE_UNIFIED_DOMAINS: 'on', [portName]: '8091',
    } as NodeJS.ProcessEnv), /cannot be combined with separate room ports/);
  }
});
