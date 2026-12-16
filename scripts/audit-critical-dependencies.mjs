import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));

const criticalPackages = [
  'pdf-lib',
  'pdfstudio',
  'pdfjs-dist',
  'tesseract.js',
  'tesseract.js-core',
  'harfbuzzjs',
  '@tesseract.js-data/eng'
];
const problems = [];
const exactVersion = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

if (lock.lockfileVersion !== 3) {
  problems.push(`Expected npm lockfileVersion 3, found ${lock.lockfileVersion ?? 'missing'}.`);
}

for (const name of criticalPackages) {
  const declaredVersion = manifest.dependencies?.[name];
  const rootVersion = lock.packages?.['']?.dependencies?.[name];
  const locked = lock.packages?.[`node_modules/${name}`];

  if (typeof declaredVersion !== 'string' || !exactVersion.test(declaredVersion)) {
    problems.push(
      `${name}: package.json must pin an exact version (found ${declaredVersion ?? 'missing'}).`
    );
    continue;
  }
  if (rootVersion !== declaredVersion) {
    problems.push(`${name}: package-lock root declaration does not match package.json.`);
  }
  if (!locked || locked.version !== declaredVersion) {
    problems.push(`${name}: installed lockfile entry does not match the exact declared version.`);
    continue;
  }

  if (typeof locked.resolved !== 'string') {
    problems.push(`${name}: lockfile is missing its resolved registry tarball URL.`);
  } else {
    try {
      const url = new URL(locked.resolved);
      const tarballName = name.split('/').at(-1);
      if (url.protocol !== 'https:' || url.hostname !== 'registry.npmjs.org') {
        problems.push(`${name}: expected an HTTPS npm registry tarball URL.`);
      }
      if (
        !url.pathname.endsWith(`-${declaredVersion}.tgz`) ||
        !url.pathname.includes(`/${tarballName}/-/`)
      ) {
        problems.push(`${name}: resolved tarball path does not match the pinned package/version.`);
      }
    } catch {
      problems.push(`${name}: lockfile resolved URL is invalid.`);
    }
  }

  if (
    typeof locked.integrity !== 'string' ||
    !/^sha512-[A-Za-z0-9+/]+={0,2}$/.test(locked.integrity)
  ) {
    problems.push(`${name}: lockfile must contain a SHA-512 integrity anchor.`);
  }

  console.log(`${name}@${declaredVersion}: exact pin and lockfile integrity anchor present.`);
  if (locked.hasInstallScript) {
    console.warn(
      `${name}@${declaredVersion}: package declares an install script; inspect it on updates.`
    );
  }
}

if (problems.length > 0) {
  console.error('Critical dependency lockfile audit failed:');
  for (const problem of problems) console.error(`- ${problem}`);
  process.exitCode = 1;
} else {
  console.log(
    'Critical direct dependencies are exactly pinned and match HTTPS npm tarball URLs plus SHA-512 lockfile integrity values.'
  );
  console.log(
    'This verifies lockfile consistency only; it does not prove publisher identity, provenance attestations, WASM reproducibility, runtime safety or licence compliance.'
  );
}
