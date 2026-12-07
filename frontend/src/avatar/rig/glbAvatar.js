// Track A: load a rigged GLB, map its bones/blendshapes to the canonical rig
// and report anything missing (see AVATAR_SPEC.md).

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describeRigReport, mapBones, mapMorphs } from "./boneMap";
import { DRACO_DECODER_PATH } from "../config";

export async function loadGlbAvatar(url) {
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath(DRACO_DECODER_PATH);
  loader.setDRACOLoader(draco);
  loader.setMeshoptDecoder(MeshoptDecoder);
  let gltf;
  try {
    gltf = await loader.loadAsync(url);
  } finally {
    draco.dispose();
  }

  const scene = gltf.scene;
  const allBones = [];
  const morphMeshes = [];
  scene.traverse((o) => {
    if (o.isBone) allBones.push(o);
    if (o.isMesh) {
      o.frustumCulled = false;
      if (o.morphTargetDictionary) morphMeshes.push(o);
    }
  });

  const boneReport = mapBones(allBones.map((b) => b.name));
  const morphNames = [...new Set(morphMeshes.flatMap((m) => Object.keys(m.morphTargetDictionary)))];
  const morphReport = mapMorphs(morphNames);
  const problems = describeRigReport(boneReport, morphReport);
  if (boneReport.missingRequired.length) {
    throw new Error(`avatar.glb is missing required bones: ${boneReport.missingRequired.join(", ")}`);
  }

  const byName = new Map(allBones.map((b) => [b.name, b]));
  const bones = {};
  for (const [canon, raw] of Object.entries(boneReport.map)) bones[canon] = byName.get(raw);

  // Normalise size/placement: hips at the origin, hips->head = 0.52 units, facing +Z.
  const root = new THREE.Group();
  root.name = "GlbAvatar";
  root.add(scene);
  scene.updateMatrixWorld(true);
  const hipsPos = bones.hips.getWorldPosition(new THREE.Vector3());
  const headPos = bones.head.getWorldPosition(new THREE.Vector3());
  const s = 0.52 / Math.max(1e-3, headPos.distanceTo(hipsPos));
  scene.scale.setScalar(s);
  scene.position.copy(hipsPos).multiplyScalar(-s);
  scene.updateMatrixWorld(true);

  const rest = new Map();
  Object.values(bones).forEach((b) => rest.set(b, b.quaternion.clone()));

  const morphTargets = {};
  for (const [arkit, raw] of Object.entries(morphReport.map)) {
    morphTargets[arkit] = morphMeshes
      .filter((m) => raw in m.morphTargetDictionary)
      .map((m) => ({ mesh: m, index: m.morphTargetDictionary[raw] }));
  }

  if (problems.length) console.info("[PslAvatar] avatar.glb notes:\n" + problems.join("\n"));

  return {
    kind: "glb",
    root,
    bones,
    rest,
    report: {
      missingRequired: boneReport.missingRequired,
      missingOptional: boneReport.missingOptional,
      missingMorphs: morphReport.missingRequired,
    },
    hasMorph: (name) => Boolean(morphTargets[name]?.length),
    setMorph(name, value) {
      for (const t of morphTargets[name] || []) t.mesh.morphTargetInfluences[t.index] = value;
    },
    update() {},
    dispose() {
      root.traverse((o) => {
        o.geometry?.dispose();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) {
          for (const v of Object.values(m)) if (v && v.isTexture) v.dispose();
          m.dispose();
        }
      });
    },
  };
}
