import * as THREE from 'three';
import { ALTITUDE_OFFSET, REALMS } from './config.js';

/**
 * 3D Holographic Plavsky-style Gundam Cockpit (inspired by Gundam Build Fighters).
 * Features:
 *  - Twin luminous golden-white Plavsky Energy Control Orbs (reacting live to throttle, steering & boost)
 *  - Curved electric-blue / neon-cyan holographic wrap-around HUD panels (left, right, top, bottom)
 *  - Floating foreground chamfered tactical console with circular EYE reticle & mini dial gauges
 *  - Live 3D holographic artificial horizon, speed/thrust bars, score/altitude telemetry & tactical radar
 *  - Wide crystal-clear central sky viewport surrounded by glowing neon-blue cybernetic frames
 */
export class GundamCockpit {
  constructor() {
    this.root = new THREE.Group();
    this.root.visible = false;

    this.leftOrb = null;
    this.rightOrb = null;
    this.orbRings = [];
    this.horizonGroup = null;
    this.pitchLadder = null;
    this.reticleRing = null;
    this.frameCounter = 0;

    this._buildDarkVignetteFrame();
    this._buildPlavskyOrbs();
    this._buildHoloPanels();
    this._buildForegroundReticle();
    this._buildInteriorLights();

    // Prevent any world/cloud depth intersection or frustum-cull flickering when moving!
    this.root.traverse((obj) => {
      if (obj.isMesh || obj.isLine || obj.isSprite) {
        obj.frustumCulled = false;
        if (!obj.renderOrder) obj.renderOrder = 999;
        if (obj.material) {
          obj.material.depthTest = false;
          obj.material.depthWrite = false;
        }
      }
    });
  }

  _buildDarkVignetteFrame() {
    // Subtle dark outer side wings (far periphery, rendered behind holo panels)
    const bgMat = new THREE.MeshBasicMaterial({
      color: 0x020914,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
    });

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.8), bgMat);
    floor.position.set(0, -0.78, -0.95);
    floor.rotation.x = -0.35;
    floor.renderOrder = 990;
    this.root.add(floor);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 2.2), bgMat);
      wing.position.set(side * 1.28, 0, -0.82);
      wing.rotation.y = -side * 0.72;
      wing.renderOrder = 990;
      this.root.add(wing);
    }
  }

  _buildPlavskyOrbs() {
    // Glowing radial halo texture for the golden-white control orbs
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
    g.addColorStop(0, 'rgba(255, 255, 240, 1)');
    g.addColorStop(0.32, 'rgba(255, 238, 150, 0.95)');
    g.addColorStop(0.65, 'rgba(255, 200, 75, 0.38)');
    g.addColorStop(1, 'rgba(255, 180, 40, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const haloTex = new THREE.CanvasTexture(c);

    const makeOrb = (side) => {
      const grp = new THREE.Group();
      grp.position.set(side * 0.44, -0.38, -0.66);

      // Pure luminous golden-white energy sphere
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.088, 24, 18),
        new THREE.MeshBasicMaterial({ color: 0xfff8cf })
      );
      grp.add(core);

      // Soft outer volumetric glow shell
      const shell = new THREE.Mesh(
        new THREE.SphereGeometry(0.115, 20, 16),
        new THREE.MeshBasicMaterial({
          color: 0xffdf78,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      grp.add(shell);

      // Additive radial bloom sprite around the orb
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: haloTex,
          color: 0xfff0a8,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      sprite.scale.set(0.46, 0.46, 1);
      grp.add(sprite);

      // Cyan holographic cradle ring hovering under each orb
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.125, 0.0045, 8, 36),
        new THREE.MeshBasicMaterial({
          color: 0x3ceeff,
          transparent: true,
          opacity: 0.82,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      ring.rotation.x = Math.PI * 0.46;
      ring.position.y = -0.02;
      grp.add(ring);
      this.orbRings.push(ring);

      this.root.add(grp);
      grp.traverse((o) => {
        if (o.isMesh || o.isSprite) o.renderOrder = 1002;
      });
      return { grp, basePos: grp.position.clone(), core, shell, sprite };
    };

    this.leftOrb = makeOrb(-1);
    this.rightOrb = makeOrb(1);
  }

  _createHoloPlane(w, h, cw, ch, px, py, pz, ry = 0, rx = 0, rz = 0) {
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(px, py, pz);
    mesh.rotation.set(rx, ry, rz);
    this.root.add(mesh);
    return { canvas, ctx, tex, mesh };
  }

  _buildHoloPanels() {
    // Left curved panoramic blue holographic wall (Telemetry, Thrust Bars, Mini Dials)
    this.leftWall = this._createHoloPlane(0.76, 0.96, 384, 480, -0.86, 0.02, -0.82, 0.56, 0, 0);
    // Right curved panoramic blue holographic wall (Tactical Radar, ETP, Reactor Dials)
    this.rightWall = this._createHoloPlane(0.76, 0.96, 384, 480, 0.86, 0.02, -0.82, -0.56, 0, 0);
    // Top sleek cyan header ribbon (ETP / Score / Heading status)
    this.topBar = this._createHoloPlane(1.18, 0.22, 512, 96, 0, 0.54, -0.94, 0, 0.16, 0);
    // Foreground angled floating tactical console (signature Build Fighters cyan visor console!)
    this.foreConsole = this._createHoloPlane(0.86, 0.34, 448, 176, 0, -0.34, -0.86, 0, -0.22, 0);
  }

  _buildForegroundReticle() {
    this.horizonGroup = new THREE.Group();
    this.horizonGroup.position.set(0, 0.03, -0.98);

    const cyanMat = new THREE.LineBasicMaterial({
      color: 0x32e8ff,
      transparent: true,
      opacity: 0.72,
    });
    const brightMat = new THREE.LineBasicMaterial({
      color: 0x9cf7ff,
      transparent: true,
      opacity: 0.9,
    });

    const makeArc = (a0, a1, r, mat, segs = 24) => {
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const a = a0 + ((a1 - a0) * i) / segs;
        pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
      }
      return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
    };

    // Outer rotating Plavsky targeting arcs
    this.reticleRing = new THREE.Group();
    this.reticleRing.add(makeArc(-0.55, 0.55, 0.28, cyanMat));
    this.reticleRing.add(makeArc(Math.PI - 0.55, Math.PI + 0.55, 0.28, cyanMat));
    this.reticleRing.add(makeArc(0.85, 1.35, 0.24, brightMat, 12));
    this.reticleRing.add(makeArc(Math.PI + 0.85, Math.PI + 1.35, 0.24, brightMat, 12));
    this.horizonGroup.add(this.reticleRing);

    // Dynamic pitch ladder (tilts with roll & shifts with pitch)
    this.pitchLadder = new THREE.Group();
    for (let p = -2; p <= 2; p++) {
      const y = p * 0.068;
      const w = p === 0 ? 0.14 : 0.075;
      for (const s of [-1, 1]) {
        this.pitchLadder.add(
          new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(s * 0.032, y, 0),
              new THREE.Vector3(s * w, y, 0),
            ]),
            p === 0 ? brightMat : cyanMat
          )
        );
      }
    }
    this.horizonGroup.add(this.pitchLadder);

    // Crisp center crosshair
    for (const [x1, y1, x2, y2] of [
      [-0.022, 0, -0.006, 0],
      [0.006, 0, 0.022, 0],
      [0, -0.022, 0, -0.006],
      [0, 0.006, 0, 0.022],
    ]) {
      this.horizonGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(x1, y1, 0),
            new THREE.Vector3(x2, y2, 0),
          ]),
          brightMat
        )
      );
    }

    this.root.add(this.horizonGroup);
  }

  _buildInteriorLights() {
    this.holoLight = new THREE.PointLight(0x28d6ff, 1.2, 3.2);
    this.holoLight.position.set(0, 0.1, -0.5);
    this.root.add(this.holoLight);
  }

  // Helper: Draw glowing chamfered Build Fighters cybernetic frame
  _drawChamferFrame(ctx, x, y, w, h, cut = 18, stroke = '#22d8ff', fill = 'rgba(0, 95, 190, 0.22)') {
    ctx.beginPath();
    ctx.moveTo(x + cut, y);
    ctx.lineTo(x + w - cut, y);
    ctx.lineTo(x + w, y + cut);
    ctx.lineTo(x + w, y + h - cut);
    ctx.lineTo(x + w - cut, y + h);
    ctx.lineTo(x + cut, y + h);
    ctx.lineTo(x, y + h - cut);
    ctx.lineTo(x, y + cut);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  _drawDial(ctx, cx, cy, r, val, label) {
    ctx.strokeStyle = 'rgba(40, 210, 255, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#5cf4ff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * Math.min(1, Math.max(0.05, val)));
    ctx.stroke();

    ctx.fillStyle = '#aef8ff';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + 4);
    ctx.textAlign = 'left';
  }

  _drawLeftWall(flight, time) {
    const { ctx, canvas, tex } = this.leftWall;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Outer signature neon-blue geometric frame
    this._drawChamferFrame(ctx, 12, 16, 360, 448, 28, '#1fd4ff', 'rgba(0, 88, 195, 0.24)');
    this._drawChamferFrame(ctx, 26, 30, 332, 130, 14, '#5ceeff', 'rgba(0, 120, 230, 0.2)');

    // Speed & Plavsky output
    ctx.fillStyle = '#7ef6ff';
    ctx.font = 'bold 14px monospace';
    ctx.fillText('PLAVSKY PARTICLE · DRIVE', 42, 56);

    ctx.fillStyle = '#e8fcff';
    ctx.font = 'bold 52px monospace';
    ctx.fillText(String(Math.round(flight.speed * 3.6)).padStart(3, '0'), 42, 114);
    ctx.font = 'bold 16px monospace';
    ctx.fillStyle = '#5ceeff';
    ctx.fillText('KM/H', 165, 112);

    ctx.fillStyle = flight.boosting ? '#ffe484' : '#7ef6ff';
    ctx.font = 'bold 13px monospace';
    ctx.fillText(
      flight.landed ? 'STATUS: GROUND WALK' : flight.boosting ? 'STATUS: TRANS-AM BOOST' : 'STATUS: AERIAL CRUISE',
      42,
      142
    );

    // Vertical glowing thruster equalizer bars (like the Build Fighters wall graphic!)
    this._drawChamferFrame(ctx, 26, 176, 332, 146, 14, '#24d2ff', 'rgba(0, 75, 170, 0.22)');
    ctx.fillStyle = '#7ef6ff';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('THRUSTER OUTPUT // MODU-01', 42, 198);

    const bars = 10;
    for (let i = 0; i < bars; i++) {
      const bx = 42 + i * 30;
      const pulse = 0.25 + 0.75 * flight.throttle * (0.65 + 0.35 * Math.sin(time * 7 + i * 0.8));
      const bh = Math.max(10, Math.round(92 * Math.min(1, pulse + (flight.boosting ? 0.28 : 0))));
      ctx.fillStyle = 'rgba(40, 190, 255, 0.2)';
      ctx.fillRect(bx, 212, 18, 94);
      ctx.fillStyle = flight.boosting ? '#ffe484' : '#40eeff';
      ctx.fillRect(bx, 306 - bh, 18, bh);
    }

    // Bottom circular mini-gauge cluster (matches bottom-left dials in reference!)
    this._drawChamferFrame(ctx, 26, 338, 332, 110, 14, '#24d2ff', 'rgba(0, 75, 170, 0.22)');
    this._drawDial(ctx, 84, 392, 32, flight.throttle, 'THR');
    this._drawDial(ctx, 192, 392, 32, flight.reserve, 'NRG');
    this._drawDial(ctx, 300, 392, 32, Math.min(1, flight.speed / 160), 'VEL');

    tex.needsUpdate = true;
  }

  _drawRightWall(flight) {
    const { ctx, canvas, tex } = this.rightWall;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    this._drawChamferFrame(ctx, 12, 16, 360, 448, 28, '#1fd4ff', 'rgba(0, 88, 195, 0.24)');

    // Top circular EYE / Sensor core ring (like top-right circle in reference!)
    this._drawChamferFrame(ctx, 26, 30, 332, 134, 14, '#5ceeff', 'rgba(0, 120, 230, 0.2)');
    this._drawDial(ctx, 192, 98, 44, 0.78 + 0.2 * flight.reserve, 'NORMAL');
    ctx.fillStyle = '#7ef6ff';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('LEVEL', 44, 102);
    ctx.fillText('EX-01', 274, 102);

    // Tactical 4-Realm Holographic Radar
    this._drawChamferFrame(ctx, 26, 178, 332, 190, 14, '#24d2ff', 'rgba(0, 75, 170, 0.22)');
    const cx = 135;
    const cy = 274;
    const rad = 74;
    ctx.strokeStyle = 'rgba(72, 235, 255, 0.45)';
    ctx.lineWidth = 2;
    for (const r of [rad, rad * 0.62, rad * 0.28]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - rad, cy);
    ctx.lineTo(cx + rad, cy);
    ctx.moveTo(cx, cy - rad);
    ctx.lineTo(cx, cy + rad);
    ctx.stroke();

    const cosY = Math.cos(flight.yaw);
    const sinY = Math.sin(flight.yaw);
    for (const r of REALMS) {
      const dx = (r.x - flight.pos.x) * 0.025;
      const dz = (r.z - flight.pos.z) * 0.025;
      const rx = dx * cosY - dz * sinY;
      const rz = dx * sinY + dz * cosY;
      const d = Math.hypot(rx, rz);
      const cl = d > rad - 8 ? (rad - 8) / d : 1;
      ctx.fillStyle = '#ffe98c';
      ctx.beginPath();
      ctx.arc(cx + rx * cl, cy + rz * cl, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center player chevron
    ctx.fillStyle = '#70f8ff';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx + 6, cy + 6);
    ctx.lineTo(cx - 6, cy + 6);
    ctx.closePath();
    ctx.fill();

    // Right-side altitude & pitch readout
    ctx.fillStyle = '#7ef6ff';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('ALTITUDE', 228, 224);
    ctx.fillStyle = '#e8fcff';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(`${Math.round(ALTITUDE_OFFSET + flight.pos.y)}M`, 228, 256);
    ctx.fillStyle = '#5ceeff';
    ctx.font = 'bold 13px monospace';
    ctx.fillText(`PITCH ${Math.round((flight.pitch * 180) / Math.PI)}°`, 228, 294);
    ctx.fillText(`ROLL  ${Math.round((flight.roll * 180) / Math.PI)}°`, 228, 318);

    // Bottom code strip
    this._drawChamferFrame(ctx, 26, 382, 332, 66, 12, '#24d2ff', 'rgba(0, 75, 170, 0.22)');
    ctx.fillStyle = '#aef8ff';
    ctx.font = 'bold 14px monospace';
    ctx.fillText(`DIST  ${flight.mileageKm.toFixed(2)} KM`, 44, 420);
    ctx.fillStyle = '#ffe98c';
    ctx.fillText('GP-BASE LINK', 214, 420);

    tex.needsUpdate = true;
  }

  _drawTopBar(flight) {
    const { ctx, canvas, tex } = this.topBar;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    this._drawChamferFrame(ctx, 16, 12, 480, 72, 18, '#26daff', 'rgba(0, 95, 200, 0.24)');

    let hdg = ((-flight.yaw * 180) / Math.PI) % 360;
    if (hdg < 0) hdg += 360;

    ctx.fillStyle = '#7ef6ff';
    ctx.font = 'bold 13px monospace';
    ctx.fillText('SCORE  0023300', 40, 42);
    ctx.fillText('ETP · EQUAL TIME POINT', 300, 42);

    ctx.fillStyle = '#e8fcff';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`HDG ${String(Math.round(hdg)).padStart(3, '0')}°`, 256, 68);
    ctx.textAlign = 'left';

    tex.needsUpdate = true;
  }

  _drawForeConsole(flight, time) {
    const { ctx, canvas, tex } = this.foreConsole;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Signature Build Fighters floating wing-shaped foreground console!
    this._drawChamferFrame(ctx, 14, 16, 420, 144, 24, '#36ecff', 'rgba(0, 115, 225, 0.26)');

    // Left circular EYE targeting scope
    const sx = 96;
    const sy = 88;
    ctx.strokeStyle = '#5cf6ff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(sx, sy, 46, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#aefbff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, 30, time * 1.5, time * 1.5 + Math.PI * 1.3);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(sx - 44, sy);
    ctx.lineTo(sx + 44, sy);
    ctx.moveTo(sx, sy - 44);
    ctx.lineTo(sx, sy + 44);
    ctx.stroke();

    // Center EYE label & telemetry
    ctx.fillStyle = '#aefbff';
    ctx.font = 'bold 22px monospace';
    ctx.fillText('EYE', 172, 68);
    ctx.font = 'bold 12px monospace';
    ctx.fillStyle = '#5ceeff';
    ctx.fillText('CAMERA // LINK', 172, 88);
    ctx.fillStyle = '#e8fcff';
    ctx.font = 'bold 16px monospace';
    ctx.fillText(`EX.${Math.round(flight.speed * 3.6).toString().padStart(3, '0')}.${Math.round(flight.reserve * 99).toString().padStart(2, '0')}`, 172, 122);

    // Right circular reactor ring
    this._drawDial(ctx, 358, 88, 38, flight.reserve, flight.boosting ? 'MAX' : 'SYNC');

    tex.needsUpdate = true;
  }

  update(dt, flight, inputState) {
    if (!this.root.visible) return;
    const time = performance.now() * 0.001;

    // 1. Animate Twin Plavsky Energy Control Orbs!
    const throttlePush = (flight.throttle - 0.35) * 0.08;
    const steerX = (inputState?.turn || 0) * 0.035 - flight.roll * 0.04;
    const pitchY = THREE.MathUtils.clamp(-flight.pitch * 0.045, -0.05, 0.05);
    const orbPulse = 1 + Math.sin(time * (flight.boosting ? 14 : 4.5)) * 0.05 + (flight.boosting ? 0.16 : 0);

    this.leftOrb.grp.position.set(
      this.leftOrb.basePos.x + steerX * 0.4,
      this.leftOrb.basePos.y + pitchY * 0.5,
      this.leftOrb.basePos.z - throttlePush
    );
    this.rightOrb.grp.position.set(
      this.rightOrb.basePos.x + steerX,
      this.rightOrb.basePos.y + pitchY,
      this.rightOrb.basePos.z - throttlePush * 0.5
    );

    this.leftOrb.sprite.scale.setScalar(0.46 * orbPulse);
    this.rightOrb.sprite.scale.setScalar(0.46 * orbPulse);
    for (const r of this.orbRings) {
      r.rotation.z += dt * (flight.boosting ? 3.8 : 1.2);
    }

    // 2. Live 3D Holographic Horizon & Rotating Targeting Arcs
    this.pitchLadder.rotation.z = -flight.roll;
    this.pitchLadder.position.y = THREE.MathUtils.clamp(-flight.pitch * 0.16, -0.14, 0.14);
    this.reticleRing.rotation.z = Math.sin(time * 0.8) * 0.12 - flight.roll * 0.35;

    // 3. Subtle G-force sway & walking bounce inside the holographic sphere
    const targetZ = flight.boosting ? 0.04 : 0;
    const targetY = flight.landed ? -Math.abs(Math.sin(flight.walkPhase)) * 0.025 * flight.walkSpeed : 0;
    this.root.position.z += (targetZ - this.root.position.z) * Math.min(1, dt * 8);
    this.root.position.y += (targetY - this.root.position.y) * Math.min(1, dt * 12);

    // 4. Refresh live neon-blue holographic panels (~15 Hz)
    this.frameCounter++;
    if (this.frameCounter % 4 === 0) {
      this._drawLeftWall(flight, time);
      this._drawRightWall(flight);
      this._drawTopBar(flight);
      this._drawForeConsole(flight, time);
    }
  }
}
