import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = process.cwd();
const runtimeDirectory = resolve(root, 'node_modules/onnxruntime-web/dist');
const destination = resolve(root, 'static/ocr-benchmark/onnxruntime');
const packagePath = resolve(root, 'node_modules/onnxruntime-web/package.json');

const runtimePackage = JSON.parse(await readFile(packagePath, 'utf8'));
const files = (await readdir(runtimeDirectory)).filter((file) => file.endsWith('.wasm'));
if (files.length === 0) {
  throw new Error('No ONNX Runtime Web WASM binaries were found in the installed package.');
}

await mkdir(destination, { recursive: true });
for (const file of files) {
  await copyFile(resolve(runtimeDirectory, file), resolve(destination, file));
}

await writeFile(
  resolve(destination, 'version.json'),
  JSON.stringify(
    {
      package: 'onnxruntime-web',
      version: runtimePackage.version,
      wasmFiles: files
    },
    null,
    2
  ) + '\n'
);

process.stdout.write(
  `Copied ${files.length} ONNX Runtime WASM file(s) from onnxruntime-web@${runtimePackage.version}.\n`
);
