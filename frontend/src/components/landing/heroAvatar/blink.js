// Natural random blinking for the eyes-closed overlay (pure timing logic).
// Blink every ~2.8–6.5 s, eyes closed ~130 ms, sometimes a quick double blink.

export function createBlinkSchedule(random = Math.random, startMs = 0) {
  const nextGap = () => 2800 + random() * 3700;
  let next = startMs + 1200 + random() * 1500;
  let closingUntil = -1;
  let doubleAt = -1;
  return {
    /** Is the blink image shown at time nowMs? */
    closed(nowMs) {
      if (nowMs < closingUntil) return true;
      if (doubleAt > 0 && nowMs >= doubleAt) {
        closingUntil = doubleAt + 110;
        doubleAt = -1;
        return true;
      }
      if (nowMs >= next) {
        closingUntil = nowMs + 120 + random() * 40;
        doubleAt = random() < 0.15 ? closingUntil + 140 : -1;
        next = nowMs + nextGap();
        return true;
      }
      return false;
    },
    get nextAt() {
      return next;
    },
  };
}
