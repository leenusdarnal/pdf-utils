# Cross-book OCR corpus selection record — 23 December 2026

## Purpose

Create a small held-out-by-volume evaluation beyond the repository's existing
16-page English OCR pilot. The sample contains six full-page scans from two
additional BHL volumes, with three pages per volume and language-matched
Tesseract models. It is a diagnostic sample, not a statistically broad
multilingual quality certification.

## Dataset provenance

<!-- prettier-ignore -->
- Dataset:
  [FineBooks BHL IMPACT Ground Truth](https://huggingface.co/datasets/finebooks/bhl-impact-gt)
- Pinned revision: `b7bda5fac0471d6d2237360abc799c6d13559465`
- Ground-truth source: IMPACT-BHL PAGE XML, manually corrected and QA'd by the
  source project; dataset declaration is CC-BY 3.0 with attribution to
  IMPACT / Biodiversity Heritage Library.
- Page images: BHL Open Data access renditions packaged by the pinned
  FineBooks dataset revision.
- The dataset documentation notes that its WebP access-image path is not
  contractually documented by BHL; pinning the dataset revision and image
  URLs makes this experiment reproducible without claiming a stable upstream
  BHL API contract.
- Both selected transcriptions contain no U+FFFD unknown-glyph placeholders.
  This avoids silently scoring unknown source glyphs as ordinary characters.

## Volume A — German

*Das Chitinskelett von Eosentomon, ein Beitrag zur Morphologie des
Insektenkörpers*, Heinrich Prell, 1913.

- BHL item: [37582](https://www.biodiversitylibrary.org/item/37582)
- Internet Archive identifier: `daschitinskelett00prel`
- BHL item metadata `CopyrightStatus`: `NOT_IN_COPYRIGHT`
- Language model: `deu`, Tesseract.js data package `@tesseract.js-data/deu@1.0.0`
- Selected access pages:
  - Page 14 — BHL PageID `9739702`, 2,548 × 3,454 pixels, 3,951 transcription characters.
  - Page 15 — BHL PageID `9739701`, 2,548 × 3,454 pixels, 2,799 transcription characters.
  - Page 16 — BHL PageID `9739700`, 2,548 × 3,454 pixels, 2,674 transcription characters.

## Volume B — French

*Histoire naturelle des poissons*, tome 10, Georges Cuvier and
M. Valenciennes, 1835.

- BHL item: [25923](https://www.biodiversitylibrary.org/item/25923)
- Internet Archive identifier: `histoirenaturell10cuvi`
- BHL item metadata `CopyrightStatus`: “Public domain. The BHL considers
  that this work is no longer under copyright protection.”
- Language model: `fra`, Tesseract.js data package `@tesseract.js-data/fra@1.0.0`
- Selected access pages:
  - Page 35 — BHL PageID `4443544`, 1,876 × 3,225 pixels, 1,271 transcription characters.
  - Page 50 — BHL PageID `4443458`, 1,876 × 3,225 pixels, 1,649 transcription characters.
  - Page 52 — BHL PageID `4443460`, 1,876 × 3,225 pixels, 1,108 transcription characters.

## Evaluation protocol

The opt-in Phase 10 workflow downloads the six WebP images from the pinned
dataset revision and uses the same image bytes and transcription files for
both engines. It records image and transcription SHA-256 hashes, engine and
model versions, per-page diplomatic and normalized WER/CER, and line-sequence
error rates. Kraken uses the pinned multilingual PP-OCRv6 model; Tesseract.js
uses separate German and French traineddata packages.

The comparison must pass the shared-input hash checks before any per-engine
metric is interpreted. Report per-page results and worst cases; do not rely
only on the six-page mean.

## Limits

“Held out” here means the two source volumes were not part of the repository's
existing 16-page pilot. It does not prove that these books were absent from
either OCR model's pretraining data. The sample does not evaluate a broad
range of publishers, typefaces, page layouts, full-page reading-order
ground truth, or target-device performance. Keep Tesseract as the production
default until broader held-out, expert-reviewed evidence supports a change.
