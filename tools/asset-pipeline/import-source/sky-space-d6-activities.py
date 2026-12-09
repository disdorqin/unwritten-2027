"""D6-pre metadata only. Never registers an action, opens a portal, or mounts a domain."""
import json, hashlib, subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parents[3]
BASE=ROOT/'assets-source/world-v4'
OUT=BASE/'review-d6-pre'
def read(p): return json.loads(p.read_text(encoding='utf8'))
def digest(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def dump(name,obj): (OUT/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2,sort_keys=True)+'\n',encoding='utf8')
r=read(OUT/'registry-candidate.json'); rooms=read(OUT/'room-streaming-candidate.json')
assert r['candidateOnly'] and not r['mountAllowed']
assert rooms['referenceRegistrySha256']==digest(OUT/'registry-candidate.json')
AB=r['referenceAB']
def source(p):
    b=subprocess.check_output(['git','show',AB+':'+p],cwd=ROOT)
    return {'path':p,'sha256':hashlib.sha256(b).hexdigest(),'commit':AB}
T='tools/voxel-tavern/town-blockout/'
paths=['assets-source/world-v4/legacy/runtime/b-activity-port-map.json','src/presence/server.ts','src/presence/start.ts','src/presence/world-domain-registry.ts','src/presence/orbital-gates.ts','src/shared/goal-b-flight-wire.ts','src/shared/goal-b-sky-wing-wire.ts','src/shared/goal-b-elevator-wire.ts','src/shared/starport-assembly.ts']+[T+s for s in ['sky-city-host.ts','goal-b-weiyang-scene.ts','goal-b-mounted-orbital-gate.ts','goal-b-mounted-expedition.ts','goal-b-expedition-transfer-policy.ts','goal-b-expedition-manifest.ts','goal-b-expedition-service.ts','goal-b-sky-exploration-activities.ts','goal-b-weiyang-navigation-activity.ts','goal-b-weiyang-equipment-diagnostic-activity.ts']]
sources={p:source(p) for p in paths}
portmap=json.loads(subprocess.check_output(['git','show',AB+':'+paths[0]],cwd=ROOT))
old={x['semanticId']:x for x in portmap['bindings']}
def legacy(id, event, intents, domains, receipt, guards, sources_, ports=()):
    return dict(id=id,status='legacy-reference-only',enabled=False,approvedActionId=None,event=event,intents=intents,domains=domains,receipt=receipt,guards=guards,sourcePaths=sources_,reviewedPorts=[old[p] for p in ports],reject='keep last accepted server state; no new geometry or permission')
legacyActions=[
legacy('original-mountain-flight','flight-action',['place','ignite','launch','controls','release'],['mountain'],'flight-runtime: domainRevision/version/assembly/flight/launchReady/awaitingSky','three canonical parts; durable accepted foot; original keyOne and overlap; revision and input sequence; server flight/fuel authority; original roof landing',[paths[1],paths[2],paths[5],paths[8]],['goalB.flight.ignite','goalB.flight.launch']),
legacy('original-sky-return-wing','sky-wing-action',['launch','controls','release'],['sky'],'sky-wing-runtime: record/version/domainRevision/launchReady/arrivalDomain','original departure/drop/support; accepted state; return only town,mountain,west,summit',[paths[1],paths[2],paths[6]],['goalB.skyWing.launch']),
legacy('original-weiyang-elevator','weiyang-elevator-action',['call','ride','exit'],['weiyang-hub'],'weiyang-elevator-runtime: frame/complete/actionReady/passengerFoot/exitFoot/acceptedFoot','original lower/middle/upper car; occupancy and accepted foot; journal + guest CAS; target floor server resolved',[paths[1],paths[2],paths[7]],['weiyang.elevator.call','weiyang.elevator.ride']),
legacy('original-starport-S1','world-domain-transfer',['requestId,targetDomain'],['sky','weiyang-hub'],'world-domain-transfer-result','single original tower approach and original docking cabin; canonical story authorization; prepared and legal landing; no second core entrance',[paths[1],paths[4],T+'sky-city-host.ts',T+'goal-b-weiyang-scene.ts',T+'goal-b-mounted-orbital-gate.ts'],['world.domainTransfer']),
legacy('original-expedition','world-domain-transfer',['requestId,targetDomain'],['weiyang-hub','alien-red-landing','alien-red-quarry','alien-garden-dome','alien-garden-isles','alien-signal-relay','alien-signal-observatory'],'world-domain-transfer-result','original console/return support; authorized principal; existing six domains only; host prepares target and server CAS commits',[paths[1],T+'goal-b-mounted-expedition.ts',T+'goal-b-expedition-transfer-policy.ts',T+'goal-b-expedition-manifest.ts',T+'goal-b-expedition-service.ts'],['world.domainTransfer']),
legacy('original-zodiac','zodiac-star-action',['see pinned server and port map'],['original domains only'],'canonical zodiac state','retain original key/story authority; never synthesize pickups or pages',[paths[1],paths[0]],['zodiac.stone.pickup','zodiac.stone.deposit'])]
def pending(id,scope,action,guard,receipt,pc=False):
    return dict(id=id,status='blocked-unregistered',scope=scope,requestedSemantics=action,guardRequired=guard,receiptRequired=receipt,approvedActionId=None,event=None,enabled=False,devicePolicy='PC-only' if pc else 'unbound; no regression to existing mobile actions',reject='preserve last accepted pose, state and closed barriers; no local warp')
newActions=[
pending('sky-state','sky variants','read canonical dream/ruin; presentation-only','same IDs, geometry and collision; existing story flag only','accepted story/state revision'),
pending('candidate-sky-walk','sky expanded islands','physical walk over bridge and runway','AB support, seam and domain bounds approved','authoritative motion'),
pending('candidate-room-door','all candidate room leaves','open/close','reachable handle; accepted state; exact closed/open/swept collision and permissions','server state revision + S transition'),
pending('candidate-pressure-interlock','new station vestibule','open/close/equalize','one pressure boundary closed; occupancy and clearance; canonical endpoints remain sealed','atomic interlock state'),
pending('candidate-ship-board','four new ships','board/exit','real hatch and cabin route; selected V/S ready; owner and accepted feet','accepted seat/foot + revision',True),
pending('candidate-space-flight','four new ships','pilot/throttle/steer/brake','server pilot ownership, input ordering, velocity and collision; no atmospheric action reuse','accepted pose/velocity/ownership + revision',True),
pending('candidate-docking','four new ships','dock/undock/return','surveyed berth, stopped ship, pressure/door/occupancy; safe return','server dock receipt; no client pose',True),
pending('candidate-space-battle','open universe','combat/escort/return','PC only; approved combat authority and recovery; no invented rewards or combat events','server combat/return receipt',True),
pending('candidate-planet-entry','six candidate landing areas','land/return','old domain and return anchor differential; no ID replacement; canonical permission + target S','server transfer result',True),
pending('candidate-x04-glide','candidate-x04','launch/steer/land','original sky-wing event is sky-only; real gate, departure, clearance, landing and server wing authority','server flight/landing receipt; default gate closed'),
pending('candidate-cockpit-ui','new ships','read controls/instruments','presentation driven by accepted pilot state only','approved state binding',True),
pending('candidate-story','new stations','broadcast/telephone/logbook/mission interactions','old five cabins, log pages and zodiac remain canonical; no new storyline permission','approved original story state')]
dynamic=[]
for d in r['dynamic']:
    sc=r['sidecarIndex'][d['assetId']]
    raw=read(ROOT/sc['source']['path'])
    idx=read(ROOT/r['packages'][d['package']]['index'])
    poses=idx.get('openLeafPoses',{})
    pose=poses.get(d['sourceInstanceId']) if isinstance(poses,dict) else None
    if pose is None:
        pose=idx.get('r4GlideCandidate',{}).get('testOpenGatePoses',{}).get(d['sourceInstanceId'])
    # Asset-local door axes remain exactly as authored; do not manufacture an assembly-space open pose.
    spec={k:raw[k] for k in ['hinge','closedYaw','openYaw','openDir','axis','pivot','closedPose','openPose','motion','door','sweep'] if k in raw}
    dynamic.append(dict(**d,actionId=None,event=None,stateOwner=None,sidecar=sc['source'],sourceKind=sc['kind'],sourceDoorSpec=spec,offlineOpenPoseSourceFrame=pose,openPoseApproved=False,defaultPolicy='retain authored default transform; no motion',stateTransition='blocked until AB action, owner, collision and recovery contract'))
# Real portal metadata, no inferred cross-domain edges.
def index(pkg):return read(BASE/pkg/'index.json')
sky=index('sky/core-link-r3')
physical=[
dict(id='sky-core-link',type='same-domain-physical-candidate',geometry={k:sky[k] for k in ['sourceAnchorENH','legacyRouteENH','bridgeStartENH','bridgeEndENH','newRingENH']},enabled=False,authority=None),
dict(id='sky-functional-bridges',type='same-domain-physical-candidate',geometry=index('sky/functional-islands-v1')['bridges'],enabled=False,authority=None)]
station=read(BASE/'space/weiyang-expedition-r3/r4-joint-frames.json')
fleet=index('space/fleet-r3')
x04=index('alien/x04-garden-pillar-sanctuary')
oldDomains=['alien-red-landing','alien-red-quarry','alien-garden-dome','alien-garden-isles','alien-signal-relay','alien-signal-observatory']
origins=[[0,0],[1024,1024],[0,0],[768,768],[0,0],[1024,512]]
landings=[]
for k,domain in enumerate(oldDomains,1):
    pkg=next(p for p in r['packages'] if p.startswith(f'alien/x{k:02d}-') and 'parent' not in p)
    idx=index(pkg)
    assert idx['landingCandidateENH'][:2]==[64,64] and idx['returnCandidateENH'][:2]==[64,64]
    landings.append(dict(package=pkg,candidateDomain=idx['domainId'],oldReferenceDomain=domain,oldOriginEN=origins[k-1],oldEntryLocalEN=[64,64],oldReturnLocalEN=[80,64],oldHeightSource='canonical geometry; not candidate H',candidateLandingENH=idx['landingCandidateENH'],candidateReturnENH=idx['returnCandidateENH'],returnLocalDeltaEN=[-16,0],approved=False,reason='B04: candidate cannot replace old entry, return, checkpoint or wire domain'))
result=dict(candidateOnly=True,mountAllowed=False,referenceAB=AB,referenceRegistrySha256=digest(OUT/'registry-candidate.json'),referenceRoomSha256=digest(OUT/'room-streaming-candidate.json'),sourceHashes=sources,legacyActions=legacyActions,newActions=newActions,localOnlyActivities=[{'id':'sky-city.seed-classification','source':T+'goal-b-sky-exploration-activities.ts'},{'id':'sky-city.star-map-calibration','source':T+'goal-b-sky-exploration-activities.ts'},{'id':'weiyang-navigation-and-diagnostic','source':T+'goal-b-weiyang-navigation-activity.ts'}],dynamicPlacements=dynamic,physicalPortals=physical,stationPortals=rooms['portals'],stationProtectedInterfaces=station,legacyFiveCabins=index('space/weiyang-expedition-r3')['legacyFiveCabins'],candidateLandings=landings,x04Glide=x04['r4GlideCandidate'],fleetRoute={k:fleet[k] for k in ['battleCandidateBoundsENH','escortRouteCandidateENH','safeReturnCandidateENH']},skyVariants=r['stateVariants'],devicePolicy={'newOpenUniverseAndCombat':'PC-only, disabled until approval','existingMobile':'retain all original input/action/return paths; no mobile functionality removed'},authorityPolicy='one existing Presence authority; no new event or approved action; no candidate wire-domain registration; all denied or absent authority fails closed')
assert len(dynamic)==189 and all(not d['enabled'] and d['actionId'] is None for d in dynamic)
dump('activities-candidate.json',result)
print('PASS candidate mapping:',len(legacyActions),'legacy references;',len(newActions),'blocked new semantics;',len(dynamic),'dynamic placements;',len(landings),'old return mismatches; no action registered')
