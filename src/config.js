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
    name: '极限高达',
    serial: 'EX-01 · EXTREME GUNDAM',
    defaults: { armor: '#254a96', silk: '#d4364a', glow: '#66f2ff', finish: 'pearl' },
    stats: { speedMul: 1.14, turnMul: 1.14 },
  },
  {
    id: 'gundam02',
    name: '二号机高达',
    serial: 'EX-02 · GUNDAM UNIT 02',
    defaults: { armor: '#e8eef5', silk: '#2c5ba8', glow: '#70f5ff', finish: 'pearl' },
    stats: { speedMul: 1.15, turnMul: 1.12 },
  },
  {
    id: 'vidar',
    name: '高达维达尔',
    serial: 'ASW-G-XX · GUNDAM VIDAR',
    defaults: { armor: '#2563a8', silk: '#161b26', glow: '#ff3b6b', finish: 'matte' },
    stats: { speedMul: 1.12, turnMul: 1.12 },
  },
  {
    id: 'longwind',
    name: '长风',
    serial: 'CF-00 · LONGWIND',
    defaults: { armor: '#eceef2', silk: '#b3263a', glow: '#61e0ff', finish: 'pearl' },
    stats: { speedMul: 1.04, turnMul: 1.05 },
  },
  {
    id: 'firekite',
    name: '赤鸢',
    serial: 'CF-01 · FIREKITE',
    defaults: { armor: '#ca2e22', silk: '#ffc059', glow: '#ff8a47', finish: 'pearl' },
    stats: { speedMul: 1.08, turnMul: 1.08 },
  },
  {
    id: 'aegis',
    name: '玄甲',
    serial: 'CF-02 · AEGIS',
    defaults: { armor: '#36436f', silk: '#dba658', glow: '#9ec4ff', finish: 'brushed' },
    stats: { speedMul: 0.96, turnMul: 0.96 },
  },
  {
    id: 'selene',
    name: '望舒',
    serial: 'CF-03 · SELENE',
    defaults: { armor: '#75c9c0', silk: '#233554', glow: '#74f9ff', finish: 'chrome' },
    stats: { speedMul: 1.03, turnMul: 1.06 },
  },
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
