/* ==========================================================================
   IRON VEIL — custom WebGL2 renderer (no external libraries)
   ========================================================================== */
(function () {
  'use strict';
  const { M4, V, clamp, hex, Builder, TAU } = window.IV;

  const WORLD_VS = `#version 300 es
  in vec3 aPos;
  in vec3 aNormal;
  in vec3 aColor;
  in float aEmissive;
  uniform mat4 uVP;
  uniform mat4 uLightVP;
  out vec3 vWorld;
  out vec3 vNormal;
  out vec3 vColor;
  out float vEmis;
  out vec4 vLightPos;
  void main(){
    vWorld = aPos;
    vNormal = aNormal;
    vColor = aColor;
    vEmis = aEmissive;
    vLightPos = uLightVP * vec4(aPos, 1.0);
    gl_Position = uVP * vec4(aPos, 1.0);
  }`;

  const WORLD_FS = `#version 300 es
  precision highp float;
  precision highp sampler2D;
  in vec3 vWorld;
  in vec3 vNormal;
  in vec3 vColor;
  in float vEmis;
  in vec4 vLightPos;
  uniform vec3 uCamPos;
  uniform vec3 uLightDir;
  uniform vec3 uLightColor;
  uniform vec3 uAmbientSky;
  uniform vec3 uAmbientGround;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform sampler2D uShadowMap;
  uniform float uShadowStrength;
  out vec4 fragColor;

  float shadowSample(){
    if (uShadowStrength < 0.01) return 1.0;
    vec3 p = vLightPos.xyz / vLightPos.w;
    if (p.x < 0.002 || p.x > 0.998 || p.y < 0.002 || p.y > 0.998 || p.z > 1.0) return 1.0;
    vec3 N = normalize(vNormal);
    vec3 L = normalize(uLightDir);
    float slope = max(0.0015, 0.0045 * (1.0 - max(dot(N, L), 0.0)));
    vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
    float lit = 0.0;
    for (int x = -1; x <= 1; x++) {
      for (int y = -1; y <= 1; y++) {
        float d = texture(uShadowMap, p.xy + vec2(float(x), float(y)) * texel).r;
        lit += p.z - slope <= d ? 1.0 : 0.0;
      }
    }
    lit /= 9.0;
    return mix(1.0, lit, uShadowStrength);
  }

  void main(){
    vec3 N = normalize(vNormal);
    vec3 L = normalize(uLightDir);
    vec3 V = normalize(uCamPos - vWorld);
    float ndl = max(dot(N, L), 0.0);
    float sh = shadowSample();
    vec3 hemi = mix(uAmbientGround, uAmbientSky, N.y * 0.5 + 0.5);
    vec3 color = vColor * (hemi * 1.15 + uLightColor * ndl * sh);
    // cool rim light to separate silhouettes from the dusk haze
    float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    color += vec3(0.18, 0.45, 0.58) * rim * 0.28;
    color += vColor * vEmis * 3.1;
    float dist = length(uCamPos - vWorld);
    float fog = 1.0 - exp(-dist * dist * uFogDensity * uFogDensity);
    color = mix(color, uFogColor, clamp(fog, 0.0, 0.9));
    color = color / (color + vec3(0.74)) * 1.82;
    fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  }`;

  const SKY_VS = `#version 300 es
  out vec2 vNdc;
  void main(){
    vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
    vNdc = p * 2.0 - 1.0;
    gl_Position = vec4(vNdc, 0.99999, 1.0);
  }`;

  const SKY_FS = `#version 300 es
  precision highp float;
  in vec2 vNdc;
  uniform vec3 uCamRight;
  uniform vec3 uCamUp;
  uniform vec3 uCamForward;
  uniform float uTanHalf;
  uniform float uAspect;
  uniform vec3 uSunDir;
  out vec4 fragColor;
  void main(){
    vec3 dir = normalize(uCamForward + uCamRight * vNdc.x * uTanHalf * uAspect + uCamUp * vNdc.y * uTanHalf);
    float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 horizon = vec3(0.31, 0.34, 0.34);
    vec3 zenith = vec3(0.035, 0.075, 0.13);
    vec3 low = vec3(0.74, 0.35, 0.14);
    vec3 col = mix(low, horizon, smoothstep(0.34, 0.52, h));
    col = mix(col, zenith, smoothstep(0.50, 0.93, h));
    float sd = max(dot(dir, normalize(uSunDir)), 0.0);
    col += vec3(1.0, 0.52, 0.18) * pow(sd, 12.0) * 0.78;
    col += vec3(1.0, 0.82, 0.55) * pow(sd, 700.0) * 2.8;
    // thin procedural cloud bands near the horizon
    float band = smoothstep(0.52, 0.62, h) * (1.0 - smoothstep(0.74, 0.88, h));
    float cn = sin(dir.x * 13.0 + dir.z * 7.0) * 0.5 + 0.5;
    cn *= sin(dir.x * 31.0 - dir.z * 17.0 + 2.0) * 0.5 + 0.5;
    col += vec3(0.10, 0.11, 0.13) * band * cn * 0.55;
    // faint dust motes / stars high in the sky
    float star = step(0.9993, fract(sin(dot(floor(dir * 260.0), vec3(12.9898,78.233,37.719))) * 43758.5453));
    col += vec3(0.55, 0.72, 0.9) * star * smoothstep(0.55, 0.9, h) * 0.5;
    fragColor = vec4(col, 1.0);
  }`;

  const DEPTH_VS = `#version 300 es
  in vec3 aPos;
  uniform mat4 uLightVP;
  void main(){ gl_Position = uLightVP * vec4(aPos, 1.0); }`;

  const DEPTH_FS = `#version 300 es
  precision highp float;
  out vec4 fragColor;
  void main(){ fragColor = vec4(1.0); }`;

  const UNLIT_VS = `#version 300 es
  in vec3 aPos;
  in vec4 aColor;
  uniform mat4 uVP;
  uniform vec3 uCamPos;
  out vec4 vColor;
  out vec3 vWorld;
  void main(){
    vColor = aColor;
    vWorld = aPos;
    gl_Position = uVP * vec4(aPos, 1.0);
  }`;

  const UNLIT_FS = `#version 300 es
  precision highp float;
  in vec4 vColor;
  in vec3 vWorld;
  uniform vec3 uCamPos;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  out vec4 fragColor;
  void main(){
    float d = length(uCamPos - vWorld);
    float fog = 1.0 - exp(-d * d * uFogDensity * uFogDensity);
    vec3 c = mix(vColor.rgb, uFogColor, clamp(fog, 0.0, 0.85));
    float a = vColor.a * (1.0 - clamp(fog * 0.65, 0.0, 0.8));
    if (a < 0.004) discard;
    fragColor = vec4(c, a);
  }`;

  const VM_VS = `#version 300 es
  in vec3 aPos;
  in vec3 aNormal;
  in vec3 aColor;
  in float aEmissive;
  uniform mat4 uProj;
  out vec3 vNormal;
  out vec3 vColor;
  out float vEmis;
  out vec3 vPos;
  void main(){
    vNormal = aNormal;
    vColor = aColor;
    vEmis = aEmissive;
    vPos = aPos;
    gl_Position = uProj * vec4(aPos, 1.0);
  }`;

  const VM_FS = `#version 300 es
  precision highp float;
  in vec3 vNormal;
  in vec3 vColor;
  in float vEmis;
  in vec3 vPos;
  out vec4 fragColor;
  void main(){
    vec3 N = normalize(vNormal);
    vec3 L = normalize(vec3(-0.35, 0.8, 0.55));
    vec3 V = normalize(-vPos);
    float diff = max(dot(N, L), 0.0);
    float rim = pow(1.0 - max(dot(N, V), 0.0), 2.5);
    vec3 col = vColor * (vec3(0.34, 0.37, 0.42) + vec3(1.05, 0.88, 0.68) * diff);
    col += vec3(0.22, 0.55, 0.64) * rim * 0.22;
    col += vColor * vEmis * 2.4;
    col = col / (col + vec3(0.82)) * 1.55;
    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }`;

  const POST_VS = `#version 300 es
  out vec2 vUv;
  void main(){
    vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
    vUv = p;
    gl_Position = vec4(p * 2.0 - 1.0, 0.999, 1.0);
  }`;

  const POST_FS = `#version 300 es
  precision highp float;
  precision highp sampler2D;
  in vec2 vUv;
  uniform sampler2D uScene;
  uniform sampler2D uDepth;
  uniform mat4 uInvProj;
  uniform mat4 uProj;
  uniform vec2 uRes;
  out vec4 fragColor;

  vec3 viewPos(vec2 uv, float d){
    vec4 c = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    vec4 v = uInvProj * c;
    return v.xyz / v.w;
  }

  void main(){
    vec3 col = texture(uScene, vUv).rgb;

    // high quality: soft bloom around bright neon / muzzle flashes
    vec3 bloom = vec3(0.0);
    float sum = 0.0;
    for (int i = 0; i < 10; i++) {
      float a = float(i) * 0.6283185 + 0.35;
      float r = 1.0 + float(i % 4) * 0.72;
      vec2 off = vec2(cos(a), sin(a)) * uRes * 0.0019 * r;
      vec3 s = texture(uScene, vUv + off).rgb;
      float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
      bloom += s * smoothstep(0.58, 1.05, lum);
      sum += 1.0;
    }
    col += bloom / sum * 0.62;

    // screen-space ray marched reflections on the floor and other upward faces
    float depth = texture(uDepth, vUv).r;
    if (depth < 0.9999) {
      vec3 p = viewPos(vUv, depth);
      vec3 n = cross(dFdx(p), dFdy(p));
      if (dot(n, -p) < 0.0) n = -n;
      n = normalize(n);
      if (n.y > 0.42 && length(p) < 52.0) {
        vec3 V = normalize(p);
        vec3 R = reflect(V, n);
        float t = 0.32;
        float hit = 0.0;
        vec3 refl = col;
        for (int i = 0; i < 22; i++) {
          vec3 rp = p + R * t;
          vec4 clip = uProj * vec4(rp, 1.0);
          if (clip.w < 0.001) break;
          vec2 suv = clip.xy / clip.w * 0.5 + 0.5;
          if (suv.x < 0.01 || suv.x > 0.99 || suv.y < 0.01 || suv.y > 0.99) break;
          float sd = texture(uDepth, suv).r;
          if (sd < 0.9999) {
            vec3 sp = viewPos(suv, sd);
            if (abs(sp.z - rp.z) < 0.55 && abs(sp.y - rp.y) < 1.2) {
              refl = texture(uScene, suv).rgb;
              hit = 1.0;
              break;
            }
          }
          t += 0.38 + t * 0.075;
          if (t > 13.0) break;
        }
        float fres = pow(1.0 - max(dot(n, normalize(-p)), 0.0), 2.0);
        float amount = 0.16 + 0.32 * fres;
        col = mix(col, refl, hit * amount);
      }
    }

    vec2 q = vUv - 0.5;
    float vig = smoothstep(0.80, 0.27, length(q));
    col *= mix(0.83, 1.0, vig);
    col = (col - 0.5) * 1.045 + 0.5;
    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }`;

  function compile(gl, type, src, label) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      console.error('Shader compile error [' + label + ']:\n' + log + '\n' + src);
      throw new Error('Shader compile failed: ' + label + ' — ' + log);
    }
    return sh;
  }

  function program(gl, vs, fs, label) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs, label + '.vs'));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs, label + '.fs'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(p);
      console.error('Program link error [' + label + ']: ' + log);
      throw new Error('Program link failed: ' + label + ' — ' + log);
    }
    return p;
  }

  class Mesh {
    constructor(gl, data, dynamic) {
      this.gl = gl;
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      const make = (arr, loc, size) => {
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, arr, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
        return buf;
      };
      this.posBuf = make(data.pos, 0, 3);
      this.normBuf = make(data.norm, 1, 3);
      this.colBuf = make(data.col, 2, 3);
      this.emisBuf = make(data.emis, 3, 1);
      gl.bindVertexArray(null);
      this.count = data.count || data.pos.length / 3;
      this.caps = {
        pos: data.pos.length,
        norm: data.norm.length,
        col: data.col.length,
        emis: data.emis.length
      };
      this.dynamic = !!dynamic;
    }
    upload(data) {
      const gl = this.gl;
      this.count = data.count || data.pos.length / 3;
      if (!this.count) return;
      gl.bindVertexArray(this.vao);
      const update = (key, buf, arr) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        if (arr.length > this.caps[key]) {
          gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
          this.caps[key] = arr.length;
        } else {
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr);
        }
      };
      update('pos', this.posBuf, data.pos);
      update('norm', this.normBuf, data.norm);
      update('col', this.colBuf, data.col);
      update('emis', this.emisBuf, data.emis);
      gl.bindVertexArray(null);
    }
    draw() {
      if (!this.count) return;
      const gl = this.gl;
      gl.bindVertexArray(this.vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.count);
    }
  }

  class FxMesh {
    constructor(gl, dynamic = true) {
      this.gl = gl;
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      this.buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
      gl.bindVertexArray(null);
      this.count = 0;
      this.cap = 0;
    }
    upload(arr) {
      const gl = this.gl;
      const data = arr instanceof Float32Array ? arr : new Float32Array(arr);
      this.count = data.length / 7;
      if (!this.count) return;
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      if (data.length > this.cap) {
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
        this.cap = data.length;
      } else {
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      }
      gl.bindVertexArray(null);
    }
    draw() {
      if (!this.count) return;
      const gl = this.gl;
      gl.bindVertexArray(this.vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.count);
    }
  }

  /* ---- effect geometry builder ---------------------------------------- */
  class FxBuilder {
    constructor() { this.data = []; }
    addVertex(x, y, z, r, g, b, a) { this.data.push(x, y, z, r, g, b, a); }
    quad(a, b, c, d, ca, cb, cc, cd) {
      const add = (p, col) => this.addVertex(p.x, p.y, p.z, col[0], col[1], col[2], col[3]);
      add(a, ca); add(b, cb); add(c, cc);
      add(a, ca); add(c, cc); add(d, cd);
    }
    billboard(center, w, h, color, right, up, rot = 0) {
      const c = Math.cos(rot), s = Math.sin(rot);
      const rx = right.x * c + up.x * s, ry = right.y * c + up.y * s, rz = right.z * c + up.z * s;
      const ux = -right.x * s + up.x * c, uy = -right.y * s + up.y * c, uz = -right.z * s + up.z * c;
      const hw = w / 2, hh = h / 2;
      this.quad(
        { x: center.x - rx * hw - ux * hh, y: center.y - ry * hw - uy * hh, z: center.z - rz * hw - uz * hh },
        { x: center.x + rx * hw - ux * hh, y: center.y + ry * hw - uy * hh, z: center.z + rz * hw - uz * hh },
        { x: center.x + rx * hw + ux * hh, y: center.y + ry * hw + uy * hh, z: center.z + rz * hw + uz * hh },
        { x: center.x - rx * hw + ux * hh, y: center.y - ry * hw + uy * hh, z: center.z - rz * hw + uz * hh },
        color, color, color, color);
    }
    glow(center, radius, color, right, up, rot = 0) {
      const c = Math.cos(rot), s = Math.sin(rot);
      const rx = right.x * c + up.x * s, ry = right.y * c + up.y * s, rz = right.z * c + up.z * s;
      const ux = -right.x * s + up.x * c, uy = -right.y * s + up.y * c, uz = -right.z * s + up.z * c;
      const edge = [color[0], color[1], color[2], 0];
      const p = (a, b) => ({ x: center.x + rx * radius * a + ux * radius * b, y: center.y + ry * radius * a + uy * radius * b, z: center.z + rz * radius * a + uz * radius * b });
      const ctr = { x: center.x, y: center.y, z: center.z };
      const corners = [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)];
      for (let i = 0; i < 4; i++) {
        const a = corners[i], b = corners[(i + 1) % 4];
        this.addVertex(ctr.x, ctr.y, ctr.z, color[0], color[1], color[2], color[3]);
        this.addVertex(a.x, a.y, a.z, edge[0], edge[1], edge[2], edge[3]);
        this.addVertex(b.x, b.y, b.z, edge[0], edge[1], edge[2], edge[3]);
      }
    }
    tracer(a, b, width, color, camPos, headColor) {
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      const vx = (a.x + b.x) / 2 - camPos.x, vy = (a.y + b.y) / 2 - camPos.y, vz = (a.z + b.z) / 2 - camPos.z;
      let sx = (dy / len) * vz - (dz / len) * vy;
      let sy = (dz / len) * vx - (dx / len) * vx;
      let sz = 0;
      // robust cross product, recomputed properly below
      const ux = dx / len, uy = dy / len, uz = dz / len;
      sx = uy * vz - uz * vy; sy = uz * vx - ux * vz; sz = ux * vy - uy * vx;
      let sl = Math.hypot(sx, sy, sz);
      if (sl < 1e-5) { sx = 1; sy = 0; sz = 0; sl = 1; }
      sx = sx / sl * width; sy = sy / sl * width; sz = sz / sl * width;
      const c1 = headColor || color;
      const c2 = [color[0], color[1], color[2], 0];
      const p1 = { x: a.x + sx, y: a.y + sy, z: a.z + sz };
      const p2 = { x: a.x - sx, y: a.y - sy, z: a.z - sz };
      const p3 = { x: b.x - sx, y: b.y - sy, z: b.z - sz };
      const p4 = { x: b.x + sx, y: b.y + sy, z: b.z + sz };
      this.quad(p1, p2, p3, p4, c1, c1, c2, c2);
    }
    decal(point, nx, ny, nz, size, color, rightHint) {
      let tx, ty, tz;
      if (Math.abs(ny) > 0.7) { tx = 1; ty = 0; tz = 0; }
      else { tx = -nz; ty = 0; tz = nx; }
      let l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
      const c = { x: point.x + nx * 0.025, y: point.y + ny * 0.025, z: point.z + nz * 0.025 };
      const h = size / 2;
      const p = (a, b) => ({ x: c.x + tx * h * a + bx * h * b, y: c.y + ty * h * a + by * h * b, z: c.z + tz * h * a + bz * h * b });
      this.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), color, color, color, color);
    }
    uploadMesh(mesh) { mesh.upload(this.data); return this.data.length; }
    get empty() { return this.data.length === 0; }
  }

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl2', {
        antialias: true, alpha: false, depth: true, stencil: false,
        powerPreference: 'high-performance', preserveDrawingBuffer: false
      });
      if (!gl) throw new Error('WebGL2 is required to play IRON VEIL.');
      this.gl = gl;
      this.worldProg = program(gl, WORLD_VS, WORLD_FS, 'world');
      this.skyProg = program(gl, SKY_VS, SKY_FS, 'sky');
      this.depthProg = program(gl, DEPTH_VS, DEPTH_FS, 'depth');
      this.unlitProg = program(gl, UNLIT_VS, UNLIT_FS, 'unlit');
      this.vmProg = program(gl, VM_VS, VM_FS, 'viewmodel');
      this.postProg = program(gl, POST_VS, POST_FS, 'highpost');

      this.worldU = this.uniforms(this.worldProg, ['uVP', 'uLightVP', 'uCamPos', 'uLightDir', 'uLightColor', 'uAmbientSky', 'uAmbientGround', 'uFogColor', 'uFogDensity', 'uShadowMap', 'uShadowStrength']);
      this.skyU = this.uniforms(this.skyProg, ['uCamRight', 'uCamUp', 'uCamForward', 'uTanHalf', 'uAspect', 'uSunDir']);
      this.depthU = this.uniforms(this.depthProg, ['uLightVP']);
      this.unlitU = this.uniforms(this.unlitProg, ['uVP', 'uCamPos', 'uFogColor', 'uFogDensity']);
      this.vmU = this.uniforms(this.vmProg, ['uProj']);
      this.postU = this.uniforms(this.postProg, ['uScene', 'uDepth', 'uInvProj', 'uProj', 'uRes']);

      this.skyVao = gl.createVertexArray();
      this.postVao = gl.createVertexArray();
      this.sceneFbo = null;
      this.sceneColor = null;
      this.sceneDepth = null;
      this.sceneW = 0;
      this.sceneH = 0;
      this.quality = 'medium';
      this.qualityCfg = { pixelRatio: 1.0, shadowSize: 2048, post: false, shadowStrength: 0.9 };
      this.levelMesh = null;
      this.botMesh = new Mesh(gl, { pos: new Float32Array(0), norm: new Float32Array(0), col: new Float32Array(0), emis: new Float32Array(0), count: 0 }, true);
      this.vmMesh = new Mesh(gl, { pos: new Float32Array(0), norm: new Float32Array(0), col: new Float32Array(0), emis: new Float32Array(0), count: 0 }, true);
      this.fxAdd = new FxMesh(gl);
      this.fxAlpha = new FxMesh(gl);
      this.fxCam = new FxMesh(gl);

      this.time = 0;
      this.width = 1; this.height = 1;
      this.shadowSize = 2048;
      this.setupShadow(2048);
      this.sunDir = V.normalize({ x: -0.42, y: 0.73, z: 0.54 });
      this.lightVP = new Float32Array(16);
      this.view = new Float32Array(16);
      this.proj = new Float32Array(16);
      this.vp = new Float32Array(16);
      this.vmProj = new Float32Array(16);
      this.invProj = new Float32Array(16);
      this.tmp = new Float32Array(16);
      this.camBasis = { forward: { x: 0, y: 0, z: -1 }, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 } };
      this.resize();
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.CULL_FACE);
      gl.clearColor(0.05, 0.08, 0.10, 1);
    }
    uniforms(prog, names) {
      const gl = this.gl, out = {};
      for (const n of names) out[n] = gl.getUniformLocation(prog, n);
      return out;
    }
    setQuality(level) {
      const presets = {
        low: { pixelRatio: 0.68, shadowSize: 1, post: false, shadowStrength: 0.0 },
        medium: { pixelRatio: 1.0, shadowSize: 2048, post: false, shadowStrength: 0.9 },
        high: { pixelRatio: 1.22, shadowSize: 4096, post: true, shadowStrength: 1.0 }
      };
      this.quality = presets[level] ? level : 'medium';
      this.qualityCfg = presets[this.quality];
      this.setupShadow(this.qualityCfg.shadowSize);
      this.resize(true);
    }
    setupShadow(size) {
      const gl = this.gl;
      if (this.shadowFbo) gl.deleteFramebuffer(this.shadowFbo);
      if (this.shadowTex) gl.deleteTexture(this.shadowTex);
      this.shadowSize = Math.min(size, this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE));
      const px = Math.max(1, this.shadowSize);
      this.shadowTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, px, px, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.shadowFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (status !== gl.FRAMEBUFFER_COMPLETE) console.warn('Shadow framebuffer incomplete:', status);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    setLevel(data) {
      this.levelMesh = new Mesh(this.gl, data, false);
    }
    resize(force = false) {
      const baseDpr = Math.min(window.devicePixelRatio || 1, 1.75);
      const dpr = Math.min(baseDpr * this.qualityCfg.pixelRatio, 1.9);
      const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
      const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
      if (w === this.canvas.width && h === this.canvas.height && !force) return;
      this.canvas.width = w; this.canvas.height = h;
      this.width = w; this.height = h;
      this.gl.viewport(0, 0, w, h);
      if (this.qualityCfg.post) this.ensurePostFBO();
    }
    ensurePostFBO() {
      if (!this.qualityCfg.post) return;
      if (this.sceneFbo && this.sceneW === this.width && this.sceneH === this.height) return;
      const gl = this.gl;
      if (this.sceneFbo) gl.deleteFramebuffer(this.sceneFbo);
      if (this.sceneColor) gl.deleteTexture(this.sceneColor);
      if (this.sceneDepth) gl.deleteTexture(this.sceneDepth);
      this.sceneW = this.width; this.sceneH = this.height;
      this.sceneColor = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.sceneColor);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.width, this.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.sceneDepth = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.sceneDepth);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, this.width, this.height, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.sceneFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.sceneColor, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.sceneDepth, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (status !== gl.FRAMEBUFFER_COMPLETE) console.warn('Post framebuffer incomplete:', status);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    computeMatrices(cam) {
      const p = cam.pos;
      const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
      const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
      const forward = { x: sy * cp, y: sp, z: -cy * cp };
      let right = { x: cy, y: 0, z: sy };
      let up = { x: 0, y: 1, z: 0 };
      if (cam.roll) {
        const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
        const r2 = { x: right.x * cr + up.x * sr, y: right.y * cr + up.y * sr, z: right.z * cr + up.z * sr };
        const u2 = { x: up.x * cr - right.x * sr, y: up.y * cr - right.y * sr, z: up.z * cr - right.z * sr };
        right = r2; up = u2;
      }
      this.camBasis = { forward, right, up };
      const target = { x: p.x + forward.x, y: p.y + forward.y, z: p.z + forward.z };
      M4.lookAt(this.view, p, target, up);
      M4.perspective(this.proj, cam.fov * Math.PI / 180, this.width / this.height, 0.08, 190);
      M4.multiply(this.vp, this.proj, this.view);
      M4.invert(this.invProj, this.proj);
      this.cam = cam;
      this.aspect = this.width / this.height;
      // sun shadow camera
      const center = { x: 0, y: 0, z: 0 };
      const lightPos = { x: center.x + this.sunDir.x * 70, y: center.y + this.sunDir.y * 70, z: center.z + this.sunDir.z * 70 };
      M4.lookAt(this.tmp, lightPos, center, { x: 0, y: 1, z: 0 });
      const op = new Float32Array(16);
      M4.ortho(op, -43, 43, -38, 38, 8, 160);
      M4.multiply(this.lightVP, op, this.tmp);
    }
    drawShadow() {
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
      gl.viewport(0, 0, this.shadowSize, this.shadowSize);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.colorMask(false, false, false, false);
      gl.useProgram(this.depthProg);
      gl.uniformMatrix4fv(this.depthU.uLightVP, false, this.lightVP);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(2.0, 4.0);
      if (this.levelMesh) this.levelMesh.draw();
      if (this.botMesh) this.botMesh.draw();
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.colorMask(true, true, true, true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.width, this.height);
    }
    drawViewModel() {
      const gl = this.gl;
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.vmProg);
      M4.perspective(this.vmProj, this.cam.fov * Math.PI / 180, this.aspect, 0.01, 10);
      gl.uniformMatrix4fv(this.vmU.uProj, false, this.vmProj);
      this.vmMesh.draw();

      if (this.fxCam.count) {
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.depthMask(false);
        gl.useProgram(this.unlitProg);
        gl.uniformMatrix4fv(this.unlitU.uVP, false, this.vmProj);
        gl.uniform3f(this.unlitU.uCamPos, 0, 0, 0);
        gl.uniform1f(this.unlitU.uFogDensity, 0);
        this.fxCam.draw();
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.enable(gl.DEPTH_TEST);
      }
    }
    compositeHigh() {
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.width, this.height);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.useProgram(this.postProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneColor);
      gl.uniform1i(this.postU.uScene, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneDepth);
      gl.uniform1i(this.postU.uDepth, 1);
      gl.uniformMatrix4fv(this.postU.uInvProj, false, this.invProj);
      gl.uniformMatrix4fv(this.postU.uProj, false, this.proj);
      gl.uniform2f(this.postU.uRes, this.width, this.height);
      gl.bindVertexArray(this.postVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE0);
      gl.enable(gl.DEPTH_TEST);
    }
    render(scene) {
      const gl = this.gl;
      this.resize();
      const camera = scene.camera;
      this.computeMatrices(camera);
      if (scene.botData) this.botMesh.upload(scene.botData);
      if (scene.vmData) this.vmMesh.upload(scene.vmData);
      if (scene.fxAdd) this.fxAdd.upload(scene.fxAdd);
      if (scene.fxAlpha) this.fxAlpha.upload(scene.fxAlpha);
      if (scene.fxCam) this.fxCam.upload(scene.fxCam);

      if (scene.shadows !== false && this.qualityCfg.shadowSize > 1) this.drawShadow();

      const high = this.qualityCfg.post;
      if (high) {
        this.ensurePostFBO();
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
      } else {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      gl.viewport(0, 0, this.width, this.height);
      gl.clearColor(0.075, 0.11, 0.135, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // sky
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.useProgram(this.skyProg);
      gl.bindVertexArray(this.skyVao);
      const b = this.camBasis;
      gl.uniform3f(this.skyU.uCamRight, b.right.x, b.right.y, b.right.z);
      gl.uniform3f(this.skyU.uCamUp, b.up.x, b.up.y, b.up.z);
      gl.uniform3f(this.skyU.uCamForward, b.forward.x, b.forward.y, b.forward.z);
      gl.uniform1f(this.skyU.uTanHalf, Math.tan(camera.fov * Math.PI / 360));
      gl.uniform1f(this.skyU.uAspect, this.aspect);
      gl.uniform3f(this.skyU.uSunDir, this.sunDir.x, this.sunDir.y, this.sunDir.z);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST);

      // world
      gl.useProgram(this.worldProg);
      gl.uniformMatrix4fv(this.worldU.uVP, false, this.vp);
      gl.uniformMatrix4fv(this.worldU.uLightVP, false, this.lightVP);
      gl.uniform3f(this.worldU.uCamPos, camera.pos.x, camera.pos.y, camera.pos.z);
      gl.uniform3f(this.worldU.uLightDir, this.sunDir.x, this.sunDir.y, this.sunDir.z);
      gl.uniform3f(this.worldU.uLightColor, this.quality === 'high' ? 1.5 : 1.42, 1.0, 0.68);
      gl.uniform3f(this.worldU.uAmbientSky, 0.36, 0.43, 0.50);
      gl.uniform3f(this.worldU.uAmbientGround, 0.13, 0.145, 0.17);
      gl.uniform3f(this.worldU.uFogColor, 0.16, 0.215, 0.26);
      gl.uniform1f(this.worldU.uFogDensity, 0.0078);
      gl.uniform1f(this.worldU.uShadowStrength, this.qualityCfg.shadowStrength);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
      gl.uniform1i(this.worldU.uShadowMap, 0);
      if (this.levelMesh) this.levelMesh.draw();
      if (this.botMesh.count) this.botMesh.draw();

      // decals / smoke / soft alpha effects
      gl.useProgram(this.unlitProg);
      gl.uniformMatrix4fv(this.unlitU.uVP, false, this.vp);
      gl.uniform3f(this.unlitU.uCamPos, camera.pos.x, camera.pos.y, camera.pos.z);
      gl.uniform3f(this.unlitU.uFogColor, 0.16, 0.215, 0.26);
      gl.uniform1f(this.unlitU.uFogDensity, 0.0078);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      this.fxAlpha.draw();
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      this.fxAdd.draw();
      gl.depthMask(true);
      gl.disable(gl.BLEND);

      if (high) this.compositeHigh();

      // first person weapon (drawn after the reflection/bloom pass)
      this.drawViewModel();
      gl.bindVertexArray(null);
    }
  }

  window.IV.Renderer = Renderer;
  window.IV.FxBuilder = FxBuilder;
})();
