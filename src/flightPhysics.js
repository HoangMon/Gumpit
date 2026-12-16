import * as THREE from 'three';
import { AIRFRAMES, CLOUD_ALTITUDE, REALMS } from './config.js';

export class FlightController {
  constructor(world) {
    this.world = world;
    this.pos = new THREE.Vector3(REALMS[0].spawn.x, REALMS[0].spawn.y, REALMS[0].spawn.z);
    this.vel = new THREE.Vector3();
    this.yaw = REALMS[0].spawn.yaw;
    this.pitch = 0;
    this.roll = 0;

    this.throttle = 0.25;
    this.speed = 28; // m/s (displayed * 3.6 = km/h)
    this.reserve = 1.0; // 0..1 boost reserve
    this.boosting = false;
    this.inDraft = false;
    this.landed = false;
    this.autoLanding = false;
    this.walkPhase = 0;
    this.walkSpeed = 0; // 0..1 normalized walking intensity
    this.landingTimer = 0; // counts down 0.58 -> 0 on touchdown
    this.landingStrength = 0;
    this.takeoffTimer = 0; // counts down 0.72 -> 0 on walk->flight launch transition
    this.jumpVelY = 0;
    this.inJump = false;
    this.heightAboveGround = 0;
    this.onFootstep = null;
    this.onLanded = null;
    this.onJump = null;
    this.onTakeoff = null;
    this.autopilot = false;
    this.autopilotTarget = null;
    this.tourIndex = 0;
    this.mileageKm = 0;

    // Acrobatics state
    this.rollSpin = 0; // remaining radians for Z/X barrel roll
    this.flipProgress = 0; // 0..1 for U 180-deg flip
    this.flipping = false;

    this.modelStats = AIRFRAMES[0].stats;
    this.quat = new THREE.Quaternion();
    this.forward = new THREE.Vector3(0, 0, -1);
    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');
  }

  setAirframe(modelId) {
    const af = AIRFRAMES.find((a) => a.id === modelId) || AIRFRAMES[0];
    this.modelStats = af.stats;
  }

  jumpToRealm(realm) {
    this.pos.set(realm.spawn.x, realm.spawn.y, realm.spawn.z);
    this.yaw = realm.spawn.yaw || 0;
    this.pitch = 0;
    this.roll = 0;
    this.throttle = 0.32;
    this.speed = 42;
    this.landed = false;
    this.autoLanding = false;
    this.rollSpin = 0;
    this.flipping = false;
    this._syncOrientation();
  }

  triggerBarrelRoll(dir) {
    if (this.landed || this.autoLanding) return;
    if (Math.abs(this.rollSpin) < 0.2) {
      this.rollSpin = dir * Math.PI * 2;
    }
  }

  triggerFlip() {
    if (this.landed || this.autoLanding || this.flipping) return;
    this.flipping = true;
    this.flipProgress = 0;
  }

  levelOut() {
    this.pitch *= 0.2;
    this.roll = 0;
    this.rollSpin = 0;
  }

  _triggerTakeoff() {
    this.landed = false;
    this.autoLanding = false;
    this.inJump = false;
    this.jumpVelY = 0;
    this.walkSpeed = 0;
    this.takeoffTimer = 0.72;
    this.throttle = Math.max(this.throttle, 0.38);
    this.speed = Math.max(this.speed, 32);
    this.pitch = 0.22;
    this.pos.y += 2.4;
    this.onTakeoff?.(this.pos.clone());
  }

  triggerJump() {
    if (!this.landed) return false;
    // Pure altitude-based jumping: each Space press boosts upward; exceeding 18m above ground ignites flight!
    const wasAir = this.inJump;
    this.inJump = true;
    this.landingTimer = 0;
    this.jumpVelY = wasAir ? 27 : 25;
    this.pos.y += 0.5;
    this.onJump?.(wasAir ? 2 : 1, this.pos.clone());
    return 'jump';
  }

  toggleLand() {
    if (this.landed) {
      this._triggerTakeoff();
      return 'takeoff';
    }
    this.autopilot = false;
    this.autoLanding = !this.autoLanding;
    return this.autoLanding ? 'landing' : 'cancel';
  }

  setAutopilot(enabled, target = null) {
    this.autopilot = enabled;
    this.autopilotTarget = target;
    if (enabled) {
      this.landed = false;
      this.autoLanding = false;
      this.throttle = Math.max(this.throttle, 0.58);
    }
  }

  _triggerTouchdown(impactSpeed) {
    this.landed = true;
    this.autoLanding = false;
    this.autopilot = false;
    this.boosting = false;
    this.pitch = 0;
    this.roll = 0;
    this.rollSpin = 0;
    this.flipping = false;
    this.landingStrength = THREE.MathUtils.clamp(0.45 + impactSpeed / 95, 0.45, 1.0);
    this.landingTimer = 0.58;
    // Carry a touch of forward momentum smoothly into walking if W is held
    this.speed = Math.min(this.speed * 0.25, 12);
    this.throttle = 0;
    this.onLanded?.(this.pos.clone(), this.landingStrength);
  }

  getFlightModeKey() {
    if (this.landed) return this.inJump ? '跳跃' : this.walkSpeed > 0.08 ? '步行' : '已着陆';
    if (this.takeoffTimer > 0.15) return '起飞';
    if (this.autoLanding) return '进近中';
    if (this.boosting) return '加力';
    if (this.speed < 14) return '悬停';
    if (this.pitch > 0.26) return '爬升';
    if (this.pitch < -0.26) return '俯冲';
    return '巡航';
  }

  _syncOrientation() {
    this._euler.set(this.pitch, this.yaw, this.roll, 'YXZ');
    this.quat.setFromEuler(this._euler);
    this.forward.set(0, 0, -1).applyQuaternion(this.quat).normalize();
  }

  update(dt, input) {
    const clampedDt = Math.min(dt, 0.05);
    const prevPos = this.pos.clone();

    // Check if manual input overrides autopilot
    const hasManualSteer =
      input.turn !== 0 ||
      input.pitch !== 0 ||
      input.mouseYaw !== 0 ||
      input.mousePitch !== 0;

    if (this.autopilot && hasManualSteer) {
      this.autopilot = false;
      this.autopilotTarget = null;
    }

    // Tick touchdown & takeoff transition timers
    if (this.landingTimer > 0) {
      this.landingTimer = Math.max(0, this.landingTimer - clampedDt);
    }
    if (this.takeoffTimer > 0) {
      this.takeoffTimer = Math.max(0, this.takeoffTimer - clampedDt);
    }

    // Handle landed state -> Grounded Walking, Jumping (Space x3 -> Fly!) & Turning!
    if (this.landed) {
      this.boosting = false;
      this.reserve = Math.min(1, this.reserve + clampedDt * 0.35);

      // Direct takeoff if player presses Vertical Lift (E)
      if (input.lift > 0) {
        this._triggerTakeoff();
        this._syncOrientation();
        return;
      }

      // Turning on the ground via A/D or mouse horizontal
      const turnInput = input.mouseYaw - input.turn * 2.1 * clampedDt;
      this.yaw += turnInput;
      this.pitch += (0 - this.pitch) * Math.min(1, clampedDt * 8);
      this.roll += (0 - this.roll) * Math.min(1, clampedDt * 8);
      this._syncOrientation();

      // Forward/backward walking (W/S), sprint with Shift
      const maxWalk = input.boost ? 22 : 12.5;
      const desiredWalkVel = input.throttle * maxWalk;
      this.speed += (Math.abs(desiredWalkVel) - this.speed) * Math.min(1, clampedDt * 10);
      this.throttle = Math.min(1, this.speed / 24);
      this.walkSpeed = this.inJump ? 0 : Math.min(1, this.speed / 12.5);

      if (Math.abs(desiredWalkVel) > 0.2 || this.speed > 0.2) {
        const dirSign = input.throttle < 0 ? -1 : 1;
        const fwdXZ = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        this.vel.copy(fwdXZ).multiplyScalar(this.speed * dirSign);
        this.pos.addScaledVector(this.vel, clampedDt);

        if (!this.inJump) {
          const prevHalf = Math.floor(this.walkPhase / Math.PI);
          this.walkPhase += this.speed * clampedDt * 0.58 * dirSign;
          if (Math.floor(this.walkPhase / Math.PI) !== prevHalf && this.walkSpeed > 0.2) {
            this.onFootstep?.(input.boost ? 1.0 : 0.65);
          }
        }

        // Resolve wall/pillar/tree collisions while walking/jumping
        this.world.resolveCollision(this.pos, this.vel, 2.8);
      } else {
        this.vel.set(0, 0, 0);
      }

      const surfaceY = this.world.getGroundHeight(this.pos.x, this.pos.z);

      // Pure altitude-based jump physics: exceeding 18m above ground auto-ignites flight!
      if (this.inJump) {
        this.jumpVelY -= 54 * clampedDt;
        this.pos.y += this.jumpVelY * clampedDt;
        this.heightAboveGround = Math.max(0, this.pos.y - (surfaceY + 3.5));

        if (this.heightAboveGround >= 18.0) {
          this._triggerTakeoff();
          this._syncOrientation();
          return;
        }

        if (this.pos.y <= surfaceY + 3.5 && this.jumpVelY <= 0) {
          this.pos.y = surfaceY + 3.5;
          this.heightAboveGround = 0;
          this.inJump = false;
          this.jumpVelY = 0;
          this.landingStrength = 0.42;
          this.landingTimer = 0.28;
          this.onFootstep?.(0.95);
        }
      } else {
        this.heightAboveGround = Math.max(0, this.pos.y - (surfaceY + 3.5));
        if (this.heightAboveGround >= 18.0) {
          // Dropped off a high cliff -> auto-transition smoothly to flight!
          this._triggerTakeoff();
        } else {
          this.pos.y += (surfaceY + 3.5 - this.pos.y) * Math.min(1, clampedDt * 12);
        }
      }

      this.mileageKm += this.pos.distanceTo(prevPos) / 1000;
      return;
    }

    this.walkSpeed *= Math.max(0, 1 - clampedDt * 8);

    // Auto-landing guidance toward nearest landing pad
    if (this.autoLanding) {
      const { pad } = this.world.getNearestPad(this.pos);
      if (pad) {
        const dx = pad.x - this.pos.x;
        const dz = pad.z - this.pos.z;
        const dy = pad.y + 3.0 - this.pos.y;
        const distXZ = Math.hypot(dx, dz);

        if (distXZ < 4.5 && Math.abs(dy) < 2.5) {
          this.pos.set(pad.x, pad.y + 2.8, pad.z);
          this._triggerTouchdown(Math.max(18, this.speed));
          this._syncOrientation();
          return;
        }

        const desiredYaw = Math.atan2(-dx, -dz);
        let diffYaw = desiredYaw - this.yaw;
        while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
        while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
        this.yaw += diffYaw * Math.min(1, clampedDt * 3.5);
        this.pitch += (0 - this.pitch) * clampedDt * 4;
        this.roll += (-diffYaw * 0.4 - this.roll) * clampedDt * 4;

        const approachSpeed = Math.min(65, Math.max(12, distXZ * 0.45));
        this.speed += (approachSpeed - this.speed) * clampedDt * 3;
        this.throttle = Math.min(1, this.speed / 120);

        const stepXZ = Math.min(distXZ, this.speed * clampedDt);
        if (distXZ > 0.1) {
          this.pos.x += (dx / distXZ) * stepXZ;
          this.pos.z += (dz / distXZ) * stepXZ;
        }
        this.pos.y += THREE.MathUtils.clamp(dy * 1.4, -28, 28) * clampedDt;
        this._syncOrientation();
        this.mileageKm += this.pos.distanceTo(prevPos) / 1000;
        return;
      }
    }

    // Autopilot cruise between realms
    let steerYaw = input.mouseYaw - input.turn * 1.55 * clampedDt;
    let steerPitch = input.mousePitch + input.pitch * 1.3 * clampedDt;

    if (this.autopilot) {
      const targetRealm = this.autopilotTarget || REALMS[this.tourIndex % REALMS.length];
      const tx = targetRealm.x;
      const ty = targetRealm.pad.y + 115;
      const tz = targetRealm.z;
      const dx = tx - this.pos.x;
      const dy = ty - this.pos.y;
      const dz = tz - this.pos.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 140) {
        if (this.autopilotTarget) {
          this.autopilotTarget = null;
        }
        this.tourIndex = (this.tourIndex + 1) % REALMS.length;
      }

      const desiredYaw = Math.atan2(-dx, -dz);
      let dYaw = desiredYaw - this.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;

      const desiredPitch = THREE.MathUtils.clamp(Math.atan2(dy, Math.max(80, dist)), -0.35, 0.35);
      steerYaw = THREE.MathUtils.clamp(dYaw * 1.6, -1.3, 1.3) * clampedDt;
      steerPitch = (desiredPitch - this.pitch) * 2.2 * clampedDt;
      this.throttle += (0.64 - this.throttle) * clampedDt * 1.5;
    } else {
      // Manual throttle
      if (input.brake) {
        this.throttle = Math.max(0, this.throttle - clampedDt * 1.35);
      } else if (input.throttle !== 0) {
        this.throttle = THREE.MathUtils.clamp(this.throttle + input.throttle * clampedDt * 0.72, 0, 1);
      }
    }

    // Afterburner boost
    const wantsBoost = !this.autopilot && input.boost && this.reserve > 0.04;
    this.boosting = wantsBoost;
    if (this.boosting) {
      this.reserve = Math.max(0, this.reserve - clampedDt * 0.24);
      this.throttle = Math.max(this.throttle, 0.92);
    } else {
      this.reserve = Math.min(1, this.reserve + clampedDt * (this.inDraft ? 0.42 : 0.14));
    }

    // Apply steering
    const turnMul = this.modelStats.turnMul;
    this.yaw += steerYaw * turnMul;
    this.pitch = THREE.MathUtils.clamp(this.pitch + steerPitch * turnMul, -1.25, 1.25);

    // Natural banking roll into turns
    const targetRoll = THREE.MathUtils.clamp(steerYaw * 18, -0.88, 0.88);
    if (Math.abs(this.rollSpin) > 0.01) {
      const step = Math.sign(this.rollSpin) * Math.min(Math.abs(this.rollSpin), clampedDt * 9.2);
      this.roll += step;
      this.rollSpin -= step;
    } else {
      this.roll += (targetRoll - this.roll) * Math.min(1, clampedDt * 6.0);
    }

    // 180-deg flip maneuver
    if (this.flipping) {
      this.flipProgress += clampedDt * 1.9;
      this.yaw += Math.PI * clampedDt * 1.9;
      this.pitch = Math.sin(Math.min(1, this.flipProgress) * Math.PI) * 0.95;
      if (this.flipProgress >= 1) {
        this.flipping = false;
        this.pitch = 0;
      }
    }

    this._syncOrientation();

    // Target speed (m/s -> ~0 to 560+ km/h)
    const maxCruise = 112 * this.modelStats.speedMul;
    const maxBoost = 172 * this.modelStats.speedMul;
    const targetSpeed = input.brake
      ? 0
      : this.boosting
        ? maxBoost
        : this.throttle * maxCruise;

    const accelRate = this.boosting ? 3.2 : input.brake ? 3.8 : 1.75;
    this.speed += (targetSpeed - this.speed) * Math.min(1, clampedDt * accelRate);

    // Updraft sampling
    const draftStrength = this.world.sampleUpdraft(this.pos);
    this.inDraft = draftStrength > 0.02;

    // Integrate velocity & position with anti-tunneling sub-steps + full 3D solid collision
    this.vel.copy(this.forward).multiplyScalar(this.speed);
    this.vel.y += input.lift * 34;
    if (this.takeoffTimer > 0) {
      // Smooth upward boost impulse during Walk -> Flight launch transition!
      const launchCurve = Math.sin((this.takeoffTimer / 0.72) * Math.PI);
      this.vel.y += launchCurve * 34;
    }
    if (this.inDraft) {
      this.vel.y += draftStrength * 44;
    }

    const moveDist = this.vel.length() * clampedDt;
    const subSteps = Math.max(1, Math.min(6, Math.ceil(moveDist / 2.5)));
    const subDt = clampedDt / subSteps;
    let collided = false;
    let landedSurface = false;

    for (let s = 0; s < subSteps; s++) {
      this.pos.addScaledVector(this.vel, subDt);
      const res = this.world.resolveCollision(this.pos, this.vel, 3.0);
      if (res.hit) {
        collided = true;
        if (res.landedOnSurface) landedSurface = true;
      }
    }

    if (collided) {
      const impactSpd = Math.hypot(this.speed, Math.abs(this.vel.y));
      this.speed = Math.min(this.speed, this.vel.length());
      // Seamless land-anywhere: touching any ground/mountain/deck/bridge while descending
      // automatically triggers touchdown into walking mode (no F key required!)
      if (landedSurface && input.lift <= 0 && !input.boost && this.vel.y <= 5) {
        this._triggerTouchdown(impactSpd);
      }
    }

    // Cloud sea lower floor & upper ceiling clamp
    const floorY = CLOUD_ALTITUDE - 42;
    if (this.pos.y < floorY) {
      this.pos.y = floorY;
      this.pitch = Math.max(0.05, this.pitch);
    }
    if (this.pos.y > 1450) {
      this.pos.y = 1450;
      this.pitch = Math.min(0, this.pitch);
    }

    this.mileageKm += this.pos.distanceTo(prevPos) / 1000;
  }
}
