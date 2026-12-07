import { describe, expect, it } from "vitest";
import { canonicalBoneName, describeRigReport, mapBones, mapMorphs } from "../rig/boneMap";
import { CANONICAL_BONES } from "../rig/skeleton";

const MIXAMO = [
  "Hips", "Spine", "Spine1", "Spine2", "Neck", "Head", "LeftEye", "RightEye",
  ...["Left", "Right"].flatMap((s) => [
    `${s}Shoulder`, `${s}Arm`, `${s}ForeArm`, `${s}Hand`,
    ...["Thumb", "Index", "Middle", "Ring", "Pinky"].flatMap((f) => [1, 2, 3, 4].map((i) => `${s}Hand${f}${i}`)),
  ]),
].map((n) => `mixamorig:${n}`);

describe("bone mapping", () => {
  it("maps a full Mixamo rig with nothing required missing", () => {
    const r = mapBones(MIXAMO);
    expect(r.missingRequired).toEqual([]);
    expect(r.map.leftUpperArm).toBe("mixamorig:LeftArm");
    expect(r.map.rightLittle3).toBe("mixamorig:RightHandPinky3");
    expect(r.map.rightLittle3Tip).toBe("mixamorig:RightHandPinky4");
    expect(r.map.chest).toBe("mixamorig:Spine2");
  });
  it("understands VRM, Unreal and Rigify-style names", () => {
    expect(canonicalBoneName("J_Bip_R_LowerArm")).toBe("rightLowerArm");
    expect(canonicalBoneName("thumb_01_l")).toBe("leftThumb1");
    expect(canonicalBoneName("clavicle_r")).toBe("rightShoulder");
    expect(canonicalBoneName("DEF-upper_arm.L")).toBe("leftUpperArm");
    expect(canonicalBoneName("rightLittleIntermediate")).toBe("rightLittle2");
    expect(canonicalBoneName("spine_03")).toBe("chest");
  });
  it("handles VRM 0.x vs 1.0 thumb naming", () => {
    const vrm0 = mapBones(["leftThumbProximal", "leftThumbIntermediate", "leftThumbDistal"]).map;
    expect(vrm0).toMatchObject({ leftThumb1: "leftThumbProximal", leftThumb2: "leftThumbIntermediate", leftThumb3: "leftThumbDistal" });
    const vrm1 = mapBones(["leftThumbMetacarpal", "leftThumbProximal", "leftThumbDistal"]).map;
    expect(vrm1).toMatchObject({ leftThumb1: "leftThumbMetacarpal", leftThumb2: "leftThumbProximal", leftThumb3: "leftThumbDistal" });
  });
  it("reports missing finger bones clearly", () => {
    const r = mapBones(MIXAMO.filter((n) => !/LeftHandIndex/.test(n)));
    expect(r.missingRequired).toEqual(["leftIndex1", "leftIndex2", "leftIndex3"]);
    expect(describeRigReport(r, mapMorphs([]))[0]).toContain("leftIndex1");
  });
  it("lists every canonical bone once", () => {
    expect(new Set(CANONICAL_BONES).size).toBe(CANONICAL_BONES.length);
  });
});

describe("morph mapping", () => {
  it("maps prefixed ARKit names and reports missing ones", () => {
    const r = mapMorphs(["blendShape1.eyeBlinkLeft", "eyeBlink_Right", "MouthSmileLeft", "jawOpen", "browInnerUp"]);
    expect(r.map.eyeBlinkRight).toBe("eyeBlink_Right");
    expect(r.map.mouthSmileRight).toBe("MouthSmileLeft"); // symmetric fallback
    expect(r.missingRequired).toEqual([]);
    expect(mapMorphs(["jawOpen"]).missingRequired).toContain("eyeBlinkLeft");
  });
});
