// Canvas drawing for the hand/pose overlay. Display only: this canvas is a
// separate layer and is never part of the recorded MediaStream.

import { makeMapper } from "./overlayMath";

export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];
export const FINGERTIPS = [4, 8, 12, 16, 20];
export const POSE_CONNECTIONS = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
];

export const HAND_COLORS = { left: "#8fc4a2", right: "#f6dc8a", unknown: "#9bb7d4" };
export const LEVEL_COLORS = { warn: "#e9a23b", bad: "#d93a2b" };

function line(ctx, a, b) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

/**
 * @param ctx 2D context already scaled for DPR (setTransform(dpr,...)).
 * @param scene { hands:[{side, points}], pose: points|null, cutOffSides:[], level, trails: Map side->points }
 * @param layout { boxWidth, boxHeight, videoWidth, videoHeight, fit, mirror }
 * @param opts { glow, trail, showPose }
 */
export function drawScene(ctx, scene, layout, opts = {}) {
  const { boxWidth, boxHeight } = layout;
  ctx.clearRect(0, 0, boxWidth, boxHeight);
  if (!scene) return;
  const map = makeMapper(layout);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (opts.showPose !== false && scene.pose) {
    const pts = scene.pose;
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.32)";
    ctx.lineWidth = 2;
    for (const [i, j] of POSE_CONNECTIONS) {
      const a = pts[i];
      const b = pts[j];
      if (!a || !b || (a.visibility ?? 1) < 0.5 || (b.visibility ?? 1) < 0.5) continue;
      line(ctx, map(a), map(b));
    }
    ctx.restore();
  }

  for (const hand of scene.hands || []) {
    const side = hand.side || "unknown";
    const cut = (scene.cutOffSides || []).includes(side);
    const color = cut ? LEVEL_COLORS[scene.level === "bad" ? "bad" : "warn"] : HAND_COLORS[side] || HAND_COLORS.unknown;
    const pts = hand.points.map(map);

    if (opts.trail) {
      const trail = scene.trails?.get(side) || [];
      ctx.save();
      for (let i = 1; i < trail.length; i += 1) {
        ctx.strokeStyle = color;
        ctx.globalAlpha = (i / trail.length) * 0.5;
        ctx.lineWidth = 2 + (i / trail.length) * 2;
        line(ctx, map(trail[i - 1]), map(trail[i]));
      }
      ctx.restore();
    }

    ctx.save();
    if (opts.glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
    }
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 2;
    for (const [i, j] of HAND_CONNECTIONS) line(ctx, pts[i], pts[j]);
    ctx.fillStyle = color;
    pts.forEach((p, i) => {
      const r = FINGERTIPS.includes(i) ? 5 : 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();

    // Label next to the wrist, kept inside the box.
    const wrist = pts[0];
    const label = side === "left" ? "Left hand" : side === "right" ? "Right hand" : "Hand";
    ctx.save();
    ctx.font = "600 12px 'DM Sans', system-ui, sans-serif";
    const w = ctx.measureText(label).width + 14;
    const x = Math.min(Math.max(wrist.x - w / 2, 4), boxWidth - w - 4);
    const y = Math.min(wrist.y + 14, boxHeight - 26);
    ctx.fillStyle = "rgba(28, 20, 23, 0.72)";
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, 22, 11);
    else ctx.rect(x, y, w, 22);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillText(label, x + 7, y + 15);
    ctx.restore();
  }
}
