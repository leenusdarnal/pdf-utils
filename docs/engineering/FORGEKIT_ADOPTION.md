# ForgeKit Engineering Adoption

**Status:** adopted as repository guidance; agent-runtime behavior and full skill effectiveness require separate validation.

## Purpose and boundary

PDF Utils uses ForgeKit as an engineering operating method, not as an application framework or scaffold. The application remains on its approved SvelteKit/Svelte/TypeScript/Tailwind and PDF-engine architecture. This adoption must not alter document-processing behavior, deployment architecture or Phase 10 scope.

## Adopted assets

- Root `AGENTS.md`: canonical PDF Utils agent instructions and privacy/security invariants.
- `skills/`: five focused, repository-adapted workflows.
- `CONTRIBUTING.md`: exact-commit verification, CI failure diagnosis and skill selection guidance.
- `.github/pull_request_template.md`: acceptance, risk, verification and manual-check prompts.

## Skill selection

| Skill                      | Trigger                                                                               | Expected evidence                                     |
| -------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| research-and-documentation | Version-sensitive engines, standards, licensing, browser support or dependencies      | Source-backed decision brief                          |
| spec-driven-development    | Substantial feature, refactor, migration or architecture change                       | Requirements, acceptance criteria and delivery slices |
| debug-and-verify           | CI, test, parser, OCR, worker, memory or runtime failure                              | Root-cause record and exact verification              |
| production-code-review     | Pre-merge, pre-release or requested review                                            | Prioritized findings and merge recommendation         |
| threat-modeling            | Sensitive data, hostile files, passwords, remote processing or changed trust boundary | Threat register, mitigations and residual risks       |

Use only the skills relevant to the task. Trivial changes do not require separate artifacts.

## Traceability

For substantial work, maintain a lightweight chain:

`Project outcome → requirement → acceptance criterion → implementation slice → test/manual check → evidence`

Use stable local identifiers when multiple artifacts must be reconciled. Link evidence from the existing `docs/PROJECT_PLAN.md`, QA matrices, verification reports and release checklist rather than creating duplicate trackers.

## Skill contract validation

The five repository skills must expose the shared contract sections: Inputs, Outputs, Completion criteria, Stop and escalate, and Not a substitute for. Their frontmatter must identify the matching skill name, a non-empty description and the MIT license.

Run `npm run skills:check` to validate the inventory and contract. This check is part of `npm run verify:static` and CI. It checks repository structure and required sections only; it cannot prove that an agent discovered, loaded, invoked or correctly applied a skill.

The canonical files remain under `skills/`. Host-specific mirrors are intentionally not added until a target agent surface is selected and its discovery behavior is tested.

## Existing quality systems retained

The existing `npm run verify`, GitHub Actions workflows, PDF operation matrix, implementation gates, release checklist, dependency/license checks and runtime privacy audit remain authoritative. This adoption does not add duplicate CI jobs or weaken existing thresholds.

## Skill-use honesty

For consequential tasks, report whether a skill was discovered, read, natively loaded/invoked (only when the host provides evidence), or manually applied. Reading a skill file is not proof of native loading. Manual application must be supported by the resulting work product.

## Validation limits and follow-up

This PR establishes repository files and contributor guidance. It does not prove that every coding agent automatically discovers or loads the skills. Validate discovery in each intended agent environment separately. Review the skill set when the project architecture, privacy model, PDF engines or delivery workflow materially changes.
