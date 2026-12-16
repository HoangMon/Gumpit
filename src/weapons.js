import * as THREE from 'three';

/**
 * Procedural 3D Gundam Weapon Mesh Builder.
 * Used when equipping weapons across different models (or on unrigged / procedural airframes).
 * Native GLB weapons on their owner model automatically use the authentic GLB weapon bones.
 */
export function createWeaponMesh(weaponDef, glowHex = '#66f2ff') {
  const grp = new THREE.Group();
  grp.name = `weapon_${weaponDef.id}`;

  const metalDark = new THREE.MeshStandardMaterial({
    color: 0x262d38,
    metalness: 0.78,
    roughness: 0.3,
  });
  const armorWhite = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.35,
    roughness: 0.28,
  });
  const armorAccent = new THREE.MeshStandardMaterial({
    color: weaponDef.accent || 0xc9303e,
    metalness: 0.45,
    roughness: 0.25,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xdcb162,
    metalness: 0.88,
    roughness: 0.22,
  });
  const beamMat = new THREE.MeshStandardMaterial({
    color: weaponDef.beamColor || glowHex,
    emissive: weaponDef.beamColor || glowHex,
    emissiveIntensity: 2.6,
    roughness: 0.1,
    transparent: true,
    opacity: 0.92,
  });

  const addBox = (w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    grp.add(m);
    return m;
  };
  const addCyl = (rt, rb, h, x, y, z, mat, rx = 0, ry = 0, rz = 0, segs = 12) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    grp.add(m);
    return m;
  };

  switch (weaponDef.kind) {
    case 'saber': {
      addCyl(0.055, 0.06, 0.58, 0, 0, 0, armorWhite, Math.PI * 0.5);
      addCyl(0.068, 0.068, 0.09, 0, 0, 0.24, metalDark, Math.PI * 0.5);
      addCyl(0.032, 0.055, 2.55, 0, 0, 1.56, beamMat, Math.PI * 0.5);
      break;
    }
    case 'sword': {
      // Heavy Gundam Great Sword / Anti-Ship Sword / Bael Sword / Katana
      addCyl(0.045, 0.052, 0.72, 0, 0, -0.05, metalDark, Math.PI * 0.5);
      addBox(0.32, 0.09, 0.12, 0, 0, 0.32, goldMat);
      addBox(0.04, 0.24, 2.85, 0, 0.02, 1.8, armorWhite);
      addBox(0.055, 0.07, 2.75, 0, 0.14, 1.75, metalDark);
      addBox(0.028, 0.045, 2.7, 0, -0.1, 1.78, beamMat);
      break;
    }
    case 'mace': {
      // Barbatos Iconic Giant Mace
      addCyl(0.055, 0.055, 2.8, 0, 0, 0.9, metalDark, Math.PI * 0.5);
      addCyl(0.28, 0.16, 1.35, 0, 0, 2.3, metalDark, Math.PI * 0.5, 0, 0, 6);
      addCyl(0.02, 0.26, 0.75, 0, 0, 3.32, armorWhite, Math.PI * 0.5, 0, 0, 6);
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        addBox(0.06, 0.26, 1.25, Math.cos(a) * 0.24, Math.sin(a) * 0.24, 2.35, armorAccent, 0, 0, a);
      }
      break;
    }
    case 'naginata': {
      // LAH Gundam Beam Naginata / Javelin
      addCyl(0.045, 0.045, 2.6, 0, 0, 0.6, metalDark, Math.PI * 0.5);
      addBox(0.08, 0.18, 0.25, 0, 0, 1.92, goldMat);
      addBox(0.03, 0.22, 1.35, 0, 0.04, 2.65, beamMat);
      break;
    }
    case 'hawk': {
      // Zeon Heat Hawk
      addCyl(0.048, 0.048, 1.45, 0, 0, 0.52, metalDark, Math.PI * 0.5);
      addBox(0.06, 0.42, 0.58, 0, 0.18, 1.12, armorAccent);
      addBox(0.035, 0.52, 0.16, 0, 0.24, 1.38, beamMat);
      break;
    }
    case 'boomerang': {
      addBox(0.05, 0.18, 0.85, 0, 0, 0.35, armorWhite);
      addBox(0.03, 0.14, 1.1, 0, 0.12, 0.72, beamMat, 0.35);
      break;
    }
    case 'shield': {
      // Gundam Tactical Anti-Beam Shield (mounted on forearm)
      addBox(0.1, 1.35, 2.25, 0.22, 0, 0.35, armorWhite);
      addBox(0.12, 1.05, 1.9, 0.25, 0, 0.35, armorAccent);
      addBox(0.14, 0.22, 0.95, 0.28, 0, 0.42, goldMat);
      addBox(0.14, 0.62, 0.18, 0.28, 0, 0.58, goldMat);
      break;
    }
    case 'sniper':
    case 'cannon':
    case 'bazooka': {
      // Long-Barrel Sniper Rifle / 300mm Smoothbore Cannon / Hyper Bazooka
      const isBazooka = weaponDef.kind === 'bazooka';
      addBox(0.18, 0.24, 1.2, 0, 0.08, 0.42, metalDark);
      addBox(0.2, 0.18, 0.75, 0, 0.12, 0.35, armorWhite);
      addCyl(isBazooka ? 0.13 : 0.065, isBazooka ? 0.14 : 0.085, 2.35, 0, 0.11, 1.85, metalDark, Math.PI * 0.5);
      addCyl(0.055, 0.055, 0.45, 0, 0.3, 0.65, goldMat, Math.PI * 0.5);
      addBox(0.08, 0.12, 0.14, 0, 0.3, 0.9, beamMat);
      break;
    }
    case 'machinegun':
    case 'gatling': {
      // Zaku Machine Gun / Shoulder Gatling
      addBox(0.18, 0.22, 1.05, 0, 0.06, 0.4, metalDark);
      addCyl(0.06, 0.065, 1.25, 0, 0.1, 1.25, metalDark, Math.PI * 0.5);
      // Drum magazine on top
      addCyl(0.24, 0.24, 0.14, 0, 0.26, 0.52, armorAccent, 0, 0, 0, 18);
      break;
    }
    default: {
      // Standard Beam Rifle / Spray Gun
      addBox(0.16, 0.22, 1.05, 0, 0.08, 0.42, metalDark);
      addBox(0.18, 0.15, 0.68, 0, 0.12, 0.46, armorWhite);
      addCyl(0.055, 0.065, 1.15, 0, 0.1, 1.28, metalDark, Math.PI * 0.5);
      addBox(0.08, 0.14, 0.24, 0, 0.25, 0.56, goldMat);
      addBox(0.05, 0.09, 0.08, 0, 0.26, 0.7, beamMat);
      break;
    }
  }

  return grp;
}
