import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const source = 'https://arxiv.org/pdf/2402.18770v1';
const expectedSha256 = '2b22841d8a64b271d7def6fa15aa0b5b98f533ae259e4108eb7104320f07cf10';
const expectedBytes = 430745;
const outputDirectory = join(process.cwd(), '.cache', 'real-world-fixtures');
const outputPath = join(outputDirectory, 'arxiv-rational-cherednik-torus-knots.pdf');
const maxAttempts = 3;

function verifyFixture(bytes: Buffer): void {
  if (bytes.length !== expectedBytes) {
    throw new Error(`Unexpected fixture size: received ${bytes.length} bytes.`);
  }
  if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('The downloaded real-world fixture is not a PDF.');
  }

  const actualSha256 = createHash('sha256').update(bytes).digest('hex');
  if (actualSha256 !== expectedSha256) {
    throw new Error(`Real-world fixture checksum mismatch: ${actualSha256}`);
  }
}

await mkdir(outputDirectory, { recursive: true });

try {
  const cachedBytes = await readFile(outputPath);
  verifyFixture(cachedBytes);
  process.stdout.write(`Reused verified real-world PDF fixture cache: ${outputPath}\\n`);
  process.exit(0);
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
    process.stderr.write(`Discarding invalid cached PDF fixture: ${String(error)}\\n`);
  }
}

let lastError: unknown;
for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
  try {
    const response = await fetch(source, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const bytes = Buffer.from(await response.arrayBuffer());
    verifyFixture(bytes);
    await writeFile(outputPath, bytes);
    process.stdout.write(`Verified and staged real-world PDF fixture: ${outputPath}\\n`);
    process.exit(0);
  } catch (error) {
    lastError = error;
    if (attempt < maxAttempts) {
      const delayMs = 1_000 * 2 ** (attempt - 1);
      process.stderr.write(
        `Fixture download attempt ${attempt}/${maxAttempts} failed: ${String(error)}. Retrying in ${delayMs} ms.\\n`
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

throw new Error(
  `Unable to download and verify the pinned real-world PDF fixture after ${maxAttempts} attempts: ${String(lastError)}`
);
