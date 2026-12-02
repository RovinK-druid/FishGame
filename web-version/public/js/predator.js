import * as THREE from 'three';
import { seabedHeight, WORLD_SIZE, WATER_TOP, seededRandom } from './world.js';
import { resolveCollisions } from './physics.js';

const RADIUS = 1.8;
const PATROL_SPEED = 4;
const CHASE_SPEED = 9;
const DETECT_RANGE = 32;
const LOSE_GAP = 16;
const CLIMB_SPEED = 3;
const LIMIT = WORLD_SIZE / 2 - 3;

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function buildPredator() {
  const fish = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0x7b2d3a, flatShading: true });
  const belly = new THREE.MeshStandardMaterial({ color: 0xe3cfc6, flatShading: true });
  const teeth = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true });
  const eyeMaterial = new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xaa0000 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), skin);
  body.scale.set(1.0, 1.1, 2.8);
  fish.add(body);

  const underside = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), belly);
  underside.scale.set(0.85, 0.6, 2.6);
  underside.position.set(0, -0.5, 0.1);
  fish.add(underside);

  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.7, 3), skin);
  fin.position.set(0, 1.5, -0.4);
  fin.scale.x = 0.15;
  fish.add(fin);

  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0, -2.7);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.0, 4), skin);
  tail.rotation.x = Math.PI / 2;
  tail.position.z = -0.7;
  tail.scale.x = 0.2;
  tailPivot.add(tail);
  fish.add(tailPivot);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), eyeMaterial);
    eye.position.set(side * 0.75, 0.45, 2.0);
    fish.add(eye);
  }

  for (let i = -3; i <= 3; i++) {
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.4, 4), teeth);
    tooth.rotation.x = Math.PI;
    tooth.position.set(i * 0.2, -0.55, 2.55);
    fish.add(tooth);
  }

  fish.userData.tailPivot = tailPivot;
  fish.scale.setScalar(1.0);
  return fish;
}

export class Predator {
  constructor(scene, spawn, seed) {
    this.spawn = spawn;
    this.zone = spawn.zone;
    this.chaseSpeed = spawn.chaseSpeed ?? CHASE_SPEED;
    this.detectRange = spawn.detectRange ?? DETECT_RANGE;
    this.rand = seededRandom(1000 + seed);
    this.group = buildPredator();
    this.group.rotation.order = 'YXZ';
    scene.add(this.group);
    this.time = 0;
    this.reset();
  }

  get position() {
    return this.group.position;
  }

  reset() {
    this.group.position.set(this.spawn.x, this.spawn.y, this.spawn.z);
    this.yaw = this.rand() * Math.PI * 2;
    this.state = 'patrol';
    this.cooldown = 0;
    this.target = null;
  }

  pickTarget() {
    const z = this.zone;
    this.target = new THREE.Vector3(
      z.minX + this.rand() * (z.maxX - z.minX),
      3 + this.rand() * 13,
      z.minZ + this.rand() * (z.maxZ - z.minZ),
    );
  }

  touches(playerPos, r) {
    if (this.cooldown > 0) {
      return false;
    }
    return this.group.position.distanceTo(playerPos) < RADIUS + r;
  }

  retreat(playerPos) {
    const p = this.group.position;
    this.cooldown = 3;
    this.state = 'patrol';
    const away = p.clone().sub(playerPos);
    away.y = 0;
    if (away.lengthSq() < 1e-6) {
      away.set(1, 0, 0);
    }
    away.normalize().multiplyScalar(25);
    const target = p.clone().add(away);
    target.x = THREE.MathUtils.clamp(target.x, this.zone.minX, this.zone.maxX);
    target.z = THREE.MathUtils.clamp(target.z, this.zone.minZ, this.zone.maxZ);
    target.y = THREE.MathUtils.clamp(target.y, 3, 16);
    this.target = target;
  }

  update(dt, playerPos, colliders) {
    this.time += dt;
    if (this.cooldown > 0) {
      this.cooldown -= dt;
    }
    const p = this.group.position;
    const distance = p.distanceTo(playerPos);

    if (this.state === 'patrol' && this.cooldown <= 0 && distance < this.detectRange) {
      this.state = 'chase';
    } else if (this.state === 'chase' && (distance > this.detectRange + LOSE_GAP || this.cooldown > 0)) {
      this.state = 'patrol';
    }

    let tx, ty, tz, speed, turnRate;
    if (this.state === 'chase') {
      tx = playerPos.x; ty = playerPos.y; tz = playerPos.z;
      speed = this.chaseSpeed;
      turnRate = 1.7;
    } else {
      if (!this.target || p.distanceTo(this.target) < 3) {
        this.pickTarget();
      }
      tx = this.target.x; ty = this.target.y; tz = this.target.z;
      speed = PATROL_SPEED;
      turnRate = 1.0;
    }

    const difference = wrapAngle(Math.atan2(tx - p.x, tz - p.z) - this.yaw);
    this.yaw += THREE.MathUtils.clamp(difference, -turnRate * dt, turnRate * dt);

    const facing = Math.max(0.2, Math.cos(Math.min(Math.abs(difference), Math.PI / 2)));
    p.x += Math.sin(this.yaw) * speed * facing * dt;
    p.z += Math.cos(this.yaw) * speed * facing * dt;
    p.y += THREE.MathUtils.clamp(ty - p.y, -CLIMB_SPEED * dt, CLIMB_SPEED * dt);

    p.x = THREE.MathUtils.clamp(p.x, -LIMIT, LIMIT);
    p.z = THREE.MathUtils.clamp(p.z, -LIMIT, LIMIT);
    p.y = THREE.MathUtils.clamp(p.y, seabedHeight(p.x, p.z) + RADIUS, WATER_TOP - RADIUS - 1);

    resolveCollisions(p, RADIUS, colliders);

    this.group.rotation.y = this.yaw;
    this.group.rotation.x = -THREE.MathUtils.clamp((ty - p.y) * 0.05, -0.3, 0.3);
    this.group.userData.tailPivot.rotation.y = Math.sin(this.time * (4 + speed)) * 0.5;
  }
}