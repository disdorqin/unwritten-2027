import { r30DeepFrames, r30DeepRoomProposals, r30DepthLinks,
  type R30DepthLink, type R30LayerFrame } from './town-c-r30-deep-layer-contract.js';
import { r30DeepDomains, r30LinkDomain, r30LinkRoom } from './town-c-r30-deep-assembly.js';
import type { R30DeepRoomPort } from './town-c-r30-c2-consumer.js';

type Room = Parameters<R30DeepRoomPort['acceptsRoom']>[1];
const samePoint = (a: Room['origin'], b: Room['origin']) =>
  a.east === b.east && a.north === b.north && a.height === b.height;
const sameRoom = (a: Room, b: Room) => samePoint(a.origin, b.origin) &&
  a.bounds.width === b.bounds.width && a.bounds.depth === b.bounds.depth && a.bounds.height === b.bounds.height;
const sameFrame = (a: R30LayerFrame, b: R30LayerFrame) => a.layer === b.layer && a.status === b.status &&
  a.yaw === b.yaw && a.certifiedBy === b.certifiedBy && samePoint(a.worldOffset, b.worldOffset);
const sameLink = (a: R30DepthLink, b: R30DepthLink) => a.id === b.id && a.from === b.from && a.to === b.to &&
  samePoint(a.start, b.start) && samePoint(a.end, b.end) && a.length === b.length &&
  a.landingRun === b.landingRun && a.width === b.width && a.clearance === b.clearance && a.grade === b.grade;

/**
 * A-side geometry registry for the already-pinned C2 assets. These predicates
 * certify only the exact local layer/frame/link contracts; they do not grant a
 * player, mint a server room, or authorize a transfer. The host separately
 * requires Presence's server-accepted domain foot before exposing a layer.
 */
export function createTownAR30DeepRoomPort(): R30DeepRoomPort {
  return Object.freeze({
    acceptsRoom(domainId, room) {
      const layer = (['minus165', 'minus190'] as const).find(id => r30DeepDomains[id] === domainId);
      if (layer && sameRoom(room, r30DeepRoomProposals[layer])) return true;
      return r30DepthLinks.some(link => r30LinkDomain(link) === domainId && sameRoom(room, r30LinkRoom(link)));
    },
    acceptsFrame(layer, frame) {
      return (layer === 'minus165' || layer === 'minus190') && sameFrame(frame, r30DeepFrames[layer]);
    },
    acceptsLink(link) {
      return r30DepthLinks.some(candidate => sameLink(link, candidate));
    },
  });
}
