# Tabler-Style Icon Refresh Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task.
> Steps use checkbox syntax (- [ ]) for tracking.

**Goal:** Give every PDF Utils homepage tool card a clear, consistent local SVG icon.

**Architecture:** Keep the existing Svelte icon component and local SVG sprite. Replace generic shapes
with a curated Tabler-style 24px outline set, add semantic icons for previously text-only cards,
and verify all references in Playwright.

**Tech Stack:** SvelteKit, TypeScript, static SVG sprite, Playwright, Vitest.

**Spec:** docs/superpowers/specs/2026-11-30-tabler-icon-refresh-design.md

## Global Constraints

- No runtime icon dependency, CDN request, or external SVG request.
- Preserve import.meta.env.BASE_URL sprite resolution for GitHub Pages.
- Keep icon shapes decorative and accessible through adjacent text.
- Do not alter PDF editing/drawing geometry or tool behavior.

## Review Focus

- Every tool card contains an icon reference.
- Each referenced symbol exists in static/icons.svg.
- Light and dark themes continue to inherit currentColor.
- Root and /pdf-utils base-path builds resolve the sprite.
- Icon aliases stay synchronized with the Svelte IconName union.

---

### Task 1: Refresh the shared SVG icon set

**Files:**

- Modify: static/icons.svg
- Modify: src/lib/components/Icon.svelte

**Interfaces:**

- Consumes: Existing Icon API with name and className props.
- Produces: Semantic annotate, reorder, nup, text-image, compare, repair, unlock, and pdf-text icon
  names; symbol IDs use the icon- prefix.

- [ ] Update icon sprite paths to the consistent outline family and add missing symbols.
- [ ] Synchronize the IconName union with the sprite IDs.
- [ ] Verify every declared icon name maps to exactly one symbol.

### Task 2: Apply semantic icons to every tool card

**Files:**

- Modify: src/routes/+page.svelte
- Test: e2e/accessibility.spec.ts

**Interfaces:**

- Consumes: Task 1 icon names and existing shared component.
- Produces: All 17 homepage tool cards use local SVG icons; no text abbreviation badges remain.

- [ ] Add a Playwright regression that checks each card's local sprite URL and referenced symbol.
- [ ] Replace text badges and mismatched icon assignments with the appropriate semantic icon.
- [ ] Run the browser regression in the normal CI workflow.

### Task 3: Verify and record

**Files:**

- Modify: PROJECT_PLAN.md

- [ ] Run Prettier, Svelte/type checks, unit tests, Playwright, production build, and GitHub Pages
      base-path build in CI.
- [ ] Update FND-04 with the semantic icon coverage and verification result.
