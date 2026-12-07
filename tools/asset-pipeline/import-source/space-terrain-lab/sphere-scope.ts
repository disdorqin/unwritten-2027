export const LEGACY_IDS=['alien-red-landing','alien-red-quarry','alien-garden-dome','alien-garden-isles','alien-signal-relay','alien-signal-observatory'] as const;
export function assertNewSphereScope(domainId:string){if(typeof domainId!=='string'||!domainId.startsWith('lab-new-')||LEGACY_IDS.some(id=>id===domainId))throw Error('new sphere cannot replace an old domain or unknown scope');}
