#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWED_READERS = ['Poppler', 'MuPDF', 'pypdf', 'pdfminer.six', 'qpdf', 'PDF.js'];
const HASH_40 = /^[a-f0-9]{40}$/;
const HASH_64 = /^[a-f0-9]{64}$/;
const ID = /^[a-z0-9-]+$/;
const DATE = /^\\d{4}-\\d{2}-\\d{2}$/;

function parseArgs(argv) {
  const options = {
    root: DEFAULT_ROOT,
    manifest: 'experiments/damaged-pdf-corpus/candidates.json'
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--root' || argument === '--manifest') {
      const value = argv[index + 1];
      if (!value) throw new Error(`Missing value for ${argument}.`);
      options[argument.slice(2)] = value;
      index += 1;
    } else {
      throw new Error(`Unknown argument: ${argument}`);
    }
  }
  return options;
}

function isHttpsUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function hasExactKeys(value, allowed, label, errors) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    errors.push(`${label} must be an object.`);
    return;
  }
  const unexpected = Object.keys(value).filter((key) => !allowed.includes(key));
  for (const key of unexpected) {
    errors.push(`${label} contains unsupported property "${key}".`);
  }
}

function requireKeys(value, required, label, errors) {
  for (const key of required) {
    if (!(key in value)) errors.push(`${label} is missing required property "${key}".`);
  }
}

function validateManifest(manifest, root, schema) {
  const errors = [];
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return ['Manifest must be an object.'];
  }

  const schemaProperties = Object.keys(schema.properties ?? {});
  const schemaRequired = schema.required ?? [];
  hasExactKeys(manifest, schemaProperties, 'Manifest', errors);
  requireKeys(manifest, schemaRequired, 'Manifest', errors);

  const constants = {
    schema_version: '1.0.0',
    status: 'integrity-verified-partially-baselined',
    classification: 'synthetic-corruption',
    baseline_status: 'six-reader-observed-unreviewed'
  };
  for (const [key, expected] of Object.entries(constants)) {
    if (manifest[key] !== expected) {
      errors.push(`Manifest ${key} must be "${expected}".`);
    }
  }
  if (typeof manifest.corpus_id !== 'string' || !manifest.corpus_id.trim()) {
    errors.push('Manifest corpus_id must be a non-empty string.');
  }

  const source = manifest.source;
  const sourceSchema = schema.properties?.source;
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    errors.push('Manifest source must be an object.');
  } else {
    hasExactKeys(source, Object.keys(sourceSchema?.properties ?? {}), 'Manifest source', errors);
    requireKeys(source, sourceSchema?.required ?? [], 'Manifest source', errors);
    if (!isHttpsUrl(source.repository)) {
      errors.push('Source repository must be an HTTPS URL.');
    }
    if (typeof source.revision !== 'string' || !HASH_40.test(source.revision)) {
      errors.push('Source revision must be a 40-character lowercase Git commit SHA.');
    }
    if (typeof source.catalog_blob_sha !== 'string' || !HASH_40.test(source.catalog_blob_sha)) {
      errors.push('Source catalog_blob_sha must be a 40-character lowercase Git blob SHA.');
    }
    if (source.catalog_license !== 'CC0-1.0' || source.fixture_license_default !== 'CC0-1.0') {
      errors.push('This pilot accepts only explicitly recorded CC0-1.0 catalog and fixture rights.');
    }
    if (source.acquisition_method !== 'pinned-git-blob-api') {
      errors.push('Source acquisition_method must be pinned-git-blob-api.');
    }
    if (typeof source.catalog_path !== 'string' || !source.catalog_path.trim()) {
      errors.push('Source catalog_path must be non-empty.');
    }
    if (typeof source.rights_note !== 'string' || !source.rights_note.trim()) {
      errors.push('Source rights_note must document the file-level rights basis.');
    }
    const dateIsValid =
      typeof source.acquisition_verified_at === 'string' &&
      DATE.test(source.acquisition_verified_at) &&
      !Number.isNaN(Date.parse(source.acquisition_verified_at)) &&
      new Date(source.acquisition_verified_at).toISOString().slice(0, 10) ===
        source.acquisition_verified_at;
    if (!dateIsValid) {
      errors.push('Source acquisition_verified_at must be an ISO calendar date.');
    }
  }

  if (!Array.isArray(manifest.fixtures) || manifest.fixtures.length === 0) {
    errors.push('Manifest fixtures must be a non-empty array.');
  } else {
    const fixtureIds = new Set();
    const fixtureSchema = schema.properties?.fixtures?.items;
    const required = fixtureSchema?.required ?? [];
    const allowed = Object.keys(fixtureSchema?.properties ?? {});
    for (const [index, fixture] of manifest.fixtures.entries()) {
      const label = `Fixture[${index}]`;
      if (!fixture || typeof fixture !== 'object' || Array.isArray(fixture)) {
        errors.push(`${label} must be an object.`);
        continue;
      }
      hasExactKeys(fixture, allowed, label, errors);
      requireKeys(fixture, required, label, errors);
      if (typeof fixture.id !== 'string' || !ID.test(fixture.id)) {
        errors.push(`${label} id must contain lowercase letters, digits and hyphens only.`);
      }
      if (fixtureIds.has(fixture.id)) {
        errors.push(`Duplicate fixture id "${fixture.id}".`);
      }
      fixtureIds.add(fixture.id);
      if (!isHttpsUrl(fixture.url)) errors.push(`${label} url must be HTTPS.`);
      if (fixture.license !== 'CC0-1.0' || fixture.status !== 'integrity-verified') {
        errors.push(`${label} must have verified CC0-1.0 rights and integrity status.`);
      }
      if (!Number.isSafeInteger(fixture.size_bytes) || fixture.size_bytes < 1) {
        errors.push(`${label} size_bytes must be a positive safe integer.`);
      }
      if (typeof fixture.sha256 !== 'string' || !HASH_64.test(fixture.sha256)) {
        errors.push(`${label} sha256 must be a 64-character lowercase SHA-256 digest.`);
      }
      if (typeof fixture.source_blob_sha !== 'string' || !HASH_40.test(fixture.source_blob_sha)) {
        errors.push(`${label} source_blob_sha must be a 40-character lowercase Git blob SHA.`);
      }
      for (const key of ['corruption_class', 'description', 'source_script']) {
        if (typeof fixture[key] !== 'string' || !fixture[key].trim()) {
          errors.push(`${label} ${key} must be non-empty.`);
        }
      }
    }
  }

  const reports = manifest.baseline_reports;
  const allowedReports = schema.properties?.baseline_reports?.items?.enum ?? [];
  if (!Array.isArray(reports) || reports.length < 4) {
    errors.push('Manifest baseline_reports must contain at least four reader reports.');
  } else {
    if (new Set(reports).size !== reports.length) {
      errors.push('Manifest baseline_reports must not contain duplicates.');
    }
    for (const report of reports) {
      if (!allowedReports.includes(report)) {
        errors.push(`Unsupported baseline report path "${report}".`);
        continue;
      }
      const corpusRoot = resolve(root, 'experiments/damaged-pdf-corpus');
      const reportPath = resolve(corpusRoot, report);
      const relativePath = relative(corpusRoot, reportPath);
      if (relativePath.startsWith('..') || isAbsolute(relativePath) || !existsSync(reportPath)) {
        errors.push(`Baseline report "${report}" does not exist inside the corpus directory.`);
      }
    }
  }
  if (
    manifest.baseline_report !== undefined &&
    (!allowedReports.includes(manifest.baseline_report) ||
      !reports?.includes(manifest.baseline_report))
  ) {
    errors.push('Legacy baseline_report must be an allowed path included in baseline_reports.');
  }

  const readers = manifest.reader_families;
  const readersAreComplete =
    Array.isArray(readers) &&
    readers.length === ALLOWED_READERS.length &&
    new Set(readers).size === ALLOWED_READERS.length &&
    ALLOWED_READERS.every((reader) => readers.includes(reader));
  if (!readersAreComplete) {
    errors.push(
      `Manifest reader_families must list each supported reader exactly once: ${ALLOWED_READERS.join(', ')}.`
    );
  }
  if (!Array.isArray(manifest.pending_readers) || manifest.pending_readers.length !== 0) {
    errors.push('Manifest pending_readers must be empty when baseline_status says six-reader-observed.');
  }

  return errors;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const root = resolve(options.root);
  const manifestPath = resolve(root, options.manifest);
  const schemaPath = join(root, 'experiments/damaged-pdf-corpus/candidates.schema.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
  const errors = validateManifest(manifest, root, schema);

  if (errors.length > 0) {
    console.error('Damaged PDF corpus manifest validation failed:');
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
    return;
  }

  console.log(
    `Validated ${manifest.fixtures.length} checksum-pinned CC0 fixtures and ${manifest.baseline_reports.length} independent-reader reports.`
  );
  console.log(
    'Manifest validation checks provenance fields, rights declarations, SHA formats, unique fixture IDs, reader coverage and local report references.'
  );
  console.log(
    'It does not verify upstream rights independently, download fixtures, rerun parsers or certify repair quality.'
  );
}

main();
