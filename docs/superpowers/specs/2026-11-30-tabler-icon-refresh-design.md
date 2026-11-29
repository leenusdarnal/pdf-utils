# Tabler-Style Icon Refresh Design

## Intent
Make PDF Utils' 17 homepage tool cards easier to scan by giving every operation a recognizable, consistent icon. The current page mixes custom SVGs with plain text badges (TXT, OCR, WM, N-UP, DIFF, FIX, UNLOCK), and the Compress PDF card incorrectly reuses the watermark icon.

## Goals
- Use a consistent 24×24 outline visual language with rounded joins and a 2px stroke.
- Use semantic glyphs for PDF viewing, organizing, joining, splitting, text, images, compression, extraction, OCR, watermarking, N-up, comparison, repair, and unlocking.
- Ensure every homepage tool card uses the local shared SVG sprite and a symbol that exists.
- Retain local, offline-friendly icon rendering in light and dark themes and under the GitHub Pages base path.

## Non-goals
- No visual redesign of cards, colors, layout, or tool behavior.
- No runtime icon package, external CDN, font icon, or remote request.
- Do not replace actual PDF annotation/drawing geometry with UI glyphs.

## Approaches
1. Runtime icon library: broad coverage, but adds dependency/runtime code and conflicts with the project's local-first lightweight policy.
2. Curated SVG sprite: selected Tabler-style SVGs remain static local assets; no runtime dependency and the current Icon.svelte API stays intact. **Selected** because it matches existing architecture and performance constraints.
3. One-off custom SVG per card: no dependency, but leads back to inconsistent duplicate artwork.

## Design decisions
- Keep static/icons.svg and src/lib/components/Icon.svelte as the single icon system.
- Use Tabler outline glyphs where available and a few project-owned matching outline glyphs for comparison, repair, and unlocking.
- Use semantic icon names in the Svelte component; tool cards contain an Icon component rather than textual abbreviations.
- Keep icons decorative (aria-hidden) because the adjacent heading and action button already provide accessible names.
- Preserve the current base-path-aware sprite URL logic.
