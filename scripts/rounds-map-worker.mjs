import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const destination = new URL("../public/maplibre/", import.meta.url);
await mkdir(destination, { recursive: true });

for (const name of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) {
  await copyFile(require.resolve("maplibre-gl/dist/" + name), new URL(name, destination));
}
