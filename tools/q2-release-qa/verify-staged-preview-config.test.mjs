import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyStagedPreviewConfig} from './verify-staged-preview-config.mjs';
const sha='a'.repeat(40), candidate='sha256:'+'b'.repeat(64), caddy='sha256:'+'c'.repeat(64);
const project='unwritten-v4-staged-preview', guest='/var/lib/unwritten/guest';
const fixture=()=>({
  name:project,
  services:{
    proxy:{image:caddy,pull_policy:'never',read_only:true,networks:{default:null},ports:[{host_ip:'127.0.0.1',published:'18443',target:8443,protocol:'tcp'}],
      environment:{TOWN_PREVIEW_SITE:'https://localhost:8443',TOWN_V4_UPSTREAM:'127.0.0.1:8090',TOWN_RELEASE:sha},
      volumes:[{type:'bind',source:'/exact/qa/Caddyfile.v4-rehearsal',target:'/etc/caddy/Caddyfile',read_only:true},{type:'volume',source:'certificates',target:'/data'},{type:'volume',source:'caddy_config',target:'/config'}]},
    presence:{image:candidate,pull_policy:'never',read_only:true,network_mode:'service:proxy',cap_drop:['ALL'],security_opt:['no-new-privileges:true'],
      environment:{TOWN_RELEASE:sha,JA02_TAG:sha,PRESENCE_HOST:'127.0.0.1',PRESENCE_PORT:'8090',UW4_MOUNTED_RELEASE:'on',UW4_PREVIEW_GUEST_COOKIE:'on',
        PRESENCE_SECURE_GUEST_COOKIE:'on',PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_UNIFIED_DOMAINS:'on',PRESENCE_GUEST_LEDGER_DIR:guest,
        TOWN_NIGHT_BEACON_RECEIPT:guest+'/night-beacon.json',TOWN_WEATHER_WARNING_RECEIPT:guest+'/weather-warning.json',
        TEST_FIREWORKS:'off',PRESENCE_TIERS:'approved-test-tiers',UW4_ORIGINAL_TOUR:'off',UW4_ORIGINAL_SKY_NEIGHBOURHOOD:'off',
        UW4_NATIVE_D07_CANDIDATE:'off',UW4_NATIVE_D07_SERVICE_CANDIDATE:'off',UW4_NATIVE_D09_EXPEDITION_CANDIDATE:'off',UW4_NATIVE_D09_FLEET_CANDIDATE:'off',UW4_NATIVE_D19_THRESHOLD_CANDIDATE:'off',UW4_NATIVE_D19_DYNAMIC_CANDIDATE:'off',UW4_NATIVE_ICE_PUZZLE_CANDIDATE:'off',UW4_NATIVE_C_APERTURE_CANDIDATE:'off',UW4_NATIVE_C_APERTURE_VISITOR:'',UW4_NATIVE_C_APERTURE_DRAIN:'off'},
      volumes:[{type:'volume',source:'guest_ledger',target:guest}]}
  },
  networks:{default:{name:project+'_default'}},
  volumes:Object.fromEntries(['certificates','caddy_config','guest_ledger'].map(n=>[n,{name:project+'_'+n}]))
});
test('accepts independent loopback-only rendered Compose configuration',()=>{
  const r=verifyStagedPreviewConfig(fixture(),sha,candidate,caddy);
  assert.equal(r.stagingPort,18443);assert.equal(r.loopbackOnly,true);assert.equal(r.distinctVolumeNames.length,3);
});
test('rejects mutable image, public/production port, common ledger, unsafe bind and bad native dependency',()=>{
  const changes=[
    x=>{x.services.presence.image='unwritten:latest'},
    x=>{x.services.proxy.ports[0].host_ip='0.0.0.0'},
    x=>{x.services.proxy.network_mode='host'},
    x=>{x.networks.default.external=true},
    x=>{x.services.proxy.ports[0].published='443'},
    x=>{x.services.proxy.ports.push({host_ip:'0.0.0.0',published:'8443',target:8443,protocol:'tcp'})},
    x=>{x.volumes.guest_ledger.name='unwritten-preview_guest_ledger'},
    x=>{x.volumes.guest_ledger.external=true},
    x=>{x.volumes.guest_ledger.driver_opts={type:'none',device:'/legacy/ledger',o:'bind'}},
    x=>{x.services.presence.volumes[0].type='bind'},
    x=>{x.services.presence.environment.UW4_PREVIEW_GUEST_COOKIE='off'},
    x=>{x.services.presence.environment.UW4_NATIVE_D09_EXPEDITION_CANDIDATE='on'},
    x=>{x.services.presence.environment.UW4_NATIVE_D09_FLEET_CANDIDATE='on'},
    x=>{delete x.services.presence.environment.UW4_NATIVE_ICE_PUZZLE_CANDIDATE},
    x=>{x.services.presence.environment.UW4_NATIVE_D19_THRESHOLD_CANDIDATE='on'},
    x=>{x.services.presence.environment.UW4_NATIVE_D19_DYNAMIC_CANDIDATE='on'},
    x=>{x.services.presence.environment.UW4_NATIVE_C_APERTURE_CANDIDATE='river'},
    x=>{x.services.presence.environment.UW4_NATIVE_C_APERTURE_VISITOR='a'.repeat(32)},
    x=>{x.services.presence.environment.UW4_NATIVE_C_APERTURE_DRAIN='on'},
    x=>{x.services.presence.environment.UW4_NATIVE_D07_SERVICE_CANDIDATE='on'},
    x=>{x.services.presence.environment.TOWN_RELEASE='d'.repeat(40)},
    x=>{x.services.proxy.volumes[0].read_only=false},
    x=>{x.services.presence.build={context:'.'}},
  ];
  for(const change of changes){const x=fixture();change(x);assert.throws(()=>verifyStagedPreviewConfig(x,sha,candidate,caddy));}
});

test('explicit isolated owner group requires exact mock visitor and allows drain',()=>{
 const x=fixture();Object.assign(x.services.presence.environment,{UW4_NATIVE_C_APERTURE_CANDIDATE:'river',UW4_NATIVE_C_APERTURE_VISITOR:'a'.repeat(32),UW4_NATIVE_C_APERTURE_DRAIN:'on'});
 assert.equal(verifyStagedPreviewConfig(x,sha,candidate,caddy).stagingPort,18443);
});
