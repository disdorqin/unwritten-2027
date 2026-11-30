/// <reference types="vite/client" />
/**
 * Catalog of offline static region packs that ship with the town build. The
 * manifest owns packId/revision; the bounds are the bake footprint (station-40m
 * is `radius 40m around 526.0,305.0`). Adding a region means exporting its pack
 * with `verify-engine-perf-profile.mjs --export-pack`, copying pack+manifest
 * into assets-source/static-packs and adding one entry here.
 */

import station40Manifest from '../../../../../assets-source/static-packs/station-40m.manifest.json';
import station40PackUrl from '../../../../../assets-source/static-packs/station-40m.pack?url';
import {fetchStaticRegionBytes, type StaticRegionSource} from './static-region-host.ts';

/** Station plaza 40m bake, the F-F02 sample (revision d889a693 at PF06). */
export const stationRegion40m:StaticRegionSource=Object.freeze({
  regionId:'station-40m',
  packId:station40Manifest.packId,
  domainId:station40Manifest.domainId,
  revision:station40Manifest.revision,
  bounds:Object.freeze({west:526-40,east:526+40,south:305-40,north:305+40}),
  fetch:(signal)=>fetchStaticRegionBytes(station40PackUrl,signal),
});

export const offlineStaticRegions:readonly StaticRegionSource[]=Object.freeze([stationRegion40m]);
