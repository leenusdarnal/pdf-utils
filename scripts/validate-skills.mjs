import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skillsRoot = path.join(root, 'skills');
const requiredSections = [
  'Inputs',
  'Outputs',
  'Completion criteria',
  'Stop and escalate',
  'Not a substitute for'
];

export function validateSkill(content, expectedName) {
  const errors = [];
  const frontmatter = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);

  if (!frontmatter) {
    return ['missing YAML frontmatter'];
  }

  const metadata = Object.fromEntries(
    [...frontmatter[1].matchAll(/^([a-z][a-z0-9_-]*):\s*(.+)\s*$/gm)].map(([, key, value]) => [
      key,
      value.trim().replace(/^["']|["']$/g, '')
    ])
  );

  if (metadata.name !== expectedName) {
    errors.push(`name must be "${expectedName}"`);
  }
  if (!metadata.description) errors.push('description must be non-empty');
  if (metadata.license !== 'MIT') errors.push('license must be "MIT"');

  for (const section of requiredSections) {
    const heading = new RegExp(`^## ${section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm');
    if (!heading.test(content)) errors.push(`missing section: ${section}`);
  }

  return errors;
}

export function validateSkills(rootDir = skillsRoot) {
  const directories = readdirSync(rootDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const errors = [];

  if (directories.length !== 5) {
    errors.push(`expected exactly 5 focused skills; found ${directories.length}`);
  }

  for (const name of directories) {
    const file = path.join(rootDir, name, 'SKILL.md');
    let content;
    try {
      content = readFileSync(file, 'utf8');
    } catch {
      errors.push(`${name}: missing SKILL.md`);
      continue;
    }

    for (const error of validateSkill(content, name)) {
      errors.push(`${name}: ${error}`);
    }
  }

  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const errors = validateSkills();
  if (errors.length) {
    console.error('Skill contract validation failed:');
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
  } else {
    console.log('Validated five PDF Utils skills and their ForgeKit usage contracts.');
  }
}
