// Computer opponent: picks a plan a few times a second and sticks to it.
import { distance, nearest, heldBy, ladderInReach, tableNear, MOVES } from './combat.js';

export function createAI(rng = Math.random) {
  return { rng, wait: 0.6, plan: { x: 0, z: 0, block: false }, mashWait: 0 };
}

export function think(ai, match, i, dt) {
  const me = match.fighters[i];
  // Break up someone else's pin first; otherwise go for whoever is standing closest.
  const pin = match.pin;
  const foe = (pin && pin.by !== i && pin.on !== i && match.fighters[pin.by])
    || nearest(match, i, (f) => f.state !== 'down' && f.state !== 'pinned') || nearest(match, i) || me;
  let action = null, mash = false;

  ai.mashWait -= dt;
  if ((me.state === 'pinned' || me.state === 'down') && ai.mashWait <= 0) {
    mash = true;
    ai.mashWait = 0.11 + ai.rng() * 0.08;
  }

  // On top of the ladder: take a moment, then jump.
  if (me.state === 'perch') {
    return { x: 0, z: 0, block: false, mash, action: me.t > 0.35 ? 'punch' : null };
  }

  ai.wait -= dt;
  if (ai.wait <= 0 && me.state === 'idle') {
    ai.wait = 0.22 + ai.rng() * 0.22;
    const d = distance(me, foe), r = ai.rng();
    const toward = { x: (foe.x - me.x) / (d || 1), z: (foe.z - me.z) / (d || 1), block: false };
    const stand = { x: 0, z: 0, block: false };
    const away = { x: -toward.x, z: -toward.z, block: false };
    ai.plan = stand;
    const standing = match.props.find((p) => p.type === 'ladder' && !p.broken && p.up && p.user === null);
    const holding = heldBy(match, i);
    if (holding && d > 1 && (foe.state === 'down' ? d < 4.5 : d > 2.4 && r < 0.5)) {
      action = 'grab'; // stand the ladder up
    } else if (standing && distance(me, standing) < 4 && (foe.state === 'down' ? foe.hp >= 35 : d > 1.8)) {
      const gap = distance(me, standing) || 1;
      if (gap <= 1.2 && d > MOVES.grab.range) action = 'grab';
      else ai.plan = { x: (standing.x - me.x) / gap, z: (standing.z - me.z) / gap, block: false };
    } else if (foe.state === 'down') {
      if (foe.hp < 65) { ai.plan = d > 1.5 ? toward : stand; if (d <= 1.8) action = 'pin'; }
      else ai.plan = d < 2.2 ? away : stand;
    } else if (foe.state === 'attack' && d < 2 && r < 0.4) {
      ai.plan = { x: 0, z: 0, block: true };
    } else if (me.gain >= 100) {
      if (d <= MOVES.finisher.range - 0.15) action = 'finisher'; else ai.plan = toward;
    } else if (me.stamina < 20) {
      ai.plan = away;
    } else if (heldBy(match, i)) {
      if (d <= MOVES.swing.range - 0.3) action = 'punch'; else ai.plan = toward;
    } else if (d > 2.2 && ladderInReach(match, me)) {
      action = 'grab';
    } else if (d <= MOVES.grab.range && tableNear(match, foe) && r < 0.8) {
      action = 'grab';
    } else if (d > 1.6) {
      const ladder = match.props.find((p) => p.type === 'ladder' && !p.broken && !p.up && p.holder === null);
      const fetch = ladder && distance(me, ladder) < 3 && d > 2.5 && r < 0.5;
      ai.plan = fetch
        ? { x: (ladder.x - me.x) / (distance(me, ladder) || 1), z: (ladder.z - me.z) / (distance(me, ladder) || 1), block: false }
        : toward;
    } else if (r < 0.34) action = 'punch';
    else if (r < 0.52) action = 'kick';
    else if (r < (foe.blocking ? 0.9 : 0.66)) { action = d <= MOVES.grab.range ? 'grab' : 'kick'; }
    else if (r < 0.76) ai.plan = { x: 0, z: 0, block: true };
    else if (r < 0.88) ai.plan = away;
  }
  return { ...ai.plan, action, mash };
}
