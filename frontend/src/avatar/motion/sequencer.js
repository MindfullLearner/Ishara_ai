// Greeting sequencer: line 1 -> pause -> line 2 -> idle, with blend in/out,
// replay, jump-to-line and speed. Pure state machine driven by tick(dt).

export function createSequencer({ lines, pauseSeconds = 1, blendSeconds = 0.35, onChange } = {}) {
  const state = {
    status: "idle", // "idle" | "playing"
    phase: "idle", // "line" | "pause" | "idle"
    index: -1,
    lineTime: 0,
    pauseTime: 0,
    speed: 1,
    played: 0,
  };
  const emit = () => onChange?.(snapshot());

  function snapshot() {
    return { ...state, weight: weight(), duration: state.index >= 0 ? lines[state.index]?.duration ?? 0 : 0 };
  }

  function weight() {
    if (state.phase !== "line") return 0;
    const d = lines[state.index]?.duration ?? 0;
    const b = Math.min(blendSeconds, d / 2);
    if (b <= 0) return 1;
    const inW = Math.min(1, state.lineTime / b);
    const outW = Math.min(1, Math.max(0, (d - state.lineTime) / b));
    return Math.min(inW, outW);
  }

  function startLine(i) {
    state.status = "playing";
    state.phase = "line";
    state.index = i;
    state.lineTime = 0;
    state.pauseTime = 0;
    emit();
  }

  return {
    get state() {
      return snapshot();
    },
    playAll() {
      startLine(0);
    },
    replay() {
      startLine(0);
    },
    jumpTo(i) {
      if (i < 0 || i >= lines.length) return;
      startLine(i);
    },
    stop() {
      state.status = "idle";
      state.phase = "idle";
      state.index = -1;
      emit();
    },
    setSpeed(s) {
      state.speed = Math.max(0.1, Math.min(2, s));
      emit();
    },
    setLines(next) {
      lines = next;
    },
    tick(dt) {
      if (state.status !== "playing") return snapshot();
      let step = dt * state.speed;
      while (step > 0 && state.status === "playing") {
        if (state.phase === "line") {
          const d = lines[state.index].duration;
          const left = d - state.lineTime;
          if (step < left) {
            state.lineTime += step;
            step = 0;
          } else {
            step -= left;
            state.lineTime = d;
            if (state.index < lines.length - 1) {
              state.phase = "pause";
              state.pauseTime = 0;
            } else {
              state.status = "idle";
              state.phase = "idle";
              state.played += 1;
            }
            emit();
          }
        } else if (state.phase === "pause") {
          const left = pauseSeconds - state.pauseTime;
          if (step < left) {
            state.pauseTime += step;
            step = 0;
          } else {
            step -= left;
            startLine(state.index + 1);
          }
        }
      }
      return snapshot();
    },
  };
}
