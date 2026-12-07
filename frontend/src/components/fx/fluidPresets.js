// Shared presets for the fluid surface.
const isCoarsePointer = () =>
  typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false);

// Soft light washes over the ocean-blue brand gradient (hero, auth panel).
export function brandGlowPreset() {
  const coarse = isCoarsePointer();
  return {
    mode: "light",
    palette: [
      [0.561, 0.769, 0.635], // sprout #8FC4A2
      [0.965, 0.863, 0.541], // popcorn #F6DC8A
      [0.851, 0.227, 0.169], // vermilion #D93A2B
    ],
    maxPixelRatio: 1,
    simResolution: coarse ? 64 : 96,
    dyeResolution: 384,
    mobileDyeResolution: 256,
    pressureIterations: 12,
    curl: 3,
    splatRadius: 0.38,
    splatForce: 3200,
    velocityDissipation: 1.8,
    densityDissipation: 0.75,
    dyeIntensity: 0.2,
    displayStrength: 2.2,
    maxAlpha: 0.4,
    introSplats: false,
    ambient: true,
    // Phones: gentle automatic drift only, so touch keeps scrolling the page.
    interactive: !coarse,
  };
}

// Splash: calm teal / ocean / ivory washes with only a hint of pale butter.
// "tint" mode mixes colours like light, so overlaps never turn olive or dark.
export function splashFluidPreset() {
  return {
    mode: "tint",
    background: [0.988, 0.984, 0.973], // #FCFBF8 paper
    palette: [
      [0.184, 0.365, 0.275], // ginkgo #2F5D46
      [0.561, 0.769, 0.635], // sprout #8FC4A2
      [0.965, 0.863, 0.541], // popcorn #F6DC8A
      [0.184, 0.365, 0.275], // ginkgo #2F5D46
      [0.561, 0.769, 0.635], // sprout #8FC4A2
      [1.0, 0.94, 0.72, 0.45], // pale butter, low strength (1 in 6)
    ],
    dyeIntensity: 0.18,
    displayStrength: 2.0,
    maxAlpha: 0.5,
    lift: 0.16,
  };
}
