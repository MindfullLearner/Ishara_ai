import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.js"],
    // Tests never reach a real server: they point at a fixed URL and mock fetch.
    env: { VITE_API_BASE_URL: "http://api.test" },
  },
});
