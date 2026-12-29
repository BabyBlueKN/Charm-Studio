# Charm artwork house style (redraws)

Every redraw of a photo, by ChatGPT or by Claude, follows these rules. The server reads this file on each redraw, so an edit applies to the next redraw with no rebuild. Write one rule per bullet under **Rules**; only that list is sent to the helper that draws.

The printable minimums are not written here. They come from `@charm-studio/defaults` (`contourDefaults.minFeatureWidthMm`, `contourDefaults.minGapMm`) and the chosen size, so they always match the cutter and stamp standard. After every redraw, the picture import measures the result against the same minimums before anything is built.

Sources: owner directive 2026-12-14 (accuracy, printability, simplicity, preserve the intended look), owner feedback 2026-12-15 on the teddy bear redraws ("the latest attempt is exactly what I'm looking for": pose kept, faint details made visible; "the head tilts but the image should still be straight"); owner correction on the pram redraw (frame touching the wheels).

## Rules

- Trace the photographed item itself, never a generic or idealised version: keep its silhouette, proportions and pose exactly (each part relative to the body), including head tilt, which limbs are visible and which are hidden, and every overlap.
- Do not make it symmetrical or front-facing unless the photo is.
- Change only what the request asks for; everything else stays as photographed.
- Rebuild parts cut off by the photo edge or hidden by other items, in the same style and pose.
- View straight from above: remove perspective and lens distortion.
- Draw the item in the same orientation as in the photo; never re-pose or turn any part to make it look straight. Charm Studio then rotates the whole drawing upright (a seated figure: base level, body vertical) by the angle you report, so a head tilted relative to the body stays tilted by the same amount.
- One clean outer silhouette with no gaps; it becomes the cutter.
- Every icing border and every detail line becomes one bold line of even width. No sketchy, doubled, tapered or hairline strokes.
- Make faint details clearly visible: eyebrows, seams and dashed seams, stitch marks, inner ears, inner outlines.
- Small dark areas such as eyes and noses are solid black; keep eye highlights only if they stay at least the minimum line width.
- Shading, gradients, blush, texture, sprinkles and shadows are left out unless the request asks for them.
- Lines never touch or merge except where they truly join; keep at least the minimum gap between separate lines.
- Parts that are separate on the item stay separate in the drawing, never touching (for example a pram's frame and the wheels below it). Circles and closed outlines stay complete.
- Keep details simple enough to print: drop or merge details smaller than the minimum gap rather than cramming them.
- Black on pure white only: no colour, no grey, no background, nothing else in the picture.
