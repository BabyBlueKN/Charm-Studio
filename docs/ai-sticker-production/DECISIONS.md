# AI-STICKER-01 decisions for review

- Isolate the workspace and version 1 job to preserve CAD recovery, keyboard handling and saved dimensions. Reuse the existing geometry library and app dependencies. No new package or font.
- Manual local extraction first. A colour-connected selection and freehand mask are reproducible. Keep original bytes and editable actions. No upload to AI services.
- Size means trimmed artwork before offsets. Resampling changes pixel count only. Print the source at its declared size. Treat colour bleed as extra printed offset, never a machine instruction.
- Use one paper setting per job and separate incompatible stock or operations. Keep native settings advisory. Preset values are editable starting points pending owner trials. Manual keep-outs have no implied Cricut qualification.
- Use browser autosave and a portable folder tree in ZIP for explicit backups. Avoid requiring permanent filesystem grants. No background writes to source files.
- Prefer a small image-only PDF writer with alpha masks and physical transforms over adding a general PDF dependency. SVG contains paths only. Fit rounded curves and flatten for shared collision and export geometry.
- No blocking product question. Claude to review architecture and sample settings. Owner to qualify material choices and decide on remote data processing, vendor permissions and machine trials before later phases.

## Phase 1 implementation notes

Open Photo & Stickers from either welcome screen or use /?stickers. Add photos, then click a colour or draw a loop. Edit adds or removes areas. Extract another creates a separate item. Review approves the pixel selection. A correction revokes that approval and preserves the longest side for locked artwork. Selecting a preset edits the active decoration immediately. Check other decorations for batch application. Project paper is shared across presets to prevent conflicting sheet geometry.

Trace at half alpha for cuts and reserve faint visible pixels separately. Dimensions map to the trimmed source before print offsets. Positive cut adjustment expands from the border edge. Colour bleed extends the border colour beneath the artwork. It cannot reconstruct lost edge texture. Smoothing fits local quadratic corners sampled into polylines. A minimum feature opening or an island threshold may remove cuts. Inspect pink preview paths before export.

Use descending footprint area, first fit, bounded grid and exact edge candidates. Check solid outer rings against expanded obstacles, then confirm with Clipper. This heuristic may miss tight fits. Each group uses the same printer, stock, cut mode and native settings. Drag within a sheet to adjust, or repack. Saved moves are absolute mm origins keyed by sheet and copy. Further project edits trigger automatic repacking. Utilisation is cut area divided by gross paper area.

One browser draft, 30 in-session undo steps, explicit standalone JSON or ZIP with embedded JSON and originals. Reopen the JSON after unzipping. Keep backups before changing jobs or clearing browser data. No persistent asset library yet. Reference decoding is limited to 24 MP, resampled PNGs to 40 MP and 32,768 px per axis. ZIP assembly is in memory. The segmentation recipe is provider-versioned. File names use stable IDs and revisions. Native PNG preserves pixels and omits density. PDF uses native raster samples and DeviceRGB with soft masks. No ICC proofing.

## AI-STICKER-02 · 2026-12-18 · for Claude review

Codex resumed e57aaf5 over Phase 1 d570047 in codex/ai-sticker-phase2. Scope covers the sticker workspace, focused browser and codec tests, the shared GPU client in core and these task docs. Claude owns review, memory and integration.

- Keep deterministic selection, replacement typography, composition and QC in the existing disposable worker. Jobs migrate to [v2](08-PROVIDERS.md). Extraction counts and replacement targets require manual binding to avoid guessing identities. Instructions propose changes for confirmation. Exact source correction invalidates derived candidates. Preserve an independent backup before corrections.
- Owner selected RunPod for both stickers and future image-to-3D. Merged the provisional 09-REMOTE-GPU.md into [09-RUNPOD.md](09-RUNPOD.md) to keep one setup guide. Treat all model and VRAM recommendations as provisional. Local generation is excluded on the 2 GB client.
- Use packages/core/src/gpuRemote.ts because core already exposes framework-independent utilities to both workspaces. Standard fetch, abort signals and optional Web Locks add no dependency or import-time service. Only descriptor scheduling, settings, usage and transport belong there. Sticker codecs, model contracts and workflow templates stay under stickers.
- Keep credentials only in session settings and reset remote access on project switch, reload and history navigation. Proxy is the hosted default. Direct is local only. Use an explicit queue-backed proxy deduplication contract and never blindly replay a direct submission. Usage estimates cover completed responses with both timing fields. No account inventory, billing lookup, live storage adapter or Worker.
- Pending gates include real endpoint/CORS and signed URL tests, server deduplication, large image memory and latency benchmarks, OCR and licence checks, independent review and physical calibration. No production CSP change or machine control.
