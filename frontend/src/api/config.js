// Central API configuration. Values come from frontend/.env.local (see .env.example).
export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000"
).replace(/\/+$/, "");

// Demo Mode = fake in-browser data, no backend needed.
// It is ON only when VITE_DEMO_MODE is not exactly "false".
export const IS_DEMO_MODE = import.meta.env.VITE_DEMO_MODE !== "false";

// ngrok's free plan shows a browser warning page that breaks fetch() calls.
// This header skips it. It is added only when the API URL is an ngrok URL.
if (typeof window !== "undefined" && API_BASE_URL.includes("ngrok")) {
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init = {}) => {
    const url = typeof input === "string" ? input : input?.url || "";
    if (url.startsWith(API_BASE_URL)) {
      init = {
        ...init,
        headers: { ...(init.headers || {}), "ngrok-skip-browser-warning": "1" },
      };
    }
    return originalFetch(input, init);
  };
}
