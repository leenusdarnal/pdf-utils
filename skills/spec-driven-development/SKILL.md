---
name: spec-driven-development
description: Define substantial PDF Utils features, refactors and migrations with requirements, PDF-specific acceptance criteria and verifiable delivery slices.
license: MIT
---

# Spec-Driven Development

Use before substantial features, architecture changes, refactors or migrations. Do not create paperwork for trivial fixes.

## Workflow

1. Inspect the existing UI, services, adapters, tests, roadmap and implementation gates.
2. Define user outcome, supported input/output, goals, non-goals and constraints.
3. Separate confirmed requirements, assumptions, options and unresolved owner decisions.
4. Identify PDF fidelity, privacy, security, licensing, browser, memory, performance and accessibility risks.
5. Choose the simplest architecture consistent with existing boundaries; keep parsing and binary manipulation out of UI components.
6. Define observable acceptance criteria, including malformed inputs, cancellation, source-byte immutability, cleanup and output reopenability where relevant.
7. Map each important requirement to an implementation slice, regression test and evidence artifact.
8. Identify dependencies, manual independent-reader checks, rollback and release gates.
9. Update the plan when discoveries change scope; seek approval for material scope or architecture changes.

## Inputs

- The intended user outcome and affected workflow.
- Existing requirements, architecture decisions, implementation gates and relevant source/tests.
- Known constraints, dependencies, risks and unresolved owner decisions.

If a requirement or approval is missing and could change scope, stop and surface the decision.

## Not a substitute for

This skill does not replace product-owner approval, detailed threat analysis, implementation, code review or test evidence. It defines what should be built and how completion will be demonstrated.

## Outputs

Problem and user scenario; goals/non-goals; requirements and constraints; assumptions and owner decisions; architecture/data boundaries; risks; acceptance criteria; small delivery slices; automated and manual verification; rollout/rollback.

## PDF Utils acceptance prompts

Ask what structures must survive (text, images, page boxes/rotation, forms, annotations, links, bookmarks, metadata, attachments and signatures). State intentional losses. Define size/page/object limits, memory/cancellation behavior, local-only processing expectations and exact independent-reader checks.

## Stop and escalate

Do not invent an approved requirement from an assumption. Pause for ambiguous data handling, licensing, cryptographic/security decisions, destructive behavior, material architecture changes or unapproved remote processing.

## Completion criteria

The next slice is bounded, criteria are testable, dependencies and risks are explicit, and each important requirement has planned verification evidence.
