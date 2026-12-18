# BHL real-scan OCR fixture

This fixture is a single real scanned page paired with the IMPACT/BHL expert PAGE XML transcription. It is used to measure the application's existing English Tesseract OCR path, not to claim multilingual OCR support or general OCR accuracy.

## Source identity

- Work: _Birds of Great Britain and Ireland. Order Passeres_, volume II.
- Authors: Arthur G. Butler, Frederick William Frohawk, Henrik Grönvold.
- Publication: Brumby & Clarke, 1907.
- BHL item: https://www.biodiversitylibrary.org/item/35947
- BHL page: https://www.biodiversitylibrary.org/page/8992354 (viewer page 19; BHL copyright status: NOT_IN_COPYRIGHT).
- Holding institution: American Museum of Natural History Library.
- Dataset: https://huggingface.co/datasets/finebooks/bhl-impact-gt
- Dataset revision: `b7bda5fac0471d6d2237360abc799c6d13559465`.
- Image: `images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0019_full.webp` (2,293 × 3,062 pixels).
- Image URL: https://huggingface.co/datasets/finebooks/bhl-impact-gt/resolve/b7bda5fac0471d6d2237360abc799c6d13559465/images/birdsofgreatbrit02butl/birdsofgreatbrit02butl_0019_full.webp
- PAGE XML: `source/groundtruth-bhl/birdsofgreatbrit02butl_XML/pc-00667819.xml`.
- PAGE XML source repository: https://github.com/impactcentre/groundtruth-bhl
- PAGE XML repository revision: `9eb0fc75166bfaaec24c8523ccb69da48f6cf13f`.
- PAGE XML Git blob: `67eb36522e0fc188f796210b817cb99aa7bd36ec`.
- Ground-truth transcription: `e2e/fixtures/bhl-1907-page-19.txt`.

## Rights and attribution

The BHL item page identifies the volume as NOT_IN_COPYRIGHT. The IMPACT PAGE XML transcription is distributed under CC-BY 3.0. Attribute the transcription to IMPACT Centre of Competence / BHL-Europe. The BHL scan is a page from the same BHL volume whose item-level copyright status is public domain. BHL itself advises checking each item’s copyright status rather than assuming all BHL images have identical rights.

Suggested attribution: “Ground-truth transcription: IMPACT Centre of Competence / BHL-Europe (2012), CC-BY 3.0. Page scan: Biodiversity Heritage Library, American Museum of Natural History Library, _Birds of Great Britain and Ireland_, vol. II (1907), public domain.”

## Integrity

- Image SHA-256: pending first browser run `50289233865`; pin the observed digest and enforce it in the regression before finalizing the fixture.
- The browser test logs image SHA-256 and byte length. Do not accept fixture changes without reviewing source revision, item rights, image dimensions and corresponding PAGE XML.

## Evidence boundary

This is one English historical-print page, not a representative sample of all fonts, languages, scans, page layouts or current documents. It measures the current Tesseract English OCR path against one expert transcription. Diplomatic and normalized WER/CER are reported separately. It does not establish multilingual OCR, handwriting recognition, Fraktur coverage, production-wide accuracy or a release-level quality guarantee.
