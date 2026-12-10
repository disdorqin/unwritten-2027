import {summitReleaseApproaches} from '../../../shared/za22-summit-presence-domain';
type Anchor={east:number;north:number};
export const upperRepairAnchors={brake:{east:276.72,north:696.75},cableWheel:{east:280.25,north:696.75},weightTower:{east:281.2,north:699.25},weightFrame:{east:276.2,north:698.8}};
export function upperSite(p:Anchor&{height:number},stage:unknown,certify:()=>boolean,owner:()=>boolean){
 if(stage==='dormant'&&summitReleaseApproaches.some(a=>Math.abs(p.height-a.height)<=.43&&Math.hypot(p.east-a.east,p.north-a.north)<=1.35)&&certify())return 'release';
 if(stage==='one-station'&&Math.abs(p.height-347)<=.43&&Math.abs(p.east-279)<=4.1&&Math.abs(p.north-698)<=4.85&&owner()&&certify())return 'repair';
}
type Anchors=typeof upperRepairAnchors;
export function repairStep(s:Record<string,unknown>,cableRepairAnchors:Anchors,at:(a:Anchor)=>boolean){
  const impacts = Number(s.impacts ?? 0), brake = s.brakePulled === true;
  const aligned = s.cableAligned === true, turns = Number(s.cableTurns ?? 0);
  const weights = Array.isArray(s.weightMounted) ? s.weightMounted as boolean[] : [];
  const carried = typeof s.carriedWeight === 'number' ? s.carriedWeight : undefined;
  if (impacts < 9 && at(cableRepairAnchors.brake)) {
    return { label: `E · 除锈 ${impacts}/9`, event: { kind: 'strike-rust' } };
  }
  if (impacts >= 9 && !brake && at(cableRepairAnchors.brake)) {
    return { label: 'E · 拉下手刹', event: { kind: 'pull-brake' } };
  }
  if (brake && !aligned && at(cableRepairAnchors.cableWheel)) {
    return { label: 'E · 拉紧缆索', event: { kind: 'pry-cable', effort: .125 } };
  }
  if (aligned && turns < 3 && at(cableRepairAnchors.cableWheel)) {
    return { label: `E · 绞紧缆索 ${turns}/3`, event: { kind: 'tighten-cable' } };
  }
  if (carried !== undefined && s.carriedBySelf !== true) return undefined;
  if (carried !== undefined && at(cableRepairAnchors.weightFrame)) {
    return { label: 'E · 挂上配重', event: { kind: 'hang-weight', index: carried } };
  }
  if (carried === undefined && at(cableRepairAnchors.weightTower)) {
    const index = weights.findIndex((mounted) => !mounted);
    if (index >= 0) return { label: 'E · 取下配重', event: { kind: 'take-weight', index } };
  }
  return undefined;
}
