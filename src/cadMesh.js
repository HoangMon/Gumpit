import * as THREE from 'three';

/**
 * Catmull-Rom 3D spline sampler with optional 4th component (radius).
 */
export function sampleSpline(pts, subdivisions = 4) {
  if (pts.length < 2) return pts.slice();
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let s = 0; s < subdivisions; s++) {
      const t = s / subdivisions;
      const t2 = t * t;
      const t3 = t2 * t;
      const interp = [];
      for (let k = 0; k < p1.length; k++) {
        const a = p0[k] ?? p1[k];
        const b = p1[k];
        const c = p2[k];
        const d = p3[k] ?? p2[k];
        interp.push(
          b +
            0.5 *
              (t * (c - a) +
                t2 * (2 * a - 5 * b + 4 * c - d) +
                t3 * (3 * (b - c) + d - a))
        );
      }
      out.push(interp);
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
}

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vN = new THREE.Vector3();
const _vT = new THREE.Vector3();
const _vU = new THREE.Vector3();
const _vV = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _alt = new THREE.Vector3(1, 0, 0);

/**
 * Multi-material procedural CAD mesh builder.
 * Accumulates parametric curved shells, beveled armor plates, gold filigree,
 * swept spline tubes, aerofoil feather-blades, and mechanical rotor joints
 * into clean merged BufferGeometries (one per material slot).
 */
export class CadBuilder {
  constructor() {
    this.buckets = new Map();
    this.mirrorX = false;
  }

  _bucket(slot) {
    let b = this.buckets.get(slot);
    if (!b) {
      b = { pos: [], norm: [], uv: [], idx: [] };
      this.buckets.set(slot, b);
    }
    return b;
  }

  _pushVert(b, x, y, z, nx, ny, nz, u = 0, v = 0) {
    const sx = this.mirrorX ? -1 : 1;
    b.pos.push(x * sx, y, z);
    b.norm.push(nx * sx, ny, nz);
    b.uv.push(u, v);
    return b.pos.length / 3 - 1;
  }

  addQuad(slot, p0, p1, p2, p3, n0, n1, n2, n3, uv0 = [0, 0], uv1 = [1, 0], uv2 = [1, 1], uv3 = [0, 1]) {
    const b = this._bucket(slot);
    if (!n0) {
      _vA.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
      _vB.set(p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]);
      _vN.crossVectors(_vA, _vB).normalize();
      n0 = n1 = n2 = n3 = [_vN.x, _vN.y, _vN.z];
    }
    const i0 = this._pushVert(b, p0[0], p0[1], p0[2], n0[0], n0[1], n0[2], uv0[0], uv0[1]);
    const i1 = this._pushVert(b, p1[0], p1[1], p1[2], n1[0], n1[1], n1[2], uv1[0], uv1[1]);
    const i2 = this._pushVert(b, p2[0], p2[1], p2[2], n2[0], n2[1], n2[2], uv2[0], uv2[1]);
    const i3 = this._pushVert(b, p3[0], p3[1], p3[2], n3[0], n3[1], n3[2], uv3[0], uv3[1]);

    if (this.mirrorX) {
      b.idx.push(i0, i2, i1, i0, i3, i2);
    } else {
      b.idx.push(i0, i1, i2, i0, i2, i3);
    }
  }

  /**
   * Parametric smooth surface grid: fn(u, v) -> [x, y, z] for u, v in [0, 1].
   */
  addSurface(fn, uSegs, vSegs, slot = 'armor', flipNormal = false) {
    const grid = [];
    for (let j = 0; j <= vSegs; j++) {
      const row = [];
      const v = j / vSegs;
      for (let i = 0; i <= uSegs; i++) {
        const u = i / uSegs;
        row.push({ p: fn(u, v), n: [0, 1, 0] });
      }
      grid.push(row);
    }

    for (let j = 0; j <= vSegs; j++) {
      for (let i = 0; i <= uSegs; i++) {
        const pL = grid[j][Math.max(0, i - 1)].p;
        const pR = grid[j][Math.min(uSegs, i + 1)].p;
        const pD = grid[Math.max(0, j - 1)][i].p;
        const pU = grid[Math.min(vSegs, j + 1)][i].p;
        _vA.set(pR[0] - pL[0], pR[1] - pL[1], pR[2] - pL[2]);
        _vB.set(pU[0] - pD[0], pU[1] - pD[1], pU[2] - pD[2]);
        _vN.crossVectors(_vA, _vB);
        if (_vN.lengthSq() < 1e-10) _vN.set(0, 1, 0);
        else _vN.normalize();
        if (flipNormal) _vN.negate();
        grid[j][i].n = [_vN.x, _vN.y, _vN.z];
      }
    }

    for (let j = 1; j <= vSegs; j++) {
      const v0 = (j - 1) / vSegs;
      const v1 = j / vSegs;
      for (let i = 1; i <= uSegs; i++) {
        const u0 = (i - 1) / uSegs;
        const u1 = i / uSegs;
        const a = grid[j - 1][i - 1];
        const b = grid[j - 1][i];
        const c = grid[j][i];
        const d = grid[j][i - 1];
        if (flipNormal) {
          this.addQuad(slot, a.p, d.p, c.p, b.p, a.n, d.n, c.n, b.n, [u0, v0], [u0, v1], [u1, v1], [u1, v0]);
        } else {
          this.addQuad(slot, a.p, b.p, c.p, d.p, a.n, b.n, c.n, d.n, [u0, v0], [u1, v0], [u1, v1], [u0, v1]);
        }
      }
    }
    return grid;
  }

  /**
   * Sculpted curved armor plate with recessed dark inner frame + metallic gold perimeter trim!
   */
  addArmorPlate(fn, uSegs = 12, vSegs = 10, opts = {}) {
    const {
      slot = 'armor',
      frameSlot = 'frame',
      trimSlot = 'gold',
      recess = 0.08,
      rimRadius = 0.018,
      flipNormal = false,
    } = opts;

    const grid = this.addSurface(fn, uSegs, vSegs, slot, flipNormal);

    // Extract 4 perimeter edges with inward normals
    const edges = [
      Array.from({ length: uSegs + 1 }, (_, i) => grid[0][i]),
      Array.from({ length: vSegs + 1 }, (_, j) => grid[j][uSegs]),
      Array.from({ length: uSegs + 1 }, (_, i) => grid[vSegs][uSegs - i]),
      Array.from({ length: vSegs + 1 }, (_, j) => grid[vSegs - j][0]),
    ];

    for (const edge of edges) {
      // Recessed bevel wall (dark inner frame)
      for (let k = 0; k < edge.length - 1; k++) {
        const a = edge[k];
        const b = edge[k + 1];
        const aIn = [
          a.p[0] - a.n[0] * recess,
          a.p[1] - a.n[1] * recess,
          a.p[2] - a.n[2] * recess,
        ];
        const bIn = [
          b.p[0] - b.n[0] * recess,
          b.p[1] - b.n[1] * recess,
          b.p[2] - b.n[2] * recess,
        ];
        this.addQuad(frameSlot, a.p, b.p, bIn, aIn);
      }

      // Crisp gold perimeter trim bead + dark seam underneath
      if (rimRadius > 0) {
        const seamPts = edge.map((v) => [
          v.p[0] - v.n[0] * rimRadius * 0.9,
          v.p[1] - v.n[1] * rimRadius * 0.9,
          v.p[2] - v.n[2] * rimRadius * 0.9,
          rimRadius * 1.35,
        ]);
        const goldPts = edge.map((v) => [
          v.p[0] + v.n[0] * rimRadius * 0.25,
          v.p[1] + v.n[1] * rimRadius * 0.25,
          v.p[2] + v.n[2] * rimRadius * 0.25,
          rimRadius,
        ]);
        this.addTube(seamPts, rimRadius * 1.35, frameSlot, 5);
        this.addTube(goldPts, rimRadius, trimSlot, 6);
      }
    }
  }

  /**
   * Swept circular tube along 3D polyline (points can have optional 4th element = local radius).
   */
  addTube(points, defaultRadius = 0.02, slot = 'gold', radialSegs = 6) {
    if (points.length < 2) return;
    const rings = [];
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const prev = points[Math.max(0, i - 1)];
      const next = points[Math.min(points.length - 1, i + 1)];
      _vT.set(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]);
      if (_vT.lengthSq() < 1e-10) _vT.set(0, 1, 0);
      else _vT.normalize();

      const ref = Math.abs(_vT.dot(_up)) > 0.9 ? _alt : _up;
      _vU.crossVectors(_vT, ref).normalize();
      _vV.crossVectors(_vT, _vU).normalize();

      const r = p[3] ?? defaultRadius;
      const ring = [];
      for (let s = 0; s <= radialSegs; s++) {
        const a = (s / radialSegs) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const nx = _vU.x * ca + _vV.x * sa;
        const ny = _vU.y * ca + _vV.y * sa;
        const nz = _vU.z * ca + _vV.z * sa;
        ring.push({
          p: [p[0] + nx * r, p[1] + ny * r, p[2] + nz * r],
          n: [nx, ny, nz],
        });
      }
      rings.push(ring);
    }

    for (let i = 0; i < rings.length - 1; i++) {
      const r0 = rings[i];
      const r1 = rings[i + 1];
      for (let s = 0; s < radialSegs; s++) {
        this.addQuad(slot, r0[s].p, r1[s].p, r1[s + 1].p, r0[s + 1].p, r0[s].n, r1[s].n, r1[s + 1].n, r0[s + 1].n);
      }
    }
  }

  /**
   * Segmented mechanical hydraulic hose / conduit along a Catmull-Rom spline.
   */
  addRibbedCable(controlPts, radius = 0.04, slot = 'frame', subdiv = 4) {
    const pts = sampleSpline(controlPts, subdiv).map((p, i) => [
      p[0],
      p[1],
      p[2],
      radius * (i % 2 === 0 ? 1.14 : 0.92),
    ]);
    this.addTube(pts, radius, slot, 7);
  }

  /**
   * Chinese cloud-scroll (云纹) golden filigree projected onto a parametric armor surface.
   */
  addCloudFiligree(surfaceFn, uCenter, vCenter, uScale, vScale, radius = 0.012, slot = 'gold', lift = 0.014) {
    const outerScroll = [
      [0.88, 0.2], [0.58, 0.12], [0.34, -0.05], [0.15, -0.4], [-0.16, -0.5],
      [-0.44, -0.28], [-0.66, -0.22], [-0.74, 0.05], [-0.56, 0.28],
      [-0.22, 0.45], [0.12, 0.28], [0.3, 0.14],
    ];
    const innerCurl = [
      [-0.58, 0.12], [-0.36, 0.06], [-0.32, -0.18], [-0.12, -0.26],
      [0.06, -0.12], [-0.04, 0.08], [-0.2, 0.04],
    ];

    const eps = 0.015;
    const evalOffset = (u, v) => {
      const cu = THREE.MathUtils.clamp(u, 0.02, 0.98);
      const cv = THREE.MathUtils.clamp(v, 0.02, 0.98);
      const p = surfaceFn(cu, cv);
      const pu = surfaceFn(Math.min(1, cu + eps), cv);
      const pv = surfaceFn(cu, Math.min(1, cv + eps));
      _vA.set(pu[0] - p[0], pu[1] - p[1], pu[2] - p[2]);
      _vB.set(pv[0] - p[0], pv[1] - p[1], pv[2] - p[2]);
      _vN.crossVectors(_vA, _vB).normalize();
      return [p[0] + _vN.x * lift, p[1] + _vN.y * lift, p[2] + _vN.z * lift];
    };

    for (const motif of [outerScroll, innerCurl]) {
      const sampled = sampleSpline(motif, 3);
      const pts3D = sampled.map(([mx, my], idx) => {
        const taper = idx === 0 || idx === sampled.length - 1 ? 0.35 : 1.0;
        const p = evalOffset(uCenter + mx * uScale, vCenter + my * vScale);
        return [p[0], p[1], p[2], radius * taper];
      });
      this.addTube(pts3D, radius, slot, 5);
    }
  }

  /**
   * Smooth ellipsoid volume.
   */
  addEllipsoid(cx, cy, cz, rx, ry, rz, slot = 'armor', uSegs = 12, vSegs = 8) {
    this.addSurface(
      (u, v) => {
        const phi = (v - 0.5) * Math.PI;
        const theta = u * Math.PI * 2;
        return [
          cx + rx * Math.cos(phi) * Math.sin(theta),
          cy + ry * Math.sin(phi),
          cz + rz * Math.cos(phi) * Math.cos(theta),
        ];
      },
      uSegs,
      vSegs,
      slot
    );
  }

  /**
   * Mechanical concentric rotor / vernier joint with housing, gold ring, radial bolts & glowing core.
   */
  addJoint(cx, cy, cz, radius = 0.22, axis = 'z', { glowing = true, bolts = 6 } = {}) {
    const toWorld = (lx, ly, lz) => {
      if (axis === 'x') return [cx + lz, cy + ly, cz - lx];
      if (axis === 'y') return [cx + lx, cy + lz, cz - ly];
      return [cx + lx, cy + ly, cz + lz];
    };

    // Dark outer housing ring
    const addRing = (rIn, rOut, z0, z1, slot, segs = 16) => {
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        // Outer wall
        this.addQuad(
          slot,
          toWorld(c0 * rOut, s0 * rOut, z0),
          toWorld(c1 * rOut, s1 * rOut, z0),
          toWorld(c1 * rOut, s1 * rOut, z1),
          toWorld(c0 * rOut, s0 * rOut, z1)
        );
        // Front bevel face
        this.addQuad(
          slot,
          toWorld(c0 * rIn, s0 * rIn, z1),
          toWorld(c1 * rIn, s1 * rIn, z1),
          toWorld(c1 * rOut, s1 * rOut, z1),
          toWorld(c0 * rOut, s0 * rOut, z1)
        );
      }
    };

    addRing(radius * 0.72, radius * 1.05, -radius * 0.25, radius * 0.16, 'frame', 16);
    addRing(radius * 0.56, radius * 0.88, radius * 0.12, radius * 0.26, 'gold', 16);

    // Central core cap
    const coreSlot = glowing ? 'glow' : 'armor';
    this.addSurface(
      (u, v) => {
        const a = u * Math.PI * 2;
        const r = v * radius * 0.54;
        const dome = Math.cos(v * Math.PI * 0.48) * radius * 0.12;
        return toWorld(Math.cos(a) * r, Math.sin(a) * r, radius * 0.22 + dome);
      },
      12,
      3,
      coreSlot
    );

    // Radial bolts
    for (let i = 0; i < bolts; i++) {
      const a = (i / bolts) * Math.PI * 2;
      const bx = Math.cos(a) * radius * 0.74;
      const by = Math.sin(a) * radius * 0.74;
      const p0 = toWorld(bx, by, radius * 0.16);
      const p1 = toWorld(bx, by, radius * 0.31);
      this.addTube([p0, p1], radius * 0.085, i % 2 === 0 ? 'gold' : 'frame', 5);
    }
  }

  /**
   * Sculpted 3D aerofoil feather-blade wing (gold leading edge, armor body, dark trailing edge, glowing spine).
   */
  addFeatherBlade({
    origin = [0, 0, 0],
    span = 3.8,
    sweepY = 0.55,
    sweepZ = 0.45,
    archY = 0.28,
    chord = 0.42,
    armorSlot = 'armor',
    dirX = 1,
  }) {
    const evalPt = (u, v, side = 1) => {
      const sinPi = Math.sin(Math.PI * u);
      const w = (0.22 * (1 - u) + 0.92 * Math.pow(Math.max(0, sinPi), 0.72)) * chord;
      const thick = (0.015 + 0.055 * (1 - v * v)) * (1 - Math.pow(u, 3.5));
      const x = origin[0] + dirX * (span * u);
      const y = origin[1] + sweepY * u + archY * sinPi + v * w;
      const z = origin[2] + sweepZ * u + side * thick;
      return [x, y, z];
    };

    const bands = [
      { v0: 0.55, v1: 1.0, slot: 'gold' },
      { v0: -0.45, v1: 0.55, slot: armorSlot },
      { v0: -1.0, v1: -0.45, slot: 'frame' },
    ];

    const uSegs = 14;
    for (const side of [1, -1]) {
      for (const band of bands) {
        for (let i = 0; i < uSegs; i++) {
          const u0 = i / uSegs;
          const u1 = (i + 1) / uSegs;
          const p0 = evalPt(u0, band.v0, side);
          const p1 = evalPt(u1, band.v0, side);
          const p2 = evalPt(u1, band.v1, side);
          const p3 = evalPt(u0, band.v1, side);
          if (side * dirX > 0) this.addQuad(band.slot, p0, p1, p2, p3);
          else this.addQuad(band.slot, p0, p3, p2, p1);
        }
      }
      // Crisp metallic leading/trailing edge beads
      const leadPts = Array.from({ length: uSegs + 1 }, (_, i) => evalPt(i / uSegs, 1.0, side));
      const trailPts = Array.from({ length: uSegs + 1 }, (_, i) => evalPt(i / uSegs, -1.0, side));
      this.addTube(leadPts, 0.016, 'gold', 5);
      this.addTube(trailPts, 0.013, 'frame', 5);

      // Glowing energy vein along feather spine
      const glowPts = Array.from({ length: uSegs + 1 }, (_, i) => {
        const u = i / uSegs;
        const p = evalPt(u, 0.12, side);
        return [p[0], p[1], p[2] + side * 0.01, 0.016 * (1 - u * 0.65)];
      });
      this.addTube(glowPts, 0.016, 'glow', 4);
    }
  }

  /**
   * Build merged THREE.Group from accumulated material buckets.
   */
  toGroup(materials) {
    const group = new THREE.Group();
    for (const [slot, b] of this.buckets.entries()) {
      if (b.idx.length === 0) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      geo.setIndex(b.idx);
      const mesh = new THREE.Mesh(geo, materials[slot] || materials.armor);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }
}
