/** Offline validation of rendered Compose JSON. No daemon calls, start, build,
 * pull, credentials or guest-data access. Reject non-loopback ports and any
 * named-volume sharing; verify actual container and image IDs separately. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const project='unwritten-v4-staged-preview';
const guest='/var/lib/unwritten/guest';
const sha=/^[a-f0-9]{40}$/;
const imageId=/^sha256:[a-f0-9]{64}$/;
const onOff=['on','off'];
const expectedVolumeNames=['certificates','caddy_config','guest_ledger'];
const sameKeys=(o,keys)=>Object.keys(o??{}).sort().join(',')===keys.slice().sort().join(',');
const mounted=(service,src,target)=>service.volumes?.some(v=>v.type==='volume'&&v.source===src&&v.target===target&&!v.read_only);
export function verifyStagedPreviewConfig(config,approved, candidateImage, caddyImage){
  assert(sha.test(approved)&&imageId.test(candidateImage)&&imageId.test(caddyImage)&&candidateImage!==caddyImage,'require full approved SHA and immutable, local OCI image IDs');
  assert(config.name===project&&sameKeys(config.services,['proxy','presence']),'incorrect project or service layout');
  const {proxy,presence}=config.services;
  for(const [service,image] of [[proxy,caddyImage],[presence,candidateImage]]){
    assert(service.image===image&&service.pull_policy==='never'&&service.read_only===true,'immutable read-only image required');
    assert(!service.build&&!service.container_name&&!service.privileged&&!service.devices?.length&&!service.cap_add?.length&&!service.volumes_from?.length&&!service.secrets?.length&&!service.configs?.length,'build, fixed-container naming, privileged mode or device passthrough prohibited');
  }
  assert(!proxy.network_mode&&sameKeys(proxy.networks,['default'])&&!presence.networks&&sameKeys(config.networks,['default'])&&config.networks.default.name===project+'_default'&&!config.networks.default.external&&(!config.networks.default.driver||config.networks.default.driver==='bridge'),'foreign, host, or external network detected');
  assert(proxy.ports?.length===1&&proxy.ports[0].host_ip==='127.0.0.1'&&String(proxy.ports[0].published)==='18443'&&Number(proxy.ports[0].target)===8443&&proxy.ports[0].protocol==='tcp','staging must bind only loopback 18443 → TLS 8443');
  assert(presence.network_mode==='service:proxy'&&!presence.ports?.length&&presence.cap_drop?.includes('ALL')&&presence.security_opt?.includes('no-new-privileges:true'),'presence isolation incomplete');
  assert(proxy.environment?.TOWN_RELEASE===approved&&proxy.environment?.TOWN_PREVIEW_SITE==='https://localhost:8443'&&proxy.environment?.TOWN_V4_UPSTREAM==='127.0.0.1:8090','proxy revision or upstream differs');
  const e=presence.environment??{};
  assert(e.TOWN_RELEASE===approved&&e.JA02_TAG===approved&&e.PRESENCE_HOST==='127.0.0.1'&&e.PRESENCE_PORT==='8090','authority revision/host differs');
  for(const k of ['UW4_MOUNTED_RELEASE','UW4_PREVIEW_GUEST_COOKIE','PRESENCE_SECURE_GUEST_COOKIE','PRESENCE_PERSISTENT_GUESTS','PRESENCE_UNIFIED_DOMAINS'])assert(e[k]==='on',k+' must be on');
  assert(e.TEST_FIREWORKS==='off'&&typeof e.PRESENCE_TIERS==='string'&&e.PRESENCE_TIERS.length>0,'preview tiers/fireworks policy absent');
  assert(e.PRESENCE_GUEST_LEDGER_DIR===guest&&e.TOWN_NIGHT_BEACON_RECEIPT===guest+'/night-beacon.json'&&e.TOWN_WEATHER_WARNING_RECEIPT===guest+'/weather-warning.json','ledger or receipt path mismatch');
  for(const k of ['UW4_ORIGINAL_TOUR','UW4_ORIGINAL_SKY_NEIGHBOURHOOD','UW4_NATIVE_D07_CANDIDATE','UW4_NATIVE_D07_SERVICE_CANDIDATE','UW4_NATIVE_D09_EXPEDITION_CANDIDATE','UW4_NATIVE_D09_FLEET_CANDIDATE','UW4_NATIVE_D19_THRESHOLD_CANDIDATE','UW4_NATIVE_D19_DYNAMIC_CANDIDATE','UW4_NATIVE_ICE_PUZZLE_CANDIDATE'])assert(onOff.includes(e[k]),k+' must be explicit on/off');
  assert(e.UW4_NATIVE_D19_DYNAMIC_CANDIDATE!=='on'||e.UW4_NATIVE_D19_THRESHOLD_CANDIDATE==='on','D19 dynamic requires threshold');
  assert(e.UW4_NATIVE_D19_THRESHOLD_CANDIDATE!=='on'||e.UW4_NATIVE_D09_FLEET_CANDIDATE==='on','D19 threshold requires fleet');
  const c=e.UW4_NATIVE_C_APERTURE_CANDIDATE,visitor=e.UW4_NATIVE_C_APERTURE_VISITOR,drain=e.UW4_NATIVE_C_APERTURE_DRAIN;
  assert(['off','river','city'].includes(c)&&['on','off'].includes(drain)&&typeof visitor==='string','explicit C isolated owner mode');
  assert(c==='off'?visitor===''&&drain==='off':/^[a-f0-9]{32}$/.test(visitor),'C owner requires exact isolated visitor (no principal when off)');

  assert(e.UW4_NATIVE_D09_FLEET_CANDIDATE!=='on'||e.UW4_NATIVE_D09_EXPEDITION_CANDIDATE==='on','D09 fleet requires expedition');
  assert(e.UW4_NATIVE_D09_EXPEDITION_CANDIDATE!=='on'||e.UW4_NATIVE_D07_SERVICE_CANDIDATE==='on','D09 requires D07 service');
  assert(e.UW4_NATIVE_D07_SERVICE_CANDIDATE!=='on'||e.UW4_NATIVE_D07_CANDIDATE==='on','D07 service requires canonical D07');
  assert(sameKeys(config.volumes,expectedVolumeNames),'unexpected volume count');
  for(const n of expectedVolumeNames){
    const v=config.volumes[n];
    assert(v.name===project+'_'+n&&!v.external&&(!v.driver||v.driver==='local')&&!Object.keys(v.driver_opts??{}).length,'foreign, aliased or nonlocal volume '+n);
  }
  assert(presence.volumes?.length===1&&mounted(presence,'guest_ledger',guest),'presence needs exactly its own native named ledger');
  assert(proxy.volumes?.length===3&&mounted(proxy,'certificates','/data')&&mounted(proxy,'caddy_config','/config')&&proxy.volumes.some(v=>v.type==='bind'&&v.target==='/etc/caddy/Caddyfile'&&v.read_only===true&&/[/\\]Caddyfile\.v4-rehearsal$/.test(v.source)), 'proxy mount layout differs');
  return {approved, candidateImage, stagingPort:18443, loopbackOnly:true, distinctVolumeNames:expectedVolumeNames.map(n=>project+'_'+n), scope:'rendered Compose plan only; not daemon/container identity, gameplay or production readiness'};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [approved,candidateImage,caddyImage]=process.argv.slice(2);
  assert(process.argv.length===5,'usage: docker compose config --format json | node verify-staged-preview-config.mjs <approvedSHA> <candidateImageID> <caddyImageID>');
  const config=JSON.parse(readFileSync(0,'utf8'));
  console.log(JSON.stringify(verifyStagedPreviewConfig(config,approved,candidateImage,caddyImage)));
}
