// Diagnostic export only. Never use the result in a production build.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';

const ref = 'dbd2c6e018a0fa989d333f3818a748050cdfc37b';
const path = 'tools/voxel-tavern/town-blockout/viewer.ts';
const expectedBlob = '3829ead6e4400123c570680e0e6381d35e130566';
const anchor = '  applySouthWeatherPresentation(scene,weatherFog,weather,skyFrame,particleDensityScale(),regionalWeather?.weather);\n';
const args = process.argv.slice(2);
const check = args.length === 1 && args[0] === '--check';
if (!check && !(args.length === 2 && args[0] === '--out' && isAbsolute(args[1]))) {
  throw Error('Usage: node tests/browser/daot-storm-a-viewer-export.mjs --check OR --out <new absolute scratch file>');
}

const source = execFileSync('git', ['show', ref + ':' + path], { maxBuffer: 2 * 1024 * 1024 });
const hash = createHash('sha1').update('blob ' + source.length + '\0').update(source).digest('hex');
if (hash !== expectedBlob) throw Error('The pinned old game viewer Git blob does not match');
const text = source.toString('utf8');
if (text.indexOf(anchor) < 0 || text.indexOf(anchor) !== text.lastIndexOf(anchor) || text.includes('__daotStormA')) {
  throw Error('Expected exactly one unmodified original weather presentation call');
}
const probe = `  // Daot diagnostic archive only; reads actual simulation and render state.
  if (previewOptions.has('daotStormProbe') && ['127.0.0.1','localhost'].includes(location.hostname)) {
    Reflect.set(window,'__daotStormA',{
      epochMs:presence.serverNow(),dawnEpoch:weatherDawnEpoch,weather:outdoorWeather,
      ceremony:ceremonyState.phase,fixedAuditClock:localLightingReview&&reviewNight!==undefined,foot:[shedEast,shedNorth,shedFeet],region:regionalWeather?.weather.region,
      whiteoutSeverity:regionalWeather?.weather.severity,whiteoutTintApplied:!!regionalWeather?.weather.skyColor,
      sky:(scene.background as Color).getHex(),
      fog:{color:weatherFog.color.getHex(),near:weatherFog.near,far:weatherFog.far},
      ambient:{color:ambient.color.getHex(),intensity:ambient.intensity},
      sun:{color:sun.color.getHex(),intensity:sun.intensity,xyz:sun.position.toArray()},
    });
  }
  // Capture the lamp pool selected by the ordinary update, not by the QA camera.
  if (previewOptions.has('daotLightProbe') && ['127.0.0.1','localhost'].includes(location.hostname)) {
    const token=Reflect.get(window,'__daotLampRequest');
    if (typeof token==='number' && Number.isSafeInteger(token) && Reflect.get(window,'__daotLampA')?.token!==token) {
      const lamps:{xyz:number[];intensity:number;range:number;decay:number;shadow:boolean}[]=[];
      scene.traverseVisible(node=>{
        if (node instanceof PointLight && node.intensity>0 && node.color.getHex()===0xffb469 && node.distance===13 && node.decay===2) {
          lamps.push({xyz:node.getWorldPosition(new Vector3()).toArray(),intensity:node.intensity,
            range:node.distance,decay:node.decay,shadow:node.castShadow});
        }
      });
      Reflect.set(window,'__daotLampA',{token,lamps,walking,night:nightMode,ceremony:ceremonyState.phase,
        fixedAuditClock:localLightingReview&&reviewNight!==undefined,epochMs:presence.serverNow(),dawnEpoch:weatherDawnEpoch,
        weather:outdoorWeather,foot:[shedEast,shedNorth,shedFeet],
        camera:{eye:camera.position.toArray(),rotation:camera.quaternion.toArray(),fov:camera.fov,near:camera.near,far:camera.far}});
    }
  }
`;
const exported = text.replace(anchor, () => anchor + probe);
if (!check) writeFileSync(args[1], exported, { flag: 'wx' }); // Never overwrite an existing archive/runtime file.
console.log(JSON.stringify({ check, ref, path, originalBlob: hash,
  instrumentedSha256: createHash('sha256').update(exported).digest('hex') }));
