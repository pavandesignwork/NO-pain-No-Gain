// Wrestler and referee figures, built from rounded shapes.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { mesh, box } from './arena.js';

const capsule = (r, length) => new THREE.CapsuleGeometry(r, length, 4, 12);
const ball = (r) => new THREE.SphereGeometry(r, 14, 10);

// A jointed arm or leg: `top` swings from the shoulder or hip, `bottom` from the elbow or knee.
function limb(parent, x, y, length, r, upper, lower) {
  const top = new THREE.Group();
  top.position.set(x, y, 0);
  parent.add(top);
  mesh(top, ball(r * 1.2), upper);
  mesh(top, capsule(r, length - r), upper, 0, -length / 2, 0);
  const bottom = new THREE.Group();
  bottom.position.y = -length;
  top.add(bottom);
  mesh(bottom, capsule(r * 0.85, length - r), lower, 0, -length / 2, 0);
  return { top, bottom, length, r };
}

export function createModel(look) {
  const root = new THREE.Group(), body = new THREE.Group(), torso = new THREE.Group();
  root.add(body);
  body.add(torso);
  root.scale.setScalar(look.size);
  torso.position.y = 0.95;

  const shirt = look.shirt ?? look.skin;
  mesh(torso, capsule(0.2, 0.12), look.color, 0, 0.02, 0).scale.z = 0.8;          // trunks
  mesh(torso, capsule(0.19, 0.2), shirt, 0, 0.25, 0).scale.z = 0.75;              // stomach
  mesh(torso, capsule(0.23, 0.2), shirt, 0, 0.55, 0).scale.set(1.45, 1, 0.8);     // chest
  for (const x of [-0.14, 0.14]) mesh(torso, ball(0.14), shirt, x, 0.6, 0.1).scale.set(1, 0.75, 0.55);
  mesh(torso, capsule(0.09, 0.08), look.skin, 0, 0.82, 0);                        // neck

  const head = mesh(torso, ball(0.18), look.skin, 0, 1.02, 0);
  head.scale.set(0.95, 1.1, 1);
  for (const x of [-0.065, 0.065]) mesh(head, ball(0.022), 0x17120f, x, 0.02, 0.165);
  mesh(head, box(0.06, 0.05, 0.05), look.skin, 0, -0.03, 0.18);
  if (look.hair !== null) mesh(head, new THREE.SphereGeometry(0.19, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.4), look.hair, 0, 0.015, -0.012);
  if (look.beard) mesh(head, ball(0.11), look.beard, 0, -0.11, 0.09).scale.set(1.2, 0.8, 0.8);
  if (look.band) mesh(head, new THREE.TorusGeometry(0.175, 0.025, 6, 18), look.band, 0, 0.07, 0).rotation.x = Math.PI / 2;

  const arms = [-1, 1].map((s) => {
    const arm = limb(torso, s * 0.44, 0.66, 0.36, 0.11, shirt, look.skin);
    mesh(arm.bottom, capsule(0.095, 0.03), look.color, 0, -0.27, 0);              // wrist tape
    mesh(arm.bottom, ball(0.1), look.skin, 0, -0.4, 0);                           // fist
    return arm;
  });
  const legColor = look.tights ?? look.skin;
  const legs = [-1, 1].map((s) => {
    const leg = limb(body, s * 0.17, 0.95, 0.45, 0.13, look.tights ?? look.color, legColor);
    mesh(leg.bottom, ball(0.125), 0x15151a, 0, 0, 0.02);                          // knee pad
    mesh(leg.bottom, capsule(0.12, 0.2), look.boots, 0, -0.32, 0);                // boot
    mesh(leg.bottom, box(0.2, 0.12, 0.34), look.boots, 0, -0.47, 0.07);
    return leg;
  });
  return { root, body, torso, arms, legs };
}

export const LOOKS = {
  mule:    { size: 1.14, skin: 0xc98e63, color: 0xb91c1c, boots: 0x141416, hair: null, beard: 0x2b1a10 },
  viper:   { size: 0.96, skin: 0x8d5a3b, color: 0x16a34a, tights: 0x14532d, boots: 0x0f172a, hair: 0x111111, band: 0x4ade80 },
  thunder: { size: 1.02, skin: 0xe8b894, color: 0x1d4ed8, boots: 0xe5e7eb, hair: 0xe5e7eb, beard: 0xf1f5f9 },
};

export function createReferee() {
  const ref = createModel({ size: 0.92, skin: 0xd9a47c, color: 0x111114, shirt: 0xf1f5f9, tights: 0x111114, boots: 0x111114, hair: 0x241a14 });
  for (const x of [-0.24, -0.08, 0.08, 0.24]) mesh(ref.torso, box(0.055, 0.5, 0.39), 0x111114, x, 0.42, 0);
  return ref;
}
