import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const source = 'https://arxiv.org/pdf/2402.18770v1';
const expectedSha256 = '2b22841d8a64b271d7def6fa15aa0b5b98f533ae259e4108eb7104320f07cf10';
const outputDirectory = join(process.cwd(), 'test-results', 'real-world-fixtures');
const outputPath = join(outputDirectory, 'arxiv-rational-cherednik-torus-knots.pdf');

const response = await fetch(source, { signal: AbortSignal.timeout(30_000) });
if (!response.ok) {
  throw new Error(`Unable to download the pinned real-world PDF fixture: HTTP ${response.status}`);
}

const bytes = Buffer.from(await response.arrayBuffer());
if (bytes.length !== 430745) {
  throw new Error(`Unexpected fixture size: received ${bytes.length} bytes.`);
}
if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') {
  throw new Error('The downloaded real-world fixture is not a PDF.');
}

const actualSha256 = createHash('sha256').update(bytes).digest('hex');
if (actualSha256 !== expectedSha256) {
  throw new Error(`Real-world fixture checksum mismatch: ${actualSha256}`);
}

await mkdir(outputDirectory, { recursive: true });
await writeFile(outputPath, bytes);
process.stdout.write(`Verified and staged real-world PDF fixture: ${outputPath}\n`);
