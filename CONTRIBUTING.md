# Contributing and CI

## Project and agent instructions

Before substantial work, read [AGENTS.md](AGENTS.md), [Architecture](docs/ARCHITECTURE.md), [Implementation Plan](docs/PROJECT_PLAN.md) and the relevant QA/implementation gates. The repository's ForgeKit-derived workflows are documented in [Engineering Adoption](docs/engineering/FORGKIT_ADOPTION.md).

Select only the relevant skill from `skills/`: research-and-documentation, spec-driven-development, debug-and-verify, production-code-review or threat-modeling. Read its instructions before applying it. Do not claim native skill loading/invocation unless the agent environment provides evidence; manual application is a valid fallback and should be described honestly.

## Required local checks

Use Node.js from `.nvmrc` and install dependencies with:

```sh
npm ci
npx playwright install chromium firefox webkit
npm run verify
```

`npm run verify` is the single local command for dependency audits, Prettier, Svelte/type diagnostics, unit tests, Chromium/Firefox/WebKit browser regressions, the production build, and the GitHub Pages base-path build.

Before committing, use `npm run format` to apply Prettier and `npm run lint` to verify formatting. Pull-request CI is check-only: it reports formatting failures but never pushes formatting commits to contributor branches.

The install step configures two repository-local Git hooks:

- `pre-commit` runs `npm run lint`, preventing formatting-only CI failures.
- `pre-push` runs `npm run verify`, preventing an unverified branch from being pushed accidentally.

CI skips installing hooks and remains the authoritative check. If hooks need to be reinstalled after changing Git configuration, run `npm run prepare`.

## CI failure-prevention rules

1. Finish related source, test, documentation and acceptance-criteria changes before creating a commit. Avoid pushing one file at a time while debugging a single PR.
2. Capture the exact failure, first meaningful error, commit SHA, environment and recent changes. Reproduce and fix the root cause rather than symptoms.
3. Run `npm run verify` against the exact final working tree before pushing. Never report checks as passed when they have not actually completed.
4. Browser tests must wait for an explicit client-hydration marker before dispatching form or file-input events. Then synchronize on observable application state (loaded-file status, selected mode, or accessible status/error messages).
5. Accessibility tests that change theme must wait for active CSS transitions to finish before running axe; two animation frames are not enough when the UI uses color transitions. Avoid arbitrary fixed sleeps.
6. Do not weaken a failing assertion, disable a workflow or add retries to hide a product defect. Capture the failure cause, fix the behavior and add a regression assertion.
7. Review the latest CI run for the current PR head SHA. A green run on an older commit does not validate a newer push.
8. Keep document bytes, extracted text, passwords and sensitive metadata out of logs and reports. Preserve local-only processing and source-file immutability.

## Optional Phase 10 research workflows

The standard `CI` workflow contains the required quality and browser-regression jobs plus a lightweight change-detection job. Browser regression is path-gated: it runs for application, test, build/configuration, dependency, and workflow changes, and is skipped for documentation-only or isolated research-only PRs. It always runs on pushes to `main` and manual CI runs. Expensive/offline benchmark jobs are kept in `.github/workflows/phase-10-research.yml` and are considered only when the relevant experiment paths change. PR title selectors preserve targeted execution:
Both CI jobs cache the lockfile-pinned `node_modules` tree; a cache miss falls back to a clean `npm ci`. The Playwright job also reuses its browser cache. Chromium tests use two workers on the standard two-core GitHub-hosted runner; keep memory-intensive regression cases isolated if parallel execution exposes resource contention.

- `PaddleOCR`: isolated PaddleOCR.js and Tesseract.js browser run, followed by offline Kraken comparison.
- `Kraken segmentation`: repeated segmentation/recognition diagnostics and runtime profiling.
- `damaged PDF baseline`: bounded independent-reader corpus run.
- `Arabic line OCR`: the pinned Arabic line holdout.

The Phase 10 workflow can also be run manually with `workflow_dispatch`. A manually dispatched run executes the research jobs; do not use it as a routine substitute for the two core CI gates.

## Browser failure diagnostics

The browser job uploads Playwright screenshots, traces and error context as the `playwright-diagnostics` artifact even when tests fail. Use those artifacts before changing selectors or test timing.

## Completion report

State what changed, acceptance criteria covered, exact checks and results, the hosted CI head SHA inspected, manual/independent-reader checks not performed, and remaining limitations. Distinguish verified, partially verified, blocked and deferred work.
