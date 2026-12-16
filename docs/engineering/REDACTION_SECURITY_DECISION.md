# Secure redaction — product and security decision

**Decision date:** 17 December 2026  
**Decision:** Defer secure redaction; do not implement or advertise it as available.

## Rationale

The current PDF editing stack supports visible CropBox changes, annotations, text/image overlays, watermarks and page-content generation. These operations do not by themselves prove removal of underlying source text, vector paths, raster pixels, metadata or recoverable object data. A black rectangle or visual overlay can conceal content while leaving it extractable.

The current product therefore:

- does not expose a secure-redaction workflow;
- must not describe crop, black rectangles, annotations, overlays, watermarks, page deletion or compression as secure redaction;
- must retain the explicit "secure redaction unavailable" disclosure in the feature catalogue;
- must not accept a redaction change that only draws opaque shapes over source content.

## Minimum gate to reconsider

A future implementation requires a separately scoped design and threat model covering text, vector graphics, image regions, OCR text layers, metadata, attachments, incremental revisions, object streams, shared resources and document sanitization. The output must remove or irreversibly replace the source content, not merely obscure it.

Before shipping, require:

1. adversarial fixtures with known hidden text, raster pixels, vector paths, metadata, attachments and prior revisions;
2. extraction and rendering checks using at least two independent PDF implementations;
3. searches for redacted source strings/pixels across page content, metadata, forms and embedded objects;
4. proof that the input remains unchanged and export produces a sanitized copy;
5. independent security review, legal/licensing review of any engine or WASM dependency, and a documented residual-risk decision.

No third-party redaction engine is approved by this decision. Selecting one requires a separate provenance, licence, bundle-size, privacy and compatibility review.

## Relationship to the roadmap

This decision completes the product-scope gate to defer redaction for the current release. It does not certify a redaction implementation, grant legal clearance, or close Phase 11's independent security/legal review.
