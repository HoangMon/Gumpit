import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CHARACTER_ARCHETYPES, buildCharacterRig, updateCharacterRig } from './characterRig.js';

export const BUILTIN_CHARACTERS = [
  {
    id: 'bailu',
    name: 'Bailu (Star Rail)',
    archetype: 'child',
    glbUrl: 'assets/characters/bailu.glb',
    yawOffset: Math.PI,
  },
  {
    id: 'malfoy_draconia',
    name: 'Malfoy Draconia',
    archetype: 'adult_female',
    glbUrl: 'assets/Character/harry_potter_-_malfoy_draconia_3d_model__dl.glb',
    yawOffset: Math.PI,
  },
  {
    id: 'citlali',
    name: 'Citlali (Genshin)',
    archetype: 'adult_female',
    glbUrl: 'assets/Character/citlali.glb',
    yawOffset: Math.PI,
  },
  {
    id: 'mint',
    name: 'Mint (NTE)',
    archetype: 'adult_female',
    glbUrl: 'assets/Character/mint_-_neverness_to_everness.glb',
    yawOffset: Math.PI,
  },
  {
    id: 'mint_swimsuit',
    name: 'Mint Swimsuit (NTE)',
    archetype: 'adult_female',
    glbUrl: 'assets/Character/mint_swimsuit_animated-_neverness_to_everness.glb',
    yawOffset: Math.PI,
  },
  {
    id: 'evita',
    name: 'Evita (AoV)',
    archetype: 'adult_female',
    glbUrl: 'assets/Character/evita_arena_of_valor.glb',
    yawOffset: Math.PI,
  },
  {
    id: 'uma_happy_meek',
    name: 'Happy Meek (Uma)',
    archetype: 'adult_female',
    glbUrl: 'assets/Character/umamusume_happy_meek.glb',
    yawOffset: Math.PI,
  },
  {
    id: 'uma_hishi_miracle',
    name: 'Hishi Miracle (Uma)',
    archetype: 'adult_female',
    glbUrl: 'assets/Character/umamusume_hishi_miracle_casual.glb',
    yawOffset: Math.PI,
  },
  {
    id: 'uma_ikuno_dictus',
    name: 'Ikuno Dictus (Uma)',
    archetype: 'adult_female',
    glbUrl: 'assets/Character/umamusume_ikuno_dictus_casual.glb',
    yawOffset: Math.PI,
  },
  {
    id: 'uma_mei_satake',
    name: 'Mei Satake (Uma)',
    archetype: 'adult_female',
    glbUrl: 'assets/Character/umamusume_mei_satake.glb',
    yawOffset: Math.PI,
  },
  {
    id: 'uma_venus_paques',
    name: 'Venus Paques (Uma)',
    archetype: 'adult_female',
    glbUrl: 'assets/Character/umamusume_venus_paques.glb',
    yawOffset: Math.PI,
  },
  {
    id: 'matina',
    name: 'Matina (Static)',
    archetype: 'adult_female',
    glbUrl: 'assets/Character/matina.glb',
    yawOffset: Math.PI,
  },
  {
    id: 'char_387586',
    name: 'Pilot Model #3875 (Static)',
    archetype: 'adult_female',
    glbUrl: 'assets/Character/387586fe15d14630a2d5f004559ba6a7.glb',
    yawOffset: Math.PI,
  },
];

/**
 * Pilot Character controller & 3D entity.
 * - Height is ~1/4 of Gundam scale (child: 1.30m, adult: 1.70m, elder: 1.58m).
 * - Uses completely independent human skeleton rig (characterRig.js).
 * - Strictly ground-bound (walk / sprint / jump only — CANNOT fly without boarding a Gundam!).
 */
export class PilotCharacter {
  constructor({ id = 'bailu', archetype = 'child', bustSize = 'auto', customGlbUrl = null } = {}) {
    this.root = new THREE.Group();
    this.root.visible = false;
    this.body = new THREE.Group();
    this.root.add(this.body);

    this.id = id;
    this.archetype = archetype;
    this.bustSize = bustSize;
    this.customGlbUrl = customGlbUrl;
    this.yawOffset = Math.PI;
    this.gltfLoader = new GLTFLoader();
    this.rig = null;
    this.modelPivot = null;
    this.rawHeight = 1;
    this.rawFootY = 0;
    this.rawCenterX = 0;
    this.rawCenterZ = 0;
    this._loadToken = 0;

    // Ground-only physics state
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.onGround = true;
    this.walkPhase = 0;
    this.moveNorm = 0;
    this.landTimer = 0;
    this.prevVelY = 0;
    this.prevHorizSpd = 0;
    this.prevYaw = 0;

    // Glowing holographic boarding ring shown around parked Gundam when pilot is on foot
    this.beacon = this._createBoardingBeacon();
    this.beacon.visible = false;

    this.loadCharacter({ id, archetype, customGlbUrl });
  }

  _createBoardingBeacon() {
    const grp = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(4.2, 4.75, 48);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x6ef5ff,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.15;
    grp.add(ring);
    grp.userData.ring = ring;
    grp.userData.ringMat = ringMat;
    return grp;
  }

  loadCharacter({ id = 'bailu', archetype = null, customGlbUrl = null, yawOffset = Math.PI, onLoaded = null } = {}) {
    this._loadToken++;
    const token = this._loadToken;
    this.id = id;
    const preset = BUILTIN_CHARACTERS.find((c) => c.id === id) || BUILTIN_CHARACTERS[0];
    this.archetype = archetype || preset.archetype || 'child';
    this.customGlbUrl = customGlbUrl;
    this.yawOffset = yawOffset;

    const url = customGlbUrl || preset.glbUrl;
    while (this.body.children.length) this.body.remove(this.body.children[0]);
    this.rig = null;
    this.modelPivot = null;

    this.gltfLoader.load(url, (gltf) => {
      if (token !== this._loadToken) return;
      const model = gltf.scene;
      model.traverse((n) => {
        if (n.isMesh) {
          n.castShadow = true;
          n.receiveShadow = true;
          n.frustumCulled = false;

          // Citlali MMD-to-GLB export fix: face skin (material) & hair (material_8) were marked BLEND
          // with duplicate overlay meshes (material_19 & material_18), painting over her eyebrows/mouth/nose!
          if (this.id === 'citlali' && n.material) {
            const mats = Array.isArray(n.material) ? n.material : [n.material];
            for (const m of mats) {
              if (m.name === 'material_19' || m.name === 'material_18') {
                n.visible = false;
              } else if (m.name === 'material' || m.name === 'material_8') {
                m.transparent = false;
                m.opacity = 1.0;
                m.depthWrite = true;
                m.needsUpdate = true;
              } else if (m.name === 'material_3') {
                m.depthWrite = false;
                m.needsUpdate = true;
              }
            }
          }
        }
      });

      // Mint Swimsuit fix:
      // 1) GLB was exported frozen mid-animation (1-leg tilted pose), and root_097/Bip001_098 have dummy scale=100 IBMs.
      //    Restore clean neutral A-pose directly from unit-scale inverseBindMatrices while preserving root_097 Rx(+90°)!
      // 2) Hat, ChestBow & Ribbon were placed off to the side on display stands -> snap & attach directly to Head/Chest bones!
      if (this.id === 'mint_swimsuit') {
        let bodySkel = null;
        model.traverse((n) => {
          if (!bodySkel && n.isSkinnedMesh && n.skeleton && n.skeleton.bones.length >= 400) {
            bodySkel = n.skeleton;
          }
        });
        if (bodySkel) {
          const bones = bodySkel.bones;
          const ibms = bodySkel.boneInverses;
          const idxByBone = new Map();
          const isUnitScale = (m) => {
            const e = m.elements;
            const s = Math.hypot(e[0], e[1], e[2]);
            return s > 0.5 && s < 2.0;
          };
          bones.forEach((b, i) => idxByBone.set(b, i));

          const mLocal = new THREE.Matrix4();
          const mWorld = new THREE.Matrix4();
          for (let i = 0; i < bones.length; i++) {
            const b = bones[i];
            if (/^Bip001_\d+$/i.test(b.name)) {
              // Reset Bip001 root to identity under root_097 (which keeps Rx(+90°) to cancel parent Rx(-90°))
              b.position.set(0, 0, 0);
              b.quaternion.identity();
              b.scale.set(1, 1, 1);
              continue;
            }
            // ONLY reset core Bip001-* skeleton bones! Leave face (Bone_head/mouth), bust (Bn_l/r_breast),
            // hair & tail local transforms intact so non-unit intermediate parents never explode her face/chest!
            if (!/^Bip001-/i.test(b.name) || !isUnitScale(ibms[i])) continue;
            mWorld.copy(ibms[i]).invert();
            const pIdx = b.parent ? idxByBone.get(b.parent) : undefined;
            if (pIdx !== undefined && isUnitScale(ibms[pIdx])) {
              mLocal.copy(ibms[pIdx]).multiply(mWorld);
            } else if (/^Bip001-Pelvis_/i.test(b.name)) {
              // Pelvis (parent Bip001_098 is identity in Y-up space) -> local = IBM^-1 directly
              mLocal.copy(mWorld);
            } else {
              continue;
            }
            mLocal.decompose(b.position, b.quaternion, b.scale);
          }
        }
        model.updateMatrixWorld(true);

        let headBone = null;
        let chestBone = null;
        let hatRoot = null;
        let bowRoot = null;
        let ribbonRoot = null;
        model.traverse((n) => {
          if (n.isBone) {
            if (/^Bip001-Head_/i.test(n.name)) headBone = n;
            else if (/^Bip001-Spine2_/i.test(n.name)) chestBone = n;
          }
          if (n.name === 'mint019_swimsuit_hat_skin_LOD0_Skeleton') hatRoot = n;
          else if (n.name === 'mint019_swimsuit_ChestBow_skin_LOD0_Skeleton') bowRoot = n;
          else if (n.name === 'mint019_swimsuit_ribbon_skin_LOD0_Skeleton') ribbonRoot = n;
        });

        if (headBone && chestBone) {
          const pHead = new THREE.Vector3();
          const pChest = new THREE.Vector3();
          headBone.getWorldPosition(pHead);
          chestBone.getWorldPosition(pChest);
          const u = Math.max(0.01, (pHead.y - pChest.y) / 0.279);

          const snapAndAttach = (accNode, targetBone, targetWorld) => {
            if (!accNode || !targetBone) return;
            accNode.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(accNode);
            if (box.isEmpty()) return;
            const curCenter = box.getCenter(new THREE.Vector3());
            const deltaWorld = targetWorld.clone().sub(curCenter);
            if (accNode.parent) {
              const pWorld = new THREE.Vector3();
              accNode.getWorldPosition(pWorld);
              pWorld.add(deltaWorld);
              accNode.parent.worldToLocal(pWorld);
              accNode.position.copy(pWorld);
            } else {
              accNode.position.add(deltaWorld);
            }
            accNode.updateMatrixWorld(true);
            targetBone.attach(accNode);
          };

          if (hatRoot) hatRoot.visible = false;
          snapAndAttach(bowRoot, chestBone, pChest.clone().add(new THREE.Vector3(0, 0.06 * u, 0.125 * u)));
          snapAndAttach(ribbonRoot, headBone, pHead.clone().add(new THREE.Vector3(0, 0.035 * u, -0.145 * u)));
          model.updateMatrixWorld(true);
        }
      }

      this.rig = buildCharacterRig(model, this.id);

      if (this.rig.bodyBounds && this.rig.bodyBounds.height > 0.05) {
        this.rawHeight = this.rig.bodyBounds.height;
        this.rawFootY = this.rig.bodyBounds.footY;
        this.rawCenterX = this.rig.bodyBounds.centerX;
        this.rawCenterZ = this.rig.bodyBounds.centerZ;
      } else {
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        this.rawHeight = Math.max(size.y, 0.001);
        this.rawFootY = box.min.y;
        this.rawCenterX = center.x;
        this.rawCenterZ = center.z;
      }

      const pivot = new THREE.Group();
      pivot.rotation.y = this.yawOffset;
      pivot.add(model);
      this.modelPivot = pivot;
      this.modelNode = model;
      this.body.add(pivot);

      this._applyArchetypeScale();
      onLoaded?.(`CHARACTER · ${this.rig.count} JOINTS`);
    }, undefined, (err) => {
      if (token !== this._loadToken) return;
      console.warn(`[PilotCharacter] Failed to load "${url}":`, err);
      onLoaded?.('LOAD ERROR · MISSING .BIN / TEXTURES');
    });
  }

  setArchetype(archetype) {
    if (!CHARACTER_ARCHETYPES[archetype]) return;
    this.archetype = archetype;
    this._applyArchetypeScale();
  }

  setBustSize(bustSize) {
    this.bustSize = bustSize || 'auto';
  }

  _applyArchetypeScale() {
    if (!this.modelNode) return;
    const arch = CHARACTER_ARCHETYPES[this.archetype] || CHARACTER_ARCHETYPES.adult;
    const scale = arch.height / Math.max(this.rawHeight, 0.001);
    this.modelNode.scale.setScalar(scale);
    // Anchor character feet cleanly at y = 0 in local space!
    this.modelNode.position.set(
      -this.rawCenterX * scale,
      -this.rawFootY * scale,
      -this.rawCenterZ * scale
    );
  }

  getArchetypeSpec() {
    return CHARACTER_ARCHETYPES[this.archetype] || CHARACTER_ARCHETYPES.adult;
  }

  spawnBesideGundam(gundamPos, gundamYaw, world) {
    const rightX = Math.cos(gundamYaw);
    const rightZ = -Math.sin(gundamYaw);
    this.pos.set(gundamPos.x + rightX * 3.6, gundamPos.y + 0.4, gundamPos.z + rightZ * 3.6);
    const groundY = world.getGroundHeight(this.pos.x, this.pos.z);
    if (Number.isFinite(groundY) && groundY > -1e4) this.pos.y = groundY;
    this.vel.set(0, 0, 0);
    this.yaw = gundamYaw;
    this.onGround = true;
    this.walkPhase = 0;
    this.moveNorm = 0;
    this.landTimer = 0.25;
    this.root.position.copy(this.pos);
    this.root.rotation.set(0, this.yaw, 0);
    this.root.visible = true;
  }

  triggerJump() {
    if (!this.onGround) return false;
    const arch = this.getArchetypeSpec();
    this.vel.y = arch.jumpSpeed;
    this.onGround = false;
    return true;
  }

  /**
   * Ground-only character movement & collision (CANNOT fly without Gundam!).
   */
  update(dt, time, input, world) {
    if (!this.root.visible) return;
    const arch = this.getArchetypeSpec();

    // Smooth steering (mouse yaw or A/D turn)
    if (Math.abs(input.mouseYaw || 0) > 1e-5) {
      this.yaw += input.mouseYaw * 1.15;
    }
    if (Math.abs(input.turn || 0) > 0.05) {
      this.yaw -= input.turn * 2.4 * dt;
    }

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const moveIn = Math.max(-1, Math.min(1, input.throttle || 0));
    const maxSpd = input.boost ? arch.runSpeed : arch.walkSpeed;
    const targetVx = fwdX * moveIn * maxSpd;
    const targetVz = fwdZ * moveIn * maxSpd;

    const accel = this.onGround ? 12.0 : 4.2;
    this.vel.x += (targetVx - this.vel.x) * Math.min(1, dt * accel);
    this.vel.z += (targetVz - this.vel.z) * Math.min(1, dt * accel);

    // Gravity (strictly ground-bound, never flies!)
    this.vel.y -= 26.0 * dt;
    this.vel.y = Math.max(this.vel.y, -32);

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.pos.y += this.vel.y * dt;

    // Solid world / terrain / architecture collision
    const groundY = world.getGroundHeight(this.pos.x, this.pos.z);
    if (Number.isFinite(groundY) && groundY > -1e4 && this.pos.y <= groundY) {
      if (!this.onGround && this.vel.y < -6) {
        this.landTimer = 0.28;
      }
      this.pos.y = groundY;
      this.vel.y = 0;
      this.onGround = true;
    } else if (!Number.isFinite(groundY) || groundY <= -1e4 || this.pos.y > groundY + 0.15) {
      this.onGround = false;
    }

    // Prevent falling below cloud deck floor (respawn safely onto ground)
    if (this.pos.y < 140) {
      this.pos.y = 140;
      this.vel.y = 0;
      this.onGround = true;
    }

    // Resolve solid pillar / wall / mountain collisions at character torso center
    const colCenter = new THREE.Vector3(this.pos.x, this.pos.y + arch.height * 0.55, this.pos.z);
    if (world.resolveCollision(colCenter, this.vel, 0.55)) {
      this.pos.x = colCenter.x;
      this.pos.z = colCenter.z;
    }

    const horizSpd = Math.hypot(this.vel.x, this.vel.z);
    const targetNorm = Math.min(1, horizSpd / Math.max(1, arch.runSpeed));
    this.moveNorm += (targetNorm - this.moveNorm) * Math.min(1, dt * 8);

    // Sync exact stride frequency to ground speed so feet match distance traveled (zero ice-skating!)
    if (this.onGround && horizSpd > 0.12) {
      const sign = moveIn < -0.1 ? -1 : 1;
      const stepFreq = (horizSpd / Math.max(0.65, arch.height * 0.52)) * Math.PI * 0.72 * arch.freqMul;
      this.walkPhase += dt * stepFreq * sign;
    }
    if (this.landTimer > 0) this.landTimer = Math.max(0, this.landTimer - dt);

    // Subtle organic vertical bounce on human stride
    const strideBounce = this.onGround
      ? Math.abs(Math.sin(this.walkPhase)) * arch.bounceAmp * this.moveNorm
      : 0;
    const landDip = Math.sin((this.landTimer / 0.28) * Math.PI) * 0.14;

    this.root.position.set(this.pos.x, this.pos.y + strideBounce - landDip, this.pos.z);
    this.root.rotation.set(0, this.yaw, 0);

    // Compute real physical accelerations & turn angular velocity for Spring-Damper cloth/bust/hair physics!
    const safeDt = Math.max(dt, 0.004);
    const accelY = THREE.MathUtils.clamp((this.vel.y - this.prevVelY) / safeDt, -60, 60);
    const accelFwd = THREE.MathUtils.clamp((horizSpd - this.prevHorizSpd) / safeDt, -40, 40);
    let dYaw = this.yaw - this.prevYaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    const yawVel = THREE.MathUtils.clamp(dYaw / safeDt, -12, 12);
    this.prevVelY = this.vel.y;
    this.prevHorizSpd = horizSpd;
    this.prevYaw = this.yaw;

    // Animate independent human skeleton + real spring-damper physics!
    updateCharacterRig(this.rig, {
      dt,
      time,
      archetype: this.archetype,
      bustSize: this.bustSize,
      moveSpeed: this.moveNorm,
      walkPhase: this.walkPhase,
      inAir: !this.onGround,
      vy: this.vel.y,
      accelY,
      accelFwd,
      yawVel,
      landAmt: this.landTimer > 0 ? Math.sin((this.landTimer / 0.28) * Math.PI) : 0,
    });
  }

  updateBeacon(time, gundamPos, canBoard) {
    if (!this.beacon.visible) return;
    this.beacon.position.set(gundamPos.x, gundamPos.y - 3.0, gundamPos.z);
    const ring = this.beacon.userData.ring;
    const mat = this.beacon.userData.ringMat;
    const pulse = 1 + Math.sin(time * 4.5) * 0.05;
    ring.scale.setScalar(pulse);
    mat.color.setHex(canBoard ? 0xffe07a : 0x6ef5ff);
    mat.opacity = canBoard ? 0.85 : 0.42;
  }
}
