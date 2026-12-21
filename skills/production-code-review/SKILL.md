---
name: production-code-review
description: Review PDF Utils changes for document correctness, privacy, security, reliability, accessibility, performance and release readiness before merge.
license: MIT
---

# Production Code Review

Review the exact diff and surrounding implementation. Prioritize evidence-backed defects over stylistic preference.

## Review order

1. Privacy/security: document leakage, unsafe HTML, password handling, trust boundaries, malicious PDFs, authorization, secrets, dependencies and supply chain.
2. PDF correctness/fidelity: text, page geometry, rotation, forms, annotations, links, bookmarks, metadata, attachments, signatures and disclosed losses.
3. Reliability/data integrity: source immutability, malformed-input handling, limits, cancellation, partial failures and output validation.
4. Resource lifecycle: workers, WASM, render tasks, canvases, observers, object URLs, memory and teardown.
5. Accessibility/usability: keyboard, focus, screen readers, contrast, responsive/touch states and clear errors.
6. Performance/cost: large files, page/object counts, OCR cost, bundle size, memory and CPU.
7. Maintainability: boundaries, complexity, type safety, dependencies and documentation.
8. Tests/release: regression evidence, exact-head CI, independent-reader checks, manual gates and rollback.

## Findings

For each finding state severity (Critical/High/Medium/Low), exact file/line or boundary, triggering conditions, impact, evidence and concrete remediation. Separate confirmed defects from questions and residual risks.

## Inputs

- The exact proposed diff and base/head revisions.
- The requirement, acceptance criteria and affected architecture boundaries.
- Relevant tests, CI results, risk context and known manual verification gaps.

If the exact diff or current head cannot be established, do not issue a merge recommendation.

## Not a substitute for

This skill does not certify security, replace specialist accessibility/legal review, or prove behavior outside the inspected evidence. It is a risk-focused review of a defined change set.

## Outputs

Revision/scope; prioritized findings; areas reviewed/not reviewed; checks independently executed versus externally supplied; merge/release recommendation; unresolved manual or independent verification.

## Safeguards

Do not invent vulnerabilities or imply a no-findings review proves absence of defects. Do not perform intrusive testing outside authorized scope. Escalate critical privacy, security, data-integrity or safety findings.

## Stop and escalate

Stop and escalate critical privacy, security, data-integrity or safety findings. If the exact change set, requirement or verification evidence is unavailable, state the review limitation and do not imply approval.

## Completion criteria

The exact change set and context have been examined, findings are actionable and evidence-based, and blockers/limits are explicit.
