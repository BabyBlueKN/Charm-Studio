# 13. Printers, plates and Bambu Studio

Main test printers: **A1** (N2S) and **X2D** (N6). Values come from `packages/catalog`, never typed again.

| | A1 | X2D |
|---|---|---|
| Size in catalog | 256 x 256 x 256 | 256 x 256 x 261 main |
| Nozzles | one | two; second reaches X 20.5-256, height 256 |
| Effect on splitting | Two colours in one layer cost a lot of filament and time | Two colours on two nozzles first, split the third |

"Fits" means: part **with joints, brim, support and, when used, prime tower** inside `usableArea`, in its chosen position.

## Ways out

| Export | When | Label |
|---|---|---|
| STL or 3MF per part, ZIP | always | "Geometry only" |
| Bambu project, several plates | complete verified profile exists | "Checked with Bambu Studio 02.09.02.65" |
| Bambu project without full profile | never as a ready project | `GEOMETRY ONLY / NATIVE PRESET REQUIRED`, as today |
| Assembly sheet | always | Part numbers, order, joints, loose pieces |

File names: `figure_01_hair_PLA-yellow.stl`. Never invent missing profile values.

## Local slicer helper (optional)

A web page cannot start Bambu Studio. A small local program, same pairing as the MCP adapter, does it.

```ts
interface SliceJob { id: string; threeMf: Uint8Array; printerId: string; expectedVersion: string }
interface SliceReport { id: string; ok: boolean; version: string; plates: { minutes: number; grams: number; supportGrams: number; purgeGrams: number; layers: number }[]; errors: string[] }
```

- Only on 127.0.0.1, with token and Origin check; fixed program path; fixed arguments; private temp folder; no shell; no path from the page.
- Follow `tools/printopt/compare.ts`: `--slice 0 --outputdir <dir> <absolute.3mf>`, read `result.json`, **one job at a time**.
- Known traps: two filaments on a plate need equal layer heights (error -51); tower position is set per plate.
- Show the version. Another version means a warning and no comparison with old numbers.
- Without the helper: our own range, clearly marked.

## Release gates for "ready to print"

| Gate | Stops the export |
|---|---|
| Every part closed, one shell, positive volume | yes |
| Parts plus removed material equal the original | yes |
| Inner surfaces do not cross the skin or themselves | yes |
| Fits printer with joints | yes |
| Joint checks ([09](09-CONNECTOR-ENGINEERING.md)) | yes |
| Written file opens again with the same parts, sizes, colours and filaments | yes |
| Slices without error (native project only) | yes |
| Thin places, small contact, tall and tippy | warning |
| Joint size never printed | warning, "not tested" |

The export records the model hash, plan id, profile and versions.
