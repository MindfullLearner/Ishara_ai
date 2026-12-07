import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.js"],
    // Tests always run in Demo Mode, whatever is in .env.local.
    env: { VITE_DEMO_MODE: "true" },
  },
});
