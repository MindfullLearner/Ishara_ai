import { describe, expect, it } from "vitest";
import { angleBetween, deg } from "../math";
import { applyJointLimits, assignHands, clampBend, retargetFrame, unmirrorPose } from "../motion/retarget";
import { palmNormal } from "../motion/handShapes";

// Camera-space world landmarks like MediaPipe: x right, y DOWN, z away from camera.
function person({ rightArmUp = false } = {}) {
  const p = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 1 }));
  const set = (i, x, y, z = 0) => (p[i] = { x, y, z, visibility: 1 });
  set(0, 0, -0.62, -0.08); // nose (in front of the ears)
  set(7, 0.07, -0.6, 0); // left ear (signer's left = image right)
  set(8, -0.07, -0.6, 0);
  set(11, 0.18, -0.45); // left shoulder
  set(12, -0.18, -0.45); // right shoulder
  set(23, 0.1, 0); // hips
  set(24, -0.1, 0);
  set(13, 0.22, -0.2); // left elbow hanging
  set(15, 0.22, 0.02);
  if (rightArmUp) {
    set(14, -0.3, -0.7); // right elbow up and out
    set(16, -0.3, -0.95);
  } else {
    set(14, -0.22, -0.2);
    set(16, -0.22, 0.02);
  }
  return p;
}

/** What MediaPipe returns for a mirrored (selfie) video of the same person. */
function mirroredView(points) {
  return unmirrorPose(points); // flip x + swap labels is its own inverse
}

describe("retargetFrame", () => {
  it("maps the signer's right arm to the avatar's right arm (body space -x = her right)", () => {
    const f = retargetFrame({ poseWorld: person({ rightArmUp: true }) });
    expect(f.dirs.rightUpperArm[1]).toBeGreaterThan(0.5); // raised
    expect(f.dirs.rightUpperArm[0]).toBeLessThan(0); // on her right side
    expect(f.dirs.leftUpperArm[1]).toBeLessThan(-0.8); // left arm hangs
  });
  it("undoes a mirrored (selfie) video so the same arm is driven", () => {
    const plain = retargetFrame({ poseWorld: person({ rightArmUp: true }) });
    const mirrored = retargetFrame({ poseWorld: mirroredView(person({ rightArmUp: true })) }, { mirrored: true });
    for (let i = 0; i < 3; i += 1) expect(mirrored.dirs.rightUpperArm[i]).toBeCloseTo(plain.dirs.rightUpperArm[i], 5);
  });
  it("faces forward: a nose in front of the ears gives ~zero yaw", () => {
    const f = retargetFrame({ poseWorld: person() });
    expect(Math.abs(f.head.yaw)).toBeLessThan(0.05);
  });
  it("returns null without pose data", () => {
    expect(retargetFrame({})).toBeNull();
  });
});

describe("joint limits", () => {
  it("never lets the elbow fold beyond 150 degrees", () => {
    const f = applyJointLimits({ dirs: { rightUpperArm: [0, -1, 0], rightLowerArm: [0, 0.999, 0.04] }, hands: {} });
    expect(angleBetween(f.dirs.rightUpperArm, f.dirs.rightLowerArm)).toBeLessThanOrEqual(deg(150) + 1e-6);
  });
  it("stops fingers bending backwards past 15 degrees", () => {
    const hand = { fwd: [0, 1, 0], side: [1, 0, 0] }; // right hand, palm toward the viewer
    const n = palmNormal(hand, "right");
    expect(n[2]).toBeCloseTo(1);
    const back = [0, Math.cos(deg(60)), -Math.sin(deg(60))]; // 60 deg toward the back of the hand
    const limited = clampBend(hand.fwd, back, 95, n, 15);
    expect(angleBetween(hand.fwd, limited)).toBeCloseTo(deg(15), 4);
    const curl = [0, Math.cos(deg(60)), Math.sin(deg(60))]; // 60 deg toward the palm is fine
    expect(angleBetween(hand.fwd, clampBend(hand.fwd, curl, 95, n, 15))).toBeCloseTo(deg(60), 4);
  });
  it("clamps head rotation to natural limits", () => {
    const f = applyJointLimits({ dirs: {}, hands: {}, head: { yaw: 3, pitch: -3, roll: 0 } });
    expect(f.head.yaw).toBeCloseTo(deg(50));
    expect(f.head.pitch).toBeCloseTo(-deg(35));
  });
});

describe("assignHands", () => {
  it("uses distance to the pose wrists, not the label", () => {
    const poseImage = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
    poseImage[15] = { x: 0.7, y: 0.6 }; // left wrist (image right)
    poseImage[16] = { x: 0.3, y: 0.6 };
    const a = { side: "left", wristImage: { x: 0.31, y: 0.61 } }; // wrong label
    const b = { side: "right", wristImage: { x: 0.69, y: 0.6 } };
    const r = assignHands([a, b], poseImage);
    expect(r.right).toBe(a);
    expect(r.left).toBe(b);
  });
  it("falls back to labels without image data", () => {
    const a = { side: "right" };
    expect(assignHands([a]).right).toBe(a);
  });
});
