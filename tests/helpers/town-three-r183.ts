// Tests that construct objects consumed by the Voxel Tavern host must use
// the exact ESM Three.js instance resolved by that host (currently r183).
// The repository root intentionally keeps r180 for separate legacy tools.
import type * as ThreeTypes from 'three';

// @ts-expect-error The tool package's runtime build intentionally ships JS without declarations.
const runtime = await import('../../tools/voxel-tavern/node_modules/three/build/three.module.js') as unknown as typeof ThreeTypes;
if (runtime.REVISION !== '183') {
  throw new Error(`Town performance fixtures require host Three r183, found r${runtime.REVISION}`);
}

export const {
  Box3, BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DataTexture, DoubleSide, Float32BufferAttribute, Fog, Group,
  InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, NearestFilter,
  MeshLambertMaterial, MeshStandardMaterial, Object3D, OrthographicCamera,
  PerspectiveCamera, PlaneGeometry, PointLight, Quaternion, Scene, ShaderMaterial, Sphere, SphereGeometry,
  StaticDrawUsage, Texture, Vector3,
} = runtime;

export type BufferGeometry = ThreeTypes.BufferGeometry;
export type Box3 = ThreeTypes.Box3;
export type BoxGeometry = ThreeTypes.BoxGeometry;
export type BufferAttribute = ThreeTypes.BufferAttribute;
export type Color = ThreeTypes.Color;
export type CylinderGeometry = ThreeTypes.CylinderGeometry;
export type Quaternion = ThreeTypes.Quaternion;
export type DataTexture = ThreeTypes.DataTexture;
export type Fog = ThreeTypes.Fog;
export type Group = ThreeTypes.Group;
export type InstancedMesh = ThreeTypes.InstancedMesh;
export type Material = ThreeTypes.Material;
export type Matrix4 = ThreeTypes.Matrix4;
export type Mesh = ThreeTypes.Mesh;
export type MeshBasicMaterial = ThreeTypes.MeshBasicMaterial;
export type MeshLambertMaterial = ThreeTypes.MeshLambertMaterial;
export type MeshStandardMaterial = ThreeTypes.MeshStandardMaterial;
export type Object3D = ThreeTypes.Object3D;
export type OrthographicCamera = ThreeTypes.OrthographicCamera;
export type PerspectiveCamera = ThreeTypes.PerspectiveCamera;
export type PlaneGeometry = ThreeTypes.PlaneGeometry;
export type PointLight = ThreeTypes.PointLight;
export type Scene = ThreeTypes.Scene;
export type ShaderMaterial = ThreeTypes.ShaderMaterial;
export type SphereGeometry = ThreeTypes.SphereGeometry;
export type Texture = ThreeTypes.Texture;
export type Vector3 = ThreeTypes.Vector3;
