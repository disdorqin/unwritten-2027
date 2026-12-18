import assert from 'node:assert/strict';
import {test} from 'node:test';
import {validName} from '../../src/shared/presence-name.js';
import {validName as serverName} from '../../src/presence/protocol.js';

test('browser and server share nickname validation without splitting non-BMP characters',()=>{
 assert.equal(serverName,validName);
 assert.equal(validName('  云台访客  '),'云台访客');
 const accepted='镇'.repeat(23)+'🏔';
 assert.equal(validName(accepted),accepted);
 for(const bad of [null,'  ','云台\u0000访客','镇'.repeat(25),'🏔'.repeat(25)])assert.equal(validName(bad),undefined);
});
