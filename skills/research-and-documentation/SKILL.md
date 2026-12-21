---
name: research-and-documentation
description: Verify current PDF-engine, browser, standards, dependency, licensing and compatibility facts before making consequential PDF Utils decisions.
license: MIT
---

# Research and Documentation

Use when a decision depends on external, niche or version-sensitive facts: PDF specifications, PDF.js/pdf-lib/qpdf/MuPDF/Tesseract behavior, OCR engines, browser support, WebAssembly, licensing, security advisories, hosting or CI actions.

## Workflow

1. Inspect the actual code, pinned versions, lockfile, architecture and relevant implementation gates.
2. State the exact research question and separate requirements from assumptions.
3. Prefer primary sources: official project documentation, source repositories, specifications, release notes, license texts and security advisories.
4. Check the version actually installed or proposed, not merely the latest documentation.
5. Compare alternatives against fidelity, privacy/offline operation, browser support, bundle/download size, memory, performance, license, maintenance and hosting cost.
6. Cross-check high-impact claims and record conflicting or missing evidence.
7. Produce a concise decision brief and translate findings into implementation constraints and tests.

## PDF Utils-specific questions

For PDF engines, examine text extraction order, forms, outlines, annotations, attachments, signatures, incremental updates, object streams, encryption, malformed-input behavior and output interoperability as applicable. For OCR, compare against expert-transcribed ground truth using normalized and diplomatic WER/CER, page-level worst cases and representative scans. For WASM, assess asset provenance, size, worker compatibility, memory ceilings and cancellation.

## Inputs

- The decision, implementation question or claim that needs evidence.
- The project's requirements, constraints, current dependency versions and operating environment.
- Existing sources, research notes or decisions that must be checked, plus the required freshness level.

If version or environment context is unknown, identify that gap before drawing compatibility conclusions.

## Not a substitute for

This skill does not approve product scope, provide legal advice, certify security or prove implementation correctness. Use spec-driven development for approved plans, threat modeling for security scenarios and debug-and-verify for implementation evidence.

## Outputs

Research question; verified facts with source URLs, versions and access date; alternatives and trade-offs; recommendation; assumptions and unknowns; license/privacy/security implications; acceptance criteria and verification plan.

## Safeguards

Never invent APIs, benchmark results, support status, license permissions or sources. Search snippets and marketing claims are not proof. Do not provide legal or security certification. Stop and request owner input when unresolved licensing, privacy, fidelity or cost issues could reverse the recommendation.

## Stop and escalate

Stop and ask for owner input when primary sources conflict on a high-impact point, licensing or regulatory interpretation is material, or a decision could cause data loss, security exposure or irreversible cost. State the missing evidence and its consequence.

## Completion criteria

Decision-relevant claims are traceable to appropriate sources, version context is recorded, uncertainties are visible and implementation/verification consequences are explicit.
