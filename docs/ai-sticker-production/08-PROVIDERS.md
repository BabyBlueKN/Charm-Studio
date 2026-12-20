# Photo & Stickers providers and review

## Local use

Start offline. Parse instructions, inspect skipped clauses, edit or remove tasks and confirm. Extract each decoration manually and name exceptions uniquely before applying dimensions. An extract count is a checklist. Replace buttons load the confirmed text into the editor for the selected decoration. Confirming settings resets manual sheet moves. Arrange uses Phase 1 heuristic packing of approved assets and cannot guarantee a mathematical minimum.

A starts from extracted pixels with optional nearest-neighbour rotation and four-corner rectification on the existing canvas. Check corners for clipping. B and D send one decoration and a painted mask. Use B for missing areas within the canvas and D for targeted repairs, colours or removal. C requires a rights note and requests three seeds if confidence is missing or below 0.8. E sends transparent input, including on a new blank canvas. Use the lettering tool for names and numbers. A generative prompt cannot guarantee spelling.

OCR suggests one box, angle in degrees, frequent paper and ink colours, and the closest shaped width at box height among bundled choices and the uploaded font. Verify the reading. Adjust text, position, cap height, spacing, arc, rotation and normalised clockwise corners. A painted region replaces the OCR rectangle. HarfBuzz shapes NFC text locally. Missing glyphs, controls, residual combining marks, identical colours and clipped outlines are rejected. Fill uses a solid paper colour. Check accents visually and approve explicitly. Mock OCR returns Melissa for testing and cannot verify spelling. Tesseract eng+vie is a planned CPU integration.

## Routing and HTTP gateway v1

Providers are session settings outside the job. Allow remote per job and choose each first route and optional fallback explicitly. A fallback can receive the same artwork. Mock returns deterministic fixtures, including nearest-neighbour upscale. Refusal keeps the job editable. Choose A, local lettering with mock OCR, or another authorised provider. No weights or vendor SDKs ship. For RunPod see [deployment and worker](09-RUNPOD.md).

For remote-http, cloud and comfyui, POST multipart/form-data to the configured full HTTPS gateway URL with Authorization Bearer and Idempotency-Key. HTTP only on localhost or 127.0.0.1. No credentials in URLs, redirects, cookies or referrers. Abort on cancellation, 90 seconds per attempt. Retry OCR, understand, segment and matte once on network failure or 502/503/504 with the same key. The server must deduplicate. Cloud is a gateway contract for supported vendor APIs. Map provider-specific fields, policy responses and credentials there.

- request is JSON text, for example `{"version":1,"capability":"inpaint","width":2,"height":1,"params":{"mode":"B","prompt":"restore","seed":1}}`. Optional scale is 2 or 4 for upscale and recreation.
- rgba is binary row-major unpremultiplied sRGB RGBA8, top left origin. mask is one byte per input pixel, 0 protected through 255 fully editable.
- Reply multipart with result JSON text `{"model":"model-id","revision":"immutable-digest","confidence":0.93}` and binary rgba at exact output dimensions. Return text and optional box instead for language tasks as in the RunPod table. Refuse via non-2xx or `{"refused":true}`. Do not echo headers, signed URLs or raw upstream errors.
- ComfyUI requires a gateway. Only accept exact workflow objects from providers.ts. Version 1 edit and inpaint use `{"version":1,"nodes":["LoadImage","VAEEncodeForInpaint","KSampler","VAEDecode","SaveImage"]}`. Generate uses EmptyLatentImage, KSampler, VAEDecode, SaveImage. Upscale uses LoadImage, UpscaleModelLoader, ImageUpscaleWithModel, SaveImage. These are pinned operation templates. Resolve each to a reviewed server-side API graph with fixed model, VAE, conditioning and mask connections. Bind scalar inputs only, reject unknown fields, never execute an incoming graph or accept custom nodes. Apply scale on the server for C.
- Scope CORS to Studio and required headers. Disable content and credential logging. Limit decoded dimensions, lifetime, bytes and concurrency. Remove temporary files after completion, disconnect or timeout.

## Job v2

JSON and IndexedDB recovery validate v1 and v2. V1 becomes version 2 without changing strokes, original data URLs, dimensions, approvals or moves. No synthetic AI records. Optional tasks and interpretation capture confirmed instructions. For each item, selected and final are zero-based version indices, absent or −1 for extraction. Versions are append-only while the source mask stays fixed. Each references an earlier parent or extraction. Source corrections discard dependent versions with a UI warning. Save a backup before correcting.

Each version has width, height, rgba and optional raw candidate, an input-space mask, output-space inferred mask, outside changes count, optional expected and detected strings, and records. Binary fields are base64 of raw DEFLATE bytes. Inferred marks provider-generated areas conservatively, including partial blends and full provider enlargements. Matte and segment only reduce alpha. Each record includes provider, model, revision, parameters, UTC timestamp, authorisation note and SHA-256 over input RGBA and mask separately. RunPod usage is optional. Only approved selections enter sheets and Approved. Reconstructed contains draft versions too. Local fonts and provider settings are excluded. Keep font files separately for re-editing.

## Automatic review thresholds

All checks report a reason. Any measured violation fails. Missing background or unverified requested text warns. All results require explicit approval. A known OCR mismatch blocks approval, including project reload. An edit revokes approval. Heuristics may flag intentional holes and separate shapes.

| Check | Rule |
|---|---|
| Outside mask | Compare raw candidate before compositing. Any channel delta above tolerance (default 0) at zero mask fails. Final copies these bytes exactly and blends partial coverage in premultiplied alpha. |
| Resolution | Minimum native axis pixels per inch below requested 300 or 600. Native output has no target. Neither provider enlargement nor metadata raises native PPI. |
| Background | Sample most common 4-bit RGB bin adjacent to the source selection, fully opaque only. Edge alpha ≥245 matching within 16 per channel fails. |
| Halo | Alpha 1–244 beside alpha ≥245 differing by more than 72 in any colour channel. |
| Transparency | Enclosed component below alpha 128. |
| Contours and stray | Four-neighbour alpha ≥128 must have exactly one multi-pixel component and zero singletons. |
| Lettering | Exact case-sensitive NFC comparison to the most recent requested string when OCR is available. |
| Proportion | More than 2% relative aspect drift in raster or target dimensions versus extraction. |

The working preview is used for large PNG proofs above 4 MP. Inspect the actual download at target DPI. Projection, OCR matching and QC remain unbenchmarked on customer artwork.
