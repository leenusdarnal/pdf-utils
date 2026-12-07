# Phase 8 — Security, maintainability and repository hardening

**Status:** implementation submitted for CI verification; see the open Phase 8 pull request.

## Implemented in this branch

- Blocking pull-request dependency audit now checks production dependencies at moderate severity or higher. This avoids failing ordinary feature CI solely because of a development-only advisory while retaining a meaningful production security gate.
- Added a weekly scheduled and manually dispatchable full dependency audit at low severity, including development dependencies. Findings remain visible in the Actions run logs; failures are not suppressed.
- Added a shared PDF byte-envelope and size validator and adopted it in both protect and unlock operations. Unit tests cover valid signatures, invalid input, missing signatures and operation-specific size limits.
- Added .cache/ to .gitignore.
- The real-world PDF fixture downloader now validates cached bytes against the pinned size, PDF signature and SHA-256; retries transient download failures up to three times with bounded exponential backoff.
- CI caches the verified real-world fixture using its pinned SHA-256 as the cache key.
- Removed the low-resolution-only printing choice. The current PDF inspection dependency cannot independently distinguish that permission from no printing, so the UI no longer promises an unverifiable result.
- Moved the full implementation tracker to docs/PROJECT_PLAN.md, retaining a root-level pointer for existing links.
- Moved historical implementation plans and design specifications from docs/superpowers/ to docs/engineering/history/.

## Dependency review decision

The pinned pdf-lib and pdfstudio versions remain unchanged in this hardening pass. A version age or small major/minor number alone is not evidence that a replacement is safer. Replacing either library would affect document fidelity, encryption interoperability and the current test corpus. Upgrade or replacement should follow a separate compatibility spike with license, maintainer, provenance, advisory and independent-reader checks. The lockfile remains unchanged.

## Explicitly not claimed as complete

- The large Svelte components (PdfViewer.svelte, TextImageOverlay.svelte and the route-level page component) have not been mechanically split in this branch. Doing so without local execution of Svelte checks, unit tests and browser regressions would create unnecessary regression risk. Extract cohesive modules in small follow-up PRs, each with component-level tests and unchanged behavior.
- Manual screen-reader, keyboard-only and real Safari/device verification cannot be certified by GitHub Actions.
- Dependency provenance and maintainer diligence for every transitive package require a dedicated, source-by-source review; no unsupported trust claim is made here.

## Verification gate

This phase is not considered release-verified until the PR head passes formatting, Svelte/TypeScript checks, unit tests, production build, production dependency audit and browser CI. The scheduled full audit is an ongoing control rather than a one-time completion check.
