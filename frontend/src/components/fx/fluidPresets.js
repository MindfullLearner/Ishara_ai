// Shared presets for the fluid surface.
const isCoarsePointer = () =>
  typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false);

// Soft light washes over the ocean-blue brand gradient (hero, auth panel).
export function brandGlowPreset() {
  const coarse = isCoarsePointer();
  return {
    mode: "light",
    palette: [
      [0.77, 0.95, 0.91], // light mint
      [1.0, 0.85, 0.3], // sunshine
      [1.0, 1.0, 1.0], // white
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
    background: [0.98, 0.973, 0.957], // #FAF8F4 ivory
    palette: [
      [0.043, 0.518, 0.706], // ocean blue
      [0.184, 0.78, 0.639], // mint teal
      [0.86, 0.95, 0.97], // pale ivory-aqua
      [0.043, 0.518, 0.706], // ocean blue
      [0.184, 0.78, 0.639], // mint teal
      [1.0, 0.94, 0.72, 0.45], // pale butter, low strength (1 in 6)
    ],
    dyeIntensity: 0.18,
    displayStrength: 2.0,
    maxAlpha: 0.5,
    lift: 0.16,
  };
}
