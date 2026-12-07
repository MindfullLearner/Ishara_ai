// Track B: a stylized procedural girl built from simple shapes, behind the
// same rig interface as a GLB avatar. It exists so the whole pipeline can be
// built and tested now; a sculpted, rigged avatar.glb replaces it through
// src/avatar/config.js without code changes.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { FINGERS } from "./skeleton";

const COLORS = {
  skin: "#c88e68",
  skinShade: "#b97c58",
  lips: "#b4565d",
  mouthInner: "#5b2027",
  hair: "#2d1a12",
  hairLight: "#4a2c1d",
  brow: "#2a1711",
  iris: "#5a3420",
  top: "#0d86a6",
  topDeep: "#0a6f8d",
  ivory: "#f4eee2",
  pin: "#ffd84d",
  blush: "#e8857d",
};

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function radialTexture(inner, outer, size = 128) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, inner);
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function irisTexture() {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const r = size / 2;
  const grd = g.createRadialGradient(r, r, 0, r, r, r);
  grd.addColorStop(0, "#0b0604");
  grd.addColorStop(0.36, "#0b0604");
  grd.addColorStop(0.4, "#3b2014");
  grd.addColorStop(0.75, COLORS.iris);
  grd.addColorStop(0.93, "#2a160d");
  grd.addColorStop(1, "rgba(20,10,6,0)");
  g.fillStyle = grd;
  g.beginPath();
  g.arc(r, r, r, 0, Math.PI * 2);
  g.fill();
  // subtle radial fibres
  g.strokeStyle = "rgba(160,110,70,0.25)";
  for (let i = 0; i < 40; i += 1) {
    const a = (i / 40) * Math.PI * 2;
    g.beginPath();
    g.moveTo(r + Math.cos(a) * r * 0.42, r + Math.sin(a) * r * 0.42);
    g.lineTo(r + Math.cos(a) * r * 0.85, r + Math.sin(a) * r * 0.85);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Cylinder from local point a to b with end radii, plus a sphere cap at b. */
function limb(a, b, ra, rb, material, segments = 20) {
  const group = new THREE.Group();
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(rb, ra, len, segments, 1, true);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  group.add(mesh);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(rb, segments, 12), material);
  cap.position.copy(b);
  group.add(cap);
  return group;
}

function curlStrand(start, dir, { length, coil, turns, radius, wobble = 0 }, random) {
  const axis = dir.clone().normalize();
  const helper = Math.abs(axis.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const u = new THREE.Vector3().crossVectors(axis, helper).normalize();
  const v = new THREE.Vector3().crossVectors(axis, u).normalize();
  const phase = random() * Math.PI * 2;
  const pts = [];
  const steps = Math.max(24, Math.round(turns * 14));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const ang = phase + t * turns * Math.PI * 2;
    const r = coil * (0.55 + 0.45 * Math.min(1, t * 3)); // tight at the root, fuller lower down
    const drift = Math.sin(t * Math.PI * 1.5 + phase) * wobble;
    pts.push(
      start
        .clone()
        .addScaledVector(axis, t * length)
        .addScaledVector(u, Math.cos(ang) * r + drift)
        .addScaledVector(v, Math.sin(ang) * r)
    );
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, steps * 2, radius, 7, false);
  // taper the tip a little by scaling the last ring vertices toward the curve
  return geo;
}

function mouthGeometry(smile, open) {
  const w = 0.019 + smile * 0.003;
  const corner = 0.004 * smile - 0.001;
  const upper = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-w, corner, 0),
    new THREE.Vector3(-w * 0.45, 0.0015, 0.004),
    new THREE.Vector3(0, 0.0008, 0.005),
    new THREE.Vector3(w * 0.45, 0.0015, 0.004),
    new THREE.Vector3(w, corner, 0),
  ]);
  const drop = 0.003 + open * 0.013;
  const lower = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-w, corner, 0),
    new THREE.Vector3(-w * 0.5, -drop * 0.8 - smile * 0.0015, 0.004),
    new THREE.Vector3(0, -drop - smile * 0.002, 0.005),
    new THREE.Vector3(w * 0.5, -drop * 0.8 - smile * 0.0015, 0.004),
    new THREE.Vector3(w, corner, 0),
  ]);
  return {
    upper: new THREE.TubeGeometry(upper, 24, 0.0022, 6, false),
    lower: new THREE.TubeGeometry(lower, 24, 0.0026 + open * 0.0006, 6, false),
    drop,
    w,
  };
}

/**
 * Build the procedural avatar.
 * Returns the rig interface shared with the GLB loader.
 */
export function createProceduralAvatar({ quality = "high" } = {}) {
  const random = rng(7);
  const disposables = new Set();
  const mat = (params, Ctor = THREE.MeshStandardMaterial) => {
    const m = new Ctor(params);
    disposables.add(m);
    return m;
  };

  const skin = mat({ color: COLORS.skin, roughness: 0.62, metalness: 0, emissive: "#3b160c", emissiveIntensity: 0.07 });
  const skinShade = mat({ color: COLORS.skinShade, roughness: 0.65 });
  const top = mat({ color: COLORS.top, roughness: 0.72, sheen: 0.4, sheenColor: new THREE.Color("#7fe0d0"), sheenRoughness: 0.6 }, THREE.MeshPhysicalMaterial);
  const topDeep = mat({ color: COLORS.topDeep, roughness: 0.75 });
  const ivory = mat({ color: COLORS.ivory, roughness: 0.6 });
  const pin = mat({ color: COLORS.pin, roughness: 0.35, metalness: 0.2, emissive: "#a8790a", emissiveIntensity: 0.15 });
  const hairMat = mat({ color: COLORS.hair, roughness: 0.48, sheen: 0.8, sheenColor: new THREE.Color("#b07a52"), sheenRoughness: 0.45 }, THREE.MeshPhysicalMaterial);
  const hairLight = mat({ color: COLORS.hairLight, roughness: 0.45, sheen: 0.9, sheenColor: new THREE.Color("#c99266"), sheenRoughness: 0.4 }, THREE.MeshPhysicalMaterial);
  const browMat = mat({ color: COLORS.brow, roughness: 0.8 });
  const lips = mat({ color: COLORS.lips, roughness: 0.42 });
  const mouthInner = mat({ color: COLORS.mouthInner, roughness: 0.9 });
  const white = mat({ color: "#fbf8f3", roughness: 0.25 });
  const irisMap = irisTexture();
  disposables.add(irisMap);
  const iris = mat({ map: irisMap, roughness: 0.2, transparent: true }, THREE.MeshStandardMaterial);
  const shine = mat({ color: "#ffffff", emissive: "#ffffff", emissiveIntensity: 0.9, roughness: 0.1 });
  const blushMap = radialTexture("rgba(232,133,125,0.55)", "rgba(232,133,125,0)");
  disposables.add(blushMap);
  const blush = mat({ map: blushMap, transparent: true, depthWrite: false, roughness: 1 }, THREE.MeshBasicMaterial);

  const seg = quality === "low" ? 14 : 22;

  // ---------------- skeleton ----------------
  const bones = {};
  const bone = (name, parent, x, y, z) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    if (parent) parent.add(b);
    bones[name] = b;
    return b;
  };

  const root = new THREE.Group();
  root.name = "ProceduralAvatar";
  const hips = bone("hips", null, 0, 0, 0);
  root.add(hips);
  const spine = bone("spine", hips, 0, 0.12, 0);
  const chest = bone("chest", spine, 0, 0.16, 0);
  const neck = bone("neck", chest, 0, 0.165, 0.004);
  const head = bone("head", neck, 0, 0.07, 0.008);

  // ---------------- torso ----------------
  const profile = [
    [0.104, -0.06], [0.108, 0.02], [0.097, 0.1], [0.104, 0.17], [0.124, 0.25], [0.133, 0.31],
    [0.138, 0.36], [0.127, 0.405], [0.09, 0.435], [0.045, 0.452], [0.0, 0.455],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const torsoGeo = new THREE.LatheGeometry(profile, seg * 2);
  const torso = new THREE.Mesh(torsoGeo, top);
  torso.scale.set(1, 1, 0.64);
  hips.add(torso);
  // ivory yoke trim + collar
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.011, 10, seg * 2), ivory);
  collar.rotation.x = Math.PI / 2;
  collar.scale.set(1, 0.82, 1);
  collar.position.set(0, 0.445, 0.002);
  hips.add(collar);
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.106, 0.006, 8, seg * 2), topDeep);
  hem.rotation.x = Math.PI / 2;
  hem.scale.set(1, 0.64, 1);
  hem.position.y = -0.055;
  hips.add(hem);
  const pinMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.004, 20), pin);
  pinMesh.rotation.x = Math.PI / 2;
  pinMesh.position.set(0.055, 0.355, 0.0885);
  hips.add(pinMesh);

  // neck
  const neckMesh = limb(new THREE.Vector3(0, -0.02, 0), new THREE.Vector3(0, 0.08, 0.006), 0.034, 0.031, skin, seg);
  neck.add(neckMesh);

  // ---------------- head ----------------
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.1, 0.008);
  headGroup.scale.setScalar(1.1); // slightly larger head for a friendlier, animated-film look
  head.add(headGroup);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.1, seg * 2, seg + 8), skin);
  skull.scale.set(0.9, 1.06, 0.95);
  headGroup.add(skull);
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.066, seg * 2, seg), skin);
  jaw.scale.set(1, 0.9, 1);
  jaw.position.set(0, -0.052, 0.022);
  headGroup.add(jaw);
  for (const s of [1, -1]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.03, seg, seg), skin);
    cheek.position.set(0.04 * s, -0.026, 0.048);
    headGroup.add(cheek);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.017, 12, 10), skinShade);
    ear.scale.set(0.5, 1, 0.8);
    ear.position.set(0.088 * s, -0.008, -0.004);
    headGroup.add(ear);
    const bl = new THREE.Mesh(new THREE.CircleGeometry(0.022, 24), blush);
    bl.position.set(0.05 * s, -0.03, 0.0865);
    bl.rotation.y = 0.45 * s;
    headGroup.add(bl);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 12), skin);
  nose.scale.set(0.75, 0.9, 0.85);
  nose.position.set(0, -0.016, 0.094);
  headGroup.add(nose);
  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.009, 14, 10), skin);
  noseTip.position.set(0, -0.022, 0.1);
  headGroup.add(noseTip);

  // eyes (bones so the GLB path and this path share look-at code)
  const eyeParts = {};
  for (const [side, s] of [["left", 1], ["right", -1]]) {
    const eye = bone(`${side}Eye`, null, 0.034 * s, 0.006, 0.073);
    headGroup.add(eye);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0205, 24, 18), white);
    eye.add(ball);
    const ir = new THREE.Mesh(new THREE.CircleGeometry(0.0118, 32), iris);
    ir.position.z = 0.0196;
    eye.add(ir);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.0026, 10, 8), shine);
    hl.position.set(0.0045, 0.0055, 0.0205);
    eye.add(hl);
    const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.0013, 8, 6), shine);
    hl2.position.set(-0.004, -0.004, 0.0205);
    eye.add(hl2);
    // eyelid: upper skin shell that rotates down to blink (not parented to the eye bone)
    const lidPivot = new THREE.Group();
    lidPivot.position.copy(eye.position);
    headGroup.add(lidPivot);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.0222, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), skin);
    lid.rotation.x = -1.05; // open: lid folded up and back
    lidPivot.add(lid);
    const lash = new THREE.Mesh(new THREE.TorusGeometry(0.0222, 0.0016, 6, 24, Math.PI), browMat);
    lash.rotation.set(0, 0, 0);
    lash.position.set(0, 0, 0);
    const lashPivot = new THREE.Group();
    lashPivot.add(lash);
    lash.rotation.x = Math.PI / 2;
    lash.rotation.z = 0;
    lid.add(lashPivot);
    lashPivot.rotation.x = Math.PI / 2;
    lashPivot.rotation.z = Math.PI;
    // lower lid line for softness
    const lower = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0009, 6, 18, Math.PI * 0.8), skinShade);
    lower.rotation.set(Math.PI * 0.62, 0, Math.PI * 1.1);
    lidPivot.add(lower);
    // brow
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.016 * s, -0.002, 0),
      new THREE.Vector3(-0.002 * s, 0.004, 0.003),
      new THREE.Vector3(0.014 * s, 0.003, 0.001),
      new THREE.Vector3(0.022 * s, -0.003, -0.004),
    ]);
    const brow = new THREE.Mesh(new THREE.TubeGeometry(browCurve, 16, 0.0022, 6, false), browMat);
    brow.position.set(0.035 * s, 0.038, 0.089);
    headGroup.add(brow);
    eyeParts[side] = { lid, brow, browBase: brow.position.clone() };
  }

  // mouth (rebuilt only when its shape changes)
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, -0.047, 0.091);
  headGroup.add(mouthGroup);
  const upperLip = new THREE.Mesh(undefined, lips);
  const lowerLip = new THREE.Mesh(undefined, lips);
  const inner = new THREE.Mesh(new THREE.CircleGeometry(1, 24), mouthInner);
  mouthGroup.add(upperLip, lowerLip, inner);
  let mouthKey = "";
  function setMouth(smile, open) {
    const key = `${Math.round(smile * 20)}:${Math.round(open * 20)}`;
    if (key === mouthKey) return;
    mouthKey = key;
    upperLip.geometry?.dispose();
    lowerLip.geometry?.dispose();
    const g = mouthGeometry(smile, open);
    upperLip.geometry = g.upper;
    lowerLip.geometry = g.lower;
    inner.scale.set(g.w * 0.85, Math.max(0.0005, g.drop * 0.55), 1);
    inner.position.set(0, -g.drop * 0.48, 0.0015);
    inner.visible = open > 0.06;
  }
  setMouth(0.3, 0);

  // ---------------- hair ----------------
  const hairGroup = new THREE.Group(); // swings a little for secondary motion
  headGroup.add(hairGroup);
  const capMat = mat({ color: "#24140d", roughness: 0.85 });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.107, seg * 2, seg, 0, Math.PI * 2, 0, Math.PI * 0.56), capMat);
  cap.scale.set(0.97, 1.02, 1.0);
  cap.position.set(0, 0.016, -0.014);
  cap.rotation.x = -0.62; // hairline sits high on the forehead
  headGroup.add(cap);
  const backVolume = new THREE.Mesh(new THREE.SphereGeometry(0.105, seg * 2, seg), capMat);
  backVolume.scale.set(1.05, 1.0, 0.85);
  backVolume.position.set(0, -0.01, -0.035);
  headGroup.add(backVolume);

  const strandGeos = [[], []];
  const strandCount = quality === "low" ? 46 : 86;
  for (let i = 0; i < strandCount; i += 1) {
    // roots on the back half and sides of the scalp
    const az = (random() * 1.5 - 0.75) * Math.PI + Math.PI; // around the back
    const el = 0.15 + random() * 0.85; // from crown to nape
    const r = 0.1;
    const root = new THREE.Vector3(Math.sin(az) * Math.cos(el * 0.9) * r * 0.98, Math.sin(el * 0.9) * 0.065 + 0.01, Math.cos(az) * Math.cos(el * 0.9) * r * 0.9 - 0.01);
    if (root.z > 0.04) root.z = 0.04; // keep the face clear
    const dir = new THREE.Vector3(root.x * 0.9, -1, Math.min(0, root.z) * 0.8 - 0.08).normalize();
    const length = 0.2 + random() * 0.16 + (Math.abs(root.x) > 0.07 ? 0.03 : 0);
    const geo = curlStrand(root, dir, { length, coil: 0.011 + random() * 0.009, turns: 3 + random() * 2.5, radius: 0.0078 + random() * 0.0035, wobble: 0.004 }, random);
    strandGeos[random() < 0.3 ? 1 : 0].push(geo);
  }
  // face-framing curls along the hairline (temples and forehead edge)
  const fringe = quality === "low" ? 10 : 18;
  for (let i = 0; i < fringe; i += 1) {
    const t = i / (fringe - 1);
    const az = (t - 0.5) * Math.PI * 1.25; // across the front, wider at temples
    const sideBias = Math.abs(t - 0.5) * 2;
    const root = new THREE.Vector3(Math.sin(az) * 0.093, 0.07 - sideBias * 0.045, Math.cos(az) * 0.07 - 0.005);
    const dir = new THREE.Vector3(Math.sin(az) * (0.15 + sideBias * 0.35), -1, 0.1 - sideBias * 0.25).normalize();
    const length = sideBias > 0.6 ? 0.14 + random() * 0.12 : 0.035 + random() * 0.02;
    strandGeos[i % 3 === 0 ? 1 : 0].push(
      curlStrand(root, dir, { length, coil: 0.009 + random() * 0.006, turns: 1.6 + random() * 1.6 + length * 10, radius: 0.0072 + random() * 0.002 }, random)
    );
  }
  // crown curls for volume
  for (let i = 0; i < (quality === "low" ? 18 : 44); i += 1) {
    const az = random() * Math.PI * 2;
    const el = 0.55 + random() * 0.4;
    const root = new THREE.Vector3(Math.sin(az) * Math.cos(el) * 0.1, Math.sin(el) * 0.1 + 0.005, Math.cos(az) * Math.cos(el) * 0.1 - 0.02);
    if (root.z > 0.045) continue;
    const dir = new THREE.Vector3(root.x, 0.4, root.z - 0.03).normalize();
    strandGeos[i % 4 === 0 ? 1 : 0].push(curlStrand(root, dir, { length: 0.028 + random() * 0.02, coil: 0.011, turns: 1.3 + random(), radius: 0.0088 }, random));
  }
  const hairMeshes = [];
  strandGeos.forEach((list, k) => {
    if (!list.length) return;
    const merged = mergeGeometries(list, false);
    list.forEach((g) => g.dispose());
    const m = new THREE.Mesh(merged, k ? hairLight : hairMat);
    hairGroup.add(m);
    hairMeshes.push(m);
  });

  // ---------------- arms + hands ----------------
  const restArm = { left: new THREE.Vector3(0.2, -0.98, 0.0).normalize(), right: new THREE.Vector3(-0.2, -0.98, 0.0).normalize() };
  for (const [side, s] of [["left", 1], ["right", -1]]) {
    const shoulder = bone(`${side}Shoulder`, chest, 0.055 * s, 0.13, -0.005);
    const upper = bone(`${side}UpperArm`, shoulder, 0.115 * s, 0.0, 0);
    const d = restArm[side];
    const lower = bone(`${side}LowerArm`, upper, d.x * 0.26, d.y * 0.26, d.z * 0.26);
    const hand = bone(`${side}Hand`, lower, d.x * 0.235, d.y * 0.235, d.z * 0.235);

    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.041, seg, seg), top);
    sh.scale.set(1, 0.92, 0.88);
    upper.add(sh);
    upper.add(limb(new THREE.Vector3(0, 0, 0), lower.position.clone(), 0.037, 0.031, top, seg));
    lower.add(limb(new THREE.Vector3(0, 0, 0), hand.position.clone().multiplyScalar(0.92), 0.03, 0.024, top, seg));
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.005, 8, seg), ivory);
    cuff.position.copy(hand.position).multiplyScalar(0.9);
    cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d);
    lower.add(cuff);
    const wrist = limb(hand.position.clone().multiplyScalar(-0.12), new THREE.Vector3(0, 0, 0), 0.022, 0.021, skin, seg);
    hand.add(wrist);

    // Hand rest basis: fingers continue the arm, palm faces the body, index toward +z.
    const fwd = d.clone();
    const sideV = new THREE.Vector3(0, 0, 1); // pinky -> index
    const normal = new THREE.Vector3().crossVectors(sideV, fwd).normalize().multiplyScalar(side === "right" ? 1 : -1);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(1, seg, seg), skin);
    palm.scale.set(0.034, 0.042, 0.0145); // x = side, y = fwd, z = normal (local)
    const basis = new THREE.Matrix4().makeBasis(sideV, fwd, normal);
    palm.quaternion.setFromRotationMatrix(basis);
    palm.position.copy(fwd).multiplyScalar(0.042);
    hand.add(palm);

    const lengths = { Thumb: [0.034, 0.029, 0.024], Index: [0.038, 0.024, 0.02], Middle: [0.042, 0.027, 0.021], Ring: [0.039, 0.025, 0.02], Little: [0.03, 0.019, 0.017] };
    const knuckle = { Index: 0.024, Middle: 0.008, Ring: -0.008, Little: -0.023 };
    const radius = { Thumb: 0.0095, Index: 0.0076, Middle: 0.0078, Ring: 0.0073, Little: 0.0064 };
    for (const finger of FINGERS) {
      let base;
      let dir;
      if (finger === "Thumb") {
        base = fwd.clone().multiplyScalar(0.018).addScaledVector(sideV, 0.024).addScaledVector(normal, 0.01);
        dir = fwd.clone().multiplyScalar(0.55).addScaledVector(sideV, 0.75).addScaledVector(normal, 0.35).normalize();
      } else {
        base = fwd.clone().multiplyScalar(finger === "Middle" ? 0.08 : finger === "Little" ? 0.07 : 0.077).addScaledVector(sideV, knuckle[finger]);
        dir = fwd.clone().addScaledVector(sideV, knuckle[finger] * 1.2).normalize();
      }
      let parent = hand;
      let pos = base;
      for (let j = 1; j <= 3; j += 1) {
        const b = bone(`${side}${finger}${j}`, parent, pos.x, pos.y, pos.z);
        const len = lengths[finger][j - 1];
        const r0 = radius[finger] * (1 - (j - 1) * 0.1);
        b.add(new THREE.Mesh(new THREE.SphereGeometry(r0 * 1.02, 12, 10), skin));
        b.add(limb(new THREE.Vector3(), dir.clone().multiplyScalar(len), r0, r0 * 0.92, skin, 12));
        parent = b;
        pos = dir.clone().multiplyScalar(len);
      }
      bone(`${side}${finger}3Tip`, parent, pos.x, pos.y, pos.z);
    }
  }

  // ---------------- rig interface ----------------
  const morphs = {};
  const rest = new Map();
  Object.values(bones).forEach((b) => rest.set(b, b.quaternion.clone()));

  let hairVel = 0;
  let hairAngle = 0;
  let lastHeadYaw = 0;
  const tmpQ = new THREE.Quaternion();
  const tmpE = new THREE.Euler();

  return {
    kind: "procedural",
    root,
    bones,
    rest,
    report: { missingRequired: [], missingOptional: [], missingMorphs: [] },
    hasMorph: () => true,
    setMorph(name, value) {
      morphs[name] = value;
    },
    /** Apply morph values to the procedural face (called once per frame after setMorph). */
    update(dt) {
      const blinkL = Math.max(morphs.eyeBlinkLeft || 0, 0);
      const blinkR = Math.max(morphs.eyeBlinkRight || 0, 0);
      eyeParts.left.lid.rotation.x = -1.05 + blinkL * 1.45;
      eyeParts.right.lid.rotation.x = -1.05 + blinkR * 1.45;
      const smile = ((morphs.mouthSmileLeft || 0) + (morphs.mouthSmileRight || 0)) / 2;
      setMouth(smile, morphs.jawOpen || 0);
      const inner = morphs.browInnerUp || 0;
      for (const [side, s] of [["left", 1], ["right", -1]]) {
        const p = eyeParts[side];
        const down = morphs[`browDown${side === "left" ? "Left" : "Right"}`] || 0;
        const outer = morphs[`browOuterUp${side === "left" ? "Left" : "Right"}`] || 0;
        p.brow.position.y = p.browBase.y + inner * 0.004 + outer * 0.003 - down * 0.003;
        p.brow.rotation.z = (inner * 0.18 - outer * 0.1) * -s;
      }
      // Curls lag a little behind head turns (cheap secondary motion).
      head.getWorldQuaternion(tmpQ);
      tmpE.setFromQuaternion(tmpQ, "YXZ");
      const yawVel = (tmpE.y - lastHeadYaw) / Math.max(dt, 1e-3);
      lastHeadYaw = tmpE.y;
      const k = 40;
      const damping = 9;
      hairVel += (-hairAngle * k - hairVel * damping - yawVel * 0.6) * dt;
      hairAngle += hairVel * dt;
      hairAngle = Math.max(-0.12, Math.min(0.12, hairAngle));
      hairGroup.rotation.y = hairAngle;
    },
    dispose() {
      root.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
      });
      disposables.forEach((d) => d.dispose());
    },
  };
}
