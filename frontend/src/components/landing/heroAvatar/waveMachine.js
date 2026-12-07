// Wave state machine (pure).
//  mode: "static" (reduced motion, no loops) | "idle" | "waving"
//  paused: off-screen or tab hidden (animations and video stop)

export function initialWaveState({ reduced = false, hasWave = false } = {}) {
  return { mode: reduced ? "static" : "idle", reduced, hasWave, played: false, visible: false, tabHidden: false, paused: true, plays: 0 };
}

export function waveReducer(state, event) {
  const paused = (s) => ({ ...s, paused: !s.visible || s.tabHidden });
  switch (event.type) {
    case "visible": {
      const next = paused({ ...state, visible: event.value });
      // First time she becomes visible: wave once (never with reduced motion).
      if (event.value && !state.played && state.hasWave && !state.reduced && !next.tabHidden) {
        return { ...next, mode: "waving", played: true, plays: state.plays + 1 };
      }
      return next;
    }
    case "tab":
      return paused({ ...state, tabHidden: event.hidden });
    case "replay":
      // Explicit click/tap/Enter: allowed even with reduced motion (user asked for it).
      if (!state.hasWave) return state;
      return { ...state, mode: "waving", played: true, plays: state.plays + 1 };
    case "ended":
      return { ...state, mode: state.reduced ? "static" : "idle" };
    case "assets": {
      // New assets loaded: never stay "waving" with a wave that no longer exists.
      const hasWave = Boolean(event.hasWave);
      const mode = state.mode === "waving" && (!hasWave || event.restart) ? (state.reduced ? "static" : "idle") : state.mode;
      return { ...state, hasWave, mode };
    }
    case "reduced":
      return { ...state, reduced: event.value, mode: event.value ? (state.mode === "waving" ? "waving" : "static") : state.mode === "static" ? "idle" : state.mode };
    default:
      return state;
  }
}

/** Should idle loops (breathing, glow pulse, blinking) run right now? */
export function idleLoopsActive(state) {
  return state.mode === "idle" && !state.paused && !state.reduced;
}
