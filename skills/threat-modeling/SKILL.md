---
name: threat-modeling
description: Identify PDF Utils document-processing assets, trust boundaries, abuse scenarios and mitigations before sensitive or exposed functionality changes.
license: MIT
---

# Threat Modeling

A threat model is a living risk analysis, not proof of security.

## Workflow

1. Define feature/system scope, environment, assumptions and exclusions.
2. Identify assets: PDF bytes, extracted text/OCR, filenames/metadata, passwords, local drafts/presets, user actions and application availability.
3. Identify actors: users, malicious document authors, compromised dependencies, browser extensions, external services and automation.
4. Map entry points and trust boundaries: file picker/drop, PDF parser, OCR, WASM/workers, localStorage/IndexedDB, downloads and any explicitly approved network integration.
5. Consider spoofing, tampering, repudiation, information disclosure, denial of service, privilege escalation, supply-chain compromise and business-logic abuse.
6. Assess reachability, preconditions, impact and existing controls without inventing confirmed vulnerabilities.
7. Prioritize mitigations: local-only defaults, validation, safe rendering, resource limits, isolation, least privilege, explicit consent, cleanup and safe errors.
8. Convert important mitigations into regression tests, review questions or operational controls.
9. Record residual risk, owner, rationale and revisit trigger.

## PDF Utils focus areas

Malformed/hostile PDFs and parser resource exhaustion; unsafe extracted-text rendering; cross-document data leakage; worker/WASM boundaries; browser storage; password exposure; malicious OCR inputs; dependency/Action provenance; remote AI processing; and false claims of secure redaction.

## Inputs

- The feature or system boundary, deployment context and intended data flows.
- Assets, actors, entry points, trust boundaries and existing controls.
- Relevant architecture, privacy requirements, dependencies and operational assumptions.

If the scope or data flow is unclear, document the uncertainty before assessing risk.

## Not a substitute for

This skill does not perform penetration testing, certify security, provide legal advice or guarantee that vulnerabilities are absent. Convert important mitigations into tests and obtain specialist review where the impact warrants it.

## Outputs

Scope/assumptions; assets/security objectives; actors; data flows/trust boundaries; threat register with ID, scenario, preconditions, impact and evidence; existing controls/gaps; prioritized mitigations and verification; residual risks/review triggers.

## Safeguards

Distinguish observed facts, plausible scenarios and unknowns. Do not expose secrets or private document content. Do not probe live systems or exploit vulnerabilities without explicit authorization. Escalate active compromise, exposed credentials, sensitive-data exposure and high-impact unmitigated risks.

## Completion criteria

Important assets and trust boundaries are visible, credible scenarios map to mitigations and verification, and residual risks are explicit.
