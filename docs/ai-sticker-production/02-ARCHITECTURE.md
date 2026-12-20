# Recommended architecture

A separate app entry selected by ?stickers shares the web build. Keep browser controls and preview separate from a disposable module worker for decode, segmentation, resampling, contours, packing and file generation. Invalidate stale answers when inputs change. Version the job separately. Store original encoded bytes plus ordered source-pixel mask actions so corrections can be replayed without re-encoding a photo. Retain each approved result separately in portable output.

Each decoration has a stable ID, source link, revision, approval, physical dimensions and a snapshot of its preset. Derive a trimmed straight-alpha raster. Map its edges to [0,width] × [0,height] mm, top left origin, clockwise positive. Build independent border, bleed and cut regions. Reserve the union of ink and cut footprints plus clearance. One rigid transform per copy drives preview, PDF images and SVG coordinates. Flip Y only at the PDF boundary. Block output on invalid contours or oversize copies.

Phase 2 records input and mask hashes, model revision, parameters and an authorisation note with each stored result. See [provider and job contracts](08-PROVIDERS.md) and [shared GPU scheduling and deployment](09-RUNPOD.md). Keep proposal, adopted pixels and provenance separate. Composite only inside approved edits. Require a readable diff and user acceptance. Remote inference must be opt-in per job with authenticated transport and retention limits. A failed or declined request leaves the source and pending task available for manual extraction or another licensed provider.

For Phase 3, pass immutable approved sheets and material instructions to a separate adapter with a resumable state log. No machine access from the layout worker.
