import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const srcDist = path.join(ROOT, 'node_modules', '@xenova', 'transformers', 'dist');
const outDir = path.join(ROOT, 'src', 'vendor');

fs.mkdirSync(outDir, { recursive: true });

// Strip sourcemap reference so Chrome extension DevTools logs zero warnings.
const jsRaw = fs.readFileSync(path.join(srcDist, 'transformers.min.js'), 'utf8');
const jsClean = jsRaw.replace(/\/\/# sourceMappingURL=.*$/m, '');
fs.writeFileSync(path.join(outDir, 'transformers.bundle.js'), jsClean);

for (const wasm of ['ort-wasm-simd.wasm', 'ort-wasm.wasm']) {
  fs.copyFileSync(path.join(srcDist, wasm), path.join(outDir, wasm));
}

console.log('Copied transformers.bundle.js and ONNX WASM runtimes to src/vendor/');
