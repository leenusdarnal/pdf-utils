import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const repositoryRoot = process.cwd();
const validatorPath = resolve(repositoryRoot, 'scripts/validate-damaged-pdf-manifest.mjs');
const manifestSource = resolve(repositoryRoot, 'experiments/damaged-pdf-corpus/candidates.json');
const schemaSource = resolve(
  repositoryRoot,
  'experiments/damaged-pdf-corpus/candidates.schema.json'
);
const reportPaths = [
  'baselines/poppler-25.06.0.md',
  'baselines/mupdf-1.26.7.md',
  'baselines/qpdf-pdfjs-2026-12-22.md',
  'baselines/reader-compatibility-2026-12-22.md'
];

type Manifest = {
  fixtures: Array<{ id: string; sha256: string; license: string }>;
  baseline_reports: string[];
  [key: string]: unknown;
};

const temporaryRoots: string[] = [];

function createManifestSandbox() {
  const root = mkdtempSync(join(tmpdir(), 'pdf-utils-corpus-manifest-'));
  temporaryRoots.push(root);
  const corpusDirectory = join(root, 'experiments/damaged-pdf-corpus');
  mkdirSync(join(corpusDirectory, 'baselines'), { recursive: true });
  mkdirSync(join(root, 'scripts'), { recursive: true });

  const manifest = JSON.parse(readFileSync(manifestSource, 'utf8')) as Manifest;
  const schema = readFileSync(schemaSource, 'utf8');
  writeFileSync(join(corpusDirectory, 'candidates.json'), JSON.stringify(manifest, null, 2));
  writeFileSync(join(corpusDirectory, 'candidates.schema.json'), schema);
  for (const report of reportPaths) {
    writeFileSync(join(corpusDirectory, report), '# Test baseline\n');
  }

  return { root, manifest, manifestPath: join(corpusDirectory, 'candidates.json') };
}

function validate(root: string) {
  return spawnSync(process.execPath, [validatorPath, '--root', root], {
    encoding: 'utf8'
  });
}

function saveManifest(path: string, manifest: Manifest) {
  writeFileSync(path, JSON.stringify(manifest, null, 2));
}

afterEach(() => {
  for (const root of temporaryRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('damaged PDF corpus manifest validation', () => {
  it('accepts the pinned six-reader pilot manifest when every referenced report exists', () => {
    const { root } = createManifestSandbox();

    const result = validate(root);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Validated 7 fixtures, 4 reports');
  });

  it('rejects duplicate fixture identifiers', () => {
    const { root, manifest, manifestPath } = createManifestSandbox();
    manifest.fixtures[1].id = manifest.fixtures[0].id;
    saveManifest(manifestPath, manifest);

    const result = validate(root);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Duplicate fixture id');
  });

  it('rejects malformed SHA-256 values', () => {
    const { root, manifest, manifestPath } = createManifestSandbox();
    manifest.fixtures[0].sha256 = 'not-a-checksum';
    saveManifest(manifestPath, manifest);

    const result = validate(root);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('sha256 must be a 64-character lowercase SHA-256 digest');
  });

  it('rejects fixtures without an explicit CC0 rights declaration', () => {
    const { root, manifest, manifestPath } = createManifestSandbox();
    manifest.fixtures[0].license = 'unknown';
    saveManifest(manifestPath, manifest);

    const result = validate(root);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('verified CC0-1.0 rights');
  });

  it('rejects missing or unapproved baseline report paths', () => {
    const { root, manifest, manifestPath } = createManifestSandbox();
    manifest.baseline_reports[0] = '../outside.md';
    saveManifest(manifestPath, manifest);

    const result = validate(root);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Unsupported baseline report path');
  });

  it('rejects incomplete independent-reader coverage', () => {
    const { root, manifest, manifestPath } = createManifestSandbox();
    manifest.reader_families = ['Poppler', 'MuPDF'];
    saveManifest(manifestPath, manifest);

    const result = validate(root);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Reader family list is incomplete or contains duplicates');
  });
});
