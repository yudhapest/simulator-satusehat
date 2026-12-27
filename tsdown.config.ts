import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/**/*.ts"],
  format: "esm",
  outDir: "build",
  clean: true,
  unbundle: true,
  target: "node24",
  sourcemap: true,
});
