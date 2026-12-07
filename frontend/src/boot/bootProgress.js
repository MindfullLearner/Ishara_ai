import { getAccessToken, getCurrentUser } from "../api/auth";
import { IS_DEMO_MODE } from "../api/config";
import { rememberBootSession } from "../api/session";
import { preloadRoute } from "./routePreload";

/**
 * Real start-up work tracked by the splash screen. Each task reports when it
 * settles (success or failure — a failure must never block the app).
 */
function buildTasks() {
  const tasks = [
    {
      weight: 1,
      run: () => (document.fonts?.ready ? document.fonts.ready : Promise.resolve()),
    },
    {
      weight: 2,
      run: () => preloadRoute(window.location.pathname),
    },
    {
      weight: 1,
      run: () =>
        document.readyState === "complete"
          ? Promise.resolve()
          : new Promise((resolve) => window.addEventListener("load", resolve, { once: true })),
    },
  ];

  // Only check the session when there is something to check.
  if (!IS_DEMO_MODE && getAccessToken()) {
    tasks.push({
      weight: 2,
      run: () =>
        getCurrentUser().then(
          (user) => rememberBootSession(user),
          () => undefined
        ),
    });
  }
  return tasks;
}

export function runBoot(onProgress) {
  const tasks = buildTasks();
  const total = tasks.reduce((sum, task) => sum + task.weight, 0);
  let done = 0;
  onProgress(0.06);

  return Promise.all(
    tasks.map((task) =>
      Promise.resolve()
        .then(task.run)
        .catch(() => undefined)
        .finally(() => {
          done += task.weight;
          onProgress(Math.min(1, 0.06 + (done / total) * 0.94));
        })
    )
  ).then(() => undefined);
}
