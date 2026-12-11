/* ==========================================================================
   IRON VEIL — math, geometry and collision helpers
   ========================================================================== */
(function () {
  'use strict';

  const PI = Math.PI;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const invLerp = (a, b, v) => (v - a) / (b - a);
  const smooth = t => t * t * (3 - 2 * t);
  const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const choice = arr => arr[(Math.random() * arr.length) | 0];
  const chance = p => Math.random() < p;
  const normalizeAngle = a => {
    while (a > PI) a -= TAU;
    while (a < -PI) a += TAU;
    return a;
  };
  const angleLerp = (a, b, t) => a + normalizeAngle(b - a) * t;
  const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
  const angleDelta = (a, b) => Math.abs(normalizeAngle(b - a));

  const V = {
    v(x = 0, y = 0, z = 0) { return { x, y, z }; },
    clone(a) { return { x: a.x, y: a.y, z: a.z }; },
    add(a, b, o = {}) { o.x = a.x + b.x; o.y = a.y + b.y; o.z = a.z + b.z; return o; },
    sub(a, b, o = {}) { o.x = a.x - b.x; o.y = a.y - b.y; o.z = a.z - b.z; return o; },
    scale(a, s, o = {}) { o.x = a.x * s; o.y = a.y * s; o.z = a.z * s; return o; },
    dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; },
    cross(a, b, o = {}) {
      const x = a.y * b.z - a.z * b.y;
      const y = a.z * b.x - a.x * b.z;
      const z = a.x * b.y - a.y * b.x;
      o.x = x; o.y = y; o.z = z; return o;
    },
    len(a) { return Math.hypot(a.x, a.y, a.z); },
    len2(a) { return a.x * a.x + a.y * a.y + a.z * a.z; },
    dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); },
    dist2(a, b) { const x = a.x - b.x, y = a.y - b.y, z = a.z - b.z; return x * x + y * y + z * z; },
    normalize(a, o = {}) {
      const l = Math.hypot(a.x, a.y, a.z) || 1;
      o.x = a.x / l; o.y = a.y / l; o.z = a.z / l; return o;
    },
    lerp(a, b, t, o = {}) {
      o.x = a.x + (b.x - a.x) * t; o.y = a.y + (b.y - a.y) * t; o.z = a.z + (b.z - a.z) * t; return o;
    }
  };

  const M4 = {
    identity(o = new Float32Array(16)) {
      o.fill(0); o[0] = o[5] = o[10] = o[15] = 1; return o;
    },
    multiply(o, a, b) {
      const t = (o === a || o === b) ? new Float32Array(16) : o;
      for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 4; r++) {
          t[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
        }
      }
      if (t !== o) o.set(t);
      return o;
    },
    perspective(o, fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy / 2);
      o.fill(0);
      o[0] = f / aspect; o[5] = f; o[10] = (far + near) / (near - far);
      o[11] = -1; o[14] = (2 * far * near) / (near - far);
      return o;
    },
    ortho(o, l, r, b, t, n, f) {
      o.fill(0);
      o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n);
      o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1;
      return o;
    },
    lookAt(o, eye, center, up) {
      let zx = eye.x - center.x, zy = eye.y - center.y, zz = eye.z - center.z;
      let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
      let xx = up.y * zz - up.z * zy, xy = up.z * zx - up.x * zz, xz = up.x * zy - up.y * zx;
      l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
      o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
      o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
      o[12] = -(xx * eye.x + xy * eye.y + xz * eye.z);
      o[13] = -(yx * eye.x + yy * eye.y + yz * eye.z);
      o[14] = -(zx * eye.x + zy * eye.y + zz * eye.z);
      o[15] = 1;
      return o;
    },
    invert(o, a) {
      const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
      const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
      const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
      const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
      const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10;
      const b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
      const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
      const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
      const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31;
      const b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
      let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
      if (!det) return null;
      det = 1 / det;
      o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
      o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
      o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
      o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
      o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
      o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
      o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
      o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
      o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
      o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
      o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
      o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
      o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
      o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
      o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
      o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
      return o;
    },
    transformPoint(m, x, y, z) {
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      return {
        x: (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
        y: (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
        z: (m[2] * x + m[6] * y + m[10] * z + m[14]) / w,
        w
      };
    }
  };

  /* ---- colour helpers -------------------------------------------------- */
  function hex(h) {
    const n = parseInt(h.replace('#', ''), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  function shade(c, f) { return [clamp(c[0] * f, 0, 1), clamp(c[1] * f, 0, 1), clamp(c[2] * f, 0, 1)]; }
  function mix(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

  /* ---- CPU geometry builder ------------------------------------------- */
  class Builder {
    constructor() {
      this.pos = [];
      this.norm = [];
      this.col = [];
      this.emis = [];
    }
    get count() { return this.pos.length / 3; }
    vertex(x, y, z, nx, ny, nz, c, e) {
      this.pos.push(x, y, z);
      this.norm.push(nx, ny, nz);
      this.col.push(c[0], c[1], c[2]);
      this.emis.push(e || 0);
    }
    quad(a, b, c, d, col, e = 0) {
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
      const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      this.vertex(a.x, a.y, a.z, nx, ny, nz, col, e);
      this.vertex(b.x, b.y, b.z, nx, ny, nz, col, e);
      this.vertex(c.x, c.y, c.z, nx, ny, nz, col, e);
      this.vertex(a.x, a.y, a.z, nx, ny, nz, col, e);
      this.vertex(c.x, c.y, c.z, nx, ny, nz, col, e);
      this.vertex(d.x, d.y, d.z, nx, ny, nz, col, e);
    }
    tri(a, b, c, col, e = 0) {
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
      const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      this.vertex(a.x, a.y, a.z, nx, ny, nz, col, e);
      this.vertex(b.x, b.y, b.z, nx, ny, nz, col, e);
      this.vertex(c.x, c.y, c.z, nx, ny, nz, col, e);
    }
    addBox(cx, cy, cz, sx, sy, sz, col, e = 0) {
      const x0 = cx - sx / 2, x1 = cx + sx / 2;
      const y0 = cy - sy / 2, y1 = cy + sy / 2;
      const z0 = cz - sz / 2, z1 = cz + sz / 2;
      const p = (x, y, z) => ({ x, y, z });
      this.quad(p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), col, e); // top
      this.quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), col, e); // bottom
      this.quad(p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), p(x1, y0, z0), shade(col, 0.92), e);
      this.quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), shade(col, 0.82), e);
      this.quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), shade(col, 0.86), e);
      this.quad(p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1), shade(col, 0.76), e);
    }
    // Oriented box. bx/by/bz are unit basis vectors, size is full extents.
    addBoxBasis(cx, cy, cz, sx, sy, sz, bx, by, bz, col, e = 0) {
      const hx = sx / 2, hy = sy / 2, hz = sz / 2;
      const P = (ix, iy, iz) => ({
        x: cx + bx.x * hx * ix + by.x * hy * iy + bz.x * hz * iz,
        y: cy + bx.y * hx * ix + by.y * hy * iy + bz.y * hz * iz,
        z: cz + bx.z * hx * ix + by.z * hy * iy + bz.z * hz * iz
      });
      const face = (a, b, c, d, n, f) => {
        this.quad(a, b, c, d, shade(col, f), e);
      };
      // +x / -x
      face(P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1), bx, 0.9);
      face(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), bx, 0.78);
      // +y / -y
      face(P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), by, 1);
      face(P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), by, 0.7);
      // +z / -z
      face(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), bz, 0.88);
      face(P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), P(1, -1, -1), bz, 0.8);
    }
    addLimb(a, b, w, d, col, e = 0) {
      let yx = b.x - a.x, yy = b.y - a.y, yz = b.z - a.z;
      const len = Math.hypot(yx, yy, yz) || 1; yx /= len; yy /= len; yz /= len;
      const ref = Math.abs(yy) > 0.9 ? { x: 0, y: 0, z: 1 } : { x: 0, y: 1, z: 0 };
      let xx = yy * ref.z - yz * ref.y, xy = yz * ref.x - yx * ref.z, xz = yx * ref.y - yy * ref.x;
      const xl = Math.hypot(xx, xy, xz) || 1; xx /= xl; xy /= xl; xz /= xl;
      const zx = xy * yz - xz * yy, zy = xz * yx - xx * yz, zz = xx * yy - xy * yx;
      this.addBoxBasis((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2,
        w, len, d, { x: xx, y: xy, z: xz }, { x: yx, y: yy, z: yz }, { x: zx, y: zy, z: zz }, col, e);
    }
    addFlatQuad(cx, cz, w, d, y, col, e = 0) {
      const p = (x, z) => ({ x, y, z });
      this.quad(p(cx - w / 2, cz - d / 2), p(cx - w / 2, cz + d / 2), p(cx + w / 2, cz + d / 2), p(cx + w / 2, cz - d / 2), col, e);
    }
    addCircle(cx, cy, cz, r, seg, axis, col, e = 0) {
      for (let i = 0; i < seg; i++) {
        const a0 = i / seg * TAU, a1 = (i + 1) / seg * TAU;
        if (axis === 'y') {
          this.tri({ x: cx, y: cy, z: cz },
            { x: cx + Math.cos(a0) * r, y: cy, z: cz + Math.sin(a0) * r },
            { x: cx + Math.cos(a1) * r, y: cy, z: cz + Math.sin(a1) * r }, col, e);
        }
      }
    }
    uploadArrays() {
      return {
        pos: new Float32Array(this.pos),
        norm: new Float32Array(this.norm),
        col: new Float32Array(this.col),
        emis: new Float32Array(this.emis),
        count: this.pos.length / 3
      };
    }
  }

  /* ---- ray casting ----------------------------------------------------- */
  function rayAABB(ox, oy, oz, dx, dy, dz, minx, miny, minz, maxx, maxy, maxz) {
    let tmin = 0, tmax = Infinity;
    // X
    if (Math.abs(dx) < 1e-9) { if (ox < minx || ox > maxx) return -1; }
    else {
      let t1 = (minx - ox) / dx, t2 = (maxx - ox) / dx;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return -1;
    }
    if (Math.abs(dy) < 1e-9) { if (oy < miny || oy > maxy) return -1; }
    else {
      let t1 = (miny - oy) / dy, t2 = (maxy - oy) / dy;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return -1;
    }
    if (Math.abs(dz) < 1e-9) { if (oz < minz || oz > maxz) return -1; }
    else {
      let t1 = (minz - oz) / dz, t2 = (maxz - oz) / dz;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return -1;
    }
    return tmin;
  }

  function pointSegmentDist2(px, py, pz, ax, ay, az, bx, by, bz) {
    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const apx = px - ax, apy = py - ay, apz = pz - az;
    const denom = abx * abx + aby * aby + abz * abz || 1;
    let t = (apx * abx + apy * aby + apz * abz) / denom;
    t = clamp(t, 0, 1);
    const dx = px - (ax + abx * t), dy = py - (ay + aby * t), dz = pz - (az + abz * t);
    return dx * dx + dy * dy + dz * dz;
  }

  class MinHeap {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    push(node) {
      const a = this.a; a.push(node); let i = a.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (a[p].f <= a[i].f) break;
        [a[p], a[i]] = [a[i], a[p]]; i = p;
      }
    }
    pop() {
      const a = this.a;
      const top = a[0], last = a.pop();
      if (a.length) {
        a[0] = last; let i = 0;
        for (;;) {
          const l = i * 2 + 1, r = l + 1; let sm = i;
          if (l < a.length && a[l].f < a[sm].f) sm = l;
          if (r < a.length && a[r].f < a[sm].f) sm = r;
          if (sm === i) break;
          [a[sm], a[i]] = [a[i], a[sm]]; i = sm;
        }
      }
      return top;
    }
  }

  window.IV = window.IV || {};
  Object.assign(window.IV, {
    PI, TAU, clamp, lerp, invLerp, smooth, rand, randInt, choice, chance,
    normalizeAngle, angleLerp, damp, angleDelta,
    V, M4, hex, shade, mix, Builder, rayAABB, pointSegmentDist2, MinHeap
  });
})();
