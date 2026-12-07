/**
 * Lightweight WebGL "ink in water" fluid simulation.
 *
 * Stable-fluids approach (advection → vorticity → pressure projection), run on
 * a small grid for velocity and a larger grid for the coloured dye. Pointer and
 * touch movement inject soft palette-coloured dye that swirls, diffuses and
 * fades back into the background.
 *
 * createFluidSimulation(canvas, options) → { destroy } | null (unsupported)
 */

const DEFAULTS = {
  simResolution: 112,
  dyeResolution: 640,
  mobileDyeResolution: 384,
  maxPixelRatio: 1.5,
  pressureIterations: 18,
  curl: 4,
  splatRadius: 0.32, // percent of the shortest side
  splatForce: 4200,
  velocityDissipation: 1.6,
  densityDissipation: 0.6,
  dyeIntensity: 0.2,
  displayStrength: 2.4,
  background: [0.98, 0.973, 0.957], // #FAF8F4
  palette: [
    [0.043, 0.518, 0.706], // ocean blue  #0B84B4
    [0.184, 0.78, 0.639], // mint teal   #2FC7A3
    [1.0, 0.847, 0.302], // sunshine    #FFD84D
  ],
  introSplats: true,
  // "ink"   → pigment that softly darkens a light background
  // "light" → translucent glow over a coloured CSS background (hero, panels)
  // "tint"  → colours mix like light (additive) and are laid over the
  //           background at low strength: overlaps get lighter, never darker
  //           or muddy (splash)
  mode: "ink",
  maxAlpha: 0.32,
  interactive: true,
  eventTarget: null, // element that receives pointer input (defaults to canvas)
  ambient: false, // gentle automatic drift when nobody is interacting
  ambientInterval: 2600,
};

/* ------------------------------------------------------------------ shaders */

const BASE_VERTEX = `
precision highp float;
attribute vec2 aPosition;
varying vec2 vUv;
varying vec2 vL;
varying vec2 vR;
varying vec2 vT;
varying vec2 vB;
uniform vec2 texelSize;
void main () {
  vUv = aPosition * 0.5 + 0.5;
  vL = vUv - vec2(texelSize.x, 0.0);
  vR = vUv + vec2(texelSize.x, 0.0);
  vT = vUv + vec2(0.0, texelSize.y);
  vB = vUv - vec2(0.0, texelSize.y);
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

const HEADER = `
precision highp float;
precision mediump sampler2D;
varying vec2 vUv;
varying vec2 vL;
varying vec2 vR;
varying vec2 vT;
varying vec2 vB;
`;

const CLEAR_SHADER = `${HEADER}
uniform sampler2D uTexture;
uniform float value;
void main () {
  gl_FragColor = value * texture2D(uTexture, vUv);
}`;

const SPLAT_SHADER = `${HEADER}
uniform sampler2D uTarget;
uniform float aspectRatio;
uniform vec3 color;
uniform vec2 point;
uniform float radius;
void main () {
  vec2 p = vUv - point.xy;
  p.x *= aspectRatio;
  vec3 splat = exp(-dot(p, p) / radius) * color;
  vec3 base = texture2D(uTarget, vUv).xyz;
  gl_FragColor = vec4(base + splat, 1.0);
}`;

const ADVECTION_SHADER = `${HEADER}
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform vec2 texelSize;
uniform vec2 dyeTexelSize;
uniform float dt;
uniform float dissipation;

vec4 bilerp (sampler2D sam, vec2 uv, vec2 tsize) {
  vec2 st = uv / tsize - 0.5;
  vec2 iuv = floor(st);
  vec2 fuv = fract(st);
  vec4 a = texture2D(sam, (iuv + vec2(0.5, 0.5)) * tsize);
  vec4 b = texture2D(sam, (iuv + vec2(1.5, 0.5)) * tsize);
  vec4 c = texture2D(sam, (iuv + vec2(0.5, 1.5)) * tsize);
  vec4 d = texture2D(sam, (iuv + vec2(1.5, 1.5)) * tsize);
  return mix(mix(a, b, fuv.x), mix(c, d, fuv.x), fuv.y);
}

void main () {
#ifdef MANUAL_FILTERING
  vec2 coord = vUv - dt * bilerp(uVelocity, vUv, texelSize).xy * texelSize;
  vec4 result = bilerp(uSource, coord, dyeTexelSize);
#else
  vec2 coord = vUv - dt * texture2D(uVelocity, vUv).xy * texelSize;
  vec4 result = texture2D(uSource, coord);
#endif
  float decay = 1.0 + dissipation * dt;
  gl_FragColor = result / decay;
}`;

const DIVERGENCE_SHADER = `${HEADER}
uniform sampler2D uVelocity;
void main () {
  float L = texture2D(uVelocity, vL).x;
  float R = texture2D(uVelocity, vR).x;
  float T = texture2D(uVelocity, vT).y;
  float B = texture2D(uVelocity, vB).y;
  vec2 C = texture2D(uVelocity, vUv).xy;
  if (vL.x < 0.0) { L = -C.x; }
  if (vR.x > 1.0) { R = -C.x; }
  if (vT.y > 1.0) { T = -C.y; }
  if (vB.y < 0.0) { B = -C.y; }
  float div = 0.5 * (R - L + T - B);
  gl_FragColor = vec4(div, 0.0, 0.0, 1.0);
}`;

const CURL_SHADER = `${HEADER}
uniform sampler2D uVelocity;
void main () {
  float L = texture2D(uVelocity, vL).y;
  float R = texture2D(uVelocity, vR).y;
  float T = texture2D(uVelocity, vT).x;
  float B = texture2D(uVelocity, vB).x;
  float vorticity = R - L - T + B;
  gl_FragColor = vec4(0.5 * vorticity, 0.0, 0.0, 1.0);
}`;

const VORTICITY_SHADER = `${HEADER}
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform float curl;
uniform float dt;
void main () {
  float L = texture2D(uCurl, vL).x;
  float R = texture2D(uCurl, vR).x;
  float T = texture2D(uCurl, vT).x;
  float B = texture2D(uCurl, vB).x;
  float C = texture2D(uCurl, vUv).x;
  vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  force /= length(force) + 0.0001;
  force *= curl * C;
  force.y *= -1.0;
  vec2 velocity = texture2D(uVelocity, vUv).xy;
  velocity += force * dt;
  velocity = min(max(velocity, -1000.0), 1000.0);
  gl_FragColor = vec4(velocity, 0.0, 1.0);
}`;

const PRESSURE_SHADER = `${HEADER}
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
void main () {
  float L = texture2D(uPressure, vL).x;
  float R = texture2D(uPressure, vR).x;
  float T = texture2D(uPressure, vT).x;
  float B = texture2D(uPressure, vB).x;
  float divergence = texture2D(uDivergence, vUv).x;
  float pressure = (L + R + B + T - divergence) * 0.25;
  gl_FragColor = vec4(pressure, 0.0, 0.0, 1.0);
}`;

const GRADIENT_SUBTRACT_SHADER = `${HEADER}
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
void main () {
  float L = texture2D(uPressure, vL).x;
  float R = texture2D(uPressure, vR).x;
  float T = texture2D(uPressure, vT).x;
  float B = texture2D(uPressure, vB).x;
  vec2 velocity = texture2D(uVelocity, vUv).xy;
  velocity.xy -= vec2(R - L, T - B);
  gl_FragColor = vec4(velocity, 0.0, 1.0);
}`;

// Light compositing for coloured backgrounds: outputs premultiplied colour
// with a soft, capped alpha so the CSS gradient underneath shows through.
const DISPLAY_LIGHT_SHADER = `${HEADER}
uniform sampler2D uTexture;
uniform float uStrength;
uniform float uMaxAlpha;
void main () {
  vec3 c = max(texture2D(uTexture, vUv).rgb, vec3(0.0));
  float m = max(c.r, max(c.g, c.b));
  vec3 hue = c / max(m, 0.0001);
  float a = (1.0 - exp(-m * uStrength)) * uMaxAlpha;
  gl_FragColor = vec4(hue * a, a);
}`;

// Light-style compositing on an opaque background. Dyes add up like light,
// so yellow over blue becomes a pale mint, never olive; the result is
// lifted toward white and mixed over the ivory at low strength.
const DISPLAY_TINT_SHADER = `${HEADER}
uniform sampler2D uTexture;
uniform vec3 uBackground;
uniform float uStrength;
uniform float uMaxAlpha;
uniform float uLift;
void main () {
  vec3 c = max(texture2D(uTexture, vUv).rgb, vec3(0.0));
  float m = max(c.r, max(c.g, c.b));
  vec3 hue = mix(c / max(m, 0.0001), vec3(1.0), uLift);
  float a = (1.0 - exp(-m * uStrength)) * uMaxAlpha;
  gl_FragColor = vec4(mix(uBackground, hue, a), 1.0);
}`;

// Watercolour compositing: the dye stores how much light each ink absorbs
// (1 - ink colour), so washes stay true to the palette and only ever darken
// the ivory paper softly, like pigment in water.
const DISPLAY_SHADER = `${HEADER}
uniform sampler2D uTexture;
uniform vec3 uBackground;
uniform float uStrength;
void main () {
  vec3 absorb = max(texture2D(uTexture, vUv).rgb, vec3(0.0));
  vec3 color = uBackground * exp(-absorb * uStrength);
  gl_FragColor = vec4(color, 1.0);
}`;

/* ------------------------------------------------------------- GL helpers */

function getContext(canvas, transparent) {
  const params = {
    alpha: Boolean(transparent),
    premultipliedAlpha: true,
    depth: false,
    stencil: false,
    antialias: false,
    preserveDrawingBuffer: false,
    powerPreference: "low-power",
  };

  let gl = canvas.getContext("webgl2", params);
  const isWebGL2 = Boolean(gl);
  if (!gl) gl = canvas.getContext("webgl", params) || canvas.getContext("experimental-webgl", params);
  if (!gl) return null;

  let halfFloatType;
  let supportLinear;
  if (isWebGL2) {
    if (!gl.getExtension("EXT_color_buffer_float")) return null;
    halfFloatType = gl.HALF_FLOAT;
    supportLinear = Boolean(gl.getExtension("OES_texture_float_linear"));
  } else {
    const halfFloat = gl.getExtension("OES_texture_half_float");
    if (!halfFloat) return null;
    halfFloatType = halfFloat.HALF_FLOAT_OES;
    supportLinear = Boolean(gl.getExtension("OES_texture_half_float_linear"));
  }

  const formats = isWebGL2
    ? {
        rgba: findFormat(gl, gl.RGBA16F, gl.RGBA, halfFloatType),
        rg: findFormat(gl, gl.RG16F, gl.RG, halfFloatType),
        r: findFormat(gl, gl.R16F, gl.RED, halfFloatType),
      }
    : {
        rgba: findFormat(gl, gl.RGBA, gl.RGBA, halfFloatType),
        rg: findFormat(gl, gl.RGBA, gl.RGBA, halfFloatType),
        r: findFormat(gl, gl.RGBA, gl.RGBA, halfFloatType),
      };

  if (!formats.rgba || !formats.rg || !formats.r) return null;

  return { gl, isWebGL2, halfFloatType, supportLinear, formats };
}

function supportsRenderTexture(gl, internalFormat, format, type) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, 4, 4, 0, format, type, null);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fbo);
  gl.deleteTexture(texture);
  return ok;
}

function findFormat(gl, internalFormat, format, type) {
  if (supportsRenderTexture(gl, internalFormat, format, type)) return { internalFormat, format };
  // Fall back to wider formats (WebGL2 only).
  if (internalFormat === gl.R16F) return findFormat(gl, gl.RG16F, gl.RG, type);
  if (internalFormat === gl.RG16F) return findFormat(gl, gl.RGBA16F, gl.RGBA, type);
  return null;
}

function compileShader(gl, type, source, defines = []) {
  const shader = gl.createShader(type);
  const prefix = defines.map((name) => `#define ${name}\n`).join("");
  gl.shaderSource(shader, prefix + source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Fluid shader failed to compile: ${log}`);
  }
  return shader;
}

function createProgram(gl, vertexShader, fragmentSource, defines) {
  const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource, defines);
  const program = gl.createProgram();
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.bindAttribLocation(program, 0, "aPosition");
  gl.linkProgram(program);
  gl.deleteShader(fragmentShader);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`Fluid program failed to link: ${log}`);
  }

  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i += 1) {
    const name = gl.getActiveUniform(program, i).name;
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return { program, uniforms };
}

/* ---------------------------------------------------------------- engine */

export function createFluidSimulation(canvas, userOptions = {}) {
  const options = { ...DEFAULTS, ...userOptions };
  let context;
  try {
    context = getContext(canvas, options.mode === "light");
  } catch {
    context = null;
  }
  if (!context) return null;

  const { gl, halfFloatType, supportLinear, formats } = context;
  const isMobile = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const dyeResolution = isMobile ? options.mobileDyeResolution : options.dyeResolution;

  let programs;
  let baseVertex;
  const resources = { textures: [], framebuffers: [] };

  try {
    baseVertex = compileShader(gl, gl.VERTEX_SHADER, BASE_VERTEX);
    const filtering = supportLinear ? [] : ["MANUAL_FILTERING"];
    programs = {
      clear: createProgram(gl, baseVertex, CLEAR_SHADER),
      splat: createProgram(gl, baseVertex, SPLAT_SHADER),
      advection: createProgram(gl, baseVertex, ADVECTION_SHADER, filtering),
      divergence: createProgram(gl, baseVertex, DIVERGENCE_SHADER),
      curl: createProgram(gl, baseVertex, CURL_SHADER),
      vorticity: createProgram(gl, baseVertex, VORTICITY_SHADER),
      pressure: createProgram(gl, baseVertex, PRESSURE_SHADER),
      gradientSubtract: createProgram(gl, baseVertex, GRADIENT_SUBTRACT_SHADER),
      display: createProgram(
        gl,
        baseVertex,
        options.mode === "light"
          ? DISPLAY_LIGHT_SHADER
          : options.mode === "tint"
            ? DISPLAY_TINT_SHADER
            : DISPLAY_SHADER
      ),
    };
  } catch {
    return null;
  }

  // Full-screen quad
  const vertexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), gl.STATIC_DRAW);
  const indexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(0);

  function blit(target) {
    if (target) {
      gl.viewport(0, 0, target.width, target.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    } else {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }

  function createFBO(width, height, format, filter) {
    gl.activeTexture(gl.TEXTURE0);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, format.internalFormat, width, height, 0, format.format, halfFloatType, null);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    resources.textures.push(texture);
    resources.framebuffers.push(fbo);

    return {
      texture,
      fbo,
      width,
      height,
      texelSizeX: 1 / width,
      texelSizeY: 1 / height,
      attach(id) {
        gl.activeTexture(gl.TEXTURE0 + id);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        return id;
      },
    };
  }

  function createDoubleFBO(width, height, format, filter) {
    let read = createFBO(width, height, format, filter);
    let write = createFBO(width, height, format, filter);
    return {
      width,
      height,
      texelSizeX: read.texelSizeX,
      texelSizeY: read.texelSizeY,
      get read() {
        return read;
      },
      get write() {
        return write;
      },
      swap() {
        const temp = read;
        read = write;
        write = temp;
      },
    };
  }

  function getResolution(resolution) {
    let aspect = gl.drawingBufferWidth / gl.drawingBufferHeight;
    if (aspect < 1) aspect = 1 / aspect;
    const min = Math.round(resolution);
    const max = Math.round(resolution * aspect);
    return gl.drawingBufferWidth > gl.drawingBufferHeight
      ? { width: max, height: min }
      : { width: min, height: max };
  }

  function freeTargets() {
    resources.framebuffers.forEach((fbo) => gl.deleteFramebuffer(fbo));
    resources.textures.forEach((texture) => gl.deleteTexture(texture));
    resources.framebuffers = [];
    resources.textures = [];
  }

  let velocity;
  let dye;
  let divergence;
  let curl;
  let pressure;

  function initTargets() {
    freeTargets();
    const filter = supportLinear ? gl.LINEAR : gl.NEAREST;
    const sim = getResolution(options.simResolution);
    const dyeRes = getResolution(dyeResolution);
    dye = createDoubleFBO(dyeRes.width, dyeRes.height, formats.rgba, filter);
    velocity = createDoubleFBO(sim.width, sim.height, formats.rg, filter);
    divergence = createFBO(sim.width, sim.height, formats.r, gl.NEAREST);
    curl = createFBO(sim.width, sim.height, formats.r, gl.NEAREST);
    pressure = createDoubleFBO(sim.width, sim.height, formats.r, gl.NEAREST);
  }

  function resizeCanvas() {
    const ratio = Math.min(window.devicePixelRatio || 1, options.maxPixelRatio);
    const width = Math.max(1, Math.floor(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.floor(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      return true;
    }
    return false;
  }

  resizeCanvas();
  initTargets();

  /* ------------------------------------------------------------ physics */

  function correctRadius(radius) {
    const aspect = canvas.width / canvas.height;
    return aspect > 1 ? radius * aspect : radius;
  }

  function splat(x, y, dx, dy, color, radiusScale = 1) {
    const { program, uniforms } = programs.splat;
    gl.useProgram(program);
    gl.uniform1i(uniforms.uTarget, velocity.read.attach(0));
    gl.uniform1f(uniforms.aspectRatio, canvas.width / canvas.height);
    gl.uniform2f(uniforms.point, x, y);
    gl.uniform3f(uniforms.color, dx, dy, 0);
    gl.uniform1f(uniforms.radius, correctRadius((options.splatRadius / 100) * radiusScale));
    blit(velocity.write);
    velocity.swap();

    gl.uniform1i(uniforms.uTarget, dye.read.attach(0));
    gl.uniform3f(uniforms.color, color[0], color[1], color[2]);
    blit(dye.write);
    dye.swap();
  }

  function step(dt) {
    gl.disable(gl.BLEND);

    let p = programs.curl;
    gl.useProgram(p.program);
    gl.uniform2f(p.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(p.uniforms.uVelocity, velocity.read.attach(0));
    blit(curl);

    p = programs.vorticity;
    gl.useProgram(p.program);
    gl.uniform2f(p.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(p.uniforms.uVelocity, velocity.read.attach(0));
    gl.uniform1i(p.uniforms.uCurl, curl.attach(1));
    gl.uniform1f(p.uniforms.curl, options.curl);
    gl.uniform1f(p.uniforms.dt, dt);
    blit(velocity.write);
    velocity.swap();

    p = programs.divergence;
    gl.useProgram(p.program);
    gl.uniform2f(p.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(p.uniforms.uVelocity, velocity.read.attach(0));
    blit(divergence);

    p = programs.clear;
    gl.useProgram(p.program);
    gl.uniform1i(p.uniforms.uTexture, pressure.read.attach(0));
    gl.uniform1f(p.uniforms.value, 0.8);
    blit(pressure.write);
    pressure.swap();

    p = programs.pressure;
    gl.useProgram(p.program);
    gl.uniform2f(p.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(p.uniforms.uDivergence, divergence.attach(0));
    for (let i = 0; i < options.pressureIterations; i += 1) {
      gl.uniform1i(p.uniforms.uPressure, pressure.read.attach(1));
      blit(pressure.write);
      pressure.swap();
    }

    p = programs.gradientSubtract;
    gl.useProgram(p.program);
    gl.uniform2f(p.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(p.uniforms.uPressure, pressure.read.attach(0));
    gl.uniform1i(p.uniforms.uVelocity, velocity.read.attach(1));
    blit(velocity.write);
    velocity.swap();

    p = programs.advection;
    gl.useProgram(p.program);
    gl.uniform2f(p.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    if (!supportLinear) {
      gl.uniform2f(p.uniforms.dyeTexelSize, velocity.texelSizeX, velocity.texelSizeY);
    }
    const velocityId = velocity.read.attach(0);
    gl.uniform1i(p.uniforms.uVelocity, velocityId);
    gl.uniform1i(p.uniforms.uSource, velocityId);
    gl.uniform1f(p.uniforms.dt, dt);
    gl.uniform1f(p.uniforms.dissipation, options.velocityDissipation);
    blit(velocity.write);
    velocity.swap();

    if (!supportLinear) {
      gl.uniform2f(p.uniforms.dyeTexelSize, dye.texelSizeX, dye.texelSizeY);
    }
    gl.uniform1i(p.uniforms.uVelocity, velocity.read.attach(0));
    gl.uniform1i(p.uniforms.uSource, dye.read.attach(1));
    gl.uniform1f(p.uniforms.dissipation, options.densityDissipation);
    blit(dye.write);
    dye.swap();
  }

  function render() {
    const { program, uniforms } = programs.display;
    gl.useProgram(program);
    gl.uniform1i(uniforms.uTexture, dye.read.attach(0));
    if (options.mode === "light") {
      gl.uniform1f(uniforms.uMaxAlpha, options.maxAlpha);
    } else if (options.mode === "tint") {
      gl.uniform3f(uniforms.uBackground, ...options.background);
      gl.uniform1f(uniforms.uMaxAlpha, options.maxAlpha);
      gl.uniform1f(uniforms.uLift, options.lift ?? 0.15);
    } else {
      gl.uniform3f(uniforms.uBackground, ...options.background);
    }
    gl.uniform1f(uniforms.uStrength, options.displayStrength);
    blit(null);
  }

  /* ------------------------------------------------------------ colour */

  // Each palette colour becomes an "ink" defined by the light it absorbs.
  // An optional 4th value per palette entry scales that colour's strength.
  const inks =
    options.mode === "light" || options.mode === "tint"
      ? options.palette.map(([r, g, b, w = 1]) => [r * w, g * w, b * w])
      : options.palette.map(([r, g, b]) => [1 - r, 1 - g, 1 - b]);
  const startTime = performance.now();
  function paletteColor(scale = 1) {
    const palette = inks;
    const t = ((performance.now() - startTime) / 1600) % palette.length;
    const i = Math.floor(t);
    const f = t - i;
    const a = palette[i];
    const b = palette[(i + 1) % palette.length];
    const k = options.dyeIntensity * scale;
    return [
      (a[0] + (b[0] - a[0]) * f) * k,
      (a[1] + (b[1] - a[1]) * f) * k,
      (a[2] + (b[2] - a[2]) * f) * k,
    ];
  }

  /* ------------------------------------------------------------ input */

  const pointer = { x: 0, y: 0, active: false };
  const queue = [];

  function toUv(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / Math.max(rect.width, 1),
      y: 1 - (event.clientY - rect.top) / Math.max(rect.height, 1),
    };
  }

  function handlePointerMove(event) {
    const { x, y } = toUv(event);
    if (!pointer.active) {
      pointer.x = x;
      pointer.y = y;
      pointer.active = true;
      return;
    }
    const aspect = canvas.width / canvas.height;
    let dx = x - pointer.x;
    let dy = y - pointer.y;
    if (aspect < 1) dx *= aspect;
    else dy /= aspect;
    pointer.x = x;
    pointer.y = y;
    if (Math.abs(dx) + Math.abs(dy) < 0.00001) return;
    // Clamp big jumps (fast flicks, sparse touch events) so the ink swirls
    // softly instead of tearing into grainy turbulence.
    const length = Math.hypot(dx, dy);
    const maxStep = 0.025;
    if (length > maxStep) {
      dx = (dx / length) * maxStep;
      dy = (dy / length) * maxStep;
    }
    queue.push({ x, y, dx: dx * options.splatForce, dy: dy * options.splatForce, color: paletteColor() });
  }

  function handlePointerDown(event) {
    const { x, y } = toUv(event);
    pointer.x = x;
    pointer.y = y;
    pointer.active = true;
    const angle = Math.random() * Math.PI * 2;
    queue.push({
      x,
      y,
      dx: Math.cos(angle) * 90,
      dy: Math.sin(angle) * 90,
      color: paletteColor(0.9),
      radius: 1.3,
    });
  }

  function handlePointerLeave() {
    pointer.active = false;
  }

  const inputTarget = options.eventTarget || canvas;
  if (options.interactive) {
    inputTarget.addEventListener("pointermove", handlePointerMove, { passive: true });
    inputTarget.addEventListener("pointerdown", handlePointerDown, { passive: true });
    inputTarget.addEventListener("pointerleave", handlePointerLeave);
    inputTarget.addEventListener("pointercancel", handlePointerLeave);
  }

  if (options.introSplats) {
    // A couple of very soft washes so the surface feels alive before any input.
    const intro = [
      { x: 0.32, y: 0.62, dx: 220, dy: -60, c: 0 },
      { x: 0.7, y: 0.4, dx: -180, dy: 90, c: 1 },
      { x: 0.55, y: 0.75, dx: 40, dy: -160, c: 2 },
    ];
    intro.forEach((item) => {
      const base = inks[item.c];
      const k = options.dyeIntensity * 0.9;
      queue.push({ x: item.x, y: item.y, dx: item.dx, dy: item.dy, color: base.map((v) => v * k), radius: 2.2 });
    });
  }

  /* ------------------------------------------------------------ loop */

  let frame = 0;
  let lastTime = performance.now();
  let running = false;
  let destroyed = false;
  let onScreen = true;
  let lastAmbient = performance.now() - options.ambientInterval + 500;

  function ambientSplat(now) {
    if (!options.ambient || now - lastAmbient < options.ambientInterval) return;
    lastAmbient = now;
    const angle = Math.random() * Math.PI * 2;
    queue.push({
      x: 0.15 + Math.random() * 0.7,
      y: 0.15 + Math.random() * 0.7,
      dx: Math.cos(angle) * 120,
      dy: Math.sin(angle) * 120,
      color: paletteColor(0.8),
      radius: 2.4,
    });
  }

  function tick(now) {
    if (!running) return;
    const dt = Math.min((now - lastTime) / 1000, 1 / 30);
    lastTime = now;

    if (resizeCanvas()) initTargets();

    ambientSplat(now);
    while (queue.length) {
      const s = queue.shift();
      splat(s.x, s.y, s.dx, s.dy, s.color, s.radius || 1);
    }

    step(dt);
    render();
    frame = requestAnimationFrame(tick);
  }

  function start() {
    if (running || destroyed || !onScreen || document.hidden) return;
    running = true;
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(frame);
  }

  function handleVisibility() {
    if (document.hidden) stop();
    else start();
  }

  function handleContextLost(event) {
    event.preventDefault();
    stop();
  }

  document.addEventListener("visibilitychange", handleVisibility);
  canvas.addEventListener("webglcontextlost", handleContextLost);

  // Pause while the canvas is scrolled out of view.
  const observer =
    typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver((entries) => {
          onScreen = entries.some((entry) => entry.isIntersecting);
          if (onScreen) start();
          else stop();
        })
      : null;
  observer?.observe(canvas);

  render();
  if (!document.hidden) start();

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stop();
      document.removeEventListener("visibilitychange", handleVisibility);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      observer?.disconnect();
      inputTarget.removeEventListener("pointermove", handlePointerMove);
      inputTarget.removeEventListener("pointerdown", handlePointerDown);
      inputTarget.removeEventListener("pointerleave", handlePointerLeave);
      inputTarget.removeEventListener("pointercancel", handlePointerLeave);
      try {
        freeTargets();
        Object.values(programs).forEach(({ program }) => gl.deleteProgram(program));
        gl.deleteShader(baseVertex);
        gl.deleteBuffer(vertexBuffer);
        gl.deleteBuffer(indexBuffer);
        // Only drop the context when the canvas has really left the page.
        // (React's development double-mount reuses the same canvas.)
        if (!canvas.isConnected) gl.getExtension("WEBGL_lose_context")?.loseContext();
      } catch {
        // Context may already be lost; nothing else to free.
      }
    },
  };
}
