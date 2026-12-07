import { readdir, readFile } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';

const sourceRoot = resolve('src');
const runtimeExtensions = new Set(['.ts', '.svelte', '.js', '.mjs', '.html']);
const violations = [];

const allowedLocalStorage = new Set([
  'src/app.html',
  'src/routes/+page.svelte',
  'src/routes/advanced/+page.svelte'
]);
const allowedIndexedDb = new Set(['src/lib/annotations/annotation-drafts.ts']);
const allowedBundledAssetFetch = 'src/lib/pdf/shaped-text.ts';

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const absolutePath = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(absolutePath)));
      continue;
    }

    const extension = entry.name.slice(entry.name.lastIndexOf('.'));
    if (entry.isFile() && runtimeExtensions.has(extension) && !/\.test\./.test(entry.name)) {
      files.push(absolutePath);
    }
  }

  return files;
}

function addViolation(file, message) {
  violations.push(`  ${file}: ${message}`);
}

const files = await collectFiles(sourceRoot);
for (const absolutePath of files) {
  const file = relative(process.cwd(), absolutePath).split(sep).join('/');
  const source = await readFile(absolutePath, 'utf8');

  const fetchCalls = [...source.matchAll(/\bfetch\s*\(/g)];
  if (fetchCalls.length > 0) {
    const isExpectedBundledFontFetch =
      file === allowedBundledAssetFetch &&
      fetchCalls.length === 1 &&
      /fetch\(notoSansDevanagariUrl\)/.test(source);

    if (!isExpectedBundledFontFetch) {
      addViolation(
        file,
        'unexpected fetch() call; runtime network access must be reviewed and explicitly allowlisted'
      );
    }
  }

  const forbiddenApis = [
    [/\bXMLHttpRequest\b/, 'XMLHttpRequest'],
    [/\bWebSocket\b/, 'WebSocket'],
    [/\bEventSource\b/, 'EventSource'],
    [/\bsendBeacon\s*\(/, 'sendBeacon'],
    [/\bimportScripts\s*\(/, 'importScripts'],
    [/\bnavigator\s*\.\s*clipboard\b/, 'navigator.clipboard'],
    [/\bnavigator\s*\.\s*serviceWorker\b/, 'navigator.serviceWorker'],
    [/\bdocument\s*\.\s*cookie\b/, 'document.cookie'],
    [/\bconsole\s*\.\s*(?:log|info|warn|error|debug|trace)\s*\(/, 'console logging']
  ];

  for (const [pattern, label] of forbiddenApis) {
    if (pattern.test(source)) addViolation(file, `unexpected ${label} usage`);
  }

  if (/\blocalStorage\b/.test(source) && !allowedLocalStorage.has(file)) {
    addViolation(file, 'localStorage usage is not in the reviewed local-preferences allowlist');
  }

  if (/\bsessionStorage\b/.test(source)) {
    addViolation(file, 'sessionStorage usage requires privacy review');
  }

  if (/\bindexedDB\b/.test(source) && !allowedIndexedDb.has(file)) {
    addViolation(file, 'IndexedDB usage is not in the reviewed annotation-draft allowlist');
  }
}

console.log(
  `Scanned ${files.length} runtime source files for network, logging and browser-storage boundaries.`
);
console.log(
  'Reviewed local-only exceptions: bundled font asset fetch, theme/workflow preferences, and opt-in annotation drafts.'
);

if (violations.length > 0) {
  console.error('Runtime boundary audit failed:');
  for (const violation of violations) console.error(violation);
  process.exitCode = 1;
} else {
  console.log('No unreviewed network, logging or browser-storage APIs found.');
}
