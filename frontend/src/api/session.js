// Shares the session check done during the splash screen with the first
// protected page, so the app does not ask the backend twice on start-up.
const BOOT_SESSION_TTL_MS = 15000;

let bootSession = null; // { user, at }

export function rememberBootSession(user) {
  bootSession = { user: user || null, at: Date.now() };
}

// Returns { user } when a fresh boot-time result exists, otherwise undefined.
export function peekBootSession() {
  if (!bootSession) return undefined;
  if (Date.now() - bootSession.at > BOOT_SESSION_TTL_MS) return undefined;
  return { user: bootSession.user };
}
