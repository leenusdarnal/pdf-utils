# Contributing and CI

## Required local checks

Use Node.js from `.nvmrc` and install dependencies with:

```sh
npm ci
npx playwright install chromium firefox webkit
npm run verify
```

`npm run verify` is the single local command for dependency audits, Prettier, Svelte/type diagnostics, unit tests, Chromium/Firefox/WebKit browser regressions, the production build, and the GitHub Pages base-path build.

The install step configures two repository-local Git hooks:

- `pre-commit` runs `npm run lint`, preventing formatting-only CI failures.
- `pre-push` runs `npm run verify`, preventing an unverified branch from being pushed accidentally.

CI skips installing hooks and remains the authoritative check. If hooks need to be reinstalled after changing Git configuration, run `npm run prepare`.

## CI failure-prevention rules

1. Finish related source, test, and documentation changes before creating a commit. Do not push one file at a time while debugging a single PR; each push starts a new CI run and intermediate commits create noisy, stale results.
2. Run `npm run verify` against the exact final working tree before pushing. Never report checks as passed when they have not actually completed.
3. Browser tests must wait for an explicit client-hydration marker before dispatching form or file-input events. Then synchronize on observable application state (loaded-file status, selected mode, or accessible status/error messages).
4. Accessibility tests that change theme must wait for active CSS transitions to finish before running axe; two animation frames are not enough when the UI uses color transitions. Avoid arbitrary fixed sleeps.
5. Do not weaken a failing assertion or add retries to hide a product defect. Capture the failure cause, fix the behavior, and add a regression assertion.
6. Review the latest CI run for the current PR head SHA. A green run on an older commit does not validate a newer push.

## Browser failure diagnostics

The browser job uploads Playwright screenshots, traces, and error context as the `playwright-diagnostics` artifact even when tests fail. Use those artifacts before changing selectors or test timing.
