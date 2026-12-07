import { useEffect, useRef, useState } from "react";
import { createFluidSimulation } from "./fluidSimulation";

/**
 * Interactive watercolour / ink-in-water surface.
 *
 * Fills its positioned parent. Pointer movement (mouse, pen or touch drag)
 * leaves soft palette-coloured ink that diffuses and fades.
 * - mode "ink"   (default): pigment on a light background (splash)
 * - mode "light": soft translucent glow over a coloured CSS background
 * Pass `eventTargetRef` to read pointer input from a parent element, so
 * content layered above the canvas does not block it.
 * Falls back to a static wash (or nothing, in light mode) without WebGL.
 * Pauses when hidden/off-screen and frees all GPU resources on unmount.
 */
export default function FluidCanvas({ className = "", options, eventTargetRef, label }) {
  const canvasRef = useRef(null);
  const [unsupported, setUnsupported] = useState(false);
  const isLight = options?.mode === "light";

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const simulation = createFluidSimulation(canvas, {
      ...options,
      eventTarget: eventTargetRef?.current || null,
    });
    if (!simulation) {
      setUnsupported(true);
      return undefined;
    }
    return () => simulation.destroy();
    // Options are read once at start-up; remount to change them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (unsupported) {
    return (
      <div
        className={`ish-fluid ${isLight ? "ish-fluid--fallback-light" : "ish-fluid--fallback"} ${className}`.trim()}
        aria-hidden="true"
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      className={`ish-fluid ${className}`.trim()}
      aria-hidden={label ? undefined : true}
      aria-label={label}
    />
  );
}
