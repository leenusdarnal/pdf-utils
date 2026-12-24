import { copyFile, mkdir, rm, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const projectRoot = process.cwd();
const staticRoot = resolve(projectRoot, 'static/tesseract');
const coreSource = resolve(projectRoot, 'node_modules/tesseract.js-core');
const workerSource = resolve(projectRoot, 'node_modules/tesseract.js/dist/worker.min.js');
const languageSource = resolve(
  projectRoot,
  'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'
);

// Tesseract.js 7 selects exactly one of these LSTM-only bundles at runtime.
// Keep all three SIMD capability variants; omit legacy and non-WASM artifacts.
const coreFiles = [
  'tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-relaxedsimd-lstm.wasm.js'
];

async function copyOcrAssets() {
  await rm(staticRoot, { recursive: true, force: true });
  await mkdir(join(staticRoot, 'core'), { recursive: true });
  await mkdir(join(staticRoot, 'lang'), { recursive: true });

  await copyFile(workerSource, join(staticRoot, 'worker.min.js'));

  const copiedAssets = [
    join(staticRoot, 'worker.min.js')
  ];

  for (const fileName of coreFiles) {
    const source = join(coreSource, fileName);
    await stat(source);
    const destination = join(staticRoot, 'core', fileName);
    await copyFile(source, destination);
    copiedAssets.push(destination);
  }

  await copyFile(languageSource, join(staticRoot, 'lang', 'eng.traineddata.gz'));
  copiedAssets.push(join(staticRoot, 'lang', 'eng.traineddata.gz'));

  const totalBytes = (
    await Promise.all(copiedAssets.map(async (path) => (await stat(path)).size))
  ).reduce((total, size) => total + size, 0);

  console.info(
    'Prepared English LSTM OCR assets: ' +
      coreFiles.length +
      ' compatible WASM core bundles, one worker, one English model (' +
      totalBytes.toLocaleString('en-US') +
      ' bytes total).'
  );
}

copyOcrAssets().catch((error) => {
  console.error('Could not prepare local OCR assets.', error);
  process.exitCode = 1;
});
