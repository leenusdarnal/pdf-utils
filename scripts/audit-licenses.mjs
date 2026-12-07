import { readFileSync } from 'node:fs';

const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
const packages = Object.entries(lock.packages ?? {}).filter(([path]) => path);

const missing = packages.filter(([, metadata]) => {
  return typeof metadata.license !== 'string' || metadata.license.trim().length === 0;
});

const summary = new Map();
for (const [, metadata] of packages) {
  const license =
    typeof metadata.license === 'string' && metadata.license.trim()
      ? metadata.license.trim()
      : '(missing)';
  summary.set(license, (summary.get(license) ?? 0) + 1);
}

console.log(`Checked ${packages.length} locked npm package records.`);
for (const [license, count] of [...summary.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  console.log(`  ${license}: ${count}`);
}

if (missing.length > 0) {
  console.error('Packages with missing licence metadata:');
  for (const [path, metadata] of missing) {
    console.error(`  ${path || '(root)'}@${metadata.version ?? 'unknown'}`);
  }
  process.exitCode = 1;
} else {
  console.log('All locked package records declare licence metadata.');
}

console.log(
  'Note: this checks lockfile metadata only. Review upstream licence texts, bundled notices, fonts and fixtures before release.'
);
