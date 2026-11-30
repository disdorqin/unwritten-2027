import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';

/**
 * Flush floor inlays for the relay's existing calibration alcove. They are
 * authored visuals only: the station's original support and blocker set stays
 * authoritative, and these marks create no interaction or new physical area.
 */
export function addSilentRelayServiceDressing(parent: Group): Group {
  const group = new Group();
  group.name = 'goal-a:silent-signal:relay-service-dressing';
  group.userData = {
    owner: 'goal-a', domainId: 'alien-signal-relay', spaceId: 'relay-station/service-floor',
    assetId: 'ga-ca03-silent-relay-service-dressing', revision: 'r1', kind: 'static-visual',
    source: 'project-authored-native-geometry', derived: false, prototypeId: 'relay-floor-inlay',
    collision: false, interaction: false, collisionOwner: 'existing-signal-relay-station',
  };
  const geometry = new BoxGeometry(1, 1, 1);
  const steel = new MeshStandardMaterial({ color: '#667680', metalness: 0.28, roughness: 0.82, flatShading: true });
  const signal = new MeshStandardMaterial({ color: '#5aa7ad', emissive: '#16444a', emissiveIntensity: 0.16,
    metalness: 0.12, roughness: 0.88, flatShading: true });

  const strip = (id: string, material: MeshStandardMaterial, start: Vector3, end: Vector3, width: number, height: number) => {
    const delta = end.clone().sub(start);
    const mesh = new Mesh(geometry, material);
    mesh.name = `goal-a:relay-service:${id}`;
    mesh.position.copy(start).add(end).multiplyScalar(0.5);
    mesh.position.y = height;
    mesh.scale.set(delta.length(), 0.018, width);
    mesh.rotation.y = -Math.atan2(delta.z, delta.x);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.userData = { owner: 'goal-a', assetId: 'ga-ca03-silent-relay-service-dressing',
      partId: id, revision: 'r1', kind: 'static-visual', collision: false, interaction: false };
    group.add(mesh);
  };
  // Six inset guide bars lead from the actual north threshold into the central
  // service ring; paired side bars mark four calibration stands without
  // covering the existing console or blocking the door lane.
  for (let i = 0; i < 6; i++) {
    const z = -3.92 + i * 0.37;
    strip(`guide-${i + 1}`, i % 2 === 0 ? signal : steel,
      new Vector3(0, 0, z), new Vector3(0, 0, z + 0.22), 0.11, 0.369);
  }
  const radius = 1.72;
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6 + Math.PI / 12;
    const b = (i + 1) * Math.PI / 6 + Math.PI / 12;
    strip(`alignment-ring-${i + 1}`, i % 3 === 0 ? signal : steel,
      new Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius),
      new Vector3(Math.cos(b) * radius, 0, Math.sin(b) * radius), 0.075, 0.369);
  }
  // Paired registration marks on the ring cardinal axes echo the dish's three
  // arms, but remain flush and never cast runtime light.
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + i * Math.PI * 2 / 3;
    const x = Math.cos(a) * 2.38, z = Math.sin(a) * 2.38;
    strip(`arm-registration-${i + 1}`, signal,
      new Vector3(x - 0.2, 0, z), new Vector3(x + 0.2, 0, z), 0.09, 0.369);
  }
  parent.add(group);
  return group;
}
