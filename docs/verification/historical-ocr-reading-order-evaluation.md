# Phase 10 — historical OCR reading-order evaluation

## Purpose and boundary

This protocol isolates reading order from segmentation, region assignment and recognition for the four difficult historical pages tracked in [issue #190](https://github.com/leenusdarnal/pdf-utils/issues/190). It is an evaluation specification, not a production OCR change. Keep the source rasters, Kraken model, recognition output and application OCR path fixed.

Do not treat automatic ALTO geometry or sequence as expert ground truth. Do not compare different detected line sets as though they were the same objects.

## Evaluation units and identity

For each source page, record:

- Stable fixture ID, source URL/provenance, item-level rights decision and source-image SHA-256.
- Image dimensions, color mode and any preprocessing parameters.
- Exact Kraken, model, runtime and export-tool versions; command line and environment.
- Original ALTO/PAGE bytes and SHA-256 before any annotation or conversion.
- Stable line IDs assigned once to detected lines. IDs must survive annotation, export, import and scoring; use a deterministic ID derived from fixture ID plus the original line ordinal, not mutable reading-order position.
- Each line's polygon/bounds, region membership, recognized text and original serialized sequence.

Keep immutable source artifacts separate from reviewer annotations and derived scoring output. A changed raster or changed line geometry requires a new artifact/version and must not silently reuse prior line IDs.

## Human-reviewed annotation

Create a PAGE XML annotation (preferred interchange) or a hash-pinned sidecar for each page. Reviewers must inspect the page image and explicitly record:

1. Intended region membership and reading order.
2. Intended line order within each region and across regions.
3. Column boundaries and transitions, including spanning headings.
4. Captions, labels, marginalia, page furniture and non-body text treatment.
5. Drop-cap attachment and initial/heading relationships.
6. Missing, split, merged, duplicated or ambiguous detected lines.
7. Lines that cannot be confidently ordered, with an explicit reason.

Every annotation must identify the reviewer, review date, source-image hash, annotation-tool/version and annotation hash. Preserve the original ALTO sequence. Do not infer missing text from context or silently repair recognition output while annotating order.

Use eScriptorium or another PAGE-compatible editor only after verifying the exact import/export path. Round-trip the annotation and compare line IDs, coordinates, region membership and order. If a tool rewrites IDs or geometry, maintain a reviewed mapping and report every unmapped item; do not claim a successful round trip based only on the file opening.

## Matched-line scoring

The primary order-only comparison uses the same matched line IDs in all orderings:

- Kraken's original serialized order.
- A deterministic column-aware baseline, with explicit rules for spanning headings and separate columns.
- Human-reviewed order.

For each ordering, derive pairwise precedence for every comparable pair of matched lines. Report:

- Correctly ordered pairs, reversed pairs and total comparable pairs.
- Pairwise precedence accuracy and error rate.
- Per-page results and pooled totals; do not report only an unweighted mean.
- Unmatched lines and excluded pairs, with reasons.

Do not count a missing or unmatched line as an order error. Report those separately. A deterministic baseline must be versioned and reproducible; document tie-breaking and handling of ambiguous or overlapping regions.

## Separate error categories

Maintain separate counts and examples for:

- Missing or omitted lines.
- Split or merged lines.
- Duplicate detections.
- Incorrect region assignment.
- Drop-cap attachment errors.
- Reading-order inversions among matched lines.
- Recognition substitutions, insertions and deletions.

For recognition comparisons, hold the recognized line text and model fixed while changing only the sequence. For segmentation/recognition experiments, use a separate matched-pixel protocol and do not combine those outcomes with order-only scores.

## Held-out evidence

The four current difficult pages are triage fixtures, not a representative test set. After the annotation and scoring protocol is locked, add at least four expert-annotated held-out historical pages, preferably held out by work or volume. Confirm item-level rights and transcription provenance before acquisition or redistribution. Keep held-out annotations out of rule development and tuning.

Report every page independently, including difficult outliers and examples where ordering changes do not improve text-level metrics. Do not generalize from four pages or from a single book.

## Reproducibility and resource use

Record source, annotation, model and output hashes; tool versions; exact commands; repeat count; wall-clock time; model-load/startup time; per-page inference time; and peak process RSS. Run at least two repeats and compare output hashes. Explain any nondeterminism rather than averaging it away.

## Decision gate

Recommend reading-order work only if order-only errors remain material on matched lines and the reviewed ordering demonstrably improves the relevant page-level outcomes. Recommend segmentation work when missing, split/merged or region-assignment errors dominate. Recommend recognition work only when recognition errors persist on expert-reviewed line crops. A mixed diagnosis is acceptable.

Do not add Eynollah, a learned Kraken reading-order model, LayoutParser, DocTR, Surya or OCR-D as production dependencies in this evaluation. If a learned ordering experiment is justified, test it as an isolated optional tool on the same stable line IDs and compare against both baselines and reviewed order.

## Acceptance checklist

- [ ] Four difficult pages have hash-pinned, human-reviewed order annotations or documented annotation blockers.
- [ ] Every detected line has a stable ID traceable to the exact source raster.
- [ ] PAGE/sidecar round-trip preserves or explicitly maps IDs, geometry and order.
- [ ] Original, deterministic column-aware and reviewed order are scored on matched line IDs.
- [ ] Pairwise precedence reports include denominators, unmatched lines and per-page examples.
- [ ] Missing, split/merged, region, order and recognition errors are reported separately.
- [ ] At least four rights-cleared held-out pages are evaluated after the protocol is locked.
- [ ] Runtime, repeatability and peak process RSS are recorded.
- [ ] No production OCR path, default, dependency or quality claim changes.

Related: [issue #190](https://github.com/leenusdarnal/pdf-utils/issues/190), [issue #188](https://github.com/leenusdarnal/pdf-utils/issues/188), [release-readiness issue #149](https://github.com/leenusdarnal/pdf-utils/issues/149).
