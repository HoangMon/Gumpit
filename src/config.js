export const WORLD_RADIUS = 3600;
export const CLOUD_ALTITUDE = 180;
export const ALTITUDE_OFFSET = 3200; // Display altitude base in meters (so ~3,558 M at spawn)

export const REALMS = [
  {
    id: 'emerald-gate',
    index: 0,
    name: '青崖天门',
    subtitle: '松涛 · 穿崖 · 观风台',
    x: 0,
    z: 0,
    spawn: { x: 0, y: 358, z: 360, yaw: 0 },
    pad: { x: 0, y: 266, z: 120, radius: 34, name: '天门石桥' },
    skyTint: 0x3b6fa0,
    fogColor: 0x7ea9cb,
    sunElevation: 0.34,
    accent: '#7fe2c8',
    radius: 520,
  },
  {
    id: 'snow-well',
    index: 1,
    name: '雪岭天井',
    subtitle: '霜鸣 · 双璧 · 月门',
    x: -1480,
    z: -1120,
    spawn: { x: -1480, y: 420, z: -760, yaw: 0 },
    pad: { x: -1480, y: 312, z: -1120, radius: 38, name: '天井前坪' },
    skyTint: 0x4b749e,
    fogColor: 0xa7c5de,
    sunElevation: 0.28,
    accent: '#cceeff',
    radius: 560,
  },
  {
    id: 'sky-ark',
    index: 2,
    name: '扶摇云舟',
    subtitle: '星槎 · 扶摇 · 云舟甲板',
    x: 1520,
    z: -1020,
    spawn: { x: 1520, y: 460, z: -640, yaw: 0 },
    pad: { x: 1520, y: 382, z: -1020, radius: 42, name: '云舟前甲板' },
    skyTint: 0x5c6f9b,
    fogColor: 0xd0b89e,
    sunElevation: 0.22,
    accent: '#ffe0a0',
    radius: 540,
  },
  {
    id: 'thunder-lake',
    index: 3,
    name: '雷池',
    subtitle: '引雷 · 流岚 · 引雷台',
    x: 120,
    z: -2320,
    spawn: { x: 120, y: 410, z: -1940, yaw: 0 },
    pad: { x: 120, y: 288, z: -2320, radius: 36, name: '引雷台' },
    skyTint: 0x1d2b49,
    fogColor: 0x3b4d6e,
    sunElevation: 0.16,
    accent: '#8ab4ff',
    radius: 580,
  },
];

export const AIRFRAMES = [
  {
    id: 'extreme',
    name: 'Extreme Gundam',
    serial: 'EX-01 · EXTREME GUNDAM',
    glbUrl: 'assets/models/extreme_gundam.glb',
    defaults: { armor: '#254a96', silk: '#d4364a', glow: '#66f2ff', finish: 'pearl' },
    stats: { speedMul: 1.14, turnMul: 1.14 },
  },
  {
    id: 'gundam02',
    name: 'Ootori Strike Gundam',
    serial: 'GAT-X105E · OOTORI STRIKE',
    glbUrl: 'assets/models/gundam_02.glb',
    modularWings: true,
    defaults: { armor: '#e8eef5', silk: '#2c5ba8', glow: '#70f5ff', finish: 'pearl' },
    stats: { speedMul: 1.15, turnMul: 1.12 },
  },
  {
    id: 'aile_strike',
    name: 'Aile Strike Gundam',
    serial: 'GAT-X105 · AILE STRIKE',
    glbUrl: 'assets/models/aile_strike.glb',
    modularWings: true,
    defaults: { armor: '#eef2f8', silk: '#c9303e', glow: '#66f2ff', finish: 'pearl' },
    stats: { speedMul: 1.15, turnMul: 1.14 },
  },
  {
    id: 'justice',
    name: 'Justice Gundam',
    serial: 'ZGMF-X09A · JUSTICE',
    glbUrl: 'assets/models/justice_gundam.glb',
    modularWings: true,
    defaults: { armor: '#b92d46', silk: '#e8eef5', glow: '#ff66a8', finish: 'pearl' },
    stats: { speedMul: 1.16, turnMul: 1.15 },
  },
  {
    id: 'bael',
    name: 'Gundam Bael',
    serial: 'ASW-G-01 · GUNDAM BAEL',
    glbUrl: 'assets/models/gundam_bael.glb',
    modularWings: true,
    defaults: { armor: '#f0f4fa', silk: '#234a94', glow: '#ffe17a', finish: 'pearl' },
    stats: { speedMul: 1.16, turnMul: 1.16 },
  },
  {
    id: 'barbatos_4th',
    name: 'Barbatos 4th Form',
    serial: 'ASW-G-08 · BARBATOS 4TH',
    glbUrl: 'assets/models/barbatos_4th.glb',
    defaults: { armor: '#eef2f6', silk: '#274d96', glow: '#ff4f5e', finish: 'matte' },
    stats: { speedMul: 1.14, turnMul: 1.16 },
  },
  {
    id: 'barbatos_1st',
    name: 'Barbatos 1st Form',
    serial: 'ASW-G-08-1 · BARBATOS 1ST',
    glbUrl: 'assets/models/barbatos_1st.glb',
    defaults: { armor: '#e8ecf2', silk: '#274d96', glow: '#ff5c6a', finish: 'matte' },
    stats: { speedMul: 1.12, turnMul: 1.15 },
  },
  {
    id: 'gundam_ex',
    name: 'Gundam EX',
    serial: 'RX-78(G)E · GUNDAM EX',
    glbUrl: 'assets/models/gundam_ex.glb',
    defaults: { armor: '#e6ebf0', silk: '#c4323b', glow: '#ff5252', finish: 'matte' },
    stats: { speedMul: 1.11, turnMul: 1.13 },
  },
  {
    id: 'lah_gundam',
    name: 'LAH Gundam',
    serial: 'EG-01 · LAH GUNDAM',
    glbUrl: 'assets/models/lah_gundam.glb',
    defaults: { armor: '#f2f5f9', silk: '#c92e3b', glow: '#5cf2ff', finish: 'pearl' },
    stats: { speedMul: 1.12, turnMul: 1.14 },
  },
  {
    id: 'rx78_2',
    name: 'RX-78-2 Gundam',
    serial: 'RX-78-2 · CLASSIC',
    glbUrl: 'assets/models/rx78_2.glb',
    defaults: { armor: '#eef2f7', silk: '#224b94', glow: '#ffe27a', finish: 'matte' },
    stats: { speedMul: 1.08, turnMul: 1.1 },
  },
  {
    id: 'rx78_2_p2',
    name: 'RX-78-2 (Saber Ver.)',
    serial: 'RX-78-2S · SABER VER',
    glbUrl: 'assets/models/rx78_2_saber.glb',
    defaults: { armor: '#eef2f7', silk: '#c92e3b', glow: '#ff66a8', finish: 'matte' },
    stats: { speedMul: 1.08, turnMul: 1.11 },
  },
  {
    id: 'ez8',
    name: 'RX-79[G] Ez-8',
    serial: 'RX-79[G]Ez-8 · GROUND',
    glbUrl: 'assets/models/ez8_gundam.glb',
    defaults: { armor: '#e4e8ec', silk: '#2f4562', glow: '#66f2ff', finish: 'matte' },
    stats: { speedMul: 1.07, turnMul: 1.09 },
  },
  {
    id: 'gm_sniper',
    name: 'GM Sniper Custom',
    serial: 'RGM-79SC · GM SNIPER',
    glbUrl: 'assets/models/gm_sniper.glb',
    defaults: { armor: '#55735c', silk: '#2b3932', glow: '#ffe169', finish: 'matte' },
    stats: { speedMul: 1.08, turnMul: 1.1 },
  },
  {
    id: 'rgm79_gm',
    name: 'RGM-79 GM',
    serial: 'RGM-79 · FEDERATION GM',
    glbUrl: 'assets/models/rgm79_gm.glb',
    defaults: { armor: '#e5ece8', silk: '#c43a3a', glow: '#75ff9e', finish: 'matte' },
    stats: { speedMul: 1.05, turnMul: 1.08 },
  },
  {
    id: 'kampfer',
    name: 'MS-18E Kämpfer',
    serial: 'MS-18E · KÄMPFER',
    glbUrl: 'assets/models/kampfer.glb',
    defaults: { armor: '#1c4488', silk: '#1b2230', glow: '#ffe070', finish: 'brushed' },
    stats: { speedMul: 1.15, turnMul: 1.14 },
  },
  {
    id: 'zaku_ii',
    name: 'MS-06 Zaku II',
    serial: 'MS-06 · ZAKU II',
    glbUrl: 'assets/models/zaku_ii.glb',
    defaults: { armor: '#4c7352', silk: '#2a3d2e', glow: '#ff4c8b', finish: 'matte' },
    stats: { speedMul: 1.05, turnMul: 1.07 },
  },
];

/**
 * Unified Weapon Inventory categorized by owner model.
 * By default, all models enter combat UNARMED (weapons detached/hidden for optimization).
 * Selecting a weapon in Hangar equips the model's native GLB weapon bone (when owner matches)
 * or mounts a matching 3D weapon mesh (when used cross-model / on unrigged frames).
 */
export const WEAPON_INVENTORY = [
  // Ootori Strike Gundam (gundam02)
  { id: 'ootori_sword', ownerId: 'gundam02', ownerName: 'Ootori Strike Gundam', name: 'Anti-Ship Sword', slot: 'rightHand', kind: 'sword', beamColor: '#ff70c8', accent: 0xc92c3e, boneKeys: ['046'] },
  { id: 'ootori_shield', ownerId: 'gundam02', ownerName: 'Ootori Strike Gundam', name: 'Ootori Shield', slot: 'leftHand', kind: 'shield', accent: 0x202630, boneKeys: ['048'] },

  // Aile Strike Gundam (aile_strike)
  { id: 'aile_rifle', ownerId: 'aile_strike', ownerName: 'Aile Strike Gundam', name: '57mm Beam Rifle', slot: 'rightHand', kind: 'rifle', beamColor: '#66f2ff', accent: 0x2c5ba8, boneKeys: ['033'] },
  { id: 'aile_shield', ownerId: 'aile_strike', ownerName: 'Aile Strike Gundam', name: 'Anti-Beam Shield', slot: 'leftHand', kind: 'shield', accent: 0xc92e3b, boneKeys: ['034'] },

  // Justice Gundam (justice)
  { id: 'justice_saber_r', ownerId: 'justice', ownerName: 'Justice Gundam', name: 'Lacerta Beam Saber (R)', slot: 'rightHand', kind: 'saber', beamColor: '#ff5ca8', accent: 0xb92d46, boneKeys: ['47'] },
  { id: 'justice_saber_l', ownerId: 'justice', ownerName: 'Justice Gundam', name: 'Lacerta Beam Saber (L)', slot: 'leftHand', kind: 'saber', beamColor: '#ff5ca8', accent: 0xb92d46, boneKeys: ['45'] },
  { id: 'justice_rifle', ownerId: 'justice', ownerName: 'Justice Gundam', name: 'Lupus Beam Rifle', slot: 'rightHand', kind: 'rifle', beamColor: '#ff66a8', accent: 0xb92d46, boneKeys: ['50'] },
  { id: 'justice_boomerang', ownerId: 'justice', ownerName: 'Justice Gundam', name: 'Bassel Beam Boomerang', slot: 'rightHand', kind: 'boomerang', beamColor: '#ff5ca8', accent: 0xb92d46, boneKeys: ['53'] },
  { id: 'justice_shield', ownerId: 'justice', ownerName: 'Justice Gundam', name: 'Laminated Anti-Beam Shield', slot: 'leftHand', kind: 'shield', accent: 0xb92d46, boneKeys: ['54', '55'] },

  // Gundam Bael (bael)
  { id: 'bael_swords', ownerId: 'bael', ownerName: 'Gundam Bael', name: 'Dual Bael Swords', slot: 'dual', kind: 'sword', beamColor: '#ffe07a', accent: 0x234a94, boneKeys: ['0102'] },

  // Barbatos 4th Form (barbatos_4th)
  { id: 'barb4_mace', ownerId: 'barbatos_4th', ownerName: 'Barbatos 4th Form', name: 'Barbatos Giant Mace', slot: 'rightHand', kind: 'mace', accent: 0x3b4352, boneKeys: ['064'] },
  { id: 'barb4_katana', ownerId: 'barbatos_4th', ownerName: 'Barbatos 4th Form', name: 'Long Sword (Katana)', slot: 'rightHand', kind: 'sword', beamColor: '#d0e8ff', accent: 0x274d96, boneKeys: ['065'] },
  { id: 'barb4_cannon', ownerId: 'barbatos_4th', ownerName: 'Barbatos 4th Form', name: '300mm Smoothbore Gun', slot: 'rightHand', kind: 'cannon', accent: 0x3a4250, boneKeys: ['066'] },

  // Barbatos 1st Form (barbatos_1st)
  { id: 'barb1_mace', ownerId: 'barbatos_1st', ownerName: 'Barbatos 1st Form', name: 'Barbatos 1st Mace', slot: 'rightHand', kind: 'mace', accent: 0x3b4352, boneKeys: ['064'] },

  // Gundam EX (gundam_ex)
  { id: 'ex_rifle', ownerId: 'gundam_ex', ownerName: 'Gundam EX', name: 'EX Beam Rifle', slot: 'rightHand', kind: 'rifle', beamColor: '#ff6666', accent: 0xc4323b, boneKeys: ['038'] },
  { id: 'ex_shield', ownerId: 'gundam_ex', ownerName: 'Gundam EX', name: 'EX Combat Shield', slot: 'leftHand', kind: 'shield', accent: 0xc4323b, boneKeys: ['037'] },
  { id: 'ex_gatling', ownerId: 'gundam_ex', ownerName: 'Gundam EX', name: 'Shoulder Gatling Gun', slot: 'rightHand', kind: 'gatling', accent: 0x353c48, boneKeys: ['019'] },

  // LAH Gundam (lah_gundam)
  { id: 'lah_naginata', ownerId: 'lah_gundam', ownerName: 'LAH Gundam', name: 'Beam Naginata (Javelin)', slot: 'rightHand', kind: 'naginata', beamColor: '#5cf2ff', accent: 0xc92e3b, boneKeys: ['062'] },
  { id: 'lah_rifle', ownerId: 'lah_gundam', ownerName: 'LAH Gundam', name: 'LAH Beam Rifle', slot: 'rightHand', kind: 'rifle', beamColor: '#5cf2ff', accent: 0x2c5ba8, boneKeys: ['064'] },
  { id: 'lah_shield', ownerId: 'lah_gundam', ownerName: 'LAH Gundam', name: 'LAH Shield', slot: 'leftHand', kind: 'shield', accent: 0xc92e3b, boneKeys: ['065', '066'] },

  // RX-78-2 Gundam (rx78_2)
  { id: 'rx78_rifle', ownerId: 'rx78_2', ownerName: 'RX-78-2 Gundam', name: 'BOWA Beam Rifle', slot: 'rightHand', kind: 'rifle', beamColor: '#ff66a8', accent: 0x224b94, boneKeys: ['45'] },
  { id: 'rx78_shield', ownerId: 'rx78_2', ownerName: 'RX-78-2 Gundam', name: 'RX-78-2 Shield', slot: 'leftHand', kind: 'shield', accent: 0xc92e3b, boneKeys: ['41'] },
  { id: 'rx78_bazooka', ownerId: 'rx78_2', ownerName: 'RX-78-2 Gundam', name: 'Hyper Bazooka', slot: 'rightHand', kind: 'bazooka', accent: 0x3b4454, boneKeys: ['46'] },

  // RX-78-2 Saber Ver. (rx78_2_p2)
  { id: 'rx78s_saber', ownerId: 'rx78_2_p2', ownerName: 'RX-78-2 (Saber Ver.)', name: 'RX-78 Beam Saber', slot: 'rightHand', kind: 'saber', beamColor: '#ff66a8', accent: 0xc92e3b, boneKeys: ['43'] },
  { id: 'rx78s_shield', ownerId: 'rx78_2_p2', ownerName: 'RX-78-2 (Saber Ver.)', name: 'RX-78 Saber Shield', slot: 'leftHand', kind: 'shield', accent: 0xc92e3b, boneKeys: ['41'] },

  // GM Sniper Custom (gm_sniper)
  { id: 'gms_sniper', ownerId: 'gm_sniper', ownerName: 'GM Sniper Custom', name: 'R-4 Beam Sniper Rifle', slot: 'rightHand', kind: 'sniper', beamColor: '#ffe169', accent: 0x455c4a, boneKeys: ['033'] },
  { id: 'gms_gun', ownerId: 'gm_sniper', ownerName: 'GM Sniper Custom', name: 'Beam Spray Gun', slot: 'rightHand', kind: 'rifle', beamColor: '#ffe169', accent: 0x455c4a, boneKeys: ['037'] },

  // RGM-79 GM (rgm79_gm)
  { id: 'gm_gun', ownerId: 'rgm79_gm', ownerName: 'RGM-79 GM', name: 'GM Beam Spray Gun', slot: 'rightHand', kind: 'rifle', beamColor: '#75ff9e', accent: 0xc43a3a, boneKeys: ['020'] },
  { id: 'gm_shield', ownerId: 'rgm79_gm', ownerName: 'RGM-79 GM', name: 'GM Shield', slot: 'leftHand', kind: 'shield', accent: 0xc43a3a, boneKeys: ['012'] },
  { id: 'gm_saber', ownerId: 'rgm79_gm', ownerName: 'RGM-79 GM', name: 'GM Beam Saber', slot: 'rightHand', kind: 'saber', beamColor: '#ff66a8', accent: 0xc43a3a, boneKeys: ['022'] },

  // MS-06 Zaku II (zaku_ii)
  { id: 'zaku_mg', ownerId: 'zaku_ii', ownerName: 'MS-06 Zaku II', name: '120mm Zaku Machine Gun', slot: 'rightHand', kind: 'machinegun', accent: 0x4c7352, boneKeys: ['025'] },
  { id: 'zaku_hawk', ownerId: 'zaku_ii', ownerName: 'MS-06 Zaku II', name: 'Heat Hawk', slot: 'rightHand', kind: 'hawk', beamColor: '#ff9038', accent: 0x5c4775, boneKeys: ['028'] },
];

export const FINISHES = [
  { id: 'pearl', name: '珠光釉', metalness: 0.32, roughness: 0.22, clearcoat: 0.85 },
  { id: 'matte', name: '哑光陶', metalness: 0.08, roughness: 0.72, clearcoat: 0.05 },
  { id: 'brushed', name: '拉丝钛', metalness: 0.78, roughness: 0.34, clearcoat: 0.2 },
  { id: 'chrome', name: '镜面铬', metalness: 0.96, roughness: 0.09, clearcoat: 1.0 },
];

export const PAINT_SWATCHES = {
  armor: ['#eceef2', '#ca2e22', '#36436f', '#75c9c0', '#1f5e5b', '#d9a441', '#1b2029'],
  silk: ['#b3263a', '#ffc059', '#ffe0a0', '#95e9ff', '#233554', '#ffffff'],
  glow: ['#61e0ff', '#ff8a47', '#9ec4ff', '#74f9ff', '#ff6e91', '#ffe97f'],
};

export const QUALITY_PRESETS = [
  { id: 0, name: '流畅', pixelRatio: 1.0, cloudLayers: 2, shadows: false, particles: 0.5 },
  { id: 1, name: '均衡', pixelRatio: 1.25, cloudLayers: 3, shadows: true, particles: 0.75 },
  { id: 2, name: '精细', pixelRatio: 1.5, cloudLayers: 4, shadows: true, particles: 1.0 },
  { id: 3, name: '电影', pixelRatio: 2.0, cloudLayers: 5, shadows: true, particles: 1.3 },
];

export const PHOTO_ASPECTS = [
  { id: 'orig', label: '原幅', ratio: null },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '21:9', label: '21:9', ratio: 21 / 9 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '1:1', label: '1:1', ratio: 1 },
];
