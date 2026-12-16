import * as THREE from 'three';
import { CLOUD_ALTITUDE, REALMS } from './config.js';
import {
  createSkyMaterial,
  createTerrainMaterial,
  createVolumetricCloudMaterial,
  createWaterfallMaterial,
} from './shaders.js';
import { getTextureLibrary } from './textures.js';

function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// Fast deterministic 2D ridged noise for sculpted mountain heightfields
function hash2(x, z) {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function ridgedFbm(x, z, octaves = 4) {
  let sum = 0;
  let amp = 0.52;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise2(x * freq, z * freq) * 2 - 1);
    sum += n * n * amp;
    freq *= 2.08;
    amp *= 0.48;
  }
  return sum;
}

function evalPeakHeight(lx, lz, radius, height, seed, sharpness) {
  const r = Math.hypot(lx, lz) / radius;
  if (r >= 1) return 0;
  const mask = Math.pow(1 - r, sharpness);
  const ridge = ridgedFbm(lx * 0.014 + seed, lz * 0.014 + seed * 1.7, 4);
  return mask * height * (0.48 + 0.72 * ridge);
}

/**
 * Generates a sculpted irregular karst/alpine mountain peak mesh via ridged heightfield.
 */
function buildSculptedPeakGeo(radius, height, seed, sharpness = 1.65) {
  const segs = 28;
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2, segs, segs);
  geo.rotateX(-Math.PI * 0.5);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, evalPeakHeight(x, z, radius, height, seed, sharpness));
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a curved parabolic waterfall ribbon mesh.
 */
function buildWaterfallGeo(width, dropHeight, forwardReach) {
  const geo = new THREE.PlaneGeometry(width, 1, 14, 24);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i);
    const fall = 1 - uv.getY(i); // 0 at crest -> 1 at bottom
    const x = (u - 0.5) * width * (1 + fall * 0.35);
    const y = -fall * fall * dropHeight;
    const z = Math.pow(fall, 0.7) * forwardReach;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export class CloudWorld {
  constructor(scene) {
    this.scene = scene;
    this.tex = getTextureLibrary();
    this.updrafts = [];
    this.pads = [];
    this.mountains = [];
    this.colliders = [];
    this.animated = [];
    this.terrainMaterials = [];
    this.waterfallMaterials = [];
    this.lightningTimer = 0;
    this.lightningBolt = null;
    this.lightningLight = null;
    this.onThunder = null;
    this.timeOfDay = 0; // 0 = Day, 0.5 = Dusk/Sunset, 1 = Night
    this.targetTimeOfDay = 0;

    this.sunDir = new THREE.Vector3(0.55, 0.34, -0.76).normalize();

    this._initLights();
    this._initSky();
    this._initVolumetricCloudSea();
    this._initRealms();
    this._initDistantIsles();
    this._initCranes();
    this._initWindStreaks();
  }

  _initLights() {
    this.hemiLight = new THREE.HemisphereLight(0xc2e4ff, 0x2c4764, 1.2);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0d0, 2.5);
    this.sunLight.position.copy(this.sunDir).multiplyScalar(1400);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 200;
    this.sunLight.shadow.camera.far = 3200;
    const d = 560;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);

    this.scene.fog = new THREE.FogExp2(0x88b4d4, 0.00018);
  }

  _initSky() {
    this.skyMat = createSkyMaterial(this.sunDir);
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(9500, 36, 24), this.skyMat);
    this.scene.add(this.skyMesh);
  }

  _initVolumetricCloudSea() {
    this.cloudMat = createVolumetricCloudMaterial(this.sunDir, CLOUD_ALTITUDE);
    // Volumetric cloud slab bounding box (rendered from inside or outside)
    const slabH = 120;
    const slabGeo = new THREE.BoxGeometry(15000, slabH, 15000);
    this.cloudVolume = new THREE.Mesh(slabGeo, this.cloudMat);
    this.cloudVolume.position.y = CLOUD_ALTITUDE + 15;
    this.cloudVolume.frustumCulled = false;
    this.cloudVolume.renderOrder = 2;
    this.scene.add(this.cloudVolume);
  }

  _getTerrainMat(rockColor, topColor) {
    const mat = createTerrainMaterial({
      rockColor,
      topColor,
      sunDir: this.sunDir,
      cloudY: CLOUD_ALTITUDE,
      detailTex: this.tex.terrainDetail,
    });
    this.terrainMaterials.push(mat);
    return mat;
  }

  _addBoxCollider(cx, cy, cz, w, h, d, landable = false) {
    this.colliders.push({
      type: 'box',
      minX: cx - w * 0.5,
      maxX: cx + w * 0.5,
      minY: cy - h * 0.5,
      maxY: cy + h * 0.5,
      minZ: cz - d * 0.5,
      maxZ: cz + d * 0.5,
      landable,
    });
  }

  _addCylinderCollider(x, z, minY, maxY, radius, landable = false) {
    this.colliders.push({ type: 'cylinder', x, z, minY, maxY, radius, landable });
  }

  _addSculptedMountain(x, z, radius, height, mat, seed, sharpness = 1.65) {
    const baseY = CLOUD_ALTITUDE - 65;
    const geo = buildSculptedPeakGeo(radius, height, seed, sharpness);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, baseY, z);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.mountains.push({ x, z, baseY, radius, height, seed, sharpness });
    return mesh;
  }

  sampleMountainHeight(x, z) {
    let bestY = -Infinity;
    for (const m of this.mountains) {
      const lx = x - m.x;
      const lz = z - m.z;
      if (lx * lx + lz * lz >= m.radius * m.radius) continue;
      const h = m.baseY + evalPeakHeight(lx, lz, m.radius, m.height, m.seed, m.sharpness);
      if (h > bestY) bestY = h;
    }
    return bestY;
  }

  /**
   * Scatters pine trees strictly grounded onto actual sculpted mountain slopes
   * (zero floating trees: checks altitude, slope flatness, and sinks trunk roots into rock).
   */
  _scatterGroundedPines(centerX, centerZ, minR, maxR, targetCount, foliageColor, seed) {
    const rand = seededRandom(seed);
    const placed = [];
    let tries = 0;

    while (placed.length < targetCount && tries < targetCount * 35) {
      tries++;
      const ang = rand() * Math.PI * 2;
      const dist = minR + rand() * (maxR - minR);
      const px = centerX + Math.cos(ang) * dist;
      const pz = centerZ + Math.sin(ang) * dist;

      // Avoid placing trees on landing pads or sky gate center
      if (this.pads.some((p) => Math.hypot(px - p.x, pz - p.z) < p.radius + 16)) continue;

      const y = this.sampleMountainHeight(px, pz);
      if (y < CLOUD_ALTITUDE + 22) continue;

      // Check local slope so trees don't perch on sheer vertical cliffs
      const yX = this.sampleMountainHeight(px + 4, pz);
      const yZ = this.sampleMountainHeight(px, pz + 4);
      const slope = Math.hypot((yX - y) / 4, (yZ - y) / 4);
      if (slope > 1.05) continue;

      // Avoid overlapping other trees
      if (placed.some((t) => Math.hypot(px - t[0], pz - t[2]) < 16)) continue;

      const sc = 0.95 + rand() * 0.55;
      // Sink trunk base 2.2m into terrain so even sloped roots never float!
      placed.push([px, y - 2.2, pz, sc]);
      this._addCylinderCollider(px, pz, y - 2, y + 17 * sc, 4.2 * sc, false);
    }

    this._addPineCluster(placed, foliageColor);
  }

  _addWaterfall(x, y, z, rotY, width, dropHeight, reach) {
    const mat = createWaterfallMaterial(this.sunDir, this.tex.terrainDetail);
    this.waterfallMaterials.push(mat);
    const mesh = new THREE.Mesh(buildWaterfallGeo(width, dropHeight, reach), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.renderOrder = 3;
    this.scene.add(mesh);
    return mesh;
  }

  _addPineCluster(positions, foliageColor = 0x265947) {
    if (!positions.length) return;
    const trunkGeo = new THREE.CylinderGeometry(0.6, 1.1, 10, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3629, roughness: 0.9 });
    const canopyGeo = new THREE.ConeGeometry(6.5, 9, 7);
    const canopyMat = new THREE.MeshStandardMaterial({ color: foliageColor, roughness: 0.82, flatShading: true });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, positions.length);
    const tier1 = new THREE.InstancedMesh(canopyGeo, canopyMat, positions.length);
    const tier2 = new THREE.InstancedMesh(canopyGeo, canopyMat, positions.length);
    const dummy = new THREE.Object3D();

    positions.forEach(([px, py, pz, sc], i) => {
      dummy.position.set(px, py + 5 * sc, pz);
      dummy.scale.set(sc, sc, sc);
      dummy.rotation.y = i * 1.3;
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, py + 11 * sc, pz);
      dummy.scale.set(sc * 1.15, sc * 0.85, sc * 1.15);
      dummy.updateMatrix();
      tier1.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, py + 16.5 * sc, pz);
      dummy.scale.set(sc * 0.82, sc * 0.78, sc * 0.82);
      dummy.updateMatrix();
      tier2.setMatrixAt(i, dummy.matrix);
    });

    this.scene.add(trunks, tier1, tier2);
  }

  _addLandingPad(x, y, z, radius, name, accentHex) {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const slab = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius * 1.08, 4.5, 32),
      new THREE.MeshStandardMaterial({
        map: this.tex.stone.map,
        normalMap: this.tex.stone.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughness: 0.74,
        metalness: 0.18,
      })
    );
    slab.position.y = -2.25;
    slab.receiveShadow = true;
    group.add(slab);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.8, 0.55, 8, 48),
      new THREE.MeshBasicMaterial({ color: accentHex })
    );
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 0.16;
    group.add(ring);

    const inner = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.35, 0.34, 6, 32),
      new THREE.MeshBasicMaterial({ color: 0xffe0a0 })
    );
    inner.rotation.x = Math.PI * 0.5;
    inner.position.y = 0.18;
    group.add(inner);

    this.scene.add(group);
    this.pads.push({ x, y, z, radius, name });
    this._addCylinderCollider(x, z, y - 6, y, radius, true);
  }

  _addUpdraft(x, y, z, radius, height, colorHex) {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.8, height, 24, 1, true), mat);
    tube.position.y = height * 0.5;
    group.add(tube);

    const rings = [];
    for (let i = 0; i < 4; i++) {
      const r = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 0.92, 0.48, 6, 32),
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.58 })
      );
      r.rotation.x = Math.PI * 0.5;
      r.position.y = (i / 4) * height;
      group.add(r);
      rings.push(r);
    }

    this.scene.add(group);
    this.updrafts.push({ x, y, z, radius, height, rings });
  }

  _initRealms() {
    this._buildEmeraldGate(REALMS[0]);
    this._buildSnowWell(REALMS[1]);
    this._buildSkyArk(REALMS[2]);
    this._buildThunderLake(REALMS[3]);
  }

  // Realm 1: 青崖天门 (Emerald Gate)
  _buildEmeraldGate(realm) {
    const { x, z, pad } = realm;
    const jadeRockMat = this._getTerrainMat(0x3a4f52, 0x3b7d62);

    // Sculpted flanking karst mountain peaks
    this._addSculptedMountain(x - 195, z - 55, 220, 440, jadeRockMat, 11.4, 1.55);
    this._addSculptedMountain(x + 205, z - 45, 235, 465, jadeRockMat, 27.8, 1.5);
    this._addSculptedMountain(x - 320, z + 150, 180, 340, jadeRockMat, 43.2, 1.6);
    this._addSculptedMountain(x + 310, z + 145, 190, 330, jadeRockMat, 59.1, 1.6);
    this._addSculptedMountain(x, z - 360, 210, 360, jadeRockMat, 71.5, 1.7);

    // Twin cascading waterfalls pouring off the jade cliffs into the cloud sea
    this._addWaterfall(x - 120, pad.y + 72, z + 20, 0.45, 26, 220, 48);
    this._addWaterfall(x + 128, pad.y + 84, z + 12, -0.42, 24, 230, 46);

    // Multi-tiered Ancient Chinese Sky Gate (天门) with PBR weathered stone, jade roof tiles & hammered gold
    const stone = new THREE.MeshStandardMaterial({
      map: this.tex.stone.map,
      normalMap: this.tex.stone.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.82,
    });
    const tile = new THREE.MeshPhysicalMaterial({
      map: this.tex.roofTile.map,
      normalMap: this.tex.roofTile.normalMap,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughness: 0.32,
      metalness: 0.22,
      clearcoat: 0.65,
    });
    const gold = new THREE.MeshStandardMaterial({
      color: 0xe6bb6a,
      normalMap: this.tex.gold.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      metalness: 0.86,
      roughness: 0.24,
    });
    const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffd584 });

    const gate = new THREE.Group();
    gate.position.set(x, pad.y - 4, z - 80);

    for (const s of [-1, 1]) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(30, 24, 34), stone);
      base.position.set(s * 72, 12, 0);
      gate.add(base);

      const pillar = new THREE.Mesh(new THREE.BoxGeometry(20, 178, 24), stone);
      pillar.position.set(s * 72, 95, 0);
      pillar.castShadow = true;
      gate.add(pillar);

      const goldBand = new THREE.Mesh(new THREE.BoxGeometry(24, 8, 28), gold);
      goldBand.position.set(s * 72, 168, 0);
      gate.add(goldBand);
    }

    // Main crossbeam & double-tier upturned pagoda roof
    const beam = new THREE.Mesh(new THREE.BoxGeometry(205, 16, 26), stone);
    beam.position.set(0, 172, 0);
    gate.add(beam);

    const lowerRoof = new THREE.Mesh(new THREE.BoxGeometry(246, 10, 44), tile);
    lowerRoof.position.set(0, 186, 0);
    gate.add(lowerRoof);

    const upperRoof = new THREE.Mesh(new THREE.BoxGeometry(176, 10, 34), tile);
    upperRoof.position.set(0, 206, 0);
    gate.add(upperRoof);

    const ridge = new THREE.Mesh(new THREE.BoxGeometry(182, 5, 6), gold);
    ridge.position.set(0, 213, 0);
    gate.add(ridge);

    // Upturned eave tips
    for (const s of [-1, 1]) {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(24, 5, 42), gold);
      tip.position.set(s * 128, 192, 0);
      tip.rotation.z = s * 0.38;
      gate.add(tip);
    }

    const plaque = new THREE.Mesh(new THREE.BoxGeometry(46, 18, 8), gold);
    plaque.position.set(0, 172, 15);
    gate.add(plaque);

    // Luminous Sky-Gate Rune Portal
    const portalRing = new THREE.Mesh(
      new THREE.TorusGeometry(48, 1.5, 10, 56),
      new THREE.MeshBasicMaterial({ color: 0x8ef5d4, transparent: true, opacity: 0.85 })
    );
    portalRing.position.set(0, 96, 0);
    gate.add(portalRing);

    const innerRune = new THREE.Mesh(
      new THREE.TorusGeometry(39, 0.7, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.75 })
    );
    innerRune.position.set(0, 96, 0);
    gate.add(innerRune);

    this.animated.push((t) => {
      portalRing.rotation.z = t * 0.22;
      innerRune.rotation.z = -t * 0.34;
    });

    // Stone bridge with railings & warm glowing lanterns
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(44, 8, 228), stone);
    bridge.position.set(0, -4, 114);
    bridge.receiveShadow = true;
    gate.add(bridge);

    for (let i = 0; i < 6; i++) {
      const lz = 30 + i * 34;
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(2.2, 10, 2.2), stone);
        post.position.set(s * 20, 5, lz);
        gate.add(post);

        const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(2.1, 0), lanternMat);
        lamp.position.set(s * 20, 11.5, lz);
        gate.add(lamp);
      }
    }

    this.scene.add(gate);

    // Solid colliders for Sky Gate pillars, upper roof & stone bridge (leaving central archway open to fly through!)
    const gy = pad.y - 4;
    const gz = z - 80;
    this._addBoxCollider(x - 72, gy + 95, gz, 24, 184, 28, false);
    this._addBoxCollider(x + 72, gy + 95, gz, 24, 184, 28, false);
    this._addBoxCollider(x, gy + 190, gz, 246, 46, 44, true);
    this._addBoxCollider(x, gy - 4, gz + 114, 44, 10, 228, true);

    this._addLandingPad(pad.x, pad.y, pad.z, pad.radius, pad.name, 0x7fe2c8);
    // Grounded ancient pines on flanking jade mountain slopes
    this._scatterGroundedPines(x, z, 110, 390, 22, 0x245e4b, 5101);
    this._addUpdraft(x, pad.y - 30, z - 245, 38, 250, 0x7fe2c8);
  }

  // Realm 2: 雪岭天井 (Snow Well)
  _buildSnowWell(realm) {
    const { x, z, pad } = realm;
    const alpineMat = this._getTerrainMat(0x475c73, 0xf0f7ff);

    // Sculpted alpine amphitheater ring
    const count = 8;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const r = 245 + (i % 2) * 55;
      const h = 390 + (i % 3) * 85;
      this._addSculptedMountain(
        x + Math.cos(ang) * r,
        z + Math.sin(ang) * r,
        215,
        h,
        alpineMat,
        100 + i * 19.3,
        1.45
      );
    }

    // Glacial waterfall plunging into the Snow Well
    this._addWaterfall(x - 85, pad.y + 115, z - 190, 0.25, 22, 210, 42);

    // Glowing glacial Moon Gate (月门) & floating ice shards
    const moonGroup = new THREE.Group();
    moonGroup.position.set(x, pad.y + 92, z - 95);
    const moonArc = new THREE.Mesh(
      new THREE.TorusGeometry(64, 4.6, 12, 56, Math.PI * 1.45),
      new THREE.MeshStandardMaterial({ color: 0xe6f4ff, metalness: 0.45, roughness: 0.2 })
    );
    moonArc.rotation.z = -0.7;
    moonGroup.add(moonArc);

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(17, 0),
      new THREE.MeshStandardMaterial({
        color: 0xa4ecff,
        emissive: 0x52d0ff,
        emissiveIntensity: 1.8,
        roughness: 0.08,
      })
    );
    moonGroup.add(crystal);

    const shards = [];
    for (let i = 0; i < 6; i++) {
      const sh = new THREE.Mesh(
        new THREE.OctahedronGeometry(4.5, 0),
        new THREE.MeshBasicMaterial({ color: 0xcff4ff })
      );
      moonGroup.add(sh);
      shards.push(sh);
    }
    this.scene.add(moonGroup);

    this.animated.push((t) => {
      crystal.rotation.y = t * 0.7;
      crystal.position.y = Math.sin(t * 1.6) * 6;
      shards.forEach((sh, idx) => {
        const a = t * 0.65 + (idx / shards.length) * Math.PI * 2;
        sh.position.set(Math.cos(a) * 44, Math.sin(t * 1.4 + idx) * 10, Math.sin(a) * 16);
        sh.rotation.y = -a;
      });
    });

    this._addLandingPad(pad.x, pad.y, pad.z, pad.radius, pad.name, 0xcceeff);
    // Solid crystal core collider at center of Moon Gate
    this._addCylinderCollider(x, z - 95, pad.y + 72, pad.y + 112, 18, false);
    // Grounded snow-dusted pines strictly on alpine slopes
    this._scatterGroundedPines(x, z, 140, 360, 18, 0x8fb0c2, 6202);
    this._addUpdraft(x, pad.y - 40, z - 95, 42, 270, 0x99e8ff);
  }

  // Realm 3: 扶摇云舟 (Sky Ark)
  _buildSkyArk(realm) {
    const { x, z, pad } = realm;
    const ark = new THREE.Group();
    ark.position.set(x, pad.y - 12, z);

    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x223244,
      normalMap: this.tex.armor.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: this.tex.armor.roughnessMap,
      metalness: 0.72,
      roughness: 0.36,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      map: this.tex.woodDeck.map,
      normalMap: this.tex.woodDeck.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.74,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe8bc66,
      normalMap: this.tex.gold.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      metalness: 0.88,
      roughness: 0.22,
    });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x74f0ff });
    const sailMat = new THREE.MeshBasicMaterial({
      color: 0xffe4a8,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // Main vessel hull & tapered curved bow
    const hull = new THREE.Mesh(new THREE.BoxGeometry(94, 26, 330), hullMat);
    hull.castShadow = true;
    hull.receiveShadow = true;
    ark.add(hull);

    const bow = new THREE.Mesh(new THREE.ConeGeometry(66, 128, 4), hullMat);
    bow.rotation.x = -Math.PI * 0.5;
    bow.rotation.z = Math.PI * 0.25;
    bow.scale.set(1, 1, 0.35);
    bow.position.set(0, 2, -220);
    ark.add(bow);

    const prowGold = new THREE.Mesh(new THREE.BoxGeometry(10, 12, 95), goldMat);
    prowGold.position.set(0, 18, -238);
    prowGold.rotation.x = 0.28;
    ark.add(prowGold);

    // Upper wooden flight deck + glowing runway beacons
    const deck = new THREE.Mesh(new THREE.BoxGeometry(84, 4, 296), deckMat);
    deck.position.set(0, 14, 0);
    deck.receiveShadow = true;
    ark.add(deck);

    for (let i = 0; i < 8; i++) {
      const bz = -125 + i * 32;
      for (const s of [-1, 1]) {
        const beacon = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 8), glowMat);
        beacon.position.set(s * 36, 16.5, bz);
        ark.add(beacon);
      }
    }

    // Two-tier bridge pagoda superstructure
    const bridge1 = new THREE.Mesh(new THREE.BoxGeometry(60, 44, 76), hullMat);
    bridge1.position.set(0, 36, 108);
    ark.add(bridge1);

    const roof1 = new THREE.Mesh(new THREE.BoxGeometry(78, 7, 90), goldMat);
    roof1.position.set(0, 60, 108);
    ark.add(roof1);

    const bridge2 = new THREE.Mesh(new THREE.BoxGeometry(36, 26, 44), hullMat);
    bridge2.position.set(0, 74, 112);
    ark.add(bridge2);

    const roof2 = new THREE.Mesh(new THREE.BoxGeometry(52, 6, 56), goldMat);
    roof2.position.set(0, 89, 112);
    ark.add(roof2);

    // Twin golden outrigger wings + luminous Xianxia energy sails + engine rings
    for (const s of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(122, 5, 62), goldMat);
      fin.position.set(s * 98, 6, 20);
      fin.rotation.z = s * 0.12;
      ark.add(fin);

      const sail = new THREE.Mesh(new THREE.PlaneGeometry(98, 68), sailMat);
      sail.position.set(s * 105, 42, 24);
      sail.rotation.y = s * 0.18;
      sail.rotation.z = -s * 0.12;
      ark.add(sail);

      const engineRing = new THREE.Mesh(new THREE.TorusGeometry(24, 2.4, 8, 36), glowMat);
      engineRing.position.set(s * 76, -8, 160);
      ark.add(engineRing);
    }

    // Twin counter-rotating levitation rings under hull
    const levRing1 = new THREE.Mesh(new THREE.TorusGeometry(66, 2.4, 8, 48), glowMat);
    levRing1.rotation.x = Math.PI * 0.5;
    levRing1.position.set(0, -24, 0);
    ark.add(levRing1);

    const levRing2 = new THREE.Mesh(new THREE.TorusGeometry(48, 1.6, 8, 40), new THREE.MeshBasicMaterial({ color: 0xffe0a0 }));
    levRing2.rotation.x = Math.PI * 0.5;
    levRing2.position.set(0, -32, 0);
    ark.add(levRing2);

    this.scene.add(ark);
    this.animated.push((t) => {
      levRing1.rotation.z = -t * 0.5;
      levRing2.rotation.z = t * 0.8;
    });

    // Solid colliders for Sky Ark hull, upper deck, bridge pagoda & twin golden wings
    const ay = pad.y - 12;
    this._addBoxCollider(x, ay, z, 94, 30, 330, true);
    this._addBoxCollider(x, ay + 2, z - 210, 62, 24, 110, true);
    this._addBoxCollider(x, ay + 52, z + 108, 66, 76, 82, true);
    this._addBoxCollider(x - 98, ay + 6, z + 20, 122, 8, 62, true);
    this._addBoxCollider(x + 98, ay + 6, z + 20, 122, 8, 62, true);

    this._addLandingPad(pad.x, pad.y, pad.z, pad.radius, pad.name, 0xffe0a0);
    this._addUpdraft(x, pad.y - 50, z - 285, 44, 260, 0xffe0a0);
  }

  // Realm 4: 雷池 (Thunder Lake)
  _buildThunderLake(realm) {
    const { x, z, pad } = realm;
    const stormMat = this._getTerrainMat(0x1b2234, 0x445d85);
    const obsidian = new THREE.MeshStandardMaterial({
      map: this.tex.obsidian.map,
      normalMap: this.tex.obsidian.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughness: 0.55,
      metalness: 0.42,
    });
    const plasmaMat = new THREE.MeshBasicMaterial({ color: 0x8cc6ff });

    // Jagged sculpted obsidian cliffs encircling the crater
    const rand = seededRandom(9912);
    for (let i = 0; i < 9; i++) {
      const ang = (i / 9) * Math.PI * 2;
      const r = 210 + rand() * 130;
      const h = 320 + rand() * 210;
      this._addSculptedMountain(
        x + Math.cos(ang) * r,
        z + Math.sin(ang) * r,
        155 + rand() * 40,
        h,
        stormMat,
        240 + i * 21.7,
        1.9
      );
    }

    // Central Lightning Spire (引雷塔)
    const spireGroup = new THREE.Group();
    spireGroup.position.set(x, CLOUD_ALTITUDE - 40, z - 140);

    const tower = new THREE.Mesh(new THREE.CylinderGeometry(8, 36, 350, 6), obsidian);
    tower.position.y = 175;
    spireGroup.add(tower);

    const coils = [];
    for (let i = 0; i < 4; i++) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(26 + i * 10, 1.6, 8, 36), plasmaMat);
      coil.rotation.x = Math.PI * 0.5;
      coil.position.y = 195 + i * 38;
      spireGroup.add(coil);
      coils.push(coil);
    }

    const orb = new THREE.Mesh(
      new THREE.IcosahedronGeometry(16, 1),
      new THREE.MeshBasicMaterial({ color: 0xd0ecff })
    );
    orb.position.y = 362;
    spireGroup.add(orb);

    const boltPts = [];
    for (let i = 0; i <= 12; i++) boltPts.push(new THREE.Vector3(0, 362 + i * 44, 0));
    const boltGeo = new THREE.BufferGeometry().setFromPoints(boltPts);
    this.lightningBolt = new THREE.Line(
      boltGeo,
      new THREE.LineBasicMaterial({ color: 0xe6f6ff, transparent: true, opacity: 0 })
    );
    spireGroup.add(this.lightningBolt);

    this.lightningLight = new THREE.PointLight(0x9ad4ff, 0, 1100);
    this.lightningLight.position.set(0, 370, 0);
    spireGroup.add(this.lightningLight);

    this.scene.add(spireGroup);
    this.animated.push((t, dt) => {
      coils.forEach((c, idx) => {
        c.rotation.z = t * (idx % 2 === 0 ? 1.2 : -0.95);
      });
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 3.0 + Math.random() * 4.8;
        const pos = this.lightningBolt.geometry.attributes.position;
        for (let i = 1; i <= 12; i++) {
          pos.setXYZ(i, (Math.random() - 0.5) * 85, 362 + i * 46, (Math.random() - 0.5) * 85);
        }
        pos.needsUpdate = true;
        this.lightningBolt.material.opacity = 1;
        this.lightningLight.intensity = 22;
        this.onThunder?.(new THREE.Vector3(x, pad.y + 120, z - 140));
      } else {
        this.lightningBolt.material.opacity *= 0.85;
        this.lightningLight.intensity *= 0.85;
      }
    });

    this._addLandingPad(pad.x, pad.y, pad.z, pad.radius, pad.name, 0x8ab4ff);
    // Solid Lightning Spire tower collider
    this._addCylinderCollider(x, z - 140, CLOUD_ALTITUDE - 40, CLOUD_ALTITUDE + 335, 30, false);
    this._addUpdraft(x + 90, pad.y - 30, z - 80, 38, 250, 0x8ab4ff);
  }

  _initDistantIsles() {
    const distantMat = this._getTerrainMat(0x3a5269, 0x7093a8);
    const rand = seededRandom(8841);
    for (let i = 0; i < 20; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 950 + rand() * 2500;
      const px = Math.cos(ang) * dist;
      const pz = Math.sin(ang) * dist - 900;
      if (REALMS.some((r) => Math.hypot(px - r.x, pz - r.z) < 460)) continue;
      this._addSculptedMountain(px, pz, 175 + rand() * 110, 260 + rand() * 260, distantMat, 500 + i * 17, 1.55);
    }
  }

  _initCranes() {
    const geo = new THREE.ConeGeometry(1.1, 4.2, 3);
    geo.rotateX(Math.PI * 0.5);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const count = 48;
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const birds = [];
    const rand = seededRandom(3105);
    for (let i = 0; i < count; i++) {
      const realm = REALMS[i % 3];
      birds.push({
        cx: realm.x + (rand() - 0.5) * 260,
        cy: realm.pad.y + 65 + rand() * 140,
        cz: realm.z + (rand() - 0.5) * 260,
        r: 70 + rand() * 140,
        speed: 0.2 + rand() * 0.25,
        phase: rand() * Math.PI * 2,
      });
    }
    this.scene.add(mesh);

    this.animated.push((t) => {
      for (let i = 0; i < birds.length; i++) {
        const b = birds[i];
        const a = t * b.speed + b.phase;
        const x = b.cx + Math.cos(a) * b.r;
        const z = b.cz + Math.sin(a) * b.r;
        const y = b.cy + Math.sin(t * 2.2 + b.phase) * 4;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, -a, Math.sin(t * 9 + b.phase) * 0.25);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
  }

  _initWindStreaks() {
    const count = 140;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 240;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 140;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 240;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xeef8ff,
      size: 1.4,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    });
    this.windParticles = new THREE.Points(geo, mat);
    this.windParticles.frustumCulled = false;
    this.scene.add(this.windParticles);
  }

  getNearestRealm(pos) {
    let best = null;
    let bestDist = Infinity;
    for (const r of REALMS) {
      const d = Math.hypot(pos.x - r.x, pos.z - r.z);
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return { realm: best, distance: bestDist };
  }

  getNearestPad(pos) {
    let best = null;
    let bestDist = Infinity;
    for (const p of this.pads) {
      const d = Math.hypot(pos.x - p.x, pos.z - p.z);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return { pad: best, distance: bestDist };
  }

  getGroundHeight(x, z) {
    let best = CLOUD_ALTITUDE - 45;
    for (const p of this.pads) {
      if (Math.hypot(x - p.x, z - p.z) <= p.radius + 4) {
        if (p.y > best) best = p.y;
      }
    }
    const mY = this.sampleMountainHeight(x, z);
    if (mY > best) best = mY;
    return best;
  }

  /**
   * Resolves 3D solid collisions against ALL sculpted mountains, architectural boxes,
   * towers, bridges, Sky Ark decks, landing pads, and trees.
   * Mutates `pos` and `vel` cleanly so the mecha slides along solid surfaces and never clips through!
   */
  resolveCollision(pos, vel, radius = 3.2) {
    let hit = false;
    let landedOnSurface = false;

    // 1. Sculpted mountain heightfield collision with smooth slope normal deflection
    const mY = this.sampleMountainHeight(pos.x, pos.z);
    if (mY > -1e6 && pos.y - radius < mY) {
      const eps = 2.5;
      const hX = this.sampleMountainHeight(pos.x + eps, pos.z);
      const hZ = this.sampleMountainHeight(pos.x, pos.z + eps);
      const nx = hX > -1e6 ? (mY - hX) / eps : 0;
      const nz = hZ > -1e6 ? (mY - hZ) / eps : 0;
      const nLen = Math.hypot(nx, 1, nz);
      const ux = nx / nLen;
      const uy = 1 / nLen;
      const uz = nz / nLen;

      const pen = mY - (pos.y - radius);
      pos.x += ux * pen * 0.7;
      pos.y = Math.max(pos.y + uy * pen, mY + radius);
      pos.z += uz * pen * 0.7;

      const vn = vel.x * ux + vel.y * uy + vel.z * uz;
      if (vn < 0) {
        vel.x -= ux * vn;
        vel.y -= uy * vn;
        vel.z -= uz * vn;
      }
      hit = true;
      if (uy > 0.62) landedOnSurface = true;
    }

    // 2. Solid architecture & structure colliders (AABB boxes & cylinders)
    for (const c of this.colliders) {
      if (c.type === 'box') {
        const cx = Math.max(c.minX, Math.min(pos.x, c.maxX));
        const cy = Math.max(c.minY, Math.min(pos.y, c.maxY));
        const cz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));

        const dx = pos.x - cx;
        const dy = pos.y - cy;
        const dz = pos.z - cz;
        const distSq = dx * dx + dy * dy + dz * dz;

        if (distSq < radius * radius) {
          let ux = 0, uy = 1, uz = 0, pen = 0;
          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            ux = dx / dist;
            uy = dy / dist;
            uz = dz / dist;
            pen = radius - dist;
          } else {
            // Inside AABB: push out along nearest face
            const dLeft = Math.abs(pos.x - c.minX);
            const dRight = Math.abs(c.maxX - pos.x);
            const dBot = Math.abs(pos.y - c.minY);
            const dTop = Math.abs(c.maxY - pos.y);
            const dBack = Math.abs(pos.z - c.minZ);
            const dFront = Math.abs(c.maxZ - pos.z);
            const m = Math.min(dLeft, dRight, dBot, dTop, dBack, dFront);
            if (m === dTop) { uy = 1; pen = dTop + radius; }
            else if (m === dBot) { uy = -1; pen = dBot + radius; }
            else if (m === dLeft) { ux = -1; uy = 0; pen = dLeft + radius; }
            else if (m === dRight) { ux = 1; uy = 0; pen = dRight + radius; }
            else if (m === dBack) { uz = -1; uy = 0; pen = dBack + radius; }
            else { uz = 1; uy = 0; pen = dFront + radius; }
          }

          pos.x += ux * pen;
          pos.y += uy * pen;
          pos.z += uz * pen;

          const vn = vel.x * ux + vel.y * uy + vel.z * uz;
          if (vn < 0) {
            vel.x -= ux * vn;
            vel.y -= uy * vn;
            vel.z -= uz * vn;
          }
          hit = true;
          if (c.landable && uy > 0.7) landedOnSurface = true;
        }
      } else if (c.type === 'cylinder') {
        if (pos.y + radius < c.minY || pos.y - radius > c.maxY) continue;
        const dx = pos.x - c.x;
        const dz = pos.z - c.z;
        const distXZ = Math.hypot(dx, dz);
        const minR = c.radius + radius;
        if (distXZ < minR) {
          // Top cap landing check
          if (pos.y >= c.maxY - 2.0 && distXZ < c.radius + 1.5) {
            pos.y = c.maxY + radius;
            if (vel.y < 0) vel.y = 0;
            hit = true;
            if (c.landable) landedOnSurface = true;
          } else {
            // Radial push-out
            const ux = distXZ > 0.001 ? dx / distXZ : 1;
            const uz = distXZ > 0.001 ? dz / distXZ : 0;
            const pen = minR - distXZ;
            pos.x += ux * pen;
            pos.z += uz * pen;
            const vn = vel.x * ux + vel.z * uz;
            if (vn < 0) {
              vel.x -= ux * vn;
              vel.z -= uz * vn;
            }
            hit = true;
          }
        }
      }
    }

    return { hit, landedOnSurface };
  }

  sampleUpdraft(pos) {
    for (const u of this.updrafts) {
      const d = Math.hypot(pos.x - u.x, pos.z - u.z);
      if (d < u.radius && pos.y >= u.y && pos.y <= u.y + u.height) {
        return 1 - d / u.radius;
      }
    }
    return 0;
  }

  setTimeOfDay(val) {
    this.targetTimeOfDay = THREE.MathUtils.clamp(val, 0, 1);
  }

  update(time, dt, playerPos, speed, cameraPos) {
    const eye = cameraPos || playerPos;
    // Smoothly transition Day (0) <-> Dusk (0.5) <-> Night (1)
    this.timeOfDay += (this.targetTimeOfDay - this.timeOfDay) * Math.min(1, dt * 2.5);
    const tod = this.timeOfDay;
    const duskAmt = Math.sin(tod * Math.PI); // peaks at 0.5 (sunset)
    const nightAmt = THREE.MathUtils.smoothstep(tod, 0.35, 0.95);

    // Sun/Moon arc elevation
    const elev = 0.34 * (1 - duskAmt * 0.65) + 0.08 * nightAmt;
    this.sunDir.set(0.55, elev, -0.76).normalize();
    this.sunLight.position.copy(this.sunDir).multiplyScalar(1400);

    this.skyMat.uniforms.uTime.value = time;
    this.skyMat.uniforms.uSunDir.value.copy(this.sunDir);
    this.skyMat.uniforms.uNight.value = nightAmt;
    this.skyMesh.position.copy(eye);

    this.cloudMat.uniforms.uTime.value = time;
    this.cloudMat.uniforms.uSunDir.value.copy(this.sunDir);
    this.cloudMat.uniforms.uEyePos.value.copy(eye);
    this.cloudVolume.position.x = eye.x;
    this.cloudVolume.position.z = eye.z;

    // Blend realm palette with Day / Dusk / Night atmospheric colors
    const { realm, distance } = this.getNearestRealm(playerPos);
    const blend = Math.max(0, 1 - distance / 1350);
    const dayZenith = new THREE.Color(0x163966).lerp(new THREE.Color(realm.skyTint), blend);
    const dayHorizon = new THREE.Color(0x9bc7e3).lerp(new THREE.Color(realm.fogColor), blend);

    const duskZenith = new THREE.Color(0x1b234d);
    const duskHorizon = new THREE.Color(0xe68b58);
    const nightZenith = new THREE.Color(0x040917);
    const nightHorizon = new THREE.Color(0x11223d);

    const targetZenith = dayZenith
      .clone()
      .lerp(duskZenith, duskAmt * 0.85)
      .lerp(nightZenith, nightAmt);
    const targetHorizon = dayHorizon
      .clone()
      .lerp(duskHorizon, duskAmt * 0.85)
      .lerp(nightHorizon, nightAmt);

    const targetSunCol = new THREE.Color(0xffe7b3)
      .lerp(new THREE.Color(0xff9248), duskAmt)
      .lerp(new THREE.Color(0x8bb8f0), nightAmt);

    const targetCloudLight = new THREE.Color(0xfff9f0)
      .lerp(new THREE.Color(0xffb57a), duskAmt * 0.8)
      .lerp(new THREE.Color(0x466185), nightAmt);
    const targetCloudShadow = new THREE.Color(0x4b6b8f)
      .lerp(new THREE.Color(0x473359), duskAmt * 0.7)
      .lerp(new THREE.Color(0x0c1629), nightAmt);

    this.skyMat.uniforms.uZenith.value.lerp(targetZenith, Math.min(1, dt * 3));
    this.skyMat.uniforms.uHorizon.value.lerp(targetHorizon, Math.min(1, dt * 3));
    this.skyMat.uniforms.uSunColor.value.lerp(targetSunCol, Math.min(1, dt * 3));

    this.cloudMat.uniforms.uHorizon.value.copy(this.skyMat.uniforms.uHorizon.value);
    this.cloudMat.uniforms.uSunColor.value.copy(this.skyMat.uniforms.uSunColor.value);
    this.cloudMat.uniforms.uCloudLight.value.lerp(targetCloudLight, Math.min(1, dt * 3));
    this.cloudMat.uniforms.uCloudShadow.value.lerp(targetCloudShadow, Math.min(1, dt * 3));
    this.scene.fog.color.copy(this.skyMat.uniforms.uHorizon.value);

    // Update Three.js directional + hemisphere lights for Gundam & architecture
    this.sunLight.color.copy(this.skyMat.uniforms.uSunColor.value);
    this.sunLight.intensity = THREE.MathUtils.lerp(2.5, 0.85, nightAmt) * (1 - duskAmt * 0.22);
    this.hemiLight.intensity = THREE.MathUtils.lerp(1.2, 0.45, nightAmt);
    this.hemiLight.color.copy(targetHorizon);

    for (const tm of this.terrainMaterials) {
      tm.uniforms.uEyePos.value.copy(eye);
      tm.uniforms.uSunDir.value.copy(this.sunDir);
      tm.uniforms.uHorizon.value.copy(this.skyMat.uniforms.uHorizon.value);
      tm.uniforms.uSunColor.value.copy(this.skyMat.uniforms.uSunColor.value);
    }
    for (const wm of this.waterfallMaterials) {
      wm.uniforms.uTime.value = time;
      wm.uniforms.uSunColor.value.copy(this.skyMat.uniforms.uSunColor.value);
    }

    for (const u of this.updrafts) {
      for (const r of u.rings) {
        r.position.y = (r.position.y + dt * 42) % u.height;
      }
    }

    this.windParticles.position.copy(playerPos);
    this.windParticles.material.opacity = Math.min(0.62, 0.1 + (speed / 150) * 0.5);

    for (const fn of this.animated) fn(time, dt);
  }
}
