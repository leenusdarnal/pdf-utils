import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { validateSkill, validateSkills } from "./validate-skills.mjs";

const validSkill = (name) => `---
name: ${name}
description: A focused test skill.
license: MIT
---

## Inputs

Input context.

## Outputs

Expected output.

## Completion criteria

Completion evidence.

## Stop and escalate

Escalation conditions.

## Not a substitute for

Explicit boundaries.
`;

test("accepts a skill with complete metadata and contract sections", () => {
  assert.deepEqual(validateSkill(validSkill("example"), "example"), []);
});

test("reports missing metadata and contract sections", () => {
  const errors = validateSkill("# Incomplete", "example");
  assert.ok(errors.includes("missing YAML frontmatter"));
});

test("validates the repository's five skill directories", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "pdf-utils-skills-"));
  try {
    for (const name of [
      "research-and-documentation",
      "spec-driven-development",
      "debug-and-verify",
      "production-code-review",
      "threat-modeling",
    ]) {
      const directory = path.join(root, name);
      mkdirSync(directory);
      writeFileSync(path.join(directory, "SKILL.md"), validSkill(name));
    }
    assert.deepEqual(validateSkills(root), []);
    mkdirSync(path.join(root, "unused-skill"));
    assert.ok(validateSkills(root).some((error) => error.includes("expected exactly 5")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
