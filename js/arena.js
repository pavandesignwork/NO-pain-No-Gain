// The building: ring, barricades, entrance ramp and crowd.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { RING } from './combat.js';

export const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });
export function mesh(parent, geo, color, x = 0, y = 0, z = 0, extra) {
  const m = new THREE.Mesh(geo, mat(color, extra));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cylinder = (r, h) => new THREE.CylinderGeometry(r, r, h, 10);

// Returns a function that animates the crowd; `hype` runs from 0 to 1.
export function buildArena(scene) {
  scene.add(new THREE.HemisphereLight(0xdbe6ff, 0x20202a, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(3, 12, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
  scene.add(sun);

  const edge = RING + 0.6, floor = -0.95;
  mesh(scene, box(edge * 2 + 0.3, 0.9, edge * 2 + 0.3), 0x17181d, 0, -0.47, 0); // apron
  mesh(scene, box(edge * 2, 0.06, edge * 2), 0xd5d8e0, 0, -0.03, 0);            // canvas
  for (let n = -4; n <= 4; n += 2) mesh(scene, box(0.03, 0.005, edge * 2), 0xc3c7d1, n, 0.003, 0);
  mesh(scene, box(60, 0.1, 60), 0x2c2d33, 0, floor - 0.05, 0);

  // Steel posts, three ropes a side, pads where they meet.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    mesh(scene, cylinder(0.09, 2.9), 0x9aa0ab, sx * edge, 0.45, sz * edge, { metalness: 0.8, roughness: 0.35 });
    for (const y of [0.55, 1.05, 1.55]) {
      mesh(scene, box(0.3, 0.16, 0.3), 0x15151a, sx * (edge - 0.14), y, sz * (edge - 0.14)).rotation.y = Math.PI / 4;
    }
  }
  for (const y of [0.55, 1.05, 1.55]) {
    for (const [x, z, turn] of [[0, -edge, 0], [0, edge, 0], [-edge, 0, 1], [edge, 0, 1]]) {
      const rope = mesh(scene, cylinder(0.028, edge * 2), 0x8d929c, x, y, z);
      rope.rotation.set(turn ? Math.PI / 2 : 0, 0, turn ? 0 : Math.PI / 2);
      if (z > 0) { Object.assign(rope.material, { transparent: true, opacity: 0.3 }); rope.castShadow = false; }
    }
  }
  // Steel steps at two corners.
  for (const [x, z] of [[edge + 0.55, -edge + 0.6], [-edge - 0.55, edge - 0.6]]) {
    for (let n = 0; n < 3; n++) mesh(scene, box(0.9 - n * 0.25, 0.3, 1.1), 0x60646e, x, floor + 0.15 + n * 0.3, z, { metalness: 0.6 });
  }

  // Entrance ramp and lit stage behind the ring.
  mesh(scene, box(3.6, 0.2, 11), 0x565c74, 0, floor + 0.1, -edge - 6);
  for (const x of [-1.9, 1.9]) mesh(scene, box(0.12, 0.25, 11), 0xbcd0ff, x, floor + 0.2, -edge - 6, { emissive: 0x4a6cc0 });
  for (let n = 0; n < 12; n++) mesh(scene, box(3.4, 0.02, 0.08), 0x767d99, 0, floor + 0.22, -edge - 1.2 - n * 0.85);
  mesh(scene, box(7, 4.5, 0.4), 0x1b2140, 0, 1.2, -edge - 12);
  for (const x of [-2.6, 0, 2.6]) mesh(scene, box(1.4, 3.4, 0.1), 0x9db8ff, x, 1.3, -edge - 11.75, { emissive: 0x3352b0 });

  // Black barricade, with a gap for the ramp.
  const wall = 8.4;
  for (const x of [-1, 1]) {
    mesh(scene, box(6.2, 1.1, 0.25), 0x101014, x * 5.2, floor + 0.55, -wall);
    mesh(scene, box(0.25, 1.1, 16), 0x101014, x * wall, floor + 0.55, -0.4);
  }

  // Crowd: a shirt, a head and two arms for each fan, drawn in batches.
  const seats = [];
  for (let row = 0; row < 5; row++) {
    const lift = floor + 0.7 + row * 0.55;
    for (let s = -20; s <= 20; s++) if (Math.abs(s * 0.68) > 2.6) seats.push([s * 0.68, lift, -wall - 0.7 - row * 1.1]);
    for (let s = -13; s <= 12; s++) for (const side of [-1, 1]) seats.push([side * (wall + 0.7 + row * 1.1), lift, s * 0.68]);
  }
  const batch = (geo) => {
    const m = new THREE.InstancedMesh(geo, mat(0xffffff), seats.length * (geo.userData.per || 1));
    scene.add(m);
    return m;
  };
  const armGeo = box(0.09, 0.42, 0.09);
  armGeo.userData.per = 2;
  const shirts = batch(new THREE.CapsuleGeometry(0.2, 0.35, 3, 8)), heads = batch(new THREE.SphereGeometry(0.15, 8, 6)), arms = batch(armGeo);
  const skins = [0xf1c7a3, 0xc98e63, 0x8d5a3b, 0xe0ac86];
  const tops = [0x222226, 0xb91c1c, 0xe5e7eb, 0x1d4ed8, 0x15803d, 0x3f3f46, 0x111114, 0x7c3aed];
  const color = new THREE.Color();
  seats.forEach((_, i) => {
    const shirt = tops[Math.floor(Math.random() * tops.length)], skin = skins[i % skins.length];
    shirts.setColorAt(i, color.setHex(shirt));
    heads.setColorAt(i, color.setHex(skin));
    arms.setColorAt(i * 2, color.setHex(skin));
    arms.setColorAt(i * 2 + 1, color.setHex(skin));
  });
  const dummy = new THREE.Object3D();
  const place = (target, n, x, y, z, roll = 0) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, roll);
    dummy.updateMatrix();
    target.setMatrixAt(n, dummy.matrix);
  };
  return (time, hype) => {
    seats.forEach(([x, y, z], i) => {
      const bob = y + Math.max(0, Math.sin(time * (3 + (i % 5)) + i)) * (0.04 + hype * 0.25);
      const cheer = hype > 0.3 || i % 7 === 0 ? 2.6 : 0.25;
      place(shirts, i, x, bob, z);
      place(heads, i, x, bob + 0.52, z);
      place(arms, i * 2, x - 0.27, bob + (cheer > 1 ? 0.35 : 0), z, -cheer);
      place(arms, i * 2 + 1, x + 0.27, bob + (cheer > 1 ? 0.35 : 0), z, cheer);
    });
    for (const m of [shirts, heads, arms]) m.instanceMatrix.needsUpdate = true;
  };
}

export function createPropModel(type) {
  const group = new THREE.Group();
  if (type === 'table') {
    // Two halves, so it can fold in the middle when somebody lands on it.
    group.userData.halves = [-1, 1].map((side) => {
      const half = new THREE.Group();
      half.position.set(side * 0.8, 0, 0);
      group.add(half);
      mesh(half, box(0.8, 0.09, 0.85), 0x6b3f22, -side * 0.4, 0.62, 0);
      for (const z of [-0.34, 0.34]) mesh(half, box(0.06, 0.6, 0.06), 0x22242a, -side * 0.1, 0.3, z, { metalness: 0.7 });
      return half;
    });
  } else {
    // Two ladder frames: lying flat they sit together, stood up they open into an A.
    group.userData.frames = [-1, 1].map(() => {
      const frame = new THREE.Group();
      group.add(frame);
      buildFrame(frame);
      return frame;
    });
  }
  return group;

  function buildFrame(group) {
    for (const x of [-0.28, 0.28]) mesh(group, box(0.07, 2, 0.07), 0xb8bec9, x, 0, 0, { metalness: 0.7, roughness: 0.4 });
    for (let y = -0.8; y <= 0.81; y += 0.32) mesh(group, box(0.56, 0.05, 0.09), 0x9aa0ab, 0, y, 0, { metalness: 0.7 });
  }
}
