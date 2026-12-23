# Browser Compatibility Matrix

## Automated CI coverage

| Browser project | Automated scope | What it establishes |
| --- | --- | --- |
| Chromium | Pull-request CI: full functional E2E suite, excluding tagged deep-performance and OCR experiments | Primary browser regression coverage |
| Firefox | Daily/manual extended CI: four tagged cross-browser smoke scenarios | Engine-specific PDF rendering, keyboard/theme, download, and viewport smoke coverage |
| Playwright WebKit | Daily/manual extended CI: same four tagged smoke scenarios | WebKit-engine smoke coverage; this is not actual Safari verification |

The normal CI workflow installs only Chromium and runs `npm run test:e2e:ci`. Firefox and WebKit run in the separate scheduled/manual `Extended browser regression` workflow. Only tests tagged `@cross-browser` run in those engines.

The eight tagged `@deep` cases (OCR parameter experiments and memory/performance profiles) are preserved and run in the scheduled/manual deep-regression job. They are omitted from the pull-request fast path because they are diagnostic/research workloads rather than routine functional checks. Run `npm run test:e2e` locally for the complete Playwright matrix, `npm run test:e2e:deep` for the deep Chromium subset, or `npm run test:e2e:cross-browser` for the focused Firefox/WebKit subset.

## Expanded automated accessibility and responsive coverage

The Chromium accessibility suite runs pinned local axe-core audits against the homepage in both themes, all 13 button-driven tool workspaces, the advanced workspace, Protect PDF, Unlock PDF, and the full PDF preview dialog. The preview-dialog regression also checks initial focus, forward/reverse Tab containment, Escape dismissal, and focus restoration to the invoking control. These checks validate the dialog's keyboard contract; they do not establish screen-reader announcement quality.

The four cross-engine smoke scenarios cover:

- Skip-link keyboard navigation and persistent theme selection.
- Local PDF import, selectable text, and continuous-page scrolling.
- PDF-to-image PNG and ZIP export.
- PDF viewer usability after 390×844 portrait to 844×390 landscape viewport changes.

The detailed accessibility, contrast, icon, mobile-width and keyboard-focus assertions remain in the full Chromium suite.

Viewport emulation and Playwright WebKit are automated browser-engine regressions only. They do not replace physical touch/orientation checks or actual Safari testing.

## Phase 5 manual verification protocol

Automated checks are evidence, not a substitute for actual assistive technology, actual Safari, or physical mobile devices. For every manual session, record exact browser/OS/device versions, viewport, fixture, date, tester, result, and linked issue. Do not mark a row passed without a recorded session.

| Platform                  | Required checks                                                                                                                             | Evidence to record                                                            | Status   |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------- |
| Desktop Chrome / Chromium | Full tool workflows; keyboard-only navigation; focus order/visibility; zoom; print; dialogs; upload and download                            | Chrome version, OS, viewport, fixture, keyboard checklist, screenshots/issues | Required |
| Desktop Firefox           | Import; selectable text; continuous scroll; search; zoom; print; theme persistence; tool workflows                                          | Firefox version, OS, fixture, results/issues                                  | Required |
| Safari on macOS           | Import; selectable text; continuous scroll; search; zoom; print; theme persistence; dialogs and downloads                                   | Safari/macOS versions, device, fixture, results/issues                        | Required |
| Safari on iOS             | File picker; touch scrolling; thumbnail controls; portrait/landscape rotation; zoom; print/share; theme persistence; memory/reload behavior | iOS/Safari version, device model, orientation, fixture, results/issues        | Required |
| Chrome on Android         | File picker; touch targets; portrait/landscape rotation; zoom; scrolling; no horizontal overflow; browser back/reload                       | Android/Chrome versions, device model, orientation, fixture, results/issues   | Required |

## Keyboard-only walkthrough

Perform these checks on the homepage, viewer, preview dialog, each tool workspace, and the advanced workspace:

1. Navigate using Tab and Shift+Tab only. Confirm every actionable control is reachable in a logical order and focus is always visible.
2. Activate controls with Enter and Space as appropriate. Confirm no essential operation requires a mouse.
3. Open and close dialogs using their documented controls and Escape where supported. Confirm focus is contained while a modal is open and restored to its trigger after closing.
4. Operate file inputs, page navigation, zoom, search, tool configuration, progress and cancellation controls without pointer input.
5. Confirm there are no keyboard traps and that sticky headers, overlays or toolbars do not obscure focused controls.

Record exceptions by route and control name; do not infer keyboard success from axe-core.

## Screen-reader walkthrough

Use actual assistive technology, not only automated accessible-name assertions:

- Windows: NVDA with Firefox and Chrome.
- macOS: VoiceOver with Safari.
- iOS: VoiceOver with Safari.
- Android: TalkBack with Chrome.

Check landmark and heading navigation, tool names/instructions, upload labels and selected filenames, document/page state, search results, validation errors, live progress announcements, cancellation completion, dialog naming/focus restoration, and accessible names for icon-only controls. Confirm reading order matches visual order and that PDF page text remains selectable/readable where the source has a text layer. Record assistive technology and version.

## Responsive, touch and orientation checks

At minimum, inspect narrow mobile, tablet and desktop layouts. On physical mobile devices, test portrait and landscape orientation, touch scrolling, pinch/zoom behavior, thumbnail open/close, file-picker return, dialog sizing, and tool progress/cancel controls. Confirm no horizontal page overflow, clipped controls or controls smaller than comfortable touch targets. Test after orientation changes while a PDF is open, not just on the landing page.

## Exit criteria

Phase 5 is complete only when all feasible manual platform rows have dated evidence, keyboard-only and screen-reader walkthrough findings are fixed or explicitly accepted with documented rationale, responsive/touch/orientation regressions are covered, and the automated regression suite remains green. Where a physical device or OS is unavailable, retain the row as outstanding rather than claiming verification. Playwright WebKit must never be reported as actual Safari coverage.
