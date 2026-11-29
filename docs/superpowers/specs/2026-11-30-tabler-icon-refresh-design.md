# Tabler-Style Icon Refresh Design

## Intent

Make PDF Utils' 17 homepage tool cards easier to scan with recognizable, consistent icons.
The current page mixes custom SVGs with plain-text badges (TXT, OCR, WM, N-UP, DIFF, FIX,
UNLOCK). The Compress PDF card also reuses the watermark icon.

## Goals

- Use a consistent 24×24 outline style with rounded joins and a 2px stroke.
- Use semantic glyphs for viewing, page reordering, markup, joining, splitting, text/image
  overlays, compression, extraction, OCR, watermarking, N-up, comparison, repair, and unlocking.
- Ensure every homepage tool card uses the local shared SVG sprite and a symbol that exists.
- Retain local icon rendering in light and dark themes and under the GitHub Pages base path.

## Non-goals

- No redesign of cards, colors, layout, or tool behavior.
- No runtime icon package, external CDN, font icon, or remote request.
- Do not replace actual PDF annotation/drawing geometry with UI glyphs.

## Approaches

1. Runtime icon library: broad coverage, but adds runtime code and conflicts with the lightweight
   policy.
2. Curated SVG sprite: selected Tabler-style SVGs remain local assets, with no runtime dependency.
   The current Icon.svelte API stays intact. **Selected** because it matches the existing
   architecture.
3. One-off custom SVG per card: no dependency, but leads back to inconsistent duplicate artwork.

## Design decisions

- Keep static/icons.svg and src/lib/components/Icon.svelte as the single icon system.
- Use Tabler outline glyphs where available and project-owned symbols for text/image overlay,
  comparison, repair, and unlocking.
- Use dedicated glyphs for markup, page reordering, and N-up rather than reusing generic text or
  grid artwork across unrelated tools.
- Use semantic icon names in Svelte; tool cards use Icon components rather than text abbreviations.
- Keep icons decorative (aria-hidden) because adjacent headings and action buttons provide names.
- Preserve the current base-path-aware sprite URL logic.
