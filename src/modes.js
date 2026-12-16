import * as THREE from 'three';
import { REALMS } from './config.js';

export class GameModes {
  constructor(scene, { onToast, onChime }) {
    this.scene = scene;
    this.onToast = onToast;
    this.onChime = onChime;

    // Realm discovery state
    this.visited = new Set([REALMS[0].id]);
    this.currentRealmId = REALMS[0].id;

    // Time trial (穿云计时)
    this.trialActive = false;
    this.trialElapsed = 0;
    this.trialIndex = 0;
    this.trialRings = [];
    this.trialGroup = new THREE.Group();
    this.scene.add(this.trialGroup);

    // Endless flight (逐风远航)
    this.endlessActive = false;
    this.endlessDistance = 0;
  }

  startTrial(originPos, forwardDir) {
    this.stopTrial();
    this.endlessActive = false;
    this.trialActive = true;
    this.trialElapsed = 0;
    this.trialIndex = 0;

    // Create 8 scenic aerial rings curving across the clouds
    const dir = forwardDir.clone().setY(0).normalize();
    if (dir.lengthSq() < 0.01) dir.set(0, 0, -1);
    const right = new THREE.Vector3(-dir.z, 0, dir.x);

    const pos = originPos.clone();
    for (let i = 0; i < 8; i++) {
      const step = 190 + i * 16;
      const sway = Math.sin(i * 0.9) * 115;
      const alt = Math.cos(i * 0.75) * 48;
      const ringPos = pos
        .clone()
        .addScaledVector(dir, step * (i + 1))
        .addScaledVector(right, sway);
      ringPos.y = Math.max(240, originPos.y + alt);

      const mesh = new THREE.Mesh(
        new THREE.TorusGeometry(24, 1.35, 10, 40),
        new THREE.MeshBasicMaterial({
          color: i === 0 ? 0xffe0a0 : 0x8ad8ff,
          transparent: true,
          opacity: i === 0 ? 0.95 : 0.42,
        })
      );
      mesh.position.copy(ringPos);
      mesh.lookAt(ringPos.clone().add(dir));
      this.trialGroup.add(mesh);
      this.trialRings.push({ pos: ringPos, mesh, passed: false });
    }

    this.onChime?.(523.25);
    this.onToast?.('穿云计时', '依次穿越云海光环');
  }

  stopTrial() {
    this.trialActive = false;
    for (const r of this.trialRings) {
      this.trialGroup.remove(r.mesh);
      r.mesh.geometry.dispose();
      r.mesh.material.dispose();
    }
    this.trialRings = [];
  }

  toggleTrial(originPos, forwardDir) {
    if (this.trialActive) {
      this.stopTrial();
      return false;
    }
    this.startTrial(originPos, forwardDir);
    return true;
  }

  toggleEndless() {
    this.stopTrial();
    this.endlessActive = !this.endlessActive;
    if (this.endlessActive) {
      this.endlessDistance = 0;
      this.onChime?.(659.25);
      this.onToast?.('逐风远航', '乘风万里，自由翱翔');
    }
    return this.endlessActive;
  }

  getActiveTrialTarget() {
    if (!this.trialActive || this.trialIndex >= this.trialRings.length) return null;
    return this.trialRings[this.trialIndex].pos;
  }

  update(dt, playerPos, speed) {
    // Check realm discovery
    for (const r of REALMS) {
      const dist = Math.hypot(playerPos.x - r.x, playerPos.z - r.z);
      if (dist < r.radius) {
        if (this.currentRealmId !== r.id) {
          this.currentRealmId = r.id;
          const isNew = !this.visited.has(r.id);
          this.visited.add(r.id);
          this.onChime?.(isNew ? 783.99 : 587.33);
          this.onToast?.(r.name, r.subtitle);
        }
        break;
      }
    }

    if (this.endlessActive) {
      this.endlessDistance += (speed * dt) / 1000;
    }

    // Update time trial
    if (this.trialActive) {
      this.trialElapsed += dt;
      const target = this.trialRings[this.trialIndex];
      if (target) {
        target.mesh.rotation.z += dt * 1.4;
        if (playerPos.distanceTo(target.pos) < 34) {
          target.passed = true;
          target.mesh.visible = false;
          this.trialIndex++;
          this.onChime?.(660 + this.trialIndex * 55);

          if (this.trialIndex >= this.trialRings.length) {
            const sec = this.trialElapsed.toFixed(1);
            this.onToast?.('穿云完成', `用时 ${sec} s`);
            this.stopTrial();
          } else {
            const next = this.trialRings[this.trialIndex];
            next.mesh.material.color.setHex(0xffe0a0);
            next.mesh.material.opacity = 0.95;
          }
        }
      }
    }
  }
}
