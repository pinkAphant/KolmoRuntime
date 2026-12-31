import { defineConfig } from "vite";
import * as path from "node:path";

export default defineConfig({
  publicDir: false,
  build: {
    minify: false,
    sourcemap: true,
    target: "es2022",
    emptyOutDir: true,
    lib: {
      formats: ["es"],
      entry: {
        index: "src/index.ts",
        node: "src/node.ts",
        decals: "src/decals.ts",
        shatter: "src/shatter.ts",
        vite: "src/vite.ts",
        water: "src/water/index.ts",
        "water-react": "src/water/react.ts",
      },
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    rollupOptions: {
      external: (id) =>
        !id.startsWith(".") && !path.isAbsolute(id),
    },
  },
});
