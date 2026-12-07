/**
 * world-v4 schema v1 — pure TypeScript contract, NO DOM / PlayCanvas / Three imports.
 * Single-writer: A/ENGINE. Other windows submit content + provisional manifests only.
 * Coordinate authority: E/N/H metres (east / north / height). Render mapping: X=E, Y=H, Z=-N,
 * right-handed. Rotation is a normalized quaternion [x,y,z,w]; scale [sx,sy,sz].
 */
export const SCHEMA_VERSION = 1 as const;

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];

export type AssetKind =
  | 'fixed-static'
  | 'repeated-static'
  | 'discrete-variant'
  | 'dynamic-interactive'
  | 'continuous-visual'
  | 'unresolved';

export interface Transform {
  /** World position in E/N/H metres. */
  position: Vec3;
  /** Normalized quaternion [x,y,z,w]. */
  rotation: Quat;
  scale: Vec3;
}

export interface Bounds {
  min: Vec3;
  max: Vec3;
}

export interface LodLevel {
  level: number;
  uri: string;
  /** Exact encoded resource size from the compiler; not a GPU-memory estimate. */
  byteLength?: number;
}

export interface VisualSpec {
  lods: LodLevel[];
  materialFamily: string;
  bounds: Bounds;
}

export interface CollisionSpec {
  uri: string;
  supportRequired: boolean;
}

export interface Anchor {
  id: string;
  position: Vec3;
}

/** Server-authorized domain seam. Target coordinates are a client prewarm
 * prediction only; the transfer reply supplies the authoritative landing. */
export interface DomainPortalAnchor {
  position: Vec3;
  frameId?: string;
  roomId?: string;
  layerId?: string;
}

export interface DomainPortalSpec {
  id: string;
  toDomain: string;
  source: DomainPortalAnchor;
  target: DomainPortalAnchor;
  radius: number;
}

export interface AssetSource {
  path: string;
  licenseId: string;
  sourceRevision: string;
}

/** Stable asset definition. assetId is permanent; revision/hash change with content. */
export interface AssetDefinition {
  schemaVersion: typeof SCHEMA_VERSION;
  assetId: string;
  owner: string;
  revision: string;
  kind: AssetKind;
  source: AssetSource;
  visual: VisualSpec;
  collision: CollisionSpec;
  anchors: Anchor[];
  dependencies: string[];
}

/** One placed instance. Never embeds the mesh; references an assetId. */
export interface InstanceRecord {
  instanceId: string;
  assetId: string;
  domainId: string;
  chunkId: string;
  transform: Transform;
  /** Optional canonical room/layer placement scope; absent legacy values stay unscoped. */
  roomId?: string;
  layerId?: string;
  /** Optional binding to authoritative state; never stored in GLB extras as authority. */
  stateBinding?: string;
}

export interface ChunkManifest {
  schemaVersion: typeof SCHEMA_VERSION;
  chunkId: string;
  domainId: string;
  /** Bounds of this chunk in E/N/H metres; also drives streaming hysteresis. */
  bounds: Bounds;
  /** Optional spatial hierarchy labels. Omitted on legacy manifests. */
  frameId?: string;
  roomId?: string;
  layerId?: string;
  /** Authored cross-domain portal anchors; absent legacy manifests stay unchanged. */
  portals?: DomainPortalSpec[];
  assets: AssetDefinition[];
  instances: InstanceRecord[];
}

/** worldManifest indexes only domains/chunks/assets; it never duplicates meshes. */
export interface WorldManifest {
  schemaVersion: typeof SCHEMA_VERSION;
  worldId: string;
  domains: DomainEntry[];
}

export interface DomainEntry {
  domainId: string;
  /** Legacy registry id this domain maps to; never invent a network domain from examples. */
  legacyDomainId: string;
  chunks: string[];
}

export interface ValidationIssue {
  severity: 'error' | 'warning';
  path: string;
  message: string;
}

export interface ValidationReport {
  target: string;
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  stats: {
    assets: number;
    instances: number;
    chunks: number;
    byKind: Partial<Record<AssetKind, number>>;
  };
}
