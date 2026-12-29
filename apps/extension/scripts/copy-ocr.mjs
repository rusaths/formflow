// Copies the OCR engine and English data into the built extension.
import { cpSync, mkdirSync, readdirSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const engine = realpathSync(path.dirname(require.resolve('tesseract.js/package.json')));
const core = path.dirname(createRequire(path.join(engine, 'package.json')).resolve('tesseract.js-core/package.json'));
const english = path.dirname(require.resolve('@tesseract.js-data/eng/package.json'));
const out = path.resolve(import.meta.dirname, '../dist/ocr');

mkdirSync(path.join(out, 'core'), { recursive: true });
mkdirSync(path.join(out, 'lang'), { recursive: true });
cpSync(path.join(engine, 'dist/worker.min.js'), path.join(out, 'worker.min.js'));
for (const file of readdirSync(core)) {
  if (/^tesseract-core.*lstm.*\.(js|wasm)$/.test(file)) cpSync(path.join(core, file), path.join(out, 'core', file));
}
cpSync(path.join(english, '4.0.0_best_int/eng.traineddata.gz'), path.join(out, 'lang/eng.traineddata.gz'));
console.log('[formflow-extension] copied on-device OCR files');
