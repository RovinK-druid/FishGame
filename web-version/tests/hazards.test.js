import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { addEventListener() {} };

const THREE = await import('three');
const { createWorld } = await import('../public/js/world.js');
const { LEVELS, KEEP_CLEAR } = await import('../public/js/levels.js');
const { createLevel } = await import('../public/js/level.js');
const { Player, PLAYER_RADIUS } = await import('../public/js/player.js');
const { updateHazards } = await import('../public/js/hazards.js');

const DT = 1 / 60;
const scene = new THREE.Scene();
const world = createWorld(scene, KEEP_CLEAR);
const level = createLevel(scene, LEVELS[0]);
const colliders = [...world.colliders, ...level.colliders];
const [predator, otherPredator] = level.predators;

function run(seconds, playerPosition, vulnerable = true) {
  let first = null;
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    const hit = updateHazards(level, playerPosition, PLAYER_RADIUS, DT, colliders, vulnerable);
    if (hit && !first) first = hit;
    level.update(i / 60, DT);
  }
  return first;
}

describe('predators', () => {
  beforeEach(() => level.reset());

  test('a far-away player is ignored: the predator only patrols, slowly', () => {
    const start = predator.position.clone();
    run(5, new THREE.Vector3(0, 6, -66));
    assert.equal(predator.state, 'patrol');
    assert.ok(predator.position.distanceTo(start) <= 4 * 5 + 0.5);
  });

  test('a close player is chased, but never faster than 9 units per second', () => {
    const near = new THREE.Vector3(10, 10, 13);
    const before = predator.position.distanceTo(near);
    run(1, near.clone(), false);
    assert.equal(predator.state, 'chase');
    assert.ok(predator.position.distanceTo(new THREE.Vector3(10, 10, -12)) <= 9.1);
    run(3, near.clone(), false);
    assert.ok(predator.position.distanceTo(near) < before);
  });

  test('the player swimming away at full speed gains distance', () => {
    const player = new THREE.Vector3(-40, 10, -12);
    predator.position.set(-20, 10, -12);
    predator.yaw = -Math.PI / 2;
    const gap = predator.position.distanceTo(player);
    for (let i = 0; i < 4 * 60; i++) {
      player.x -= 12 * DT;
      updateHazards(level, player, PLAYER_RADIUS, DT, colliders, false);
    }
    assert.ok(predator.position.distanceTo(player) > gap);
  });

  test('a rock wall stops a predator', () => {
    predator.position.set(10, 10, -30);
    run(15, new THREE.Vector3(10, 10, -42), false);
    assert.ok(predator.position.z > -34);
  });

  test('a closed gate stops a predator and an open gate lets it through', () => {
    predator.position.set(-18, 10, -29);
    const behindGate = new THREE.Vector3(-18, 10, -45);
    run(8, behindGate.clone(), false);
    assert.ok(predator.position.z > -34.5, 'closed gate');
    level.gates[0].open();
    run(10, behindGate.clone(), false);
    assert.ok(predator.position.z < -38, 'open gate');
  });

  test('a bite hurts once, then the predator backs off for 3 seconds', () => {
    const victim = otherPredator.position.clone().add(new THREE.Vector3(1, 0, 0));
    const hit = run(1 / 60, victim.clone());
    assert.equal(hit.kind, 'predator');
    assert.equal(otherPredator.state, 'patrol');
    assert.ok(otherPredator.cooldown > 2.5);
    const again = run(2, victim.clone());
    assert.ok(!again || again.kind !== 'predator', 'no second bite during the cooldown');
  });
});

describe('mines', () => {
  beforeEach(() => level.reset());

  test('touching a mine reports a hit and the mine explodes', () => {
    const mine = level.mines[0];
    const hit = run(0.1, mine.position.clone().add(new THREE.Vector3(0.5, 0, 0)));
    assert.equal(hit.kind, 'mine');
    assert.ok(mine.exploded);
  });

  test('no damage while the player is protected, and the mine stays', () => {
    const mine = level.mines[0];
    assert.equal(run(0.1, mine.position.clone(), false), null);
    assert.ok(!mine.exploded);
  });

  test('a mine 3 units away is not touched', () => {
    const mine = level.mines[0];
    assert.ok(!mine.touches(mine.position.clone().add(new THREE.Vector3(3, 0, 0)), PLAYER_RADIUS));
  });

  test('the explosion flash fades after half a second and reset restores the mine', () => {
    const mine = level.mines[0];
    mine.explode();
    for (let i = 0; i < 60; i++) mine.update(i / 60, DT);
    assert.equal(mine.blast.visible, false);
    level.reset();
    assert.ok(!mine.exploded && mine.group.visible);
  });
});

describe('level reset and knock-back', () => {
  test('reset puts predators and mines back', () => {
    predator.position.set(0, 5, 0);
    level.mines[0].explode();
    level.reset();
    assert.ok(Math.abs(predator.position.x - 10) < 1e-6 && Math.abs(predator.position.z + 12) < 1e-6);
    assert.ok(level.mines.every((m) => !m.exploded));
  });

  test('knock-back pushes the fish away from the source and stops it', () => {
    const player = new Player(scene, LEVELS[0].start);
    player.position.set(0, 10, 0);
    player.speed = 8;
    player.climb = 3;
    player.knockback(0, 10, -2, 4);
    assert.ok(Math.abs(player.position.z - 4) < 1e-6);
    assert.equal(player.speed, 0);
    assert.equal(player.climb, 0);
  });
});