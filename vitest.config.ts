import path from "node:path";

// scripts/tests/engine.test.ts roda no runner nativo do Node (npm test),
// não no vitest — por isso fica fora do include.
export default {
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    include: ["src/test/**/*.test.{ts,tsx}"],
    environment: "node",
  },
};
