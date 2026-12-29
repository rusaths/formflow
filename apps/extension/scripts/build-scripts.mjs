import './copy-ocr.mjs';
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

fs.mkdirSync(distDir, { recursive: true });

await Promise.all([
  build({
    entryPoints: [path.join(rootDir, 'src/background/index.ts')],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'chrome120',
    outfile: path.join(distDir, 'background.js')
  }),
  build({
    entryPoints: [path.join(rootDir, 'src/content/index.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'chrome120',
    outfile: path.join(distDir, 'content.js')
  })
]);

fs.copyFileSync(
  path.join(rootDir, 'src/manifest.json'),
  path.join(distDir, 'manifest.json')
);

console.log('[formflow-extension] bundled background.js, content.js, and manifest.json');
