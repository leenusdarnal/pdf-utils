import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const jsPath = resolve(process.argv[2] ?? '');
const wasmPath = resolve(process.argv[3] ?? '');
assert.ok(jsPath.endsWith('qpdf.js'), 'Expected qpdf.js path');
assert.ok(wasmPath.endsWith('qpdf.wasm'), 'Expected qpdf.wasm path');

let stdout = '';
let stderr = '';
const { default: createQpdfModule } = await import(pathToFileURL(jsPath).href);
const module = await createQpdfModule({
  print: (line) => {
    stdout += `${line}\n`;
  },
  printErr: (line) => {
    stderr += `${line}\n`;
  }
});
const exitCode = module.callMain(['--version']);
const output = `${stdout}\n${stderr}`;
assert.equal(exitCode, 0, `qpdf --version exited with ${exitCode}`);
assert.match(output, /qpdf version 12\.4\.4/, 'Built WASM did not report qpdf 12.4.4');
console.log(output.trim());
