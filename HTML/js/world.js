/* ==========================================================================
   IRON VEIL — arena construction, collision, navigation and cover graph
   ========================================================================== */
(function () {
  'use strict';
  const { V, clamp, rand, randInt, chance, hex, shade, Builder, MinHeap } = window.IV;

  const C = {
    floorA: hex('#22303a'), floorB: hex('#26343e'), floorC: hex('#1e2a33'),
    wall: hex('#4a555e'), wallDark: hex('#35414a'), wallLight: hex('#5d6972'),
    metal: hex('#52616c'), metalDark: hex('#303d46'), rust: hex('#a65527'),
    orange: hex('#c96627'), teal: hex('#237779'), purple: hex('#6b4382'),
    crate: hex('#6c5b45'), crateDark: hex('#473b2c'), sand: hex('#917f5e'),
    cyan: hex('#22f5d4'), amber: hex('#ff9c37'), red: hex('#ff364d'),
    magenta: hex('#ff3ed2'), lime: hex('#b8ff5c'), white: hex('#e8f4f5')
  };

  class World {
    constructor() {
      this.colliders = [];
      this.coverPoints = [];
      this.nav = null;
      this.spawns = {
        blue: [{ x: 0, z: 30 }, { x: -18, z: 30 }, { x: 18, z: 30 }, { x: -7, z: 24 }, { x: 8, z: 24 }],
        red: [{ x: 0, z: -30 }, { x: -18, z: -30 }, { x: 18, z: -30 }, { x: -7, z: -24 }, { x: 8, z: -24 }]
      };
      this.bounds = 33.5;
      this.build();
      this.buildNav();
      this.buildCover();
    }

    addCollider(minx, miny, minz, maxx, maxy, maxz, label) {
      this.colliders.push({ minx, miny, minz, maxx, maxy, maxz, label: label || '' });
    }

    box(b, cx, cy, cz, sx, sy, sz, color, collide = true, emissive = 0, label = '') {
      b.addBox(cx, cy, cz, sx, sy, sz, color, emissive);
      if (collide) {
        this.addCollider(cx - sx / 2, cy - sy / 2, cz - sz / 2,
          cx + sx / 2, cy + sy / 2, cz + sz / 2, label);
      }
    }

    build() {
      const b = new Builder();
      this.builder = b;

      // ---- floor ---------------------------------------------------------
      b.addBox(0, -0.55, 0, 72, 1.0, 72, hex('#0c1115'));
      const T = 8;
      for (let ix = -4; ix < 4; ix++) {
        for (let iz = -4; iz < 4; iz++) {
          const tint = ((ix + iz) & 1) ? C.floorB : C.floorA;
          const col = shade(tint, 0.9 + Math.random() * 0.2);
          b.addFlatQuad(ix * T + T / 2, iz * T + T / 2, T - 0.06, T - 0.06, 0.01, col);
        }
      }
      // inlaid guide lines
      for (let i = -4; i <= 4; i++) {
        b.addFlatQuad(i * T, 0, 0.055, 67, 0.026, hex('#2c3c46'));
        b.addFlatQuad(0, i * T, 67, 0.055, 0.026, hex('#2c3c46'));
      }
      // spawn-zone markings
      for (let i = -2; i <= 2; i++) {
        b.addFlatQuad(i * 5.5, 29.5, 2.4, 0.22, 0.04, shade(C.cyan, 0.42), 0.18);
        b.addFlatQuad(i * 5.5, -29.5, 2.4, 0.22, 0.04, shade(C.red, 0.42), 0.18);
      }
      // hazard chevrons near each spawn approach
      for (let s = -1; s <= 1; s += 2) {
        for (let i = 0; i < 9; i++) {
          b.addFlatQuad(-11 + i * 2.8, 25.5 * s, 0.85, 0.20, 0.035,
            i % 2 ? shade(C.amber, 0.42) : shade(C.metalDark, 0.7));
        }
      }

      // ---- perimeter -----------------------------------------------------
      const wallH = 7.2;
      this.box(b, -35, wallH / 2, 0, 1.2, wallH, 71, C.wallDark, true, 0, 'wall');
      this.box(b, 35, wallH / 2, 0, 1.2, wallH, 71, C.wallDark, true, 0, 'wall');
      this.box(b, 0, wallH / 2, -35, 71, wallH, 1.2, C.wallDark, true, 0, 'wall');
      this.box(b, 0, wallH / 2, 35, 71, wallH, 1.2, C.wallDark, true, 0, 'wall');

      // wall buttresses and neon trim
      for (let i = -3; i <= 3; i++) {
        for (const s of [-34.2, 34.2]) {
          this.box(b, i * 9, 2.9, s, 1.5, 5.8, 0.55, C.wall, true, 0, 'buttress');
          this.box(b, s, 2.9, i * 9, 0.55, 5.8, 1.5, C.wall, true, 0, 'buttress');
        }
        b.addBox(i * 9, 5.95, -34.25, 7.0, 0.10, 0.12, shade(C.cyan, 0.75), 1.4);
        b.addBox(i * 9, 5.95, 34.25, 7.0, 0.10, 0.12, shade(C.amber, 0.75), 1.4);
        b.addBox(-34.25, 5.95, i * 9, 0.12, 0.10, 7.0, shade(C.cyan, 0.55), 1.0);
        b.addBox(34.25, 5.95, i * 9, 0.12, 0.10, 7.0, shade(C.amber, 0.55), 1.0);
      }
      // upper wall panels
      for (let i = -3; i <= 3; i++) {
        b.addBox(i * 9, 3.8, -34.34, 7.6, 3.2, 0.08, shade(C.wall, 0.8));
        b.addBox(i * 9, 3.8, 34.34, 7.6, 3.2, 0.08, shade(C.wall, 0.7));
        b.addBox(-34.34, 3.8, i * 9, 0.08, 3.2, 7.6, shade(C.wall, 0.75));
        b.addBox(34.34, 3.8, i * 9, 0.08, 3.2, 7.6, shade(C.wall, 0.68));
      }
      // corner light columns
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        this.box(b, sx * 33.8, 3.2, sz * 33.8, 1.6, 6.4, 1.6, C.metalDark, true, 0, 'column');
        b.addBox(sx * 33.8, 3.2, sz * 33.8 - 0.82, 0.18, 4.4, 0.05, shade(sx > 0 ? C.amber : C.cyan, 0.8), 1.7);
      }

      // ---- central reactor block ----------------------------------------
      const bh = 3.35, bt = 0.55;
      const cx = 0, cz = 0, hw = 8.5, hd = 6.2;
      // north & south walls with 4.4m doorways
      for (const zs of [-1, 1]) {
        this.box(b, -5.4, bh / 2, zs * hd, 6.2, bh, bt, C.wall, true, 0, 'reactor');
        this.box(b, 5.4, bh / 2, zs * hd, 6.2, bh, bt, C.wall, true, 0, 'reactor');
        b.addBox(-5.4, bh + 0.18, zs * hd, 6.2, 0.18, bt + 0.18, C.wallLight);
        b.addBox(5.4, bh + 0.18, zs * hd, 6.2, 0.18, bt + 0.18, C.wallLight);
        // doorway frames glow
        b.addBox(-2.2, 1.7, zs * (hd + 0.32), 0.10, 3.1, 0.06, shade(zs > 0 ? C.cyan : C.amber, 0.9), 1.5);
        b.addBox(2.2, 1.7, zs * (hd + 0.32), 0.10, 3.1, 0.06, shade(zs > 0 ? C.cyan : C.amber, 0.9), 1.5);
        b.addBox(0, 3.12, zs * (hd + 0.32), 4.5, 0.08, 0.06, shade(C.cyan, 0.75), 0.65);
      }
      // west & east walls with 3.6m doorways
      for (const xs of [-1, 1]) {
        this.box(b, xs * hw, bh / 2, -4.0, bt, bh, 4.4, C.wall, true, 0, 'reactor');
        this.box(b, xs * hw, bh / 2, 4.0, bt, bh, 4.4, C.wall, true, 0, 'reactor');
        b.addBox(xs * hw, bh + 0.18, -4.0, bt + 0.18, 0.18, 4.4, C.wallLight);
        b.addBox(xs * hw, bh + 0.18, 4.0, bt + 0.18, 0.18, 4.4, C.wallLight);
        b.addBox(xs * (hw + 0.32), 1.7, -1.65, 0.06, 3.1, 0.10, shade(C.cyan, 0.85), 1.4);
        b.addBox(xs * (hw + 0.32), 1.7, 1.65, 0.06, 3.1, 0.10, shade(C.cyan, 0.85), 1.4);
      }
      // interior server blocks and central reactor plinth
      this.box(b, 0, 1.25, 0, 3.2, 2.5, 2.2, C.metalDark, true, 0, 'reactor');
      b.addBox(0, 2.62, 0, 2.5, 0.18, 1.6, shade(C.cyan, 0.9), 1.7);
      b.addBox(0, 1.1, 0, 3.3, 0.12, 2.3, shade(C.cyan, 0.6), 0.9);
      for (const sx of [-1, 1]) {
        this.box(b, sx * 5.9, 0.62, 0, 1.2, 1.25, 3.4, C.metal, true, 0, 'server');
        for (let i = 0; i < 4; i++) b.addBox(sx * 5.9, 0.35 + i * 0.24, 1.72, 0.7, 0.035, 0.02, i % 2 ? C.cyan : C.lime, 1.4);
      }
      // exterior buttresses on reactor
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        this.box(b, sx * (hw - 0.5), 1.9, sz * (hd - 0.4), 0.9, 3.8, 0.9, C.wallDark, true, 0, 'reactor');
      }

      // ---- shipping containers -------------------------------------------
      this.container(b, -22, -13, 8.2, 3.0, 3.1, C.rust);
      this.container(b, 21, -18, 7.4, 2.9, 3.0, C.teal);
      this.container(b, 23, 12, 8.5, 3.1, 3.15, C.orange);
      this.container(b, -20, 17, 6.4, 2.75, 3.0, C.purple);
      // container roof clutter
      this.box(b, -22.8, 3.45, -13, 1.5, 0.7, 1.4, C.metal, true, 0, 'roofbox');
      this.box(b, 23.2, 3.5, 12, 1.1, 0.8, 1.2, C.metalDark, true, 0, 'roofbox');

      // ---- concrete barriers ---------------------------------------------
      const barriers = [
        [-12, -10, 0], [13, -10, 0], [-13, 10, 0], [14, 9, 0],
        [-2, -14.5, 0], [3, 15.5, 0], [-25, 3, 1], [26, -4, 1],
        [-9, -23, 0], [10, 23, 0], [-28, -23, 0], [29, 20, 1],
        [16, -7, 1], [-17, -2, 1]
      ];
      for (const [x, z, rot] of barriers) {
        this.barrier(b, x, z, rot);
      }

      // ---- crates & cover props ------------------------------------------
      const crateSpots = [
        [12.5, 4.0, 0, 1.35], [-12.5, 5.3, 0, 1.25], [9.8, -13.8, 1, 1.3],
        [-8.5, -18.5, 0, 1.2], [0.5, 20.5, 0, 1.35], [5.5, 20.8, 0, 1.1],
        [-26, 25, 0, 1.4], [24, 24, 1, 1.35], [-6, 13.8, 0, 1.1],
        [18, 2.5, 0, 1.3], [-18.5, -25, 0, 1.3], [29, -11, 0, 1.2],
        [-30, -7, 0, 1.25], [6.2, -22.5, 1, 1.35], [-14.8, 22.8, 0, 1.15]
      ];
      for (const [x, z, stacked, s] of crateSpots) {
        this.crate(b, x, z, s);
        if (stacked) {
          this.crate(b, x + rand(-0.15, 0.15), z + rand(-0.15, 0.15), s * 0.82, s * 1.35);
        }
      }
      // narrow side shelves
      for (const s of [-1, 1]) {
        this.box(b, s * 30, 0.7, 27, 3.0, 1.4, 4.2, C.crate, true, 0, 'shelf');
        b.addBox(s * 30, 1.42, 27, 3.1, 0.06, 4.3, shade(C.sand, 0.8));
        this.box(b, s * 29.2, 1.9, 29.0, 1.0, 0.9, 1.2, C.crateDark, true, 0, 'shelf');
      }

      // ---- pillars --------------------------------------------------------
      for (const [x, z] of [[-15.5, -5.5], [15.0, 6.5], [-15.5, 17.5], [16.0, -23.0]]) {
        this.box(b, x, 3.1, z, 1.35, 6.2, 1.35, C.metalDark, true, 0, 'pillar');
        b.addBox(x, 2.4, z + 0.69, 1.15, 0.08, 0.03, C.amber, 1.0);
        b.addBox(x, 4.1, z + 0.69, 1.15, 0.08, 0.03, C.amber, 1.0);
      }

      // ---- pipes along perimeter -----------------------------------------
      for (let i = -3; i <= 3; i++) {
        b.addBox(-34.55, 6.4, i * 9 + 4.5, 0.3, 0.3, 7.0, C.metal);
        b.addBox(34.55, 6.4, i * 9 + 4.5, 0.3, 0.3, 7.0, C.metal);
      }

      // ---- overhead arena floodlights ------------------------------------
      for (const [x, z] of [[-25, -25], [25, -25], [-25, 25], [25, 25]]) {
        this.box(b, x, 6.7, z, 0.32, 6.7, 0.32, C.metalDark, true, 0, 'lightpost');
        b.addBox(x, 7.0, z, 1.5, 0.16, 0.5, C.metalDark);
        b.addBox(x, 6.92, z, 1.15, 0.07, 0.36, C.white, 2.4);
      }

      // ---- spawn back-wall signage ---------------------------------------
      this.logo(b, 0, 4.2, 34.55, C.cyan, -1);
      this.logo(b, 0, 4.2, -34.55, C.red, 1);
      // side wall painted code panels
      for (const [x, z, c] of [[-34.5, -12, C.amber], [34.5, 6, C.cyan], [-34.5, 18, C.purple], [34.5, -21, C.orange]]) {
        b.addBox(x, 2.8, z, 0.04, 1.4, 2.0, shade(c, 0.28), 0.15);
        for (let i = 0; i < 4; i++) b.addBox(x + (x > 0 ? -0.03 : 0.03), 2.4 + i * 0.24, z, 0.02, 0.035, 1.4, shade(c, 0.9), 1.1);
      }

      this.addRandomCover(b);
      this.levelData = b.uploadArrays();
    }

    addRandomCover(b) {
      const spots = [];
      const clear = (x, z, r) => {
        if (Math.abs(x) < 11.5 && Math.abs(z) < 8.5) return false;
        if (Math.abs(z) > 19.2) return false;
        for (const team of ['blue', 'red']) {
          for (const sp of this.spawns[team]) {
            if (Math.hypot(x - sp.x, z - sp.z) < 5.0) return false;
          }
        }
        for (const c of this.colliders) {
          if (x > c.minx - r - 0.7 && x < c.maxx + r + 0.7 &&
              z > c.minz - r - 0.7 && z < c.maxz + r + 0.7) return false;
        }
        for (const s of spots) if (Math.hypot(x - s.x, z - s.z) < 2.2) return false;
        return true;
      };
      for (let tries = 0, placed = 0; tries < 900 && placed < 7; tries++) {
        const x = rand(-28, 28), z = rand(-21, 21);
        const kind = randInt(0, 3);
        const r = kind === 1 ? 2.2 : 1.2;
        if (!clear(x, z, r)) continue;
        if (kind === 0) {
          const size = rand(1.15, 1.75);
          this.crate(b, x, z, size);
          if (chance(0.35)) this.crate(b, x, z, size * 0.78, size);
        } else if (kind === 1) {
          this.barrier(b, x, z, chance(0.5) ? 1 : 0);
        } else if (kind === 2) {
          const w = rand(1.4, 2.0), h = rand(1.0, 1.6);
          this.box(b, x, h / 2, z, w, h, w, C.wall, true, 0, 'random');
          b.addBox(x, h + 0.04, z, w + 0.08, 0.08, w + 0.08, shade(C.wallLight, 0.75));
          b.addBox(x, h * 0.52, z + w / 2 + 0.02, w * 0.6, 0.07, 0.03, C.amber, 0.5);
        } else {
          const size = rand(1.1, 1.5);
          this.box(b, x, size * 0.9, z, size * 1.4, size * 1.8, size * 1.4, C.metalDark, true, 0, 'random');
          b.addBox(x, size * 1.75, z, size * 1.5, 0.08, size * 1.5, C.cyan, 1.1);
        }
        spots.push({ x, z });
        placed++;
      }
      if (spots.length < 5) {
        const candidates = [];
        for (let ix = -6; ix <= 6; ix++) {
          for (let iz = -5; iz <= 5; iz++) {
            const x = ix * 4.2 + rand(-1.2, 1.2), z = iz * 3.6 + rand(-1.0, 1.0);
            if (clear(x, z, 1.2)) candidates.push({ x, z });
          }
        }
        candidates.sort(() => Math.random() - 0.5);
        for (const c of candidates) {
          if (spots.length >= 5) break;
          if (!clear(c.x, c.z, 1.2)) continue;
          const size = rand(1.2, 1.7);
          this.crate(b, c.x, c.z, size);
          spots.push(c);
        }
      }
    }

    logo(b, x, y, z, color, facing) {
      // angular geometric emblem — no fonts required
      const zz = z + facing * 0.03;
      for (let i = 0; i < 5; i++) {
        b.addBox(x - 2.1 + i * 1.05, y, zz, 0.11, 2.1 - Math.abs(i - 2) * 0.38, 0.06, shade(color, 0.9), 1.5);
      }
      b.addBox(x, y + 1.15, zz, 5.3, 0.12, 0.06, color, 1.6);
      b.addBox(x, y - 1.15, zz, 5.3, 0.12, 0.06, color, 1.2);
      for (const s of [-1, 1]) {
        b.addBox(x + s * 3.2, y + 0.4, zz, 0.9, 0.14, 0.06, shade(color, 0.7), 0.9);
        b.addBox(x + s * 3.2, y + 0.05, zz, 0.14, 0.9, 0.06, shade(color, 0.7), 0.9);
      }
    }

    container(b, x, z, w, h, d, color) {
      this.box(b, x, h / 2, z, w, h, d, color, true, 0, 'container');
      for (let i = -3; i <= 3; i++) {
        b.addBox(x + i * (w / 7.4), h / 2, z + d / 2 + 0.02, 0.08, h * 0.92, 0.035, shade(color, 0.7));
      }
      b.addBox(x, h - 0.16, z, w + 0.06, 0.18, d + 0.06, shade(color, 0.6));
      b.addBox(x, 0.18, z, w + 0.08, 0.2, d + 0.08, C.metalDark);
      // hazard panel
      b.addBox(x - w / 2 - 0.02, h * 0.55, z, 0.03, h * 0.36, d * 0.55, shade(C.amber, 0.85), 0.8);
      for (let i = 0; i < 5; i++) b.addBox(x - w / 2 - 0.04, h * 0.44 + i * h * 0.055, z, 0.02, h * 0.022, d * 0.48, C.metalDark);
    }

    barrier(b, x, z, rot) {
      const w = rot ? 0.85 : 4.0, d = rot ? 4.0 : 0.85;
      this.box(b, x, 0.62, z, w, 1.24, d, C.wall, true, 0, 'barrier');
      b.addBox(x, 1.26, z, w > d ? 4.05 : 0.9, 0.12, w > d ? 0.9 : 4.05, C.wallLight);
      const len = Math.max(w, d);
      for (let i = 0; i < 4; i++) {
        const off = -len / 2 + 0.55 + i * (len - 1.1) / 3;
        b.addBox(rot ? x : x + off, 0.58, rot ? z + off : z, rot ? 0.04 : 0.7, 0.18, rot ? 0.7 : 0.04, i % 2 ? C.amber : C.metalDark, 0.3);
      }
    }

    crate(b, x, z, s, y) {
      const cy = (y === undefined ? s / 2 : y + s / 2);
      this.box(b, x, cy, z, s, s, s, shade(C.crate, rand(0.85, 1.1)), true, 0, 'crate');
      b.addBox(x, cy, z, s * 1.01, s * 0.09, s * 1.01, C.crateDark);
      b.addBox(x, cy + s * 0.28, z, s * 1.005, s * 0.05, s * 1.005, shade(C.sand, 0.7));
      // corner brackets
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        b.addBox(x + sx * s * 0.48, cy, z + sz * s * 0.48, s * 0.06, s * 0.92, s * 0.06, C.metalDark);
      }
      b.addBox(x, cy - s * 0.34, z, s * 0.3, s * 0.1, 0.02, C.amber, 0.5);
    }

    /* ---- navigation ---------------------------------------------------- */
    buildNav() {
      const cell = 1.5, origin = -34.5;
      const nx = Math.ceil(69 / cell), nz = nx;
      const blocked = new Uint8Array(nx * nz);
      const clear = (x, z) => {
        if (x < -32.5 || x > 32.5 || z < -32.5 || z > 32.5) return false;
        for (const c of this.colliders) {
          if (c.maxy < 0.35) continue;
          if (x > c.minx - 0.58 && x < c.maxx + 0.58 && z > c.minz - 0.58 && z < c.maxz + 0.58) return false;
        }
        return true;
      };
      for (let iz = 0; iz < nz; iz++) {
        for (let ix = 0; ix < nx; ix++) {
          const x = origin + (ix + 0.5) * cell, z = origin + (iz + 0.5) * cell;
          blocked[iz * nx + ix] = clear(x, z) ? 0 : 1;
        }
      }
      this.nav = { cell, origin, nx, nz, blocked, clear };
    }

    cellX(x) { return Math.floor((x - this.nav.origin) / this.nav.cell); }
    cellZ(z) { return Math.floor((z - this.nav.origin) / this.nav.cell); }
    cellCenter(ix, iz) {
      return { x: this.nav.origin + (ix + 0.5) * this.nav.cell, z: this.nav.origin + (iz + 0.5) * this.nav.cell };
    }
    inNav(ix, iz) { return ix >= 0 && iz >= 0 && ix < this.nav.nx && iz < this.nav.nz; }
    walkableCell(ix, iz) {
      return this.inNav(ix, iz) && !this.nav.blocked[iz * this.nav.nx + ix];
    }
    walkableAt(x, z) {
      return this.walkableCell(this.cellX(x), this.cellZ(z));
    }
    nearestWalkableCell(x, z) {
      let cx = this.cellX(x), cz = this.cellZ(z);
      if (this.walkableCell(cx, cz)) return { ix: cx, iz: cz };
      for (let r = 1; r < 12; r++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
            if (this.walkableCell(cx + dx, cz + dz)) return { ix: cx + dx, iz: cz + dz };
          }
        }
      }
      return null;
    }
    randomNavPoint(near, radius) {
      if (near && radius) {
        for (let i = 0; i < 30; i++) {
          const a = rand(0, Math.PI * 2), r = rand(0, radius);
          const x = near.x + Math.cos(a) * r, z = near.z + Math.sin(a) * r;
          if (this.walkableAt(x, z) && this.segmentWalkable(near, { x, z })) return { x, z };
        }
      }
      for (let i = 0; i < 200; i++) {
        const x = rand(-31, 31), z = rand(-31, 31);
        if (this.walkableAt(x, z)) return { x, z };
      }
      return { x: 0, z: 25 };
    }

    findPath(start, goal, maxIter = 5000) {
      const s = this.nearestWalkableCell(start.x, start.z);
      const g = this.nearestWalkableCell(goal.x, goal.z);
      if (!s || !g) return null;
      if (s.ix === g.ix && s.iz === g.iz) {
        return this.segmentWalkable(start, goal) ? [{ x: goal.x, z: goal.z }] : [this.cellCenter(s.ix, s.iz)];
      }
      const nx = this.nav.nx, nz = this.nav.nz;
      const total = nx * nz;
      const gScore = new Float32Array(total).fill(Infinity);
      const fScore = new Float32Array(total).fill(Infinity);
      const came = new Int32Array(total).fill(-1);
      const closed = new Uint8Array(total);
      const startIdx = s.iz * nx + s.ix, goalIdx = g.iz * nx + g.ix;
      const h = (ix, iz) => {
        const dx = Math.abs(ix - g.ix), dz = Math.abs(iz - g.iz);
        return (dx + dz) + (Math.SQRT2 - 2) * Math.min(dx, dz);
      };
      const open = new MinHeap();
      gScore[startIdx] = 0; fScore[startIdx] = h(s.ix, s.iz);
      open.push({ idx: startIdx, f: fScore[startIdx] });
      let iter = 0;
      let found = false;
      const dirs = [
        [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
        [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]
      ];
      while (open.size && iter++ < maxIter) {
        const cur = open.pop();
        const ci = cur.idx;
        if (closed[ci]) continue;
        if (ci === goalIdx) { found = true; break; }
        closed[ci] = 1;
        const cx = ci % nx, cz = (ci / nx) | 0;
        for (const [dx, dz, cost] of dirs) {
          const nxi = cx + dx, nzi = cz + dz;
          if (!this.walkableCell(nxi, nzi)) continue;
          if (dx && dz) {
            if (!this.walkableCell(cx + dx, cz) || !this.walkableCell(cx, cz + dz)) continue;
          }
          const ni = nzi * nx + nxi;
          if (closed[ni]) continue;
          const ng = gScore[ci] + cost;
          if (ng < gScore[ni]) {
            gScore[ni] = ng;
            fScore[ni] = ng + h(nxi, nzi);
            came[ni] = ci;
            open.push({ idx: ni, f: fScore[ni] });
          }
        }
      }
      if (!found) return null;
      const raw = [];
      let cur = goalIdx;
      while (cur !== -1) {
        const ix = cur % nx, iz = (cur / nx) | 0;
        raw.push(this.cellCenter(ix, iz));
        cur = came[cur];
      }
      raw.reverse();
      // pull string path
      const out = [];
      let i = 0;
      while (i < raw.length - 1) {
        let j = raw.length - 1;
        while (j > i + 1 && !this.segmentWalkable(raw[i], raw[j])) j--;
        out.push(raw[j]);
        i = j;
      }
      if (!out.length) out.push(raw[raw.length - 1]);
      const last = out[out.length - 1];
      if (this.walkableAt(goal.x, goal.z) && this.segmentWalkable(last, goal)) {
        out[out.length - 1] = { x: goal.x, z: goal.z };
      }
      return out;
    }

    segmentWalkable(a, b) {
      const dx = b.x - a.x, dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      const steps = Math.max(2, Math.ceil(d / 0.45));
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        if (!this.walkableAt(a.x + dx * t, a.z + dz * t)) return false;
      }
      return true;
    }

    /* ---- cover graph --------------------------------------------------- */
    buildCover() {
      const seen = new Set();
      const add = (x, z, c, face) => {
        if (!this.walkableAt(x, z)) return;
        for (const other of this.colliders) {
          if (other.maxy < 0.4) continue;
          if (x > other.minx - 0.28 && x < other.maxx + 0.28 && z > other.minz - 0.28 && z < other.maxz + 0.28) return;
        }
        const key = (Math.round(x * 2) / 2) + ',' + (Math.round(z * 2) / 2);
        if (seen.has(key)) return;
        seen.add(key);
        this.coverPoints.push({
          x, z, height: c.maxy,
          nx: face[0], nz: face[1],
          owner: 0, until: 0
        });
      };
      for (const c of this.colliders) {
        if (c.label === 'wall' || c.label === 'buttress' || c.label === 'column') continue;
        const h = c.maxy;
        if (h < 1.0 || h > 4.6) continue;
        const w = c.maxx - c.minx, d = c.maxz - c.minz;
        if (w > 14 || d > 14) continue;
        const off = 1.15;
        const cx = (c.minx + c.maxx) / 2, cz = (c.minz + c.maxz) / 2;
        const stepsZ = Math.max(1, Math.round(d / 2.0));
        for (let i = 0; i <= stepsZ; i++) {
          const z = c.minz + 0.7 + (d - 1.4) * (stepsZ ? i / stepsZ : 0.5);
          add(c.minx - off, z, c, [-1, 0]);
          add(c.maxx + off, z, c, [1, 0]);
        }
        const stepsX = Math.max(1, Math.round(w / 2.0));
        for (let i = 0; i <= stepsX; i++) {
          const x = c.minx + 0.7 + (w - 1.4) * (stepsX ? i / stepsX : 0.5);
          add(x, c.minz - off, c, [0, -1]);
          add(x, c.maxz + off, c, [0, 1]);
        }
        // corner points (useful for peeking)
        add(c.minx - off, c.minz - off, c, [-1, -1]);
        add(c.maxx + off, c.minz - off, c, [1, -1]);
        add(c.minx - off, c.maxz + off, c, [-1, 1]);
        add(c.maxx + off, c.maxz + off, c, [1, 1]);
      }
      this.coverPoints = this.coverPoints.filter(p => p.x > -32.5 && p.x < 32.5 && p.z > -32.5 && p.z < 32.5);
    }

    reserveCover(point, botId, time) {
      point.owner = botId;
      point.until = time + 6;
    }
    coverAvailable(point, botId, time) {
      return !point.owner || point.owner === botId || point.until < time;
    }

    /* ---- collision ----------------------------------------------------- */
    circleCollides(x, z, r, feetY, height) {
      if (x < -this.bounds + r || x > this.bounds - r || z < -this.bounds + r || z > this.bounds - r) return true;
      // Colliders are intentionally treated as full-height for ground actors. The arena
      // has no climbable surfaces, and this avoids capsule clipping during jump landings.
      for (const c of this.colliders) {
        const nx = clamp(x, c.minx, c.maxx), nz = clamp(z, c.minz, c.maxz);
        const dx = x - nx, dz = z - nz;
        if (dx * dx + dz * dz < r * r) return true;
      }
      return false;
    }

    moveCircle(pos, dx, dz, r, height) {
      let moved = false;
      if (dx) {
        const nx = pos.x + dx;
        if (!this.circleCollides(nx, pos.z, r, pos.y, height)) { pos.x = nx; moved = true; }
        else {
          // slide along the obstacle face
          const sub = 4;
          for (let i = 1; i <= sub; i++) {
            const t = dx * (1 - i / sub);
            if (!this.circleCollides(pos.x + t, pos.z, r, pos.y, height)) { pos.x += t; moved = true; break; }
          }
        }
      }
      if (dz) {
        const nz = pos.z + dz;
        if (!this.circleCollides(pos.x, nz, r, pos.y, height)) { pos.z = nz; moved = true; }
        else {
          const sub = 4;
          for (let i = 1; i <= sub; i++) {
            const t = dz * (1 - i / sub);
            if (!this.circleCollides(pos.x, pos.z + t, r, pos.y, height)) { pos.z += t; moved = true; break; }
          }
        }
      }
      pos.x = clamp(pos.x, -this.bounds + r, this.bounds - r);
      pos.z = clamp(pos.z, -this.bounds + r, this.bounds - r);
      return moved;
    }

    raycast(ox, oy, oz, dx, dy, dz, maxDist = 200) {
      let best = maxDist;
      let box = null;
      let nx = 0, ny = 0, nz = 0;
      for (const c of this.colliders) {
        const t = window.IV.rayAABB(ox, oy, oz, dx, dy, dz, c.minx, c.miny, c.minz, c.maxx, c.maxy, c.maxz);
        if (t >= 0 && t < best) {
          best = t; box = c;
          const px = ox + dx * t, py = oy + dy * t, pz = oz + dz * t;
          const d = [
            Math.abs(px - c.minx), Math.abs(px - c.maxx),
            Math.abs(py - c.miny), Math.abs(py - c.maxy),
            Math.abs(pz - c.minz), Math.abs(pz - c.maxz)
          ];
          let mi = 0; for (let i = 1; i < 6; i++) if (d[i] < d[mi]) mi = i;
          if (mi === 0) nx = -1; else if (mi === 1) nx = 1;
          else if (mi === 2) ny = -1; else if (mi === 3) ny = 1;
          else if (mi === 4) nz = -1; else nz = 1;
        }
      }
      if (dy < -1e-6) {
        const t = -oy / dy;
        if (t >= 0 && t < best) {
          best = t; box = null; nx = 0; ny = 1; nz = 0;
        }
      }
      if (!box && best >= maxDist) return null;
      return {
        t: best, box, normal: { x: nx, y: ny, z: nz },
        point: { x: ox + dx * best, y: oy + dy * best, z: oz + dz * best }
      };
    }

    losClear(a, b) {
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const d = Math.hypot(dx, dy, dz);
      if (d < 0.001) return true;
      const hit = this.raycast(a.x, a.y, a.z, dx / d, dy / d, dz / d, d);
      return !hit || hit.t > d - 0.12;
    }

    isSpawnClear(x, z, radius = 0.45) {
      if (x < -32 || x > 32 || z < -32 || z > 32) return false;
      if (!this.walkableAt(x, z)) return false;
      return !this.circleCollides(x, z, radius + 0.22, 0, 1.8);
    }
    safeSpawnNear(x, z, radius = 0.45) {
      if (this.isSpawnClear(x, z, radius)) return { x, z };
      // Spiral outward through nav cells until a clear point is found.
      const cell = this.nearestWalkableCell(x, z);
      if (cell) {
        for (let ring = 0; ring < 9; ring++) {
          for (let dz = -ring; dz <= ring; dz++) {
            for (let dx = -ring; dx <= ring; dx++) {
              if (ring > 0 && Math.abs(dx) !== ring && Math.abs(dz) !== ring) continue;
              const ix = cell.ix + dx, iz = cell.iz + dz;
              if (!this.walkableCell(ix, iz)) continue;
              const c = this.cellCenter(ix, iz);
              if (this.isSpawnClear(c.x, c.z, radius)) return c;
            }
          }
        }
        const c = this.cellCenter(cell.ix, cell.iz);
        if (this.isSpawnClear(c.x, c.z, radius)) return c;
      }
      for (let i = 0; i < 120; i++) {
        const p = this.randomNavPoint({ x, z }, 16);
        if (this.isSpawnClear(p.x, p.z, radius)) return p;
      }
      return { x: 0, z: 28 };
    }
    randomSpawn(team, avoid) {
      const list = this.spawns[team];
      let best = null, bestScore = -Infinity;
      for (let i = 0; i < 18; i++) {
        const p = list[randInt(0, list.length - 1)];
        const sx = p.x + rand(-1.2, 1.2), sz = p.z + rand(-1.2, 1.2);
        if (!this.isSpawnClear(sx, sz)) continue;
        let score = rand(0, 2);
        if (avoid) {
          for (const e of avoid) {
            if (!e || e.dead) continue;
            score += Math.min(30, Math.hypot(e.pos.x - sx, e.pos.z - sz));
          }
        }
        if (score > bestScore) { bestScore = score; best = { x: sx, z: sz }; }
      }
      if (best) return best;
      const base = list[randInt(0, list.length - 1)];
      return this.safeSpawnNear(base.x, base.z, 0.45);
    }
  }

  window.IV.World = World;
})();
