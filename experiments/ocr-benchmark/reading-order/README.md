# Phase 10 reading-order annotation kit

Research-only scaffolding for [issue #190](https://github.com/leenusdarnal/pdf-utils/issues/190). This kit does **not** contain expert annotations or ground truth. A human reviewer must complete and sign off each page record against its source raster and numbered overlay.

## Scope

Start with these four difficult pages:

- `bhl-1907-page-51` — drop-cap split (“H” / “OWARD”) and text flow.
- `bhl-1907-page-26` — drop-cap / heading attachment and flow.
- `conchologia-1849-page-20` — illustrated page, captions and multiple text blocks.
- `conchologia-1849-page-60` — illustrated page, captions, labels and multiple columns.

The existing automatic ALTO polygons and serialized order are observations only. They are not expert truth. Do not infer line order from OCR text alone, and do not copy OCR output into a transcription field as if it were manually verified.

## 1. Generate hash-pinned page material

From the repository root, download the four pinned scans and Kraken model using the commands in the OCR benchmark README. For each page, run the existing diagnostic twice (it enforces at least two repeats):

```sh
python experiments/ocr-benchmark/scripts/diagnose-kraken-segmentation.py \
  --manifest experiments/ocr-benchmark/fixtures.json \
  --fixture-id bhl-1907-page-51 \
  --image-dir artifacts/ocr-scans \
  --model artifacts/kraken-model/medium.safetensors \
  --output-dir artifacts/ocr-benchmark/diagnostics/bhl-1907-page-51
```

Repeat for the other three fixture IDs. Preserve `segmentation.alto.xml`, `segmentation-overlay.png`, model/source hashes and repeat outputs. The overlay numbering is the diagnostic's serialized ALTO line order.

Then export stable IDs and a machine-readable inventory from the exact ALTO and image:

```sh
python experiments/ocr-benchmark/scripts/evaluate-reading-order.py \
  --alto artifacts/ocr-benchmark/diagnostics/bhl-1907-page-51/segmentation.alto.xml \
  --image artifacts/ocr-scans/bhl-1907-page-51.webp \
  --output-dir artifacts/ocr-benchmark/reading-order/bhl-1907-page-51
```

The inventory assigns `line-0001` etc. in serialized ALTO order and records the image and ALTO SHA-256. IDs are valid only for that exact ALTO file. Regenerate and re-review if ALTO changes.

## 2. Human annotation protocol

Use a PAGE-compatible tool such as eScriptorium, or annotate the supplied image/overlay and inventory with a separate sidecar. Preserve the exact original image coordinate system. For every detected line:

- Confirm its geometry against the raster; record a corrected polygon/bounds if needed.
- Assign a region ID and semantic class: `body`, `heading`, `drop-cap`, `caption`, `label`, `header`, `footer`, `page-number`, `marginalia`, or `other`.
- Mark whether it belongs to an unordered group (e.g. independent labels) or a reading-order sequence.
- Record explicit order within its region and the page-level order of regions.
- Classify detection issues separately: `missing`, `split`, `merge`, `duplicate`, `false-positive`, `drop-cap-attachment`, `page-furniture`, `caption-association`, `column-transition`, `region-assignment`.
- Keep line text unchanged unless a separate human transcription task is explicitly authorized. Reading-order review is not a transcription correction task.

Do not force a total order between independent labels or unrelated marginalia. Record those as unordered groups. If a line cannot be identified confidently, mark it unresolved with a reason; do not guess.

## 3. Review record template

Copy `review-record.template.json` to a per-page file after generating the inventory. Replace placeholders only with values observed from the actual files. The reviewer must verify all IDs against the overlay and inventory.

The `lineIds` array in the simple `evaluate-reading-order.py` sidecar is a complete reviewed sequence for a page that has one defensible total reading order. It must be a permutation of the reviewed IDs in that sequence, not a list of guessed IDs. This helper cannot represent multiple regions or unordered groups. For multi-region or partially unordered pages, use the richer review-record template and `validate-reading-order-review.py` described below; preserve PAGE XML/sidecar as the primary annotation and do not flatten it into a misleading total order for scoring.

## 4. Quality control

- A second reviewer independently checks all four pages, with particular attention to columns, spanning headings, drop caps, captions and independent labels.
- Record disagreements before adjudication; preserve both initial annotations and the adjudicated version.
- Verify PAGE XML parses, coordinates fit the image dimensions, IDs are unique, region references resolve, and reading-order groups/indices are valid.
- Verify export/re-import preserves reading order in the chosen tool.
- Hash the final annotation and record tool/version, reviewer IDs or pseudonyms, dates, adjudication notes and source hashes.
- Never treat the automatic segmentation's missing/merged lines as order errors. Report unmatched/detection problems separately.

## 5. Score only comparable evidence

For a page with one defensible total sequence only, the lightweight `evaluate-reading-order.py` helper accepts a reviewed-order JSON with exact hashes:

```json
{
  "imageSha256": "<exact source image SHA-256>",
  "altoSha256": "<exact ALTO SHA-256>",
  "lineIds": ["line-0001", "line-0003", "line-0002"]
}
```

The IDs above are illustrative only and must be replaced with actual inventory IDs. Score against serialized order:

```sh
python experiments/ocr-benchmark/scripts/evaluate-reading-order.py \
  --alto path/to/segmentation.alto.xml \
  --image path/to/source.webp \
  --output-dir path/to/output \
  --reviewed-order path/to/reviewed-order.json
```

This simple evaluator reports pairwise precedence over matched detected lines and lists unmatched IDs. It does not evaluate region assignment, split/merge/missing-line quality, transcription, or unordered groups. For multi-region review, use the grouped validator in the final section below. Do not interpret either pairwise score as a release threshold.

A deterministic column-aware baseline is a separate follow-up: implement it only after the human annotation protocol is frozen, and compare it against expert order on the same stable IDs. If the baseline cannot represent spanning headings or unordered groups faithfully, report that limitation rather than flattening the ground truth.

## 6. Held-out extension and release boundary

After the four-page protocol is locked, add at least four additional pages held out by work/volume, not random pages from the same page sequence. Preserve item-level rights and source attribution. Do not train or tune a reading-order model on the held-out pages.

No production OCR changes, model/default promotion, browser bundle dependencies, or release-quality claims are authorized by this experiment. Report page-level examples, pair coverage, detection errors, repeatability, runtime and peak process RSS. See [issue #190](https://github.com/leenusdarnal/pdf-utils/issues/190) for acceptance criteria and [issue #149](https://github.com/leenusdarnal/pdf-utils/issues/149) for the overall roadmap.

## Validate a completed multi-region review

The inventory evaluator above accepts a single total order only. For a reviewed PAGE/sidecar record with multiple regions or independent labels, validate the richer `review-record.template.json` structure and score only explicitly comparable ordering groups:

```sh
python experiments/ocr-benchmark/scripts/validate-reading-order-review.py \
  --inventory path/to/line-inventory.json \
  --review-record path/to/completed-review-record.json \
  --image path/to/exact-source.webp \
  --alto path/to/exact-segmentation.alto.xml \
  --output path/to/grouped-reading-order-report.json
```

The validator follows the supplied review-record template and recomputes SHA-256 from the supplied source raster and ALTO bytes before scoring. It requires exact source-image and ALTO hashes, positive raster dimensions, completed reviewer/second-review/adjudication metadata, a final annotation hash, explicit QC sign-off, unique region/line IDs, reviewed polygons and bounds within the source raster, and complete inventory-line accounting. Every detected inventory line must be either reviewed as a confirmed detection or explicitly listed as unresolved; unconfirmed detections cannot enter the order score. It preserves unordered regions and never compares lines across independent ordering groups; ambiguous region-order ties are rejected. The report includes per-group pairwise precedence counts and denominators; it does not turn a score into an OCR quality threshold. An unreviewed template is intentionally rejected.

Run its regression tests with:

```sh
python -m unittest experiments/ocr-benchmark/tests/test_validate_reading_order_review.py
```
