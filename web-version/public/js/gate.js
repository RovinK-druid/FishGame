import * as THREE from 'three';

export const GAP_HALF = 5.5;

export class Gate {
  constructor(scene, x, z, gapHalf = GAP_HALF) {
    this.x = x;
    this.z = z;
    this.gapHalf = gapHalf;
    this.opened = false;

    this.postMaterial = new THREE.MeshStandardMaterial({
      color: 0xffd34d, emissive: 0xffa800, emissiveIntensity: 0.9, flatShading: true,
    });
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 26, 6), this.postMaterial);
      post.position.set(x + side * (gapHalf + 0.1), 11, z);
      scene.add(post);
    }

    this.barrier = new THREE.Mesh(
      new THREE.PlaneGeometry(gapHalf * 2 + 1.6, 24),
      new THREE.MeshBasicMaterial({
        color: 0x5ff0ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    this.barrier.position.set(x, 11, z);
    scene.add(this.barrier);

    this.collider = { type: 'box', x, y: 11, z, hx: gapHalf + 0.8, hy: 12, hz: 0.6, enabled: true };
  }

  isNear(position, distance = 10) {
    return Math.hypot(position.x - this.x, position.z - this.z) < distance;
  }

  open() {
    this.opened = true;
    this.collider.enabled = false;
    this.barrier.visible = false;
    this.postMaterial.color.set(0x4cff88);
    this.postMaterial.emissive.set(0x00c040);
  }

  reset() {
    this.opened = false;
    this.collider.enabled = true;
    this.barrier.visible = true;
    this.postMaterial.color.set(0xffd34d);
    this.postMaterial.emissive.set(0xffa800);
  }

  update(time) {
    if (!this.opened) {
      this.barrier.material.opacity = 0.28 + 0.12 * Math.sin(time * 3);
    }
  }
}