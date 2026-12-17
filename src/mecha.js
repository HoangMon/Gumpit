import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AIRFRAMES, FINISHES, WEAPON_INVENTORY } from './config.js';
import { CadBuilder, sampleSpline } from './cadMesh.js';
import { getTextureLibrary } from './textures.js';
import { buildGundamVidar } from './vidar.js';
import { buildGLBRig, updateGLBRig, syncNativeWeapons, snapActiveNativeWeapons } from './glbRig.js';
import { createWeaponMesh } from './weapons.js';

function getFinish(id) {
  return FINISHES.find((f) => f.id === id) || FINISHES[0];
}

export function createMechaMaterials(outfit) {
  const fin = getFinish(outfit.finish);
  const tex = getTextureLibrary();

  const armor = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(outfit.armor),
    metalness: fin.metalness,
    roughness: fin.roughness,
    clearcoat: fin.clearcoat,
    clearcoatRoughness: Math.max(0.05, fin.roughness * 0.4),
    normalMap: tex.armor.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: tex.armor.roughnessMap,
    envMapIntensity: 1.45,
  });

  const frame = new THREE.MeshPhysicalMaterial({
    color: 0x1b2230,
    metalness: 0.78,
    roughness: 0.34,
    clearcoat: 0.15,
    normalMap: tex.armor.normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    envMapIntensity: 1.1,
  });

  const gold = new THREE.MeshPhysicalMaterial({
    color: 0xdcb162,
    metalness: 0.9,
    roughness: 0.2,
    clearcoat: 0.55,
    normalMap: tex.gold.normalMap,
    normalScale: new THREE.Vector2(0.38, 0.38),
    envMapIntensity: 1.6,
  });

  const glow = new THREE.MeshStandardMaterial({
    color: new THREE.Color(outfit.glow),
    emissive: new THREE.Color(outfit.glow),
    emissiveIntensity: 2.5,
    roughness: 0.12,
    metalness: 0.1,
  });

  const silk = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(outfit.silk),
    map: tex.silk,
    emissive: new THREE.Color(outfit.silk),
    emissiveIntensity: 0.36,
    roughness: 0.34,
    metalness: 0.16,
    sheen: 0.85,
    sheenColor: new THREE.Color(0xfff0d0),
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
  });

  const plume = new THREE.MeshBasicMaterial({
    color: new THREE.Color(outfit.glow),
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  return { armor, frame, gold, glow, silk, plume };
}

function createSilkRibbon(length, width, mat) {
  const segs = 22;
  const geo = new THREE.PlaneGeometry(width, length, 2, segs);
  geo.translate(0, -length * 0.5, 0);
  geo.rotateX(Math.PI * 0.5);
  // Taper ribbon tail gracefully
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const u = Math.max(0, z / length);
    const taper = (0.55 + 0.55 * Math.sin(Math.min(1, u) * Math.PI * 0.85)) * (1 - u * 0.55);
    pos.setX(i, pos.getX(i) * taper);
  }
  const basePos = Float32Array.from(pos.array);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.basePos = basePos;
  mesh.userData.length = length;
  return mesh;
}

// Per-Gundam calibrated vernier nozzle positions & exhaust angles (in this.body space: +Z=Back, +Y=Up, +X=Right)
// rotation.x > 0 pitches the +Z exhaust jet DOWNWARD (-Y, +Z) out of the backpack vernier bells!
const THRUSTER_PROFILES = {
  extreme: [
    { pos: [-0.34, 0.96, 0.56], r: 0.15, len: 2.5, pHov: 0.88, pCru: 0.44, splay: -0.06 },
    { pos: [0.34, 0.96, 0.56], r: 0.15, len: 2.5, pHov: 0.88, pCru: 0.44, splay: 0.06 },
    { pos: [-0.84, 1.15, 0.62], r: 0.11, len: 1.9, pHov: 0.82, pCru: 0.36, splay: -0.18 },
    { pos: [0.84, 1.15, 0.62], r: 0.11, len: 1.9, pHov: 0.82, pCru: 0.36, splay: 0.18 },
  ],
  gundam02: [
    { pos: [-0.38, 1.02, 0.72], r: 0.16, len: 2.6, pHov: 0.82, pCru: 0.36, splay: -0.08 },
    { pos: [0.38, 1.02, 0.72], r: 0.16, len: 2.6, pHov: 0.82, pCru: 0.36, splay: 0.08 },
    { pos: [-0.22, 0.60, 0.62], r: 0.10, len: 1.7, pHov: 0.96, pCru: 0.52, splay: -0.04 },
    { pos: [0.22, 0.60, 0.62], r: 0.10, len: 1.7, pHov: 0.96, pCru: 0.52, splay: 0.04 },
  ],
  aile_strike: [
    { pos: [-0.34, 1.00, 0.68], r: 0.15, len: 2.5, pHov: 0.84, pCru: 0.38, splay: -0.08 },
    { pos: [0.34, 1.00, 0.68], r: 0.15, len: 2.5, pHov: 0.84, pCru: 0.38, splay: 0.08 },
    { pos: [-0.20, 0.62, 0.58], r: 0.10, len: 1.6, pHov: 0.96, pCru: 0.50, splay: -0.04 },
    { pos: [0.20, 0.62, 0.58], r: 0.10, len: 1.6, pHov: 0.96, pCru: 0.50, splay: 0.04 },
  ],
  justice: [
    { pos: [-0.42, 1.14, 0.74], r: 0.17, len: 2.7, pHov: 0.78, pCru: 0.32, splay: -0.08 },
    { pos: [0.42, 1.14, 0.74], r: 0.17, len: 2.7, pHov: 0.78, pCru: 0.32, splay: 0.08 },
  ],
  bael: [
    { pos: [-0.50, 1.14, 0.56], r: 0.15, len: 2.5, pHov: 0.94, pCru: 0.46, splay: -0.16 },
    { pos: [0.50, 1.14, 0.56], r: 0.15, len: 2.5, pHov: 0.94, pCru: 0.46, splay: 0.16 },
  ],
  barbatos_4th: [
    { pos: [-0.24, 1.02, 0.48], r: 0.13, len: 2.2, pHov: 1.04, pCru: 0.60, splay: -0.06 },
    { pos: [0.24, 1.02, 0.48], r: 0.13, len: 2.2, pHov: 1.04, pCru: 0.60, splay: 0.06 },
    { pos: [-0.42, 0.24, 0.34], r: 0.09, len: 1.4, pHov: 1.12, pCru: 0.68, splay: -0.14 },
    { pos: [0.42, 0.24, 0.34], r: 0.09, len: 1.4, pHov: 1.12, pCru: 0.68, splay: 0.14 },
  ],
  barbatos_1st: [
    { pos: [-0.24, 1.02, 0.48], r: 0.13, len: 2.2, pHov: 1.04, pCru: 0.60, splay: -0.06 },
    { pos: [0.24, 1.02, 0.48], r: 0.13, len: 2.2, pHov: 1.04, pCru: 0.60, splay: 0.06 },
  ],
  kampfer: [
    { pos: [-0.34, 1.16, 0.56], r: 0.15, len: 2.5, pHov: 0.90, pCru: 0.48, splay: -0.10 },
    { pos: [0.34, 1.16, 0.56], r: 0.15, len: 2.5, pHov: 0.90, pCru: 0.48, splay: 0.10 },
    { pos: [-0.34, 0.32, 0.52], r: 0.12, len: 1.9, pHov: 1.10, pCru: 0.66, splay: -0.12 },
    { pos: [0.34, 0.32, 0.52], r: 0.12, len: 1.9, pHov: 1.10, pCru: 0.66, splay: 0.12 },
  ],
  zaku_ii: [
    { pos: [-0.24, 0.96, 0.54], r: 0.14, len: 2.2, pHov: 1.04, pCru: 0.58, splay: -0.06 },
    { pos: [0.24, 0.96, 0.54], r: 0.14, len: 2.2, pHov: 1.04, pCru: 0.58, splay: 0.06 },
    { pos: [-0.22, 0.14, 0.48], r: 0.10, len: 1.5, pHov: 1.14, pCru: 0.68, splay: -0.08 },
    { pos: [0.22, 0.14, 0.48], r: 0.10, len: 1.5, pHov: 1.14, pCru: 0.68, splay: 0.08 },
  ],
};
const DEFAULT_THRUSTER_PROFILE = [
  { pos: [-0.21, 0.96, 0.48], r: 0.135, len: 2.25, pHov: 1.02, pCru: 0.58, splay: -0.06 },
  { pos: [0.21, 0.96, 0.48], r: 0.135, len: 2.25, pHov: 1.02, pCru: 0.58, splay: 0.06 },
];

let _nozzleFlareTex = null;
function getNozzleFlareTexture() {
  if (_nozzleFlareTex) return _nozzleFlareTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,235,175,0.85)');
  g.addColorStop(0.65, 'rgba(110,220,255,0.32)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  _nozzleFlareTex = new THREE.CanvasTexture(c);
  return _nozzleFlareTex;
}

/**
 * Creates a realistic multi-layered Gundam Vernier Plasma Jet:
 *  - Custom GLSL turbulent outer flame with animated Mach shock-diamonds & soft Fresnel rim fade
 *  - Blinding white-hot inner plasma core
 *  - Additive radial nozzle-mouth flare
 */
function createThrusterJet(radius, length, glowColor) {
  const grp = new THREE.Group();

  // Parabolic rocket-plume geometry along +Z (0 at nozzle mouth -> +length at tip)
  const segsR = 18;
  const segsH = 14;
  const outerGeo = new THREE.CylinderGeometry(0.01, radius, length, segsR, segsH, true);
  outerGeo.translate(0, length * 0.5, 0);
  outerGeo.rotateX(Math.PI * 0.5);
  const posAttr = outerGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const z = posAttr.getZ(i);
    const t = Math.max(0, Math.min(1, z / length));
    // Swells slightly right after nozzle exit, then tapers smoothly to a sharp plasma tip
    const profile = Math.pow(1 - t, 0.72) * (0.72 + 0.55 * Math.sin(Math.min(1, t * 2.4) * Math.PI * 0.5));
    const curR = Math.max(0.001, 1 - t);
    const mul = profile / curR;
    posAttr.setX(i, posAttr.getX(i) * mul);
    posAttr.setY(i, posAttr.getY(i) * mul);
  }
  outerGeo.computeVertexNormals();

  const uniforms = {
    uTime: { value: 0 },
    uBoost: { value: 0 },
    uThrottle: { value: 0.4 },
    uColorOuter: { value: new THREE.Color(glowColor || '#66e8ff') },
    uColorCore: { value: new THREE.Color('#fff9e6') },
  };

  const outerMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform float uBoost;
      void main() {
        vUv = uv;
        float t = 1.0 - uv.y; // 0 at nozzle -> 1 at tip
        vec3 p = position;
        // High-frequency plasma turbulence along exhaust stream
        float wave = sin(t * 18.0 - uTime * (34.0 + uBoost * 18.0) + position.x * 9.0) * 0.08 * t;
        float wave2 = cos(t * 27.0 - uTime * 46.0 + position.y * 9.0) * 0.06 * t;
        p.x += wave * (1.0 + uBoost * 0.6);
        p.y += wave2 * (1.0 + uBoost * 0.6);
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform float uBoost;
      uniform float uThrottle;
      uniform vec3 uColorOuter;
      uniform vec3 uColorCore;
      void main() {
        float t = 1.0 - vUv.y; // 0 at nozzle -> 1 at tip
        float fresnel = pow(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.65);

        // Pulsing supersonic Mach shock-diamonds!
        float diamond = 0.5 + 0.5 * sin(t * 24.0 - uTime * (38.0 + uBoost * 20.0));
        float shock = smoothstep(0.55, 0.98, diamond) * (1.0 - t) * 0.65;

        // Turbulent plasma streaks
        float streak = 0.78 + 0.22 * sin(vUv.x * 31.4159 + t * 14.0 - uTime * 42.0);

        // Color gradient: blinding white-gold core -> hot orange/cyan -> boost electric-blue/crimson rim
        vec3 normalFlame = mix(vec3(1.0, 0.95, 0.78), mix(vec3(1.0, 0.48, 0.14), uColorOuter, 0.48), smoothstep(0.08, 0.75, t));
        vec3 boostTint = mix(vec3(0.18, 0.88, 1.0), vec3(1.0, 0.18, 0.28), 0.5 + 0.5 * sin(t * 16.0 - uTime * 28.0 + vUv.x * 6.283));
        vec3 col = mix(normalFlame, mix(vec3(0.95, 0.98, 1.0), boostTint, smoothstep(0.12, 0.72, t)), uBoost * 0.72);
        col += uColorCore * shock * (0.65 + uBoost * 0.55);

        float baseFade = smoothstep(0.0, 0.09, t);
        float tipFade = pow(max(0.0, 1.0 - t), 1.55);
        float alpha = baseFade * tipFade * fresnel * streak * (0.62 + uThrottle * 0.3 + uBoost * 0.32);
        gl_FragColor = vec4(col * (1.25 + uBoost * 0.45), clamp(alpha, 0.0, 1.0));
      }
    `,
  });

  const outerMesh = new THREE.Mesh(outerGeo, outerMat);
  grp.add(outerMesh);

  // Inner blinding white-hot plasma needle
  const innerGeo = new THREE.ConeGeometry(radius * 0.46, length * 0.64, 12, 1, true);
  innerGeo.translate(0, -length * 0.32, 0);
  innerGeo.rotateX(-Math.PI * 0.5);
  const innerMat = new THREE.MeshBasicMaterial({
    color: 0xfffdf0,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const innerMesh = new THREE.Mesh(innerGeo, innerMat);
  grp.add(innerMesh);

  // Soft additive glow flare right inside the vernier nozzle exit
  const flare = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getNozzleFlareTexture(),
      color: 0xfff2d0,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  flare.scale.setScalar(radius * 3.4);
  flare.position.set(0, 0, 0.03);
  grp.add(flare);

  return { group: grp, uniforms, flare };
}

function createPlumeCone(radius, length, mat) {
  const geo = new THREE.ConeGeometry(radius, length, 14, 1, true);
  geo.translate(0, -length * 0.5, 0);
  geo.rotateX(-Math.PI * 0.5);
  return new THREE.Mesh(geo, mat);
}

/**
 * Build sculpted torso, head, waist skirts & hydraulic cabling via CadBuilder.
 */
function buildSculptedTorsoAndHead(modelId, mats) {
  const cad = new CadBuilder();
  const isAegis = modelId === 'aegis';
  const isSelene = modelId === 'selene';
  const wScale = isAegis ? 1.18 : isSelene ? 0.92 : 1.0;

  // Inner dark mechanical spine & ribcage
  cad.addEllipsoid(0, 0.72, 0.05, 0.44 * wScale, 0.72, 0.36, 'frame', 14, 8);
  cad.addEllipsoid(0, -0.05, 0.02, 0.34 * wScale, 0.36, 0.28, 'frame', 12, 6);

  // Sculpted curved breastplate (left & right mirrored plates with gold trim + cloud filigree)
  for (const mirror of [false, true]) {
    cad.mirrorX = mirror;

    const chestFn = (u, v) => {
      // u: 0 (center) -> 1 (outer flank), v: 0 (lower rib) -> 1 (clavicle)
      const x = (0.04 + u * 0.66 * (0.76 + 0.34 * v)) * wScale;
      const y = 0.22 + v * 1.08 + Math.sin(u * Math.PI * 0.85) * 0.08;
      const curve = Math.cos(u * 1.18) * 0.46 + Math.sin(v * Math.PI) * 0.14;
      const z = -0.14 - curve;
      return [x, y, z];
    };
    cad.addArmorPlate(chestFn, 10, 9, { recess: 0.09, rimRadius: 0.017 });
    cad.addCloudFiligree(chestFn, 0.48, 0.56, 0.34, 0.28, 0.011, 'gold', 0.015);

    // Upper clavicle collar guard
    const collarFn = (u, v) => {
      const x = (0.18 + u * 0.46) * wScale;
      const y = 1.24 + v * 0.28 + u * 0.12;
      const z = -0.32 + v * 0.48 - Math.sin(u * Math.PI) * 0.08;
      return [x, y, z];
    };
    cad.addArmorPlate(collarFn, 8, 6, { recess: 0.06, rimRadius: 0.015 });

    // Back dorsal armor shell
    const backFn = (u, v) => {
      const x = (0.04 + u * 0.58 * (0.8 + 0.25 * v)) * wScale;
      const y = 0.22 + v * 1.06;
      const z = 0.18 + Math.cos(u * 1.1) * 0.32 + Math.sin(v * Math.PI) * 0.08;
      return [x, y, z];
    };
    cad.addArmorPlate(backFn, 9, 8, { recess: 0.08, rimRadius: 0.015, flipNormal: true });

    // Ribbed waist hydraulic conduits
    cad.addRibbedCable(
      [
        [0.36 * wScale, 0.32, -0.18],
        [0.44 * wScale, 0.08, -0.02],
        [0.42 * wScale, -0.18, 0.12],
        [0.32 * wScale, -0.38, 0.02],
      ],
      0.042,
      'frame',
      4
    );

    // Front hip tasset / waist skirt armor plate
    const frontSkirtFn = (u, v) => {
      const x = (0.06 + u * 0.42 * (1 + v * 0.22)) * wScale;
      const y = -0.26 - v * 0.68;
      const z = -0.34 - Math.cos(u * 1.0) * 0.18 - v * 0.12;
      return [x, y, z];
    };
    cad.addArmorPlate(frontSkirtFn, 8, 8, { recess: 0.06, rimRadius: 0.015, flipNormal: true });

    // Side hip winglet skirt
    const sideSkirtFn = (u, v) => {
      const x = (0.48 + v * 0.26) * wScale + Math.sin(u * Math.PI) * 0.08;
      const y = -0.24 - v * 0.72;
      const z = -0.26 + u * 0.58;
      return [x, y, z];
    };
    cad.addArmorPlate(sideSkirtFn, 8, 7, { recess: 0.06, rimRadius: 0.014 });

    // Rear tail stabilizer skirt
    const rearSkirtFn = (u, v) => {
      const x = (0.04 + u * 0.46) * wScale;
      const y = -0.22 - v * 0.85;
      const z = 0.28 + Math.cos(u * 0.95) * 0.18 + v * 0.26;
      return [x, y, z];
    };
    cad.addArmorPlate(rearSkirtFn, 8, 8, { recess: 0.06, rimRadius: 0.014 });
  }
  cad.mirrorX = false;

  // Central glowing chest reactor joint
  cad.addJoint(0, 0.84, -0.62, 0.21, 'z', { glowing: true, bolts: 6 });

  // Segmented armored abdomen plates
  for (let i = 0; i < 3; i++) {
    const y0 = 0.14 - i * 0.16;
    const w = (0.34 - i * 0.03) * wScale;
    cad.addSurface(
      (u, v) => {
        const a = (u - 0.5) * 1.9;
        return [Math.sin(a) * w, y0 - v * 0.12, -0.18 - Math.cos(a) * 0.24];
      },
      10,
      3,
      i === 1 ? 'gold' : 'armor'
    );
  }

  // Sculpted Gundam/Xianxia Head
  const hy = 1.88;
  cad.addEllipsoid(0, hy - 0.26, 0.02, 0.15, 0.22, 0.16, 'frame', 10, 6); // neck
  cad.addEllipsoid(0, hy + 0.02, 0.02, 0.34, 0.36, 0.39, 'frame', 12, 8); // inner cranium

  for (const mirror of [false, true]) {
    cad.mirrorX = mirror;
    // Sculpted helmet crown & cheek guard
    const helmFn = (u, v) => {
      const ang = u * Math.PI * 0.92;
      const r = 0.38 + Math.sin(v * Math.PI) * 0.05;
      const x = Math.sin(ang) * r * (0.95 - v * 0.16);
      const y = hy - 0.18 + v * 0.62 - Math.cos(ang) * 0.05;
      const z = -Math.cos(ang) * r * 1.08 + 0.04;
      return [x, y, z];
    };
    cad.addArmorPlate(helmFn, 9, 8, { recess: 0.04, rimRadius: 0.011 });

    // Swept golden V-fin crest (Catmull-Rom curved horns)
    const finPts = sampleSpline(
      [
        [0.02, hy + 0.16, -0.44, 0.036],
        [0.24, hy + 0.34, -0.4, 0.032],
        [0.54, hy + 0.58, -0.26, 0.022],
        [isSelene ? 0.86 : 0.72, hy + (isSelene ? 0.88 : 0.74), -0.12, 0.008],
      ],
      4
    );
    cad.addTube(finPts, 0.025, 'gold', 6);

    // Glowing twin eye visor slits
    cad.addTube(
      [
        [0.05, hy - 0.02, -0.39, 0.028],
        [0.19, hy + 0.01, -0.35, 0.022],
        [0.27, hy + 0.04, -0.28, 0.012],
      ],
      0.025,
      'glow',
      5
    );
  }
  cad.mirrorX = false;

  // Central forehead crest jewel
  cad.addEllipsoid(0, hy + 0.18, -0.44, 0.055, 0.095, 0.045, 'glow', 8, 6);

  return cad.toGroup(mats);
}

/**
 * Build sculpted articulated arm with curved beveled pauldron, filigree, and gauntlet.
 */
function buildSculptedArm(side, modelId, mats) {
  const cad = new CadBuilder();
  const isAegis = modelId === 'aegis';
  cad.mirrorX = side < 0;

  // Mechanical shoulder rotor joint
  cad.addJoint(0.02, 0.04, 0, 0.22, 'x', { glowing: true, bolts: 6 });

  // Multi-layered curved shoulder pauldron with gold trim & cloud filigree
  const pauldronFn = (u, v) => {
    // u: front-to-back, v: top-to-outer tip
    const ang = (u - 0.5) * 2.15;
    const sweep = isAegis ? 0.88 : 0.78;
    const x = 0.06 + v * sweep + Math.sin(v * Math.PI) * 0.12;
    const y = 0.38 - v * (isAegis ? 0.34 : 0.22) + Math.cos(ang) * 0.14;
    const z = Math.sin(ang) * (0.44 + v * 0.12);
    return [x, y, z];
  };
  cad.addArmorPlate(pauldronFn, 10, 8, { recess: 0.07, rimRadius: 0.016 });
  cad.addCloudFiligree(pauldronFn, 0.5, 0.45, 0.34, 0.3, 0.01, 'gold', 0.014);

  // Upper arm cylinder & armor sleeve
  cad.addTube(
    [
      [0.14, -0.08, 0, 0.17],
      [0.18, -0.68, 0, 0.15],
    ],
    0.16,
    'frame',
    10
  );
  cad.addEllipsoid(0.18, -0.38, 0, 0.21, 0.32, 0.22, 'armor', 10, 6);

  // Elbow mechanical joint
  cad.addJoint(0.2, -0.78, 0, 0.14, 'x', { glowing: false, bolts: 5 });

  // Sculpted aerodynamic forearm gauntlet
  const gauntletFn = (u, v) => {
    const a = u * Math.PI * 2;
    const r = 0.16 + Math.sin(v * Math.PI) * 0.07;
    return [
      0.2 + Math.cos(a) * r,
      -0.84 - v * 0.88,
      -0.04 + Math.sin(a) * r * 1.12,
    ];
  };
  cad.addSurface(gauntletFn, 12, 8, 'armor');

  // Forearm outer gold vane blade
  const vanePts = sampleSpline(
    [
      [0.36, -0.88, 0.06, 0.025],
      [0.44, -1.26, 0.04, 0.032],
      [0.38, -1.72, -0.06, 0.012],
    ],
    4
  );
  cad.addTube(vanePts, 0.025, 'gold', 6);
  cad.addEllipsoid(0.2, -1.76, -0.06, 0.12, 0.15, 0.14, 'frame', 8, 6); // hand

  return cad.toGroup(mats);
}

/**
 * Build sculpted long mecha leg with thigh armor, knee shield, tapered greave & sabaton.
 */
function buildSculptedLeg(side, modelId, mats) {
  const cad = new CadBuilder();
  const isAegis = modelId === 'aegis';
  cad.mirrorX = side < 0;

  // Inner thigh frame
  cad.addTube(
    [
      [0, 0, 0, 0.18],
      [0.04, -1.02, -0.02, 0.16],
    ],
    0.17,
    'frame',
    10
  );

  // Sculpted curved thigh armor plate
  const thighFn = (u, v) => {
    const ang = (u - 0.5) * 2.4;
    const r = (isAegis ? 0.3 : 0.25) * (1 - v * 0.16) + Math.sin(v * Math.PI) * 0.04;
    return [
      0.02 + Math.sin(ang) * r,
      -0.08 - v * 0.94,
      -Math.cos(ang) * r * 1.08,
    ];
  };
  cad.addArmorPlate(thighFn, 10, 8, { recess: 0.05, rimRadius: 0.014 });

  // Knee rotor joint & pointed knee shield
  cad.addJoint(0.22, -1.06, -0.02, 0.15, 'x', { glowing: true, bolts: 6 });
  const kneeFn = (u, v) => {
    const x = (u - 0.5) * 0.34 * (1 - Math.abs(v - 0.45) * 0.6);
    const y = -0.84 - v * 0.52;
    const z = -0.26 - Math.sin(v * Math.PI) * 0.18 + Math.abs(u - 0.5) * 0.16;
    return [x, y, z];
  };
  cad.addArmorPlate(kneeFn, 8, 7, { recess: 0.05, rimRadius: 0.013, flipNormal: true });

  // Tapered aerodynamic calf greave
  const shinFn = (u, v) => {
    const a = u * Math.PI * 2;
    const flare = 0.2 + Math.sin(v * Math.PI * 0.85) * (isAegis ? 0.15 : 0.11);
    return [
      0.03 + Math.cos(a) * flare * 0.92,
      -1.12 - v * 1.24,
      0.05 + Math.sin(a) * flare * 1.18,
    ];
  };
  cad.addSurface(shinFn, 14, 10, 'armor');

  // Front shin gold ridge crest
  cad.addTube(
    sampleSpline(
      [
        [0.02, -1.2, -0.26, 0.026],
        [0.02, -1.72, -0.32, 0.028],
        [0.02, -2.28, -0.24, 0.016],
      ],
      4
    ),
    0.024,
    'gold',
    6
  );

  // Rear calf thruster nozzle housing
  cad.addJoint(0.03, -1.72, 0.34, 0.15, 'z', { glowing: true, bolts: 6 });

  // Armored sabaton foot (sleek pointed toe + heel spur)
  const footFn = (u, v) => {
    const x = (u - 0.5) * (0.34 - v * 0.2);
    const y = -2.36 - v * 0.16 + Math.sin(v * Math.PI) * 0.08;
    const z = 0.14 - v * 0.72;
    return [x, y, z];
  };
  cad.addArmorPlate(footFn, 8, 7, { recess: 0.05, rimRadius: 0.013 });

  return cad.toGroup(mats);
}

/**
 * Build sculpted aerofoil wing assembly customized per airframe (Longwind / Firekite / Aegis / Selene).
 */
function buildSculptedWing(side, modelId, mats) {
  const cad = new CadBuilder();
  const dirX = side;

  // Wing root articulated rotor joint
  cad.addJoint(dirX * 0.24, 0.12, 0.12, 0.26, 'z', { glowing: true, bolts: 7 });

  if (modelId === 'aegis') {
    // Heavy armored curved wing-binder shield + twin stabilizer feathers
    cad.mirrorX = side < 0;
    const binderFn = (u, v) => {
      const x = 0.28 + u * 2.95;
      const y = 0.65 - v * 1.45 + Math.sin(u * Math.PI * 0.8) * 0.42;
      const z = 0.14 + u * 0.55 + Math.sin(v * Math.PI) * 0.2;
      return [x, y, z];
    };
    cad.addArmorPlate(binderFn, 12, 10, { recess: 0.11, rimRadius: 0.022 });
    cad.addCloudFiligree(binderFn, 0.48, 0.5, 0.34, 0.32, 0.014, 'gold', 0.018);
    cad.mirrorX = false;

    cad.addFeatherBlade({
      origin: [dirX * 0.5, -0.35, 0.26],
      span: 3.1,
      sweepY: -0.65,
      sweepZ: 0.48,
      archY: 0.18,
      chord: 0.34,
      dirX,
    });
  } else {
    const featherCount = modelId === 'firekite' ? 5 : modelId === 'selene' ? 3 : 4;
    const baseSpan = modelId === 'firekite' ? 4.85 : modelId === 'selene' ? 4.4 : 4.55;
    for (let i = 0; i < featherCount; i++) {
      const frac = i / Math.max(1, featherCount - 1);
      cad.addFeatherBlade({
        origin: [dirX * (0.28 + i * 0.16), 0.22 - i * 0.22, 0.06 + i * 0.08],
        span: baseSpan * (1 - frac * 0.38),
        sweepY: (modelId === 'firekite' ? 1.15 : 0.82) - frac * 1.65,
        sweepZ: 0.38 + frac * 0.42,
        archY: 0.34 - frac * 0.2,
        chord: 0.38 - frac * 0.08,
        armorSlot: i === featherCount - 1 ? 'silk' : 'armor',
        dirX,
      });
    }
  }

  // Sculpted golden wing-root spar arch
  cad.addTube(
    sampleSpline(
      [
        [dirX * 0.15, 0.14, 0.14, 0.05],
        [dirX * 0.95, 0.46, 0.22, 0.04],
        [dirX * 1.95, 0.54, 0.34, 0.024],
      ],
      4
    ),
    0.036,
    'gold',
    6
  );

  return cad.toGroup(mats);
}

/**
 * Build dorsal flight pack with twin thruster pods & rotor nozzles.
 */
function buildFlightPack(mats) {
  const cad = new CadBuilder();
  for (const mirror of [false, true]) {
    cad.mirrorX = mirror;
    const podFn = (u, v) => {
      const a = u * Math.PI * 2;
      const r = 0.24 + Math.sin(v * Math.PI) * 0.08;
      return [0.44 + Math.cos(a) * r, 0.05 + Math.sin(a) * r * 1.15, -0.18 + v * 0.72];
    };
    cad.addSurface(podFn, 12, 7, 'armor');
    cad.addJoint(0.44, 0.05, 0.56, 0.24, 'z', { glowing: true, bolts: 6 });
  }
  cad.mirrorX = false;
  cad.addEllipsoid(0, 0.15, 0.08, 0.44, 0.52, 0.28, 'frame', 10, 6);
  return cad.toGroup(mats);
}

export class MechaRig {
  constructor(outfit, { enableTrails = true } = {}) {
    this.outfit = { ...outfit };
    this.enableTrails = enableTrails;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);

    this.leftWing = null;
    this.rightWing = null;
    this.leftLeg = null;
    this.rightLeg = null;
    this.leftArm = null;
    this.rightArm = null;
    this.halo = null;
    this.plumes = [];
    this.boostSparks = null;
    this.ribbons = [];
    this.wingTips = [];
    this.machCone = null;

    this.mats = createMechaMaterials(this.outfit);
    this.buildAirframe(this.outfit.model);

    if (enableTrails) {
      this.trails = [this._createContrail(), this._createContrail()];
    } else {
      this.trails = [];
    }
  }

  _createContrail() {
    const maxPts = 36;
    const positions = new Float32Array(maxPts * 2 * 3);
    const alphas = new Float32Array(maxPts * 2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));
    const idx = [];
    for (let i = 0; i < maxPts - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(idx);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xeef8ff) },
        uOpacity: { value: 0.0 },
      },
      vertexShader: `
        attribute float alpha;
        varying float vAlpha;
        void main() {
          vAlpha = alpha;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vAlpha;
        void main() {
          gl_FragColor = vec4(uColor, vAlpha * uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    return { mesh, points: [], maxPts, mat, geo };
  }

  attachTrails(scene) {
    for (const tr of this.trails) scene.add(tr.mesh);

    // 3D Landing Shockwave Ring & Radial Dust Wave VFX
    const waveGroup = new THREE.Group();
    waveGroup.visible = false;

    const ringGeo = new THREE.RingGeometry(0.6, 1.35, 36);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffe8b8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shockRing = new THREE.Mesh(ringGeo, ringMat);
    waveGroup.add(shockRing);

    const dustGeo = new THREE.TorusGeometry(1.1, 0.35, 8, 28);
    dustGeo.rotateX(Math.PI * 0.5);
    const dustMat = new THREE.MeshBasicMaterial({
      color: 0xe6f2ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const dustRing = new THREE.Mesh(dustGeo, dustMat);
    dustRing.position.y = 0.25;
    waveGroup.add(dustRing);

    scene.add(waveGroup);
    this.landingVfx = {
      group: waveGroup,
      shockRing,
      ringMat,
      dustRing,
      dustMat,
      age: 1,
      duration: 0.62,
      strength: 1,
    };

    // 3D Crescent Energy Slash Arc VFX attached to mecha.root for Left-Click 3-hit combo!
    const slashGroup = new THREE.Group();
    slashGroup.visible = false;
    const makeArcMesh = (colorHex, innerR, outerR, thetaLen) => {
      const geo = new THREE.RingGeometry(innerR, outerR, 28, 1, -thetaLen * 0.5, thetaLen);
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = Math.PI * 0.5;
      return { mesh: m, mat };
    };
    const mainArc = makeArcMesh(0x70f5ff, 2.4, 4.6, Math.PI * 1.15);
    const crossArc = makeArcMesh(0xffe48c, 2.6, 5.2, Math.PI * 1.25);
    slashGroup.add(mainArc.mesh, crossArc.mesh);
    this.root.add(slashGroup);
    this.slashVfx = { group: slashGroup, mainArc, crossArc, age: 1, duration: 0.32, combo: 1 };
  }

  triggerAttackVFX(combo = 1) {
    if (!this.slashVfx) return;
    this.slashVfx.combo = combo;
    this.slashVfx.age = 0;
    this.slashVfx.duration = combo === 3 ? 0.44 : 0.32;
    this.slashVfx.group.visible = true;

    if (combo === 1) {
      // Punch 1 (Right Straight Jab): Forward cyan sonic impact shockwave ring!
      this.slashVfx.group.position.set(0.85, 0.95, -2.6);
      this.slashVfx.mainArc.mat.color.setHex(0x6cf4ff);
      this.slashVfx.mainArc.mesh.rotation.set(0, 0, 0);
      this.slashVfx.crossArc.mesh.visible = false;
    } else if (combo === 2) {
      // Punch 2 (Left Rising Uppercut): Vertical rising magenta-gold crescent arc!
      this.slashVfx.group.position.set(-0.75, 0.8, -2.2);
      this.slashVfx.mainArc.mat.color.setHex(0xff84c8);
      this.slashVfx.mainArc.mesh.rotation.set(0, Math.PI * 0.5, 0.25);
      this.slashVfx.crossArc.mesh.visible = false;
    } else {
      // Punch 3 (Heavy Right Hook Finisher): Wide golden-cyan X shockwave burst!
      this.slashVfx.group.position.set(0, 0.9, -2.4);
      this.slashVfx.mainArc.mat.color.setHex(0x6cf4ff);
      this.slashVfx.mainArc.mesh.rotation.set(Math.PI * 0.48, 0, -0.45);
      this.slashVfx.crossArc.mesh.visible = true;
      this.slashVfx.crossArc.mesh.rotation.set(Math.PI * 0.48, 0, 0.45);
    }
  }

  triggerLandingVFX(worldPos, strength = 0.8) {
    if (!this.landingVfx) return;
    this.landingVfx.ringMat.color.setHex(0xffe8b8);
    this.landingVfx.group.position.set(worldPos.x, worldPos.y - 3.3, worldPos.z);
    this.landingVfx.group.visible = true;
    this.landingVfx.age = 0;
    this.landingVfx.strength = strength;
  }

  triggerTakeoffVFX(worldPos) {
    if (!this.landingVfx) return;
    this.landingVfx.ringMat.color.setHex(0x78f5ff);
    this.landingVfx.group.position.set(worldPos.x, worldPos.y - 3.0, worldPos.z);
    this.landingVfx.group.visible = true;
    this.landingVfx.age = 0;
    this.landingVfx.strength = 1.15;
  }

  resetTrails() {
    for (const tr of this.trails) {
      tr.points.length = 0;
      tr.mat.uniforms.uOpacity.value = 0;
    }
  }

  applyOutfit(outfit) {
    const modelChanged = outfit.model !== this.outfit.model;
    const prevWeapons = JSON.stringify(this.outfit.weapons || []);
    const nextWeapons = JSON.stringify(outfit.weapons || []);
    this.outfit = { ...outfit, weapons: [...(outfit.weapons || [])] };

    const fin = getFinish(outfit.finish);
    this.mats.armor.color.set(outfit.armor);
    this.mats.armor.metalness = fin.metalness;
    this.mats.armor.roughness = fin.roughness;
    this.mats.armor.clearcoat = fin.clearcoat;
    this.mats.armor.clearcoatRoughness = Math.max(0.05, fin.roughness * 0.4);

    this.mats.silk.color.set(outfit.silk);
    this.mats.silk.emissive.set(outfit.silk);
    this.mats.glow.color.set(outfit.glow);
    this.mats.glow.emissive.set(outfit.glow);
    this.mats.plume.color.set(outfit.glow);

    if (modelChanged || this.isExternalGlb) {
      this.buildAirframe(outfit.model);
    } else if (prevWeapons !== nextWeapons) {
      this.syncEquippedWeapons();
    }
  }

  _clearProceduralWeapons() {
    if (!this.proceduralWeapons) this.proceduralWeapons = [];
    for (const m of this.proceduralWeapons) {
      if (m.parent) m.parent.remove(m);
    }
    this.proceduralWeapons = [];
  }

  syncEquippedWeapons() {
    this._clearProceduralWeapons();
    const equippedIds = this.outfit?.weapons || [];
    const fallbackDefs = syncNativeWeapons(this.glbRig, equippedIds, this.outfit?.model, WEAPON_INVENTORY);

    for (const def of fallbackDefs) {
      const mountSingle = (slotSide) => {
        const mesh = createWeaponMesh(def, this.outfit?.glow || '#66f2ff');
        let parent = null;
        if (this.glbRig && this.glbRig.mode === 'bones') {
          const handJoint = slotSide === 'leftHand'
            ? this.glbRig.wristL || this.glbRig.forearmL
            : this.glbRig.wristR || this.glbRig.forearmR;
          if (handJoint && handJoint.node) {
            parent = handJoint.node;
            // Compensate for GLB model root scale so procedural weapon matches 6.8m Gundam scale!
            const invScale = 1 / Math.max(0.001, this._glbModelScale || 1);
            mesh.scale.setScalar(invScale * 0.85);
            if (def.kind === 'shield') {
              mesh.position.set(0, 0, 0);
            }
          }
        } else if (slotSide === 'leftHand' && this.leftArm) {
          parent = this.leftArm;
          mesh.position.set(0.15, -1.35, -0.2);
          mesh.rotation.y = Math.PI;
        } else if (this.rightArm) {
          parent = this.rightArm;
          mesh.position.set(-0.15, -1.35, -0.2);
          mesh.rotation.y = Math.PI;
        } else {
          // Unrigged GLB fallback: mount cleanly beside right/left side of body
          parent = this.body;
          const sx = slotSide === 'leftHand' ? -1.45 : 1.45;
          mesh.position.set(sx, 0.05, -0.65);
          mesh.rotation.y = Math.PI;
        }
        if (parent) {
          parent.add(mesh);
          this.proceduralWeapons.push(mesh);
        }
      };

      if (def.slot === 'dual') {
        mountSingle('rightHand');
        mountSingle('leftHand');
      } else {
        mountSingle(def.slot);
      }
    }
  }

  loadCustomGLB(url, yawOffset = Math.PI, onLoaded = null, { isBuiltin = false, modelId = null } = {}) {
    this._loadToken = (this._loadToken || 0) + 1;
    const token = this._loadToken;

    this.customGlbUrl = url;
    this.isExternalGlb = !isBuiltin;
    this.customYawOffset = yawOffset;
    this.mixer = null;
    this.glbPivot = null;
    this.glbRig = null;
    this._glbModelScale = 1;
    this._clearProceduralWeapons();
    if (!this.gltfLoader) this.gltfLoader = new GLTFLoader();
    while (this.body.children.length) this.body.remove(this.body.children[0]);
    this.plumes = [];
    this.boostSparks = null;
    this.ribbons = [];
    this.wingTips = [];
    this.halo = null;
    this.leftWing = this.rightWing = this.leftLeg = this.rightLeg = this.leftArm = this.rightArm = null;

    this.gltfLoader.load(url, (gltf) => {
      if (token !== this._loadToken) return; // Ignore stale async load if user switched models quickly!
      const model = gltf.scene;

      // Build rig FIRST so detached weapon bones & extra dummy meshes are hidden and exact bodyBounds computed!
      const rig = buildGLBRig(model, modelId);

      let scale = 1;
      if (rig.bodyBounds && rig.bodyBounds.height > 0.1) {
        scale = 6.8 / rig.bodyBounds.height;
        model.scale.setScalar(scale);
        model.position.set(
          -rig.bodyBounds.centerX * scale,
          -rig.bodyBounds.centerY * scale,
          -rig.bodyBounds.centerZ * scale
        );
      } else {
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const refDim = size.y > 0.001 ? size.y : Math.max(size.x, size.y, size.z, 0.001);
        scale = 5.8 / refDim;
        model.scale.setScalar(scale);
        const center = box.getCenter(new THREE.Vector3()).multiplyScalar(scale);
        model.position.sub(center);
      }
      this._glbModelScale = scale;

      model.traverse((n) => {
        if (n.isMesh) {
          n.castShadow = true;
          n.receiveShadow = true;
        }
      });

      const pivot = new THREE.Group();
      pivot.rotation.y = this.customYawOffset;
      pivot.add(model);
      this.glbPivot = pivot;
      this.body.add(pivot);

      let status = 'STATIC MESH';
      this.glbRig = rig;
      if (this.glbRig.mode === 'bones') {
        status = `SKELETON · ${this.glbRig.count} JOINTS`;
      } else if (this.glbRig.mode === 'meshes') {
        status = `AUTO-PIVOT · ${this.glbRig.count} LIMBS`;
      } else if (gltf.animations && gltf.animations.length > 0) {
        this.mixer = new THREE.AnimationMixer(model);
        const preferred =
          gltf.animations.find((c) => /fly|flight|hover|idle|float/i.test(c.name)) ||
          gltf.animations[0];
        this.mixer.clipAction(preferred).play();
        status = `ANIMATION (${gltf.animations.length})`;
      }

      // Sync equipped weapons (detached/hidden by default unless user selected weapons in Hangar!)
      this.syncEquippedWeapons();

      // Mount calibrated multi-layer vernier thruster jets matching this specific Gundam's backpack nozzles!
      const profile = THRUSTER_PROFILES[modelId] || DEFAULT_THRUSTER_PROFILE;
      for (const spec of profile) {
        const jet = createThrusterJet(spec.r, spec.len, this.outfit?.glow || '#66e8ff');
        jet.group.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
        jet.group.rotation.set(spec.pHov, spec.splay, 0);
        this.body.add(jet.group);
        this.plumes.push({
          mesh: jet.group,
          uniforms: jet.uniforms,
          flare: jet.flare,
          baseLen: spec.len,
          baseR: spec.r,
          pHov: spec.pHov,
          pCru: spec.pCru,
          splay: spec.splay,
        });
      }

      // Create live 3D Blue & Red Boost Spark Particle Stream attached to this.body
      this._initBoostSparks();

      for (const side of [-1, 1]) {
        const tip = new THREE.Object3D();
        tip.position.set(side * 2.2, 1.0, 0.75);
        this.body.add(tip);
        this.wingTips.push(tip);
      }
      this._addMachCone();
      onLoaded?.(status);
    });
  }

  _initBoostSparks() {
    const count = 140;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float aSize;
        attribute vec3 color;
        varying vec3 vColor;
        void main() {
          vColor = color;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (280.0 / max(1.0, -mvPos.z));
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float core = smoothstep(0.5, 0.04, d);
          vec3 col = mix(vColor, vec3(1.0, 1.0, 1.0), smoothstep(0.24, 0.0, d) * 0.75);
          gl_FragColor = vec4(col * 1.65, core);
        }
      `,
    });

    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.body.add(points);

    const particles = [];
    for (let i = 0; i < count; i++) {
      particles.push({
        age: 1,
        life: 0.35,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        isBlue: i % 2 === 0,
      });
    }
    this.boostSparks = { points, geo, particles, cursor: 0 };
  }

  setCustomYawOffset(yawOffset) {
    this.customYawOffset = yawOffset;
    if (this.glbPivot) {
      this.glbPivot.rotation.y = yawOffset;
    }
  }

  _addMachCone() {
    const machGeo = new THREE.ConeGeometry(2.6, 5.8, 24, 1, true);
    machGeo.rotateX(Math.PI * 0.5);
    const machMat = new THREE.MeshBasicMaterial({
      color: 0xd8f6ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.machCone = new THREE.Mesh(machGeo, machMat);
    this.machCone.position.set(0, 0.5, 0.2);
    this.body.add(this.machCone);
    this.syncEquippedWeapons();
  }

  buildAirframe(modelId) {
    this.customGlbUrl = null;
    this.isExternalGlb = false;
    if (!this.gltfLoader) this.gltfLoader = new GLTFLoader();
    while (this.body.children.length) {
      this.body.remove(this.body.children[0]);
    }
    this.plumes = [];
    this.boostSparks = null;
    this.ribbons = [];
    this.wingTips = [];
    this.halo = null;

    const af = AIRFRAMES.find((a) => a.id === modelId);
    if (af && af.glbUrl) {
      this.loadCustomGLB(af.glbUrl, Math.PI, null, { isBuiltin: true, modelId });
      return;
    }

    if (modelId === 'vidar') {
      const v = buildGundamVidar(this.mats);
      this.body.add(v.torso, v.leftArm, v.rightArm, v.leftLeg, v.rightLeg, v.pack, v.leftWing, v.rightWing);
      this.leftArm = v.leftArm;
      this.rightArm = v.rightArm;
      this.leftLeg = v.leftLeg;
      this.rightLeg = v.rightLeg;
      this.leftWing = v.leftWing;
      this.rightWing = v.rightWing;
      this.wingTips = v.wingTips;

      for (const s of v.plumeSockets) {
        const cone = createPlumeCone(s.radius, s.length, this.mats.plume);
        cone.position.set(s.pos[0], s.pos[1], s.pos[2]);
        s.parent.add(cone);
        this.plumes.push({ mesh: cone, baseLen: s.length });
      }
      this._addMachCone();
      this.syncEquippedWeapons();
      return;
    }

    const isAegis = modelId === 'aegis';
    const isSelene = modelId === 'selene';

    // 1. Torso & Head
    this.body.add(buildSculptedTorsoAndHead(modelId, this.mats));

    // 2. Arms
    const armX = isAegis ? 0.86 : 0.72;
    this.leftArm = buildSculptedArm(-1, modelId, this.mats);
    this.leftArm.position.set(-armX, 1.24, 0.02);
    this.rightArm = buildSculptedArm(1, modelId, this.mats);
    this.rightArm.position.set(armX, 1.24, 0.02);
    this.body.add(this.leftArm, this.rightArm);

    // 3. Legs + calf thruster plumes
    for (const side of [-1, 1]) {
      const leg = buildSculptedLeg(side, modelId, this.mats);
      leg.position.set(side * 0.44, -0.58, 0);
      const legPlume = createPlumeCone(0.14, 1.75, this.mats.plume);
      legPlume.position.set(side * 0.03, -1.72, 0.5);
      leg.add(legPlume);
      this.plumes.push({ mesh: legPlume, baseLen: 1.75 });
      if (side < 0) this.leftLeg = leg;
      else this.rightLeg = leg;
      this.body.add(leg);
    }

    // 4. Dorsal Flight Pack + Twin Main Thruster Plumes
    const pack = buildFlightPack(this.mats);
    pack.position.set(0, 0.84, 0.56);
    for (const side of [-1, 1]) {
      const mainPlume = createPlumeCone(0.24, 3.8, this.mats.plume);
      mainPlume.position.set(side * 0.44, 0.05, 0.62);
      pack.add(mainPlume);
      this.plumes.push({ mesh: mainPlume, baseLen: 3.8 });
    }
    this.body.add(pack);

    // 5. Sculpted Wings + Wingtips + Flowing Xianxia Silk Ribbons
    const tipSpan = modelId === 'firekite' ? 5.1 : isAegis ? 3.5 : 4.75;
    for (const side of [-1, 1]) {
      const wing = buildSculptedWing(side, modelId, this.mats);
      wing.position.set(side * 0.48, 1.06, 0.68);

      const tip = new THREE.Object3D();
      tip.position.set(side * tipSpan, 0.95, 0.58);
      wing.add(tip);
      this.wingTips.push(tip);

      const ribbon = createSilkRibbon(isSelene ? 7.6 : 6.2, 0.34, this.mats.silk);
      ribbon.position.set(side * 0.85, 0.14, 0.38);
      wing.add(ribbon);
      this.ribbons.push({ mesh: ribbon, phase: side * 1.4 });

      if (side < 0) this.leftWing = wing;
      else this.rightWing = wing;
      this.body.add(wing);
    }

    // 6. Selene Crescent Lunar Halo (and subtle dorsal ring for Longwind)
    if (isSelene || modelId === 'longwind') {
      const haloGroup = new THREE.Group();
      haloGroup.position.set(0, 1.56, 0.94);
      const rOuter = isSelene ? 2.05 : 1.38;
      const arc = isSelene ? Math.PI * 1.58 : Math.PI * 1.25;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rOuter, 0.048, 8, 48, arc), this.mats.gold);
      ring.rotation.z = Math.PI * 0.72;
      haloGroup.add(ring);

      const inner = new THREE.Mesh(
        new THREE.TorusGeometry(rOuter - 0.18, 0.025, 6, 40, arc * 0.92),
        this.mats.glow
      );
      inner.rotation.z = Math.PI * 0.78;
      haloGroup.add(inner);

      this.halo = haloGroup;
      this.body.add(haloGroup);
    }

    // 7. Supersonic Mach Shockwave Cone
    const machGeo = new THREE.ConeGeometry(2.6, 5.8, 24, 1, true);
    machGeo.rotateX(Math.PI * 0.5);
    const machMat = new THREE.MeshBasicMaterial({
      color: 0xd8f6ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.machCone = new THREE.Mesh(machGeo, machMat);
    this.machCone.position.set(0, 0.5, 0.2);
    this.body.add(this.machCone);
    this.syncEquippedWeapons();
  }

  update(time, state) {
    const dt = state.dt ?? 0.016;
    const speedRatio = Math.min(1, (state.speed || 0) / 145);
    const boost = state.boosting ? 1 : 0;
    const throttle = state.throttle ?? 0.3;
    const landed = !!state.landed;
    const walkPhase = state.walkPhase ?? 0;
    const walkSpeed = state.walkSpeed ?? 0;
    const landAmt = state.landAmt ?? 0;
    const inJump = !!state.inJump;
    const takeoffAmt = state.takeoffAmt ?? 0;
    const attack = state.attack ?? null;

    // Step embedded GLB animation clip or procedural bone auto-rig pose
    if (this.mixer) {
      this.mixer.update(dt);
    } else if (this.glbRig) {
      updateGLBRig(
        this.glbRig,
        time,
        speedRatio,
        boost,
        landed,
        walkPhase,
        walkSpeed,
        landAmt,
        inJump,
        takeoffAmt,
        attack,
        dt,
        state.onPackEvent,
        state.heightAboveGround ?? 0
      );
      snapActiveNativeWeapons(this.glbRig);
    }

    // Animate 3D melee punch shockwave VFX (distinct per combo 1 / 2 / 3!)
    if (this.slashVfx && this.slashVfx.group.visible) {
      this.slashVfx.age += dt;
      const p = this.slashVfx.age / this.slashVfx.duration;
      if (p >= 1) {
        this.slashVfx.group.visible = false;
      } else {
        const ease = 1 - Math.pow(1 - p, 3);
        const c = this.slashVfx.combo;
        const sc = (0.55 + ease * 1.05) * (c === 3 ? 1.3 : 1.0);
        this.slashVfx.group.scale.setScalar(sc);
        this.slashVfx.group.position.z = -2.0 - ease * 3.6;
        if (c === 2) {
          this.slashVfx.group.position.y = 0.5 + ease * 2.8; // Uppercut rises skyward!
          this.slashVfx.mainArc.mesh.rotation.x = -0.8 + ease * 1.9;
        } else if (c === 1) {
          this.slashVfx.mainArc.mesh.rotation.z = ease * 1.8; // Spinning straight punch shockwave!
        } else {
          this.slashVfx.mainArc.mesh.rotation.y = -1.2 + ease * 2.4;
          this.slashVfx.crossArc.mesh.rotation.y = 1.2 - ease * 2.4;
        }
        this.slashVfx.mainArc.mat.opacity = Math.sin(p * Math.PI) * 0.95;
        if (this.slashVfx.crossArc.mesh.visible) {
          this.slashVfx.crossArc.mat.opacity = Math.sin(p * Math.PI) * 0.95;
        }
      }
    }

    // Animate 3D expanding touchdown shockwave & dust ring
    if (this.landingVfx && this.landingVfx.group.visible) {
      this.landingVfx.age += dt;
      const p = this.landingVfx.age / this.landingVfx.duration;
      if (p >= 1) {
        this.landingVfx.group.visible = false;
      } else {
        const ease = 1 - Math.pow(1 - p, 3);
        const s = (1.2 + ease * 11.5) * (0.7 + 0.45 * this.landingVfx.strength);
        this.landingVfx.shockRing.scale.set(s, 1, s);
        this.landingVfx.ringMat.opacity = (1 - p) * 0.85 * this.landingVfx.strength;
        this.landingVfx.dustRing.scale.set(s * 0.85, 1 + ease * 1.4, s * 0.85);
        this.landingVfx.dustMat.opacity = (1 - p) * (1 - p) * 0.55 * this.landingVfx.strength;
      }
    }

    // Upright standing/walking posture (with heavy crouch dip on touchdown!) -> flight dive posture
    const targetPitch = landed
      ? -0.11 * walkSpeed - 0.14 * landAmt
      : -0.14 - speedRatio * 1.08 - boost * 0.14;
    this.body.rotation.x += (targetPitch - this.body.rotation.x) * 0.16;
    this.body.rotation.z = landed
      ? Math.sin(walkPhase) * 0.08 * walkSpeed
      : Math.sin(time * 1.35) * 0.03 * (1 - speedRatio * 0.5);

    const bob = landed
      ? Math.pow(Math.abs(Math.sin(walkPhase)), 0.75) * 0.28 * walkSpeed - 0.82 * landAmt
      : Math.sin(time * 2.4) * (0.14 * (1 - speedRatio * 0.7));
    this.body.position.y = bob;

    // Dynamic wing sweep (for built-in airframes too: open wide when standing, tuck in when walking!)
    const sweep = landed
      ? 0.04 + walkSpeed * 0.36
      : 0.08 + speedRatio * 0.44 + boost * 0.18;
    if (this.leftWing && this.rightWing) {
      this.leftWing.rotation.y = sweep;
      this.rightWing.rotation.y = -sweep;
      this.leftWing.rotation.z = -0.06 + Math.sin(time * 2.1) * 0.028;
      this.rightWing.rotation.z = 0.06 - Math.sin(time * 2.1) * 0.028;
    }

    // Leg & arm walking cycle (for built-in procedural airframes too!)
    if (this.leftLeg && this.rightLeg) {
      if (landed) {
        const stride = Math.sin(walkPhase) * 0.52 * walkSpeed;
        this.leftLeg.rotation.x = -stride;
        this.rightLeg.rotation.x = stride;
      } else {
        const legAngle = 0.14 + speedRatio * 0.34;
        this.leftLeg.rotation.x = legAngle;
        this.rightLeg.rotation.x = legAngle;
      }
    }
    if (this.leftArm && this.rightArm) {
      if (landed) {
        const swing = Math.sin(walkPhase) * 0.36 * walkSpeed;
        this.leftArm.rotation.x = swing;
        this.rightArm.rotation.x = -swing;
        this.leftArm.rotation.z = 0;
        this.rightArm.rotation.z = 0;
      } else {
        this.leftArm.rotation.x = 0;
        this.rightArm.rotation.x = 0;
        this.leftArm.rotation.z = -0.08 - speedRatio * 0.12;
        this.rightArm.rotation.z = 0.08 + speedRatio * 0.12;
      }
    }

    if (this.halo) {
      this.halo.rotation.z = Math.sin(time * 0.85) * 0.14;
    }

    // Realistic Gundam Vernier Plasma Thrusters (angled per-model & dynamically pitching from hover -> cruise!)
    const showPlume = !landed || inJump;
    const plumeScale = !showPlume
      ? 0.04
      : inJump
        ? 0.92
        : 0.48 + throttle * 0.95 + boost * 1.15 + takeoffAmt * 1.35;
    const widthScale = 0.85 + throttle * 0.25 + boost * 0.42 + takeoffAmt * 0.35;
    const flicker = 0.92 + Math.sin(time * 52) * 0.07 + Math.cos(time * 83) * 0.05;
    const cruiseMix = Math.min(1, speedRatio * 1.25 + boost * 0.35);

    for (const p of this.plumes) {
      p.mesh.visible = showPlume;
      if (p.uniforms) {
        p.uniforms.uTime.value = time;
        p.uniforms.uBoost.value = boost;
        p.uniforms.uThrottle.value = throttle;
        // Dynamically angle vernier exhaust from steep down-back (hover) -> swept back (cruise/boost)
        const targetPitch = THREE.MathUtils.lerp(p.pHov, p.pCru, cruiseMix);
        p.mesh.rotation.x += (targetPitch - p.mesh.rotation.x) * Math.min(1, dt * 8);
        p.mesh.scale.set(widthScale, widthScale, plumeScale * flicker);
        if (p.flare) {
          p.flare.scale.setScalar(p.baseR * (3.2 + boost * 2.0 + Math.sin(time * 60) * 0.35));
          p.flare.material.color.setHex(boost ? 0xaef6ff : 0xfff2d0);
        }
      } else {
        p.mesh.scale.set(0.75 + boost * 0.35 + takeoffAmt * 0.4, 0.75 + boost * 0.35 + takeoffAmt * 0.4, plumeScale * flicker);
      }
    }

    // Blue & Red Boost Spark Particle Stream!
    if (this.boostSparks && this.plumes.length > 0) {
      const { geo, particles } = this.boostSparks;
      const posAttr = geo.attributes.position;
      const colAttr = geo.attributes.color;
      const sizeAttr = geo.attributes.aSize;
      const emitActive = showPlume && (boost > 0 || takeoffAmt > 0.25);

      if (emitActive) {
        const spawnCount = boost > 0 ? 7 : 3;
        for (let s = 0; s < spawnCount; s++) {
          const sp = particles[this.boostSparks.cursor];
          this.boostSparks.cursor = (this.boostSparks.cursor + 1) % particles.length;
          const nozzle = this.plumes[s % this.plumes.length];
          sp.age = 0;
          sp.life = 0.22 + Math.random() * 0.28;
          sp.isBlue = Math.random() < 0.5; // Equal vivid electric blue & crimson red sparks!
          sp.pos.copy(nozzle.mesh.position);
          sp.pos.x += (Math.random() - 0.5) * 0.14;
          sp.pos.y += (Math.random() - 0.5) * 0.14;

          // Shoot sparks directly along the nozzle's current exhaust vector (+Z rotated by nozzle.rotation)
          const dir = new THREE.Vector3(
            (Math.random() - 0.5) * 0.42,
            (Math.random() - 0.5) * 0.42,
            1
          ).normalize().applyEuler(nozzle.mesh.rotation);
          const spd = (9.5 + Math.random() * 10.5) * (boost ? 1.25 : 0.85);
          sp.vel.copy(dir).multiplyScalar(spd);
        }
      }

      for (let i = 0; i < particles.length; i++) {
        const sp = particles[i];
        if (sp.age < sp.life) {
          sp.age += dt;
          const u = Math.min(1, sp.age / sp.life);
          sp.pos.addScaledVector(sp.vel, dt);
          sp.vel.multiplyScalar(Math.max(0.5, 1 - dt * 2.2)); // aerodynamic slipstream drag
          posAttr.setXYZ(i, sp.pos.x, sp.pos.y, sp.pos.z);

          // Vivid Electric Cyan-Blue (#1ce8ff -> #2a78ff) & Blazing Crimson-Red (#ff2048 -> #ff5a1f)
          const fade = 1 - u * u;
          if (sp.isBlue) {
            colAttr.setXYZ(i, 0.12 * fade, (0.82 + 0.18 * (1 - u)) * fade, 1.0 * fade);
          } else {
            colAttr.setXYZ(i, 1.0 * fade, (0.14 + 0.25 * (1 - u)) * fade, 0.24 * fade);
          }
          sizeAttr.setX(i, (0.28 + 0.34 * (1 - u)) * fade);
        } else {
          sizeAttr.setX(i, 0);
        }
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
    }

    if (this.machCone) {
      const machAlpha = boost && speedRatio > 0.72 ? (speedRatio - 0.72) * 0.95 : 0;
      this.machCone.material.opacity += (machAlpha - this.machCone.material.opacity) * 0.15;
      this.machCone.visible = this.machCone.material.opacity > 0.01;
    }

    // Flowing Xianxia silk ribbons
    const waveFreq = 5.2 + speedRatio * 14 + boost * 8;
    const waveAmp = 0.24 + speedRatio * 0.3;
    for (const r of this.ribbons) {
      const pos = r.mesh.geometry.attributes.position;
      const base = r.mesh.userData.basePos;
      const len = r.mesh.userData.length;
      for (let i = 0; i < pos.count; i++) {
        const bx = base[i * 3];
        const by = base[i * 3 + 1];
        const bz = base[i * 3 + 2];
        const u = Math.max(0, bz / len);
        const w = Math.sin(time * waveFreq - u * 6.5 + r.phase) * waveAmp * u;
        const w2 = Math.cos(time * waveFreq * 0.7 - u * 4.2 + r.phase) * waveAmp * 0.55 * u;
        pos.setXYZ(i, bx + w2, by + w, bz);
      }
      pos.needsUpdate = true;
    }

    // Wingtip contrails
    if (this.enableTrails && this.trails.length === 2 && this.wingTips.length === 2) {
      const showTrail = !landed && (speedRatio > 0.42 || boost > 0);
      const targetOpacity = showTrail ? Math.min(0.68, (speedRatio - 0.35) * 0.8 + boost * 0.35) : 0;
      const worldTip = new THREE.Vector3();
      const rightAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(this.root.quaternion);

      for (let tIdx = 0; tIdx < 2; tIdx++) {
        const tr = this.trails[tIdx];
        tr.mat.uniforms.uOpacity.value += (targetOpacity - tr.mat.uniforms.uOpacity.value) * 0.12;
        this.wingTips[tIdx].getWorldPosition(worldTip);
        tr.points.unshift(worldTip.clone());
        if (tr.points.length > tr.maxPts) tr.points.pop();

        const posAttr = tr.geo.attributes.position;
        const alphaAttr = tr.geo.attributes.alpha;
        const n = tr.points.length;
        for (let i = 0; i < tr.maxPts; i++) {
          const pt = tr.points[Math.min(i, Math.max(0, n - 1))] || worldTip;
          const fade = n > 1 ? 1 - i / (tr.maxPts - 1) : 0;
          const halfW = (0.14 + boost * 0.1) * fade;
          const vi = i * 2;
          posAttr.setXYZ(vi, pt.x - rightAxis.x * halfW, pt.y - rightAxis.y * halfW, pt.z - rightAxis.z * halfW);
          posAttr.setXYZ(vi + 1, pt.x + rightAxis.x * halfW, pt.y + rightAxis.y * halfW, pt.z + rightAxis.z * halfW);
          alphaAttr.setX(vi, fade * fade);
          alphaAttr.setX(vi + 1, fade * fade);
        }
        posAttr.needsUpdate = true;
        alphaAttr.needsUpdate = true;
      }
    }
  }
}
