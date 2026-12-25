import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const assetRoot = resolve(root, 'vendor/qpdf-wasm/12.4.4');
const requiredFiles = [
  'qpdf.js',
  'qpdf.wasm',
  'BUILDINFO.txt',
  'SHA256SUMS',
  'THIRD_PARTY_NOTICES.md',
  'licenses/QPDF-LICENSE.txt',
  'licenses/QPDF-NOTICE.md',
  'licenses/EMSCRIPTEN-LICENSE.txt',
  'licenses/ZLIB-LICENSE.txt',
  'licenses/IJG-README.txt'
];

async function sha256(path) {
  const bytes = await readFile(path);
  return createHash('sha256').update(bytes).digest('hex');
}

async function main() {
  const buildInfo = await readFile(resolve(assetRoot, 'BUILDINFO.txt'), 'utf8');
  if (!/^qpdf_version=12\.4\.4$/m.test(buildInfo)) {
    throw new Error('The vendored qpdf build metadata must identify qpdf 12.4.4.');
  }

  for (const relativePath of requiredFiles) {
    await readFile(resolve(assetRoot, relativePath));
  }

  const manifest = await readFile(resolve(assetRoot, 'SHA256SUMS'), 'utf8');
  const expected = new Map(
    manifest
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const match = line.match(/^([a-f0-9]{64})\s+(.+)$/);
        if (!match) throw new Error('Malformed qpdf SHA256SUMS entry.');
        return [match[2].trim(), match[1]];
      })
  );

  for (const name of ['qpdf.js', 'qpdf.wasm']) {
    const digest = await sha256(resolve(assetRoot, name));
    if (expected.get(name) !== digest) {
      throw new Error('The vendored ' + name + ' failed its SHA-256 check.');
    }
  }

  const require = createRequire(import.meta.url);
  const packageEntry = require.resolve('pdfstudio');
  const packageWasmDirectory = resolve(dirname(packageEntry), 'wasm');
  await mkdir(packageWasmDirectory, { recursive: true });

  const targetJs = resolve(packageWasmDirectory, 'qpdf.js');
  const targetWasm = resolve(packageWasmDirectory, 'qpdf.wasm');
  await copyFile(resolve(assetRoot, 'qpdf.js'), targetJs);
  await copyFile(resolve(assetRoot, 'qpdf.wasm'), targetWasm);

  const verification = spawnSync(
    process.execPath,
    [resolve(root, 'scripts/qpdf-wasm/verify.mjs'), targetJs, targetWasm],
    { encoding: 'utf8' }
  );
  if (verification.status !== 0) {
    throw new Error(
      'The installed qpdf WASM pair failed its runtime version check.\n' +
        (verification.stdout ?? '') +
        (verification.stderr ?? '')
    );
  }

  console.info(
    'Installed verified qpdf 12.4.4 WASM into pdfstudio. ' +
      'The wrapper API remains unchanged; the bundled qpdf engine is replaced.'
  );
  console.info(verification.stdout.trim());
}

main().catch((error) => {
  console.error('Could not install the pinned qpdf WASM build.', error);
  process.exitCode = 1;
});
