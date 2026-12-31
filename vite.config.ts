import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { KOLMO_SINGLETON_DEDUPE } from "./src/vite.ts";

// Rapier compat embeds the same binary it ships on disk. Let wasm-bindgen
// fetch the hashed asset on init instead of parsing base64 in the JS bundle.
const rapierWasm: import("vite").Plugin = {
  name: "kolmo:rapier-wasm",
  apply: "build",
  applyToEnvironment: (environment) => environment.name === "client",
  transform(code, id) {
    const cleanId = id.replaceAll("\\", "/");
    if (
      !cleanId.endsWith("/@pinkaphant/rapier3d-simd-compat/dist/rapier.mjs")
    ) {
      return;
    }
    const inline = /[\w$]+\.toByteArray\("AGFzbQ[A-Za-z0-9+/=]+"\)\.buffer/;
    if (!inline.test(code)) this.error("Rapier compat initialization changed. Check the WASM asset import.");
    return `import wasmUrl from "./rapier_wasm3d_bg.wasm?url";\n${code.replace(inline, "wasmUrl")}`;
  },
};

export default defineConfig({
  appType: "mpa",
  publicDir: "site/public",
  plugins: [rapierWasm, react()],
  resolve: { dedupe: KOLMO_SINGLETON_DEDUPE },
  build: {
    target: "es2022",
    outDir: "site/dist",
  },
});
