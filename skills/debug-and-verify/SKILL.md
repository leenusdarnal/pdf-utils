---
name: debug-and-verify
description: Diagnose PDF Utils CI, browser, PDF parsing, OCR, worker, memory and output-fidelity failures using reproducible evidence and minimal fixes.
license: MIT
---

# Debug and Verify

## Non-negotiable rule

Preserve the original failure and fix its cause. Never guess, suppress symptoms or claim success without evidence.

## Workflow

1. Capture exact command/action, logs, exit code, commit SHA, environment, dependency versions and recent changes.
2. Inspect the first meaningful error and relevant source, tests, workflow configuration and history.
3. Reproduce the smallest reliable failure; record when reproduction is unavailable.
4. Form a falsifiable hypothesis and test it with a focused experiment.
5. Add a regression test before changing behavior where practical.
6. Make the smallest safe root-cause fix.
7. Run targeted tests, related unit/browser tests, formatting, type checks, builds and applicable security/privacy checks.
8. Inspect the full diff and verify the original failure on the intended revision/environment.
9. Inspect the latest hosted CI run for the exact PR head SHA.

## PDF Utils diagnostic dimensions

Check parser/writer interoperability, source immutability, text order and extraction, page geometry/rotation, form and outline preservation, OCR ground-truth metrics, worker termination, object-URL/canvas cleanup, cancellation, memory growth and browser-specific behavior as applicable. Use Poppler/MuPDF evidence where configured; distinguish these from PDF.js/pdf-lib self-reopen checks.

## CI safeguards

Never disable workflows/tests, weaken thresholds without approved evidence, add blanket ignores, discard errors or use unconditional success fallbacks. Distinguish product defects, flaky tests, environment/permissions failures and dependency issues. A local pass is not hosted CI proof.

## Inputs

- The exact failing command, workflow/job, runtime symptom or unexpected behavior.
- The commit/revision, environment, dependency versions and complete relevant logs.
- Relevant source, tests, workflow configuration and recent changes.

If logs or the exact revision are unavailable, state the limitation and avoid claiming a confirmed root cause.

## Not a substitute for

This skill does not replace production code review, security threat modeling, independent PDF-reader acceptance or manual device/accessibility testing. Passing a diagnostic or regression test is not proof of overall product quality.

## Required diagnosis record

Symptoms and reproduction; revision/environment; first meaningful failure; hypotheses and experiments; confirmed cause or explicit unknown; minimal fix; regression coverage; exact checks/results; skipped checks; residual risk.

## Stop and escalate

Stop before destructive document/data repair, production mutation or permission changes without authorization. Escalate suspected data corruption, privacy exposure, active compromise or a risk outside the approved scope.

## Completion

The original failure is retested, relevant regressions and checks pass, exact-head hosted CI is inspected where applicable, the diff is reviewed and remaining uncertainty is disclosed.
