// Apply a rig-independent motion frame (directions in body space) to any rig
// (procedural or GLB). Works from each bone's rest pose every frame, so the
// result does not drift and does not depend on the rig's bone axes.

import * as THREE from "three";
import { FINGERS } from "./skeleton";

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _cur = new THREE.Vector3();
const _tgt = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qw = new THREE.Quaternion();
const _qp = new THREE.Quaternion();
const _m1 = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _e = new THREE.Euler();
const _ident = new THREE.Quaternion();

function worldDir(from, to, out) {
  from.getWorldPosition(_a);
  to.getWorldPosition(_b);
  return out.subVectors(_b, _a).normalize();
}

/** Rotate `bone` (in world space) by quaternion q, keeping its parent. */
function rotateWorld(bone, q) {
  bone.getWorldQuaternion(_qw);
  _qw.premultiply(q);
  bone.parent.getWorldQuaternion(_qp).invert();
  bone.quaternion.copy(_qp.multiply(_qw));
  bone.updateMatrixWorld(true);
}

function aim(bone, tip, dirBody, rootQ) {
  if (!bone || !tip || !dirBody) return;
  worldDir(bone, tip, _cur);
  _tgt.set(dirBody[0], dirBody[1], dirBody[2]).applyQuaternion(rootQ).normalize();
  _q.setFromUnitVectors(_cur, _tgt);
  rotateWorld(bone, _q);
}

function basisMatrix(fwd, side, out) {
  const f = fwd.clone().normalize();
  const s = side.clone().sub(f.clone().multiplyScalar(side.dot(f))).normalize();
  const n = new THREE.Vector3().crossVectors(s, f);
  return out.makeBasis(s, f, n);
}

function alignHand(rig, side, hand, rootQ) {
  const b = rig.bones;
  const handBone = b[`${side}Hand`];
  const mid = b[`${side}Middle1`];
  const index = b[`${side}Index1`];
  const little = b[`${side}Little1`];
  if (!handBone || !mid || !index || !little || !hand) return;
  const curF = worldDir(handBone, mid, new THREE.Vector3());
  const curS = worldDir(little, index, new THREE.Vector3());
  const tgtF = new THREE.Vector3(...hand.fwd).applyQuaternion(rootQ);
  const tgtS = new THREE.Vector3(...hand.side).applyQuaternion(rootQ);
  basisMatrix(curF, curS, _m1);
  basisMatrix(tgtF, tgtS, _m2);
  _m2.multiply(_m1.transpose()); // R = target * current^T
  _q.setFromRotationMatrix(_m2);
  rotateWorld(handBone, _q);
}

function rotateHead(bone, head, share, rootQ) {
  if (!bone || !head) return;
  _e.set(-head.pitch * share, head.yaw * share, head.roll * share, "YXZ");
  _q.setFromEuler(_e);
  // express the body-space rotation in world space
  _qp.copy(rootQ);
  _q.premultiply(_qp).multiply(_qp.clone().invert());
  rotateWorld(bone, _q);
}

/**
 * frame: { dirs, hands, head, face } (see motion/retarget.js)
 * look: { yaw, pitch } for the eyes (radians, body space)
 */
export function applyPose(rig, frame, { look } = {}) {
  const { bones, rest, root } = rig;
  for (const [b, q] of rest) b.quaternion.copy(q);
  root.updateMatrixWorld(true);
  const rootQ = root.getWorldQuaternion(new THREE.Quaternion());
  if (!frame) return;

  if (frame.head) {
    if (bones.neck) rotateHead(bones.neck, frame.head, 0.35, rootQ);
    rotateHead(bones.head, frame.head, bones.neck ? 0.65 : 1, rootQ);
  }

  for (const side of ["left", "right"]) {
    aim(bones[`${side}UpperArm`], bones[`${side}LowerArm`], frame.dirs?.[`${side}UpperArm`], rootQ);
    aim(bones[`${side}LowerArm`], bones[`${side}Hand`], frame.dirs?.[`${side}LowerArm`], rootQ);
    alignHand(rig, side, frame.hands?.[side], rootQ);
    for (const finger of FINGERS) {
      for (let j = 1; j <= 3; j += 1) {
        const key = `${side}${finger}${j}`;
        const tip = bones[j < 3 ? `${side}${finger}${j + 1}` : `${side}${finger}3Tip`];
        aim(bones[key], tip, frame.dirs?.[key], rootQ);
      }
    }
  }

  if (look) {
    for (const side of ["left", "right"]) {
      const eye = bones[`${side}Eye`];
      if (!eye) continue;
      rotateHead(eye, { yaw: look.yaw, pitch: look.pitch, roll: 0 }, 1, rootQ);
    }
    if (!bones.leftEye && rig.hasMorph("eyeLookOutLeft")) {
      const y = look.yaw;
      const p = look.pitch;
      rig.setMorph("eyeLookOutLeft", Math.max(0, y) * 2);
      rig.setMorph("eyeLookInRight", Math.max(0, y) * 2);
      rig.setMorph("eyeLookInLeft", Math.max(0, -y) * 2);
      rig.setMorph("eyeLookOutRight", Math.max(0, -y) * 2);
      rig.setMorph("eyeLookUpLeft", Math.max(0, p) * 2);
      rig.setMorph("eyeLookUpRight", Math.max(0, p) * 2);
      rig.setMorph("eyeLookDownLeft", Math.max(0, -p) * 2);
      rig.setMorph("eyeLookDownRight", Math.max(0, -p) * 2);
    }
  }
  void _ident;
}
