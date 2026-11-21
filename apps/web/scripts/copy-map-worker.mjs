// MapLibre v6 loads its worker as a separate module; serve it from /public (CSP worker-src 'self').
import { copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const src = require.resolve('maplibre-gl/dist/maplibre-gl-worker.mjs');
copyFileSync(src, new URL('../public/maplibre-gl-worker.mjs', import.meta.url));
