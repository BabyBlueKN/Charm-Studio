# Existing UI and reuse audit (Claude, 2026-12-13)

Baseline: `origin/main` 23ba5c4. Self-review of the existing code, not independent verification. Nothing here was run in a browser in this session.

## Application shell (`apps/web/src/App.tsx`)
Toolbar · Library + SceneTree (left) · ViewportPanel + ToolRail (centre) · Inspector (right) · StatusBar, plus modal workspaces: CookieStudio, ImportArtworkDialog, TextEditorDialog, PrintingDialog, ExportDialog, SketchDialog, MeasurePanel, RecoveryDialog. State is a Zustand app store over the document `DocumentStore` (Immer transactions, undo/redo by revision).

## Reusable for the artwork editor

| Need | Existing piece | Reuse verdict |
|---|---|---|
| Document edits with undo | `@charm-studio/document` `commands.*` + `DocumentStore` revisions | Reuse. Every editor control must go through these. |
| Draft-then-commit edits | `apps/web/src/ai/tools.ts` `draftEdit` (evaluates on a cloned store, commits the same command) | Reuse as the pattern for AI and Live Edit transactions; generalise beyond `set_dimensions`. |
| Region selection | `ui/PartTools.tsx` "Artwork regions": flat list, single selection, SVG preview from `contours/regionView.worker.ts`, move by centre via `commands.moveStampRegion` | Replace the flat list with the hierarchical tree (`apps/web/src/editor/artworkTree.ts`), keeping the worker-rendered preview. |
| Area add/remove on traced pictures | `contours/edits.ts` `AreaEdit` + `ui/importEdits.ts` click picking | Reuse for region exclusion/restoration at import time. Post-import exclusion needs a document-level command (see architecture §4.3). |
| Text | `ui/TextEditor.tsx` + `text/worker.ts` (HarfBuzz, curves, Vietnamese fixtures, thickening) | Reuse. Glyph-level identity is not emitted (regions only), so glyph selection is blocked on typography. |
| Viewport | `packages/render` (Three.js, BVH picking, cookie preview, photoreal) | Reuse. 2D↔3D sync needs entity IDs on display meshes (face groups per artwork entity) from the kernel. |
| Numeric inputs | `ui/NumberField.tsx`, `ui/expr.ts` (expressions) | Reuse in the property inspector. |
| Shortcuts | `ui/shortcuts.ts` (static map) | Extend to a user-configurable map stored with preferences. |
| AI providers | `apps/web/assistantServer.ts` (fixed OpenAI Responses + Anthropic Messages endpoints, keys server-side), `ai/contract.ts` (`set_dimensions` only), `mcpBridge.ts`, `tools/charm-mcp.mjs` | Reuse the security model (loopback, pairing code, server-held keys). The tool contract must grow from dimensions to artwork-entity commands. |
| Browser tests | 13 Playwright specs (≈49 tests), axe a11y spec | Reuse the harness. New editor specs go in `apps/web/e2e/editor.spec.ts`. |

## Gaps against the assignment
- No artwork entity model: imported detail is `ProfileRegion[]` identified by ordinal; one relief height (`settings.detailMm`) and one mode per stamp.
- No manufacturing treatments (primary/secondary relief, transfer cavity, outline-only, excluded…) in document, contours or kernel.
- No per-glyph data, no colour/semantic labels kept after tracing, no photo rectification, no JPEG.
- No user preference store beyond project settings.
- Teddy-jumpsuit and baby-goat benchmark images are not in the repository (`fixtures/artwork` has `teddy-bear.png/svg` only).
- The "new primary relief target" referenced by the assignment is not in R23.5 (`reference/charm-cookie-cutter/R23.5/STANDARD.md` §2 gives 3.00 mm relief, 0.50 mm crowns, 5° draft). Needs an owner value before any per-feature height defaults ship.
