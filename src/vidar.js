import * as THREE from 'three';
import { CadBuilder, sampleSpline } from './cadMesh.js';

/**
 * High-detail procedural CAD model of ASW-G-XX Gundam Vidar (Iron-Blooded Orphans).
 * Features:
 *  - Signature Cobalt Blue (#2563a8) & Matte Charcoal Black (#161b26) angular nanolaminate armor
 *  - Exposed IBO Gundam Frame waist with dual metallic hydraulic pistons
 *  - Sharp knight-helm with swept black/cobalt V-fin, red forehead sensor & crimson twin eyes
 *  - Oversized side-skirt holsters visibly storing 6 spare silver Burst Saber blades (3 per side)
 *  - Right-hand Burst Saber rapier with ornate hilt + left forearm thruster shield
 *  - Tall knee blades & Hunter's Edge toe/heel foot blades
 *  - Signature 3rd Ahab Reactor backpack + twin swept wing-thruster binders
 */
export function buildGundamVidar(baseMats) {
  // Extended Vidar-specific material palette linked to player's live armor/silk/glow paint!
  const darkArmor = new THREE.MeshPhysicalMaterial({
    color: 0x161b26,
    metalness: 0.42,
    roughness: 0.36,
    clearcoat: 0.45,
    normalMap: baseMats.armor.normalMap,
    normalScale: new THREE.Vector2(0.5, 0.5),
    envMapIntensity: 1.35,
  });

  const steel = new THREE.MeshPhysicalMaterial({
    color: 0xd4dde8,
    metalness: 0.92,
    roughness: 0.16,
    clearcoat: 0.4,
    envMapIntensity: 1.7,
  });

  const mats = {
    armor: baseMats.armor, // Signature Cobalt Blue (customizable in Hangar!)
    dark: darkArmor,       // Signature Matte Charcoal chest/knees/skirts
    frame: baseMats.frame, // Exposed IBO Gunmetal Gundam Frame
    gold: baseMats.gold,   // Yellow/Gold chest vents & mechanical accents
    glow: baseMats.glow,   // Crimson/Pink Alaya-Vijnana Type E optics & thruster glow
    silk: baseMats.silk,   // Accent trim
    steel,                 // Burst Saber blades, Hunter's Edge, hydraulic pistons
  };

  const parts = {
    torso: new THREE.Group(),
    leftArm: new THREE.Group(),
    rightArm: new THREE.Group(),
    leftLeg: new THREE.Group(),
    rightLeg: new THREE.Group(),
    leftWing: new THREE.Group(),
    rightWing: new THREE.Group(),
    pack: new THREE.Group(),
    plumeSockets: [],
    wingTips: [],
  };

  // =========================================================================
  // 1. TORSO, EXPOSED IBO GUNDAM FRAME WAIST, HEAD & SIDE-SKIRT SABER RACKS
  // =========================================================================
  const torsoCad = new CadBuilder();

  // Exposed narrow IBO Gundam Frame spine & waist
  torsoCad.addEllipsoid(0, 0.72, 0.04, 0.4, 0.62, 0.32, 'frame', 12, 8);
  torsoCad.addTube(
    [
      [0, 0.35, 0.04, 0.22],
      [0, -0.35, 0.02, 0.2],
    ],
    0.2,
    'frame',
    10
  );

  // Dual exposed metallic hydraulic waist pistons (iconic IBO silhouette!)
  for (const mirror of [false, true]) {
    torsoCad.mirrorX = mirror;
    torsoCad.addTube(
      [
        [0.24, 0.32, -0.14, 0.042],
        [0.21, -0.26, -0.1, 0.036],
      ],
      0.038,
      'steel',
      8
    );
    torsoCad.addTube(
      [
        [0.26, 0.28, 0.14, 0.044],
        [0.22, -0.24, 0.12, 0.038],
      ],
      0.04,
      'steel',
      8
    );

    // Charcoal-black angular upper chest armor
    const chestBlackFn = (u, v) => {
      const x = 0.04 + u * 0.64 * (0.78 + 0.32 * v);
      const y = 0.42 + v * 0.88;
      const z = -0.16 - Math.cos(u * 1.15) * 0.42 - Math.sin(v * Math.PI) * 0.16;
      return [x, y, z];
    };
    torsoCad.addArmorPlate(chestBlackFn, 9, 8, {
      slot: 'dark',
      frameSlot: 'frame',
      trimSlot: 'armor',
      recess: 0.08,
      rimRadius: 0.016,
    });

    // Cobalt blue shoulder-collar cowl & angled chest vents
    const collarFn = (u, v) => {
      const x = 0.16 + u * 0.5;
      const y = 1.2 + v * 0.26 + u * 0.14;
      const z = -0.36 + v * 0.52;
      return [x, y, z];
    };
    torsoCad.addArmorPlate(collarFn, 8, 6, {
      slot: 'armor',
      trimSlot: 'dark',
      recess: 0.05,
      rimRadius: 0.013,
    });

    // Gold chest intake vent slats
    torsoCad.addSurface(
      (u, v) => [0.22 + u * 0.26, 0.82 + v * 0.18, -0.58 - (1 - v) * 0.05],
      4,
      3,
      'gold'
    );

    // Front cobalt pelvis / crotch guard
    const frontPelvisFn = (u, v) => {
      const x = 0.03 + u * 0.32 * (1 - v * 0.3);
      const y = -0.28 - v * 0.56;
      const z = -0.28 - Math.cos(u * 0.9) * 0.18 - v * 0.06;
      return [x, y, z];
    };
    torsoCad.addArmorPlate(frontPelvisFn, 7, 7, {
      slot: 'armor',
      trimSlot: 'dark',
      recess: 0.06,
      rimRadius: 0.014,
      flipNormal: true,
    });

    // SIGNATURE VIDAR SIDE-SKIRT BURST SABER HOLSTER RACKS!
    const rackFn = (u, v) => {
      // Long swept-back angular blade magazine on each hip
      const x = 0.48 + v * 0.24 + u * 0.18;
      const y = -0.18 - v * 0.92 + u * 0.16;
      const z = -0.24 + u * 1.18 + v * 0.18;
      return [x, y, z];
    };
    torsoCad.addArmorPlate(rackFn, 10, 8, {
      slot: 'armor',
      frameSlot: 'dark',
      trimSlot: 'dark',
      recess: 0.09,
      rimRadius: 0.018,
    });

    // 3 visible spare silver Burst Saber rapier blades slotted inside each side skirt!
    for (let b = 0; b < 3; b++) {
      const bx = 0.56 + b * 0.055;
      const by = -0.34 - b * 0.16;
      torsoCad.addTube(
        [
          [bx, by + 0.1, -0.22, 0.024],
          [bx + 0.16, by - 0.18, 1.05, 0.014],
          [bx + 0.2, by - 0.26, 1.32, 0.004],
        ],
        0.018,
        'steel',
        5
      );
    }

    // Back dorsal armor shell
    const backFn = (u, v) => {
      const x = 0.04 + u * 0.54;
      const y = 0.35 + v * 0.95;
      const z = 0.16 + Math.cos(u * 1.1) * 0.28;
      return [x, y, z];
    };
    torsoCad.addArmorPlate(backFn, 8, 7, {
      slot: 'dark',
      trimSlot: 'armor',
      recess: 0.07,
      rimRadius: 0.014,
      flipNormal: true,
    });
  }
  torsoCad.mirrorX = false;

  // Central cobalt cockpit hatch ridge
  torsoCad.addSurface(
    (u, v) => [(u - 0.5) * 0.26, 0.46 + v * 0.68, -0.58 - Math.sin(v * Math.PI) * 0.09],
    6,
    6,
    'armor'
  );

  // =========================================================================
  // 2. SIGNATURE GUNDAM VIDAR HEAD (Sharp Cobalt Helm + Twin Black/Blue V-Fin + Pink Eyes)
  // =========================================================================
  const hy = 1.84;
  torsoCad.addEllipsoid(0, hy - 0.26, 0.02, 0.14, 0.22, 0.15, 'frame', 10, 6);
  torsoCad.addEllipsoid(0, hy, 0.02, 0.31, 0.33, 0.37, 'dark', 12, 8);

  for (const mirror of [false, true]) {
    torsoCad.mirrorX = mirror;
    // Cobalt angular helmet side plates
    const helmFn = (u, v) => {
      const ang = u * Math.PI * 0.92;
      const r = 0.36 + Math.sin(v * Math.PI) * 0.04;
      return [
        Math.sin(ang) * r * (0.94 - v * 0.14),
        hy - 0.16 + v * 0.58 - Math.cos(ang) * 0.04,
        -Math.cos(ang) * r * 1.1 + 0.04,
      ];
    };
    torsoCad.addArmorPlate(helmFn, 9, 7, {
      slot: 'armor',
      trimSlot: 'dark',
      recess: 0.035,
      rimRadius: 0.01,
    });

    // Swept dual-horn Vidar V-Fin (tall outer charcoal blade + inner cobalt horn)
    torsoCad.addTube(
      sampleSpline(
        [
          [0.02, hy + 0.14, -0.44, 0.034],
          [0.22, hy + 0.34, -0.38, 0.03],
          [0.52, hy + 0.68, -0.2, 0.02],
          [0.72, hy + 0.94, -0.04, 0.006],
        ],
        4
      ),
      0.024,
      'dark',
      5
    );
    torsoCad.addTube(
      sampleSpline(
        [
          [0.04, hy + 0.12, -0.42, 0.024],
          [0.24, hy + 0.26, -0.34, 0.02],
          [0.46, hy + 0.44, -0.22, 0.008],
        ],
        3
      ),
      0.018,
      'armor',
      5
    );

    // Glowing Alaya-Vijnana Type E Crimson/Pink Twin Eyes
    torsoCad.addTube(
      [
        [0.045, hy - 0.03, -0.38, 0.026],
        [0.18, hy + 0.0, -0.34, 0.02],
        [0.26, hy + 0.03, -0.27, 0.01],
      ],
      0.024,
      'glow',
      5
    );
  }
  torsoCad.mirrorX = false;

  // White/Steel Gundam faceplate & pointed black chin guard
  torsoCad.addEllipsoid(0, hy - 0.11, -0.35, 0.14, 0.11, 0.08, 'steel', 8, 6);
  torsoCad.addEllipsoid(0, hy - 0.2, -0.38, 0.06, 0.07, 0.07, 'dark', 6, 5);
  // Crimson forehead crest sensor
  torsoCad.addEllipsoid(0, hy + 0.22, -0.43, 0.048, 0.11, 0.05, 'glow', 8, 6);

  parts.torso.add(torsoCad.toGroup(mats));

  // =========================================================================
  // 3. SHARP ANGULAR SHOULDERS, ARMS & BURST SABER RAPIER
  // =========================================================================
  for (const side of [-1, 1]) {
    const armCad = new CadBuilder();
    armCad.mirrorX = side < 0;

    // Shoulder Gundam Frame joint
    armCad.addJoint(0.02, 0.02, 0, 0.2, 'x', { glowing: false, bolts: 6 });

    // Sharp upswept Cobalt & Charcoal layered shoulder pauldron
    const pauldronFn = (u, v) => {
      const ang = (u - 0.5) * 2.1;
      const x = 0.06 + v * 0.86;
      const y = 0.42 - v * 0.12 + Math.sin(v * Math.PI) * 0.18 + Math.cos(ang) * 0.12;
      const z = Math.sin(ang) * (0.42 + v * 0.08);
      return [x, y, z];
    };
    armCad.addArmorPlate(pauldronFn, 9, 8, {
      slot: 'armor',
      frameSlot: 'dark',
      trimSlot: 'dark',
      recess: 0.07,
      rimRadius: 0.015,
    });

    // Gold shoulder vernier slit
    armCad.addSurface(
      (u, v) => [0.56 + v * 0.24, 0.36 + v * 0.08, (u - 0.5) * 0.28],
      4,
      3,
      'gold'
    );

    // Upper arm frame + cobalt sleeve
    armCad.addTube(
      [
        [0.14, -0.06, 0, 0.15],
        [0.18, -0.68, 0, 0.14],
      ],
      0.15,
      'frame',
      9
    );
    armCad.addEllipsoid(0.18, -0.36, 0, 0.19, 0.3, 0.2, 'dark', 10, 6);
    armCad.addJoint(0.19, -0.78, 0, 0.13, 'x', { glowing: false, bolts: 5 });

    // Angular forearm gauntlet (Cobalt blue with charcoal cuff)
    const gauntletFn = (u, v) => {
      const a = u * Math.PI * 2;
      const r = 0.16 + Math.sin(v * Math.PI) * 0.06;
      return [0.2 + Math.cos(a) * r, -0.84 - v * 0.86, -0.04 + Math.sin(a) * r * 1.15];
    };
    armCad.addSurface(gauntletFn, 10, 7, 'armor');
    armCad.addEllipsoid(0.2, -1.74, -0.06, 0.11, 0.14, 0.13, 'dark', 8, 6);

    // RIGHT HAND: Signature Burst Saber Rapier!
    if (side > 0) {
      // Ornate rapier hilt & knuckle guard
      armCad.addTube(
        [
          [0.2, -1.74, 0.12, 0.045],
          [0.2, -1.74, -0.45, 0.055],
        ],
        0.048,
        'dark',
        7
      );
      armCad.addTube(
        sampleSpline(
          [
            [0.2, -1.68, -0.38, 0.025],
            [0.2, -1.52, -0.18, 0.022],
            [0.2, -1.68, 0.08, 0.02],
          ],
          4
        ),
        0.022,
        'armor',
        5
      );
      // Long razor-slim Burst Saber silver rapier blade!
      armCad.addTube(
        [
          [0.2, -1.74, -0.46, 0.036],
          [0.2, -1.74, -2.55, 0.022],
          [0.2, -1.74, -3.45, 0.004],
        ],
        0.024,
        'steel',
        5
      );
    }

    const grp = armCad.toGroup(mats);
    const targetArm = side < 0 ? parts.leftArm : parts.rightArm;
    targetArm.position.set(side * 0.72, 1.24, 0.02);
    targetArm.add(grp);
  }

  // =========================================================================
  // 4. LONG SLEEK LEGS, TALL KNEE SPIKES & HUNTER'S EDGE FOOT BLADES
  // =========================================================================
  for (const side of [-1, 1]) {
    const legCad = new CadBuilder();
    legCad.mirrorX = side < 0;

    // Inner Gundam Frame leg skeleton
    legCad.addTube(
      [
        [0, 0, 0, 0.16],
        [0.04, -1.04, -0.02, 0.15],
      ],
      0.16,
      'frame',
      9
    );

    // Cobalt thigh armor
    const thighFn = (u, v) => {
      const ang = (u - 0.5) * 2.35;
      const r = 0.25 * (1 - v * 0.15) + Math.sin(v * Math.PI) * 0.04;
      return [0.02 + Math.sin(ang) * r, -0.06 - v * 0.94, -Math.cos(ang) * r * 1.1];
    };
    legCad.addArmorPlate(thighFn, 9, 8, {
      slot: 'armor',
      trimSlot: 'dark',
      recess: 0.05,
      rimRadius: 0.013,
    });

    // Iconic tall pointed charcoal-black Vidar knee spike
    const kneeFn = (u, v) => {
      const x = (u - 0.5) * 0.34 * (1 - Math.abs(v - 0.4) * 0.75);
      const y = -0.68 - v * 0.76;
      const z = -0.26 - Math.sin(v * Math.PI) * 0.24 + Math.abs(u - 0.5) * 0.16;
      return [x, y, z];
    };
    legCad.addArmorPlate(kneeFn, 8, 8, {
      slot: 'dark',
      trimSlot: 'armor',
      recess: 0.05,
      rimRadius: 0.013,
      flipNormal: true,
    });
    legCad.addJoint(0.22, -1.06, -0.02, 0.14, 'x', { glowing: true, bolts: 6 });

    // Tapered Cobalt & Charcoal lower greave + calf thruster housing
    const shinFn = (u, v) => {
      const a = u * Math.PI * 2;
      const flare = 0.2 + Math.sin(v * Math.PI * 0.85) * 0.12;
      return [0.03 + Math.cos(a) * flare * 0.9, -1.14 - v * 1.24, 0.05 + Math.sin(a) * flare * 1.2];
    };
    legCad.addSurface(shinFn, 12, 9, 'armor');
    legCad.addJoint(0.03, -1.72, 0.36, 0.16, 'z', { glowing: true, bolts: 6 });

    // Stiletto armored foot + SIGNATURE HUNTER'S EDGE TOE & HEEL BLADES!
    const footFn = (u, v) => {
      const x = (u - 0.5) * (0.32 - v * 0.2);
      const y = -2.38 - v * 0.16 + Math.sin(v * Math.PI) * 0.07;
      const z = 0.14 - v * 0.74;
      return [x, y, z];
    };
    legCad.addArmorPlate(footFn, 7, 6, { slot: 'dark', trimSlot: 'armor', recess: 0.04, rimRadius: 0.011 });

    // Hunter's Edge silver toe blade & heel spur blade
    legCad.addTube(
      [
        [0, -2.5, -0.52, 0.03],
        [0, -2.54, -0.96, 0.005],
      ],
      0.02,
      'steel',
      4
    );
    legCad.addTube(
      [
        [0, -2.44, 0.14, 0.028],
        [0, -2.54, 0.56, 0.005],
      ],
      0.02,
      'steel',
      4
    );

    const grp = legCad.toGroup(mats);
    const targetLeg = side < 0 ? parts.leftLeg : parts.rightLeg;
    targetLeg.position.set(side * 0.44, -0.58, 0);
    targetLeg.add(grp);

    parts.plumeSockets.push({
      parent: side < 0 ? parts.leftLeg : parts.rightLeg,
      pos: [side * 0.03, -1.72, 0.5],
      radius: 0.15,
      length: 1.8,
    });
  }

  // =========================================================================
  // 5. SIGNATURE 3RD AHAB REACTOR BACKPACK + TWIN SWEPT THRUSTER BINDERS
  // =========================================================================
  const packCad = new CadBuilder();
  // Central 3rd Ahab Reactor cylindrical drum (signature camouflage reactor!)
  packCad.addJoint(0, 0.16, 0.32, 0.34, 'z', { glowing: true, bolts: 8 });
  packCad.addEllipsoid(0, 0.16, 0.08, 0.42, 0.44, 0.34, 'dark', 12, 8);

  // Twin main rear vernier nacelles
  for (const mirror of [false, true]) {
    packCad.mirrorX = mirror;
    packCad.addJoint(0.46, -0.05, 0.48, 0.24, 'z', { glowing: true, bolts: 6 });
  }
  packCad.mirrorX = false;
  parts.pack.add(packCad.toGroup(mats));
  parts.pack.position.set(0, 0.88, 0.54);

  parts.plumeSockets.push(
    { parent: parts.pack, pos: [-0.46, -0.05, 0.54], radius: 0.24, length: 3.8 },
    { parent: parts.pack, pos: [0.46, -0.05, 0.54], radius: 0.24, length: 3.8 }
  );

  // Twin Swept-Back Wing Thruster Binders (iconic Vidar silhouette!)
  for (const side of [-1, 1]) {
    const wCad = new CadBuilder();
    const dirX = side;
    wCad.mirrorX = side < 0;

    // Articulated shoulder-back binder arm & main swept cobalt wing-thruster pod
    const binderFn = (u, v) => {
      const x = 0.22 + u * 2.85;
      const y = 0.55 - v * 0.92 + u * 1.15;
      const z = 0.12 + u * 1.45 + Math.sin(v * Math.PI) * 0.22;
      return [x, y, z];
    };
    wCad.addArmorPlate(binderFn, 12, 9, {
      slot: 'armor',
      frameSlot: 'dark',
      trimSlot: 'dark',
      recess: 0.11,
      rimRadius: 0.02,
    });

    // Lower sleek charcoal stabilizer fin
    const finFn = (u, v) => {
      const x = 0.35 + u * 2.25;
      const y = -0.25 - v * 0.55 - u * 0.65;
      const z = 0.24 + u * 1.15;
      return [x, y, z];
    };
    wCad.addArmorPlate(finFn, 10, 7, {
      slot: 'dark',
      frameSlot: 'frame',
      trimSlot: 'armor',
      recess: 0.06,
      rimRadius: 0.015,
    });

    // Glowing binder booster nozzle
    wCad.mirrorX = false;
    wCad.addJoint(dirX * 1.65, 0.62, 1.18, 0.22, 'z', { glowing: true, bolts: 6 });

    const wingGrp = wCad.toGroup(mats);
    const targetWing = side < 0 ? parts.leftWing : parts.rightWing;
    targetWing.add(wingGrp);
    targetWing.position.set(side * 0.44, 1.06, 0.66);

    const tip = new THREE.Object3D();
    tip.position.set(side * 3.1, 1.45, 1.55);
    targetWing.add(tip);
    parts.wingTips.push(tip);

    parts.plumeSockets.push({
      parent: targetWing,
      pos: [dirX * 1.65, 0.62, 1.24],
      radius: 0.22,
      length: 3.4,
    });
  }

  return parts;
}
