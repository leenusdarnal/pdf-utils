# PDF Repair active-content policy

**Status:** targeted fail-closed guard implemented on 27 December 2026. This is not a complete PDF sanitizer or an independent security certification.

## Rebuild action allowlist

Repair rebuilds a parsed document with pdf-lib and then compares page count, geometry, selectable text and bounded renderings. Those page-level checks do not establish that every catalog, annotation, form or action object is safe to preserve. The rebuild path therefore inspects indirect PDF objects and recursively walks dictionaries, arrays and stream dictionaries before writing output.

Only these action types are accepted:

| Action | Policy                                 | Reason                                                                                                      |
| ------ | -------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `GoTo` | Allow when a destination is present    | Internal document navigation does not execute code or access an external resource.                          |
| `URI`  | Allow absolute HTTP or HTTPS URLs only | External links remain a user-initiated navigation affordance; non-web schemes and credentials are rejected. |

All other action types are refused, including JavaScript, Launch, GoToR/GoToE, SubmitForm, ResetForm, ImportData, SetOCGState, Rendition, Movie, Sound, Hide, Thread, Trans, GoTo3DView, Named and unrecognized future/vendor actions. A malformed action dictionary without a valid action type is refused. The scan also inspects nested actions such as page additional-action dictionaries and action `Next` chains.

An HTTP(S) URI is rejected if it is relative, malformed, has no hostname, or embeds a username or password. Mail, file, data and script schemes are not accepted.

## Signature handling

Rebuilding changes PDF bytes and invalidates cryptographic signatures. Repair also conservatively rejects a raw `/ByteRange` marker before parser rebuild. This is not cryptographic signature validation and may reject a file with an unrelated marker; it is not proof that every signature representation can be recognized.

## Verification

Unit regressions cover:

- JavaScript and Launch refusal;
- remote-file, form, media, optional-content, rendition, named and unknown action refusal;
- malformed action dictionaries and nested page additional actions;
- unsafe, relative, malformed and credential-bearing URI targets;
- acceptance of internal GoTo destinations and absolute HTTP(S) links.

The browser regression submits a PDF with a SubmitForm OpenAction through the real Repair UI and verifies that Repair reports the refusal, creates no downloadable output, leaves the source bytes unchanged and makes no external HTTP(S) requests.

## Explicit limitations

This is a parser-level allowlist for action dictionaries that pdf-lib successfully exposes. It does not execute document actions, and it does not claim to detect every obfuscated, malformed, compressed, encrypted or otherwise unreachable active-content representation. It is not a penetration test, a PDF sanitization guarantee, a cryptographic review or a replacement for a security assessment of qpdf, pdf-lib, PDF.js or the `pdfstudio` wrapper.

Repair is intentionally conservative: if an action or relevant structure cannot be verified by the supported parser, it should refuse to create an output rather than silently claim preservation.
