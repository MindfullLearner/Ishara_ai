// Three.js scene + animation loop for the PSL greeting avatar.
// Loaded lazily (dynamic import) so three.js never touches the landing
// page's first paint.

import * as THREE from "three";
import { AVATAR_GLB_URL, AVATAR_SOURCE } from "./config";
import { applyPose } from "./rig/applyPose";
import { createProceduralAvatar } from "./rig/proceduralAvatar";
import { blendFrames, sampleClip } from "./motion/clip";
import { createBlinker, idleFrame } from "./motion/idle";
import { createSequencer } from "./motion/sequencer";
import { clamp } from "./math";

const damp = (current, target, lambda, dt) => current + (target - current) * (1 - Math.exp(-lambda * dt));

export class AvatarEngine {
  constructor(canvas, { reduced = false, mobile = false, source = AVATAR_SOURCE, onSequence, onProgress } = {}) {
    this.canvas = canvas;
    this.reduced = reduced;
    this.mobile = mobile;
    this.source = source;
    this.onSequence = onSequence;
    this.onProgress = onProgress;
    this.running = false;
    this.time = 0;
    this.look = { x: 0, y: 0, sx: 0, sy: 0 };
    this.smile = { value: 0.3, target: 0.3 };
    this.hover = false;
    this.eyeContactUntil = 0;
    this.lines = [];
    this.blink = createBlinker();
    this.raf = 0;
    this.last = 0;
  }

  async init() {
    const renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: !this.mobile,
      alpha: true,
      powerPreference: "low-power",
      preserveDrawingBuffer: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.mobile ? 1.5 : 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setClearColor(0x000000, 0);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    this.scene = scene;
    const camera = new THREE.PerspectiveCamera(27, 1, 0.05, 20);
    camera.position.set(0.12, 0.46, 1.95);
    camera.lookAt(0, 0.41, 0);
    this.camera = camera;

    // Soft studio light graded to the site: warm key, teal rim, cool fill.
    scene.add(new THREE.HemisphereLight("#dff6f1", "#6a4a3a", 0.85));
    const key = new THREE.DirectionalLight("#ffe6cf", 2.2);
    key.position.set(0.8, 1.4, 1.6);
    scene.add(key);
    const rim = new THREE.DirectionalLight("#5fe3cf", 2.4);
    rim.position.set(-1.2, 0.9, -1.4);
    scene.add(rim);
    const rim2 = new THREE.DirectionalLight("#7cc9ec", 1.2);
    rim2.position.set(1.3, 0.6, -1.2);
    scene.add(rim2);
    const fill = new THREE.DirectionalLight("#cfe9ff", 0.55);
    fill.position.set(-1, 0.2, 1.2);
    scene.add(fill);

    this.rig = await this.loadRig();
    this.rig.root.rotation.y = 0.16; // gentle 3/4 view
    scene.add(this.rig.root);
    this.resize();
    this.renderPose(0);
    return this.rig;
  }

  async loadRig() {
    if (this.source === "glb") {
      try {
        const { loadGlbAvatar } = await import("./rig/glbAvatar");
        return await loadGlbAvatar(AVATAR_GLB_URL);
      } catch (error) {
        console.warn(`[PslAvatar] Could not use ${AVATAR_GLB_URL}; using the built-in avatar. ${error?.message || error}`);
      }
    }
    return createProceduralAvatar({ quality: this.mobile ? "low" : "high" });
  }

  /** lines: [{ id, clip }] with clip = motion file or placeholder clip. */
  setLines(lines, pauseSeconds = 1) {
    this.lines = lines;
    this.seq = createSequencer({
      lines: lines.map((l) => ({ id: l.id, duration: l.clip?.duration ?? 2 })),
      pauseSeconds,
      blendSeconds: 0.4,
      onChange: (s) => this.onSequence?.(s),
    });
  }

  greet() {
    if (!this.seq) return;
    this.eyeContactUntil = this.time + 0.9;
    this.smile.target = 0.75;
    this.seq.playAll();
  }

  jumpTo(i) {
    this.seq?.jumpTo(i);
    this.smile.target = 0.7;
  }

  setSpeed(s) {
    this.seq?.setSpeed(s);
  }

  setHover(on) {
    this.hover = on;
  }

  /** nx, ny in -1..1 relative to the avatar (screen y down). */
  setLookTarget(nx, ny) {
    this.look.x = clamp(nx, -1, 1);
    this.look.y = clamp(ny, -1, 1);
  }

  resize() {
    const { canvas, renderer, camera } = this;
    if (!renderer) return;
    const w = canvas.clientWidth || 300;
    const h = canvas.clientHeight || 360;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep head + hands framed on narrow or wide boxes
    camera.fov = w / h < 0.8 ? 30 : 26;
    camera.updateProjectionMatrix();
  }

  start() {
    if (this.running || !this.renderer) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.step(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  step(dt) {
    this.time += dt;
    this.renderPose(dt);
  }

  renderPose(dt) {
    const t = this.time;
    const seq = this.seq ? this.seq.tick(dt) : { phase: "idle", weight: 0, index: -1 };
    if (seq.phase !== "idle" && this.onProgress && seq.duration) this.onProgress(seq.index, seq.lineTime / seq.duration, seq.phase);

    let frame = idleFrame(t, { amount: this.reduced ? 0 : 1 });
    if (seq.phase === "line" && seq.weight > 0) {
      const clipFrame = sampleClip(this.lines[seq.index]?.clip, seq.lineTime);
      frame = blendFrames(frame, clipFrame, seq.weight);
    }

    // Look at the visitor (eye contact first, then follow the pointer).
    const contact = t < this.eyeContactUntil;
    const tx = contact ? 0 : this.look.x;
    const ty = contact ? 0 : this.look.y;
    this.look.sx = damp(this.look.sx, tx, 4, dt || 1);
    this.look.sy = damp(this.look.sy, ty, 4, dt || 1);
    const signing = seq.phase === "line" ? seq.weight : 0;
    const headShare = 1 - 0.55 * signing;
    const lookYaw = this.look.sx * 0.42; // pointer to the right of the box -> she looks to her left (+x)
    const lookPitch = -this.look.sy * 0.22;
    const head = frame.head || { yaw: 0, pitch: 0, roll: 0 };
    frame = { ...frame, head: { ...head, yaw: head.yaw + lookYaw * 0.6 * headShare, pitch: head.pitch + lookPitch * 0.6 * headShare } };
    const eyes = { yaw: clamp(lookYaw * 0.55, -0.3, 0.3), pitch: clamp(lookPitch * 0.6, -0.2, 0.2) };

    applyPose(this.rig, frame, { look: eyes });

    // Face: blink, smile (hover / greeting), plus clip face weights.
    const greeting = seq.phase !== "idle";
    this.smile.target = this.hover ? 0.85 : greeting ? 0.72 : 0.38;
    this.smile.value = damp(this.smile.value, this.smile.target, 3, dt || 1);
    const blink = this.reduced ? 0 : this.blink(t);
    const face = frame.face || {};
    const w = signing;
    const mix = (k, base) => base * (1 - w) + (face[k] ?? base) * w;
    this.rig.setMorph("eyeBlinkLeft", Math.max(blink, mix("eyeBlinkLeft", 0)));
    this.rig.setMorph("eyeBlinkRight", Math.max(blink, mix("eyeBlinkRight", 0)));
    this.rig.setMorph("mouthSmileLeft", mix("mouthSmileLeft", this.smile.value));
    this.rig.setMorph("mouthSmileRight", mix("mouthSmileRight", this.smile.value));
    this.rig.setMorph("jawOpen", mix("jawOpen", this.hover ? 0.12 : 0.02));
    this.rig.setMorph("browInnerUp", mix("browInnerUp", this.hover ? 0.5 : greeting ? 0.3 : 0.1));
    this.rig.setMorph("cheekSquintLeft", mix("cheekSquintLeft", this.smile.value * 0.3));
    this.rig.setMorph("cheekSquintRight", mix("cheekSquintRight", this.smile.value * 0.3));
    this.rig.update(dt || 0.016);

    this.renderer.render(this.scene, this.camera);
  }

  /** One still frame as an image (used to make the fallback poster). */
  snapshot(type = "image/webp", quality = 0.85) {
    this.renderPose(0);
    return this.canvas.toDataURL(type, quality);
  }

  dispose() {
    this.stop();
    this.rig?.dispose();
    this.scene?.traverse((o) => o.geometry?.dispose());
    this.renderer?.dispose();
    this.renderer?.forceContextLoss?.();
    this.renderer = null;
  }
}

export function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}
