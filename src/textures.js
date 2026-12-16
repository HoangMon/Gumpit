import * as THREE from 'three';

function makeCanvas(size = 512) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return { canvas: c, ctx: c.getContext('2d'), size };
}

function finalizeTexture(canvas, { srgb = true, repeat = 1 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 8;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function prng(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Generates height-to-normal map from a grayscale height canvas.
 */
function heightCanvasToNormalTex(heightCanvas, strength = 2.4, repeat = 1) {
  const size = heightCanvas.width;
  const hCtx = heightCanvas.getContext('2d');
  const src = hCtx.getImageData(0, 0, size, size).data;

  const { canvas: nCanvas, ctx: nCtx } = makeCanvas(size);
  const dst = nCtx.createImageData(size, size);

  const sample = (x, y) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return src[(wy * size + wx) * 4] / 255;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = sample(x - 1, y);
      const hR = sample(x + 1, y);
      const hD = sample(x, y - 1);
      const hU = sample(x, y + 1);

      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      dst.data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      dst.data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      dst.data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(dst, 0, 0);
  return finalizeTexture(nCanvas, { srgb: false, repeat });
}

let cached = null;

/**
 * Lazily generates & caches all high-resolution PBR textures for Mecha + World.
 */
export function getTextureLibrary() {
  if (cached) return cached;

  cached = {
    armor: createMechaArmorMaps(),
    gold: createGoldMaps(),
    silk: createSilkBrocadeMap(),
    stone: createAncientStoneMaps(),
    roofTile: createRoofTileMaps(),
    woodDeck: createWoodDeckMaps(),
    obsidian: createObsidianMaps(),
    terrainDetail: createTerrainDetailMap(),
  };
  return cached;
}

/**
 * 1. Mecha Armor: Gunpla-grade panel lines, maintenance hatches, rivets & brushed titanium grain.
 */
function createMechaArmorMaps() {
  const size = 512;
  const { canvas: hCanvas, ctx: h } = makeCanvas(size);
  const { canvas: rCanvas, ctx: r } = makeCanvas(size);
  const rand = prng(1024);

  // Neutral base height & roughness
  h.fillStyle = '#c8c8c8';
  h.fillRect(0, 0, size, size);
  r.fillStyle = '#707070';
  r.fillRect(0, 0, size, size);

  // Fine brushed directional titanium streaks
  for (let i = 0; i < 1400; i++) {
    const y = rand() * size;
    const x = rand() * size;
    const len = 25 + rand() * 110;
    const v = 185 + Math.floor(rand() * 40);
    h.strokeStyle = `rgba(${v},${v},${v},0.16)`;
    h.lineWidth = 1;
    h.beginPath();
    h.moveTo(x, y);
    h.lineTo(x + len, y);
    h.stroke();

    const rv = 95 + Math.floor(rand() * 50);
    r.strokeStyle = `rgba(${rv},${rv},${rv},0.22)`;
    r.beginPath();
    r.moveTo(x, y);
    r.lineTo(x + len, y);
    r.stroke();
  }

  // Crisp mechanical panel seams (chamfered dark grooves)
  const drawSeam = (pts) => {
    h.strokeStyle = '#383838';
    h.lineWidth = 2.4;
    h.beginPath();
    pts.forEach(([px, py], i) => (i === 0 ? h.moveTo(px, py) : h.lineTo(px, py)));
    h.stroke();

    // Bright beveled highlight lip beside seam
    h.strokeStyle = '#ededed';
    h.lineWidth = 1;
    h.beginPath();
    pts.forEach(([px, py], i) => (i === 0 ? h.moveTo(px + 2, py + 2) : h.lineTo(px + 2, py + 2)));
    h.stroke();

    // Seams are rougher than polished armor
    r.strokeStyle = '#d8d8d8';
    r.lineWidth = 3;
    r.beginPath();
    pts.forEach(([px, py], i) => (i === 0 ? r.moveTo(px, py) : r.lineTo(px, py)));
    r.stroke();
  };

  drawSeam([[0, 128], [180, 128], [216, 164], [512, 164]]);
  drawSeam([[0, 360], [290, 360], [328, 322], [512, 322]]);
  drawSeam([[180, 0], [180, 128]]);
  drawSeam([[328, 322], [328, 512]]);
  drawSeam([[64, 190], [160, 190], [160, 290], [64, 290], [64, 190]]);

  // Micro-rivets along panel corners
  const rivets = [
    [168, 118], [192, 118], [224, 174], [490, 174],
    [74, 200], [150, 200], [74, 280], [150, 280],
    [282, 350], [340, 334], [340, 494],
  ];
  for (const [rx, ry] of rivets) {
    h.fillStyle = '#505050';
    h.beginPath();
    h.arc(rx, ry, 3.2, 0, Math.PI * 2);
    h.fill();
    h.fillStyle = '#e0e0e0';
    h.beginPath();
    h.arc(rx, ry, 1.5, 0, Math.PI * 2);
    h.fill();
  }

  return {
    normalMap: heightCanvasToNormalTex(hCanvas, 2.2, 2),
    roughnessMap: finalizeTexture(rCanvas, { srgb: false, repeat: 2 }),
  };
}

/**
 * 2. Forged Gold Trim: subtle hammered metallic texture + engraved line micro-detail.
 */
function createGoldMaps() {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size);
  const rand = prng(2048);
  ctx.fillStyle = '#b0b0b0';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 2 + rand() * 8;
    const g = 140 + Math.floor(rand() * 75);
    ctx.fillStyle = `rgba(${g},${g},${g},0.18)`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  return {
    normalMap: heightCanvasToNormalTex(canvas, 1.4, 2),
  };
}

/**
 * 3. Xianxia Silk Brocade: subtle woven threads + golden cloud-scroll jacquard motif.
 */
function createSilkBrocadeMap() {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size);
  ctx.fillStyle = '#eaeaea';
  ctx.fillRect(0, 0, size, size);

  // Fine woven silk cross-hatch
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  for (let i = 0; i < size; i += 4) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }

  // Subtle gold brocade cloud curls
  ctx.strokeStyle = 'rgba(255, 232, 175, 0.55)';
  ctx.lineWidth = 3;
  for (let gy = 32; gy < size; gy += 64) {
    for (let gx = 32; gx < size; gx += 64) {
      ctx.beginPath();
      ctx.arc(gx, gy, 16, 0.2, Math.PI * 1.45);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(gx + 14, gy + 6, 10, Math.PI * 0.9, Math.PI * 2.1);
      ctx.stroke();
    }
  }

  return finalizeTexture(canvas, { srgb: true, repeat: 2 });
}

/**
 * 4. Weathered Ancient Temple Stone (ashlar masonry + moss staining + chiseled bump).
 */
function createAncientStoneMaps() {
  const size = 512;
  const { canvas: aCanvas, ctx: a } = makeCanvas(size);
  const { canvas: hCanvas, ctx: h } = makeCanvas(size);
  const rand = prng(3099);

  a.fillStyle = '#4e6163';
  a.fillRect(0, 0, size, size);
  h.fillStyle = '#888888';
  h.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 4;
    const colW = size / cols;
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const y = r * rowH;
      const shade = 72 + Math.floor(rand() * 34);
      const green = shade + 12 + Math.floor(rand() * 10);
      const blue = shade + 14 + Math.floor(rand() * 10);

      a.fillStyle = `rgb(${shade},${green},${blue})`;
      a.fillRect(x + 3, y + 3, colW - 6, rowH - 6);

      const hv = 155 + Math.floor(rand() * 55);
      h.fillStyle = `rgb(${hv},${hv},${hv})`;
      h.fillRect(x + 3, y + 3, colW - 6, rowH - 6);

      // Chiseled stone grain & speckles
      for (let k = 0; k < 28; k++) {
        const sx = x + 4 + rand() * (colW - 8);
        const sy = y + 4 + rand() * (rowH - 8);
        const sr = 2 + rand() * 7;
        const dark = rand() > 0.5;
        a.fillStyle = dark ? 'rgba(20,30,32,0.16)' : 'rgba(180,200,196,0.12)';
        a.fillRect(sx, sy, sr, sr * 0.7);
        h.fillStyle = dark ? 'rgba(80,80,80,0.22)' : 'rgba(235,235,235,0.2)';
        h.fillRect(sx, sy, sr, sr * 0.7);
      }
    }
  }

  // Mossy jade weathering along mortar lines
  for (let i = 0; i < 60; i++) {
    const mx = rand() * size;
    const my = rand() * size;
    const mr = 8 + rand() * 24;
    const grad = a.createRadialGradient(mx, my, 1, mx, my, mr);
    grad.addColorStop(0, 'rgba(48, 108, 82, 0.38)');
    grad.addColorStop(1, 'rgba(48, 108, 82, 0)');
    a.fillStyle = grad;
    a.beginPath();
    a.arc(mx, my, mr, 0, Math.PI * 2);
    a.fill();
  }

  return {
    map: finalizeTexture(aCanvas, { srgb: true, repeat: 3 }),
    normalMap: heightCanvasToNormalTex(hCanvas, 2.8, 3),
  };
}

/**
 * 5. Glazed Chinese Jade Ceramic Roof Tiles (筒瓦).
 */
function createRoofTileMaps() {
  const size = 256;
  const { canvas: aCanvas, ctx: a } = makeCanvas(size);
  const { canvas: hCanvas, ctx: h } = makeCanvas(size);

  const cols = 12;
  const colW = size / cols;
  for (let c = 0; c < cols; c++) {
    const x = c * colW;
    const gA = a.createLinearGradient(x, 0, x + colW, 0);
    gA.addColorStop(0, '#123834');
    gA.addColorStop(0.45, '#2b7064');
    gA.addColorStop(0.58, '#3f8c7c');
    gA.addColorStop(1, '#102e2b');
    a.fillStyle = gA;
    a.fillRect(x, 0, colW, size);

    const gH = h.createLinearGradient(x, 0, x + colW, 0);
    gH.addColorStop(0, '#303030');
    gH.addColorStop(0.5, '#f0f0f0');
    gH.addColorStop(1, '#303030');
    h.fillStyle = gH;
    h.fillRect(x, 0, colW, size);
  }

  // Horizontal tile overlap seams
  for (let y = 0; y < size; y += 32) {
    a.fillStyle = 'rgba(8, 22, 20, 0.52)';
    a.fillRect(0, y, size, 3);
    h.fillStyle = '#202020';
    h.fillRect(0, y, size, 3);
  }

  return {
    map: finalizeTexture(aCanvas, { srgb: true, repeat: 4 }),
    normalMap: heightCanvasToNormalTex(hCanvas, 3.0, 4),
  };
}

/**
 * 6. Sky Ark Timber Flight Deck: aged cedar planks, caulked seams, wood grain & brass studs.
 */
function createWoodDeckMaps() {
  const size = 512;
  const { canvas: aCanvas, ctx: a } = makeCanvas(size);
  const { canvas: hCanvas, ctx: h } = makeCanvas(size);
  const rand = prng(4112);

  const planks = 12;
  const pw = size / planks;
  for (let p = 0; p < planks; p++) {
    const x = p * pw;
    const baseR = 96 + Math.floor(rand() * 24);
    const baseG = 72 + Math.floor(rand() * 18);
    const baseB = 52 + Math.floor(rand() * 14);
    a.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
    a.fillRect(x, 0, pw, size);

    h.fillStyle = '#c8c8c8';
    h.fillRect(x, 0, pw, size);

    // Fine longitudinal wood grain fibers
    for (let g = 0; g < 26; g++) {
      const gx = x + 2 + rand() * (pw - 4);
      a.strokeStyle = rand() > 0.5 ? 'rgba(42,28,18,0.18)' : 'rgba(168,132,96,0.14)';
      a.lineWidth = 1 + rand();
      a.beginPath();
      a.moveTo(gx, 0);
      a.lineTo(gx + (rand() - 0.5) * 4, size);
      a.stroke();

      h.strokeStyle = 'rgba(155,155,155,0.22)';
      h.beginPath();
      h.moveTo(gx, 0);
      h.lineTo(gx, size);
      h.stroke();
    }

    // Dark caulked seam between planks
    a.fillStyle = '#241a12';
    a.fillRect(x, 0, 2.5, size);
    h.fillStyle = '#282828';
    h.fillRect(x, 0, 2.5, size);

    // Horizontal plank butt-joints + brass nails
    const jointY = ((p * 137) % (size - 40)) + 20;
    a.fillRect(x, jointY, pw, 2.5);
    h.fillRect(x, jointY, pw, 2.5);
    a.fillStyle = '#d4aa62';
    a.fillRect(x + 8, jointY - 6, 3, 3);
    a.fillRect(x + pw - 11, jointY - 6, 3, 3);
    a.fillRect(x + 8, jointY + 5, 3, 3);
    a.fillRect(x + pw - 11, jointY + 5, 3, 3);
  }

  return {
    map: finalizeTexture(aCanvas, { srgb: true, repeat: 4 }),
    normalMap: heightCanvasToNormalTex(hCanvas, 2.2, 4),
  };
}

/**
 * 7. Fractured Obsidian Basalt with faint electric blue lightning veins (雷池).
 */
function createObsidianMaps() {
  const size = 512;
  const { canvas: aCanvas, ctx: a } = makeCanvas(size);
  const { canvas: hCanvas, ctx: h } = makeCanvas(size);
  const rand = prng(7781);

  a.fillStyle = '#182032';
  a.fillRect(0, 0, size, size);
  h.fillStyle = '#9a9a9a';
  h.fillRect(0, 0, size, size);

  // Basalt mineral facets
  for (let i = 0; i < 180; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 12 + rand() * 34;
    const v = 22 + Math.floor(rand() * 24);
    a.fillStyle = `rgba(${v},${v + 8},${v + 24},0.45)`;
    a.fillRect(x, y, r, r * 0.8);
    const hv = 110 + Math.floor(rand() * 90);
    h.fillStyle = `rgba(${hv},${hv},${hv},0.38)`;
    h.fillRect(x, y, r, r * 0.8);
  }

  // Cracked electric veins
  for (let c = 0; c < 18; c++) {
    let cx = rand() * size;
    let cy = rand() * size;
    a.strokeStyle = 'rgba(120, 192, 255, 0.36)';
    a.lineWidth = 1.6;
    h.strokeStyle = '#202020';
    h.lineWidth = 2.6;
    a.beginPath();
    h.beginPath();
    a.moveTo(cx, cy);
    h.moveTo(cx, cy);
    for (let s = 0; s < 8; s++) {
      cx += (rand() - 0.5) * 65;
      cy += (rand() - 0.5) * 65;
      a.lineTo(cx, cy);
      h.lineTo(cx, cy);
    }
    a.stroke();
    h.stroke();
  }

  return {
    map: finalizeTexture(aCanvas, { srgb: true, repeat: 3 }),
    normalMap: heightCanvasToNormalTex(hCanvas, 3.0, 3),
  };
}

/**
 * 8. Multi-channel Seamless Detail Texture for Terrain & Waterfalls:
 *    R = stratified cliff rock cracks & grit
 *    G = crisp organic foliage / snow micro-grain
 *    B = wispy turbulent foam / cloud streaks
 */
function createTerrainDetailMap() {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const rand = prng(9001);

  // Tileable multi-frequency value noise helper
  const makeGrid = (n) => {
    const g = new Float32Array(n * n);
    for (let i = 0; i < g.length; i++) g[i] = rand();
    return { g, n };
  };
  const sampleGrid = ({ g, n }, u, v) => {
    const x = u * n;
    const y = v * n;
    const ix = Math.floor(x) % n;
    const iy = Math.floor(y) % n;
    const nx = (ix + 1) % n;
    const ny = (iy + 1) % n;
    const fx = x - Math.floor(x);
    const fy = y - Math.floor(y);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = g[iy * n + ix];
    const b = g[iy * n + nx];
    const c = g[ny * n + ix];
    const d = g[ny * n + nx];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };

  const g1 = makeGrid(8);
  const g2 = makeGrid(16);
  const g3 = makeGrid(32);
  const g4 = makeGrid(64);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 = sampleGrid(g1, u, v);
      const n2 = sampleGrid(g2, u, v);
      const n3 = sampleGrid(g3, u, v);
      const n4 = sampleGrid(g4, u, v);

      // R: sharp stratified rock ridges & cracks
      const ridge = 1 - Math.abs(n2 * 2 - 1);
      const rock = Math.min(1, Math.max(0, n1 * 0.35 + ridge * ridge * 0.4 + n4 * 0.28));
      // G: organic fine moss / snow sparkle grain
      const grain = Math.min(1, Math.max(0, n2 * 0.45 + n3 * 0.35 + n4 * 0.32));
      // B: vertical stretched foam / waterfall streaks
      const streak = sampleGrid(g3, (u * 2) % 1, (v * 0.5) % 1) * 0.6 + n4 * 0.4;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(rock * 255);
      data[idx + 1] = Math.round(grain * 255);
      data[idx + 2] = Math.round(streak * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, { srgb: false, repeat: 1 });
}
