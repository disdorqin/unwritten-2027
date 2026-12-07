/* B-R06: machine-readable mapping from the legacy 3.x activities/state machines to
   A's fixed-SHA engine ports. Truth stays in the existing server protocol; no
   action is reimplemented locally and no new action id is invented. */
import { writeFileSync } from 'node:fs';

const A_SHA = '54889ab30390d96bbffe83863d5be694feebf302';
const map = {
  schemaVersion: 1,
  adapter: 'b-activity-port-map',
  aFixedSHA: A_SHA,
  honestyNote: 'Prepared mapping only. Actual wiring requires control-room authorisation to merge A SHA into B candidate branch. No activity is claimed playable in 4.0 here.',
  ports: {
    motion: 'MotionAuthorityPort (src/client/engine/player/motion-authority.ts)',
    presence: 'PresenceClient / PresencePollClient (src/client/engine/network/presence-client.ts)',
    activities: 'ActivityRegistry.findInteractable (src/client/engine/interaction/activities.ts)',
    state: 'StateBindingRegistry (src/client/engine/interaction/state-binding.ts)',
    support: 'CollisionSidecar + SupportIndex (src/client/engine/physics/*)',
    domain: 'DomainLoader (src/client/engine/world/domain-loader.ts)',
  },
  bindings: [
    { semanticId: 'cable.front.ride', source: 'viewer.ts:1221 cableController.requestRideAction', actionId: 'presence.cable-ride.request', radius: 2.0, stateSource: 'cableRideSnapshot', port: 'activities+presence' },
    { semanticId: 'underground.returnShaft.depart', source: 'viewer.ts:3652 formalReturnShaftAction', actionId: 'return-shaft/depart', radius: 1.6, stateSource: 'undergroundRuntime.read().returnShaft (expectedRevision)', port: 'activities+presence' },
    { semanticId: 'underground.interlayer.depart', source: 'viewer.ts:3763 formalInterlayerAction', actionId: 'lift/depart', radius: 1.6, stateSource: 'host.interlayerDeparture(target)', port: 'activities+presence' },
    { semanticId: 'underground.firstShaft.depart', source: 'viewer.ts:3789', actionId: 'first-shaft/depart', radius: 1.5, stateSource: 'firstShaft snapshot revision', port: 'activities+presence' },
    { semanticId: 'weiyang.elevator.ride', source: 'viewer.ts:700', actionId: 'ride', radius: 1.4, stateSource: 'presence.goalBElevator', port: 'activities+state' },
    { semanticId: 'weiyang.elevator.call', source: 'viewer.ts:3901', actionId: 'call', radius: 1.4, stateSource: 'car.frame.deck', port: 'activities+state' },
    { semanticId: 'goalB.flight.launch', source: 'viewer.ts:3885', actionId: 'launch', radius: 2.2, stateSource: 'goalBFlight.launchReady', port: 'activities+presence' },
    { semanticId: 'goalB.flight.ignite', source: 'viewer.ts:3887', actionId: 'ignite', radius: 2.2, stateSource: 'assembly.installed.length===3', port: 'activities+presence' },
    { semanticId: 'goalB.skyWing.launch', source: 'viewer.ts:3881', actionId: 'launch', radius: 2.0, stateSource: 'skyWing.launchReady', port: 'activities+presence' },
    { semanticId: 'world.domainTransfer', source: 'viewer.ts:861/910/969', actionId: 'requestWorldDomainTransfer', radius: 2.0, stateSource: 'accepted snapshot / seam certificate', port: 'domain+presence' },
    { semanticId: 'zodiac.stone.pickup', source: 'viewer.ts:3802', actionId: 'pickup', radius: 1.1, stateSource: 'zodiacStars.read()', port: 'activities+state' },
    { semanticId: 'zodiac.stone.deposit', source: 'viewer.ts:3797', actionId: 'deposit', radius: 1.2, stateSource: 'zodiacStars.read()', port: 'activities+state' },
    { semanticId: 'mirror.lake.rotatingDisplay', source: 'mirror-lake-core.chunk anchors', actionId: 'visual-only', radius: 0, stateSource: 'snapshot props', port: 'state' },
    { semanticId: 'mirror.lake.tigerStoneFootpoint', source: 'mirror-lake-core.chunk anchors', actionId: 'visual-only', radius: 0, stateSource: 'resolveMirrorTigerCue', port: 'state' },
    { semanticId: 'tavern.interiorVisibility', source: 'real Scene/tavern userData', actionId: 'visual-only', radius: 0, stateSource: 'presence tavern door state', port: 'state' },
  ],
  blockedForWiring: [
    'DomainLoader accepted-domain entry for sky/weiyang/alien (real review pages captured geometry, not authority)',
    'Two-client real Presence walk-through of a G1 adjacent-chunk slice',
    'Disconnect/reconnect revision reconciliation for return shaft and lift',
    'Control-room authorisation to merge A fixed SHA into v4-legacy-migration',
  ],
};
writeFileSync('assets-source/world-v4/legacy/runtime/b-activity-port-map.json', JSON.stringify(map, null, 2));
console.log('B_ACTIVITY_PORT_MAP', JSON.stringify({ bindings: map.bindings.length, blocked: map.blockedForWiring.length }));
