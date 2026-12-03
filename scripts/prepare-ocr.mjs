import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const packageRoot = name => dirname(require.resolve(`${name}/package.json`));
const output = new URL('../public/ocr/', import.meta.url);

await mkdir(output, { recursive: true });
const assets = [
  [join(packageRoot('tesseract.js'), 'dist/worker.min.js'), 'worker.min.js'],
  [join(packageRoot('tesseract.js'), 'dist/worker.min.js.LICENSE.txt'), 'worker.min.js.LICENSE.txt'],
  [join(packageRoot('tesseract.js-core'), 'tesseract-core-lstm.wasm.js'), 'tesseract-core-lstm.wasm.js'],
  [join(packageRoot('tesseract.js-core'), 'LICENSE'), 'tesseract-core-LICENSE.txt'],
  ...['por', 'eng'].map(lang => [
    join(packageRoot(`@tesseract.js-data/${lang}`), '4.0.0_best_int', `${lang}.traineddata.gz`),
    `${lang}.traineddata.gz`
  ])
];
await Promise.all(assets.map(([source, name]) => copyFile(source, new URL(name, output))));
