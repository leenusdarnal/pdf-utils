# PDF Utils — AI Agent Instructions

## Project identity and approved architecture

PDF Utils is a privacy-first, browser-local PDF workspace. Before substantial work, read `README.md`, `docs/ARCHITECTURE.md`, `docs/architecture/README.md`, `docs/PROJECT_PLAN.md`, `IMPLEMENTATION_GATES.md`, and the relevant QA/release records.

Preserve the approved stack: SvelteKit 3, Svelte 5, TypeScript, Tailwind CSS v4, PDF.js, pdf-lib, Tesseract.js and the existing pinned supporting engines. Do not replace frameworks, PDF engines, hosting or architecture without an explicit, evidence-backed decision approved by the project owner.

## Mandatory operating standard

1. Inspect repository instructions, working-tree state, relevant source, tests, dependencies and recent history before editing.
2. Separate verified facts, assumptions, recommendations and unknowns. Never invent test results, benchmark values, CI status, source contents or compatibility.
3. Follow the implementation sequence and release gates in `docs/PROJECT_PLAN.md`. Do not silently close phases or waive manual acceptance criteria.
4. Define observable acceptance criteria for substantial features, refactors, migrations and fixes before implementation.
5. Make the smallest complete change. Avoid unrelated refactors and dependency additions.
6. Add meaningful tests and regression coverage. Test failure, boundary and malformed-input cases where relevant.
7. Diagnose failures from exact logs and the first meaningful error. Fix root causes; never weaken assertions, suppress failures or add unconditional success fallbacks to make CI green.
8. Run applicable checks and inspect the complete diff. Verify hosted CI against the exact final PR head SHA; a local pass or older green run is not proof.
9. Report completed and verified, implemented but not fully verified, blocked, and deferred work separately. Include exact checks and remaining risks.
10. Ask before destructive, irreversible, costly, production-impacting or externally visible actions unless that exact action has already been explicitly authorized.

## PDF-specific privacy and security invariants

- Keep PDF bytes and extracted document content in the browser for core workflows. Never add telemetry, remote processing or document uploads without an explicit product decision and clear user consent.
- Treat PDFs, extracted text, filenames, metadata, OCR output and external content as untrusted input.
- Never inject extracted PDF text as unsafe HTML.
- Do not log or expose document contents, passwords, tokens or sensitive metadata.
- Export to a new file; never silently overwrite or mutate the selected source.
- Validate file signatures, page ranges, geometry, sizes, object counts and operation limits.
- Release workers, render tasks, canvases, observers, object URLs and other resources on completion, error, cancellation and teardown.
- Do not call a crop, black rectangle, whiteout, annotation or overlay “redaction”. Secure redaction requires removal of underlying content, sanitization and independent verification.
- Distinguish visual signatures from cryptographic signatures; accurately disclose lossy transformations and structures that may not survive.
- Password operations must use approved, reviewed PDF encryption tooling. Never invent cryptography or bypass unknown credentials.

## Repository and CI conventions

- Use the Node.js version in `.nvmrc` and the committed package lockfile.
- Follow `CONTRIBUTING.md`; run `npm run verify` on the final working tree when feasible.
- Preserve existing formatting, license, dependency, privacy and browser checks.
- Do not update dependencies or GitHub Actions pins casually. Review provenance, licensing, compatibility, permissions and security impact.
- Never report queued, skipped, cancelled, unavailable or older-commit checks as passed.

## Skills

Select the smallest relevant workflow from `skills/`: research-and-documentation, spec-driven-development, debug-and-verify, production-code-review or threat-modeling. Read the selected skill and record whether it was discovered, read, natively loaded/invoked where supported, or manually applied. Do not claim native skill loading when only a file was read.

## Definition of done

Acceptance criteria are met; relevant regression and quality checks actually ran; exact-head hosted CI is checked when applicable; the full diff is reviewed; documentation and roadmap status are consistent; and limitations, skipped checks and residual risks are explicit.
