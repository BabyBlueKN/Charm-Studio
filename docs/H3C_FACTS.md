# Bambu Lab H3C: what is known, and from where

Read on 2026-12-29, before one was here. Sources: **[P]** the profiles of the installed Bambu Studio (`resources/profiles/BBL`, version 02.09.00.89; the copy that updates itself has the same values for this machine), **[S]** its `resources/printers/N10.json`, **[F]** the maker's [H3C FAQ](https://wiki.bambulab.com/en/h3c/manual/faq), **[A]** its [AMS 3H page](https://wiki.bambulab.com/en/ams3/manual/workflow-and-features), **[M]** its [guide for more AMS units](https://wiki.bambulab.com/en/h3c/manual/ams-connection-guide), **[N]** its [guide for mixed nozzle sizes](https://wiki.bambulab.com/en/h3c/manual/mixed-nozzle-size-printing), **[G]** G-code that the installed Bambu Studio made from files of this app (`tools/bambu/nine-tools.ts`).

| What | Value | Source |
|---|---|---|
| Name, model id | Bambu Lab H3C, N10 | P, S |
| Settings ids | GM060 (0.4 mm), GM061 (0.2), GM062 (0.6), GM063 (0.8) | P |
| Bed | 330 x 320 mm, no area kept clear in the profile | P, F |
| Height | 325 mm | P, F |
| Plates | Textured PEI is the usual one. Not in the profile: Cool Plate, Smooth PEI / High Temp, 3D Effect. Plates of the H2C and A2L are not recommended: about 2 mm beside the rack | P, F |
| Nozzle sizes | 0.2, 0.4, 0.6, 0.8 mm, hardened steel | P, F |
| Tools | nine, one at a time on the head; for the slicer one extruder with nine nozzles | P (`extruder_max_nozzle_count` 9, `handle_hotend_as_extruder` 1), S |
| As it comes | eight tools for 1.75 mm filament, all 0.4 mm; tool 8 is for 2.85 mm TPU only. So **eight** colors of PLA; the ninth needs another tool that is bought apart | P (`default_nozzle_volume_type`), F |
| Which slot feeds which tool | the AMS 3H has nine slots, and a tube of its own leads from each to the tool of the same number | F, A |
| Drying | slots 6 and 8 only, up to 85 °C | F, A |
| Taking filament out | by hand, the AMS 3H does not wind it back | A |
| More colors | up to 24 with older AMS units and a buffer: they all feed tool 1, so colors there are flushed as on other printers | F, M |
| Between two tools | a small amount on the prime tower, "eliminating the need for extensive purging". The maker still wants the tower | F |
| Time of a change | 15 s to load, 28 s to take out, 4 s for the tool in the profile; "as little as about 6 seconds" by the maker | P, F |
| Room for the head, one object after another | 95 mm around a part, rod 26 mm above the nozzle and 56 mm from it, lid 172 mm | P |
| Mixed nozzle sizes in one print | possible, in a mode of its own in Bambu Studio; layer heights then follow the nozzle (height x size / 0.4) | N |

## What Bambu Studio makes of our files

Made-up blocks of stripes, a change to every color on every layer, sliced on the command line of Bambu Studio 02.09.02.65 on 2026-12-29. Nothing was printed.

| Colors | Bambu Studio | our estimate | tower | flushed |
|---|---|---|---|---|
| 1 | 14.9 min, 2.0 g | 14.7 min, 2.0 g | none | 0 g |
| 2 | 27.6 min, 9.0 g | 27.6 min, 9.0 g | 5.1 g | 0 g |
| 4 | 60.4 min, 21.2 g | 59.3 min, 22.2 g | 13.5 g | 0 g |
| 8 | 125.9 min, 47.9 g | 124.0 min, 48.3 g | 32.4 g | 0 g |
| 9 | 145.6 min, 56.6 g | 140.2 min, 54.8 g | 39.2 g | 0 g |
| 10 | 159.2 min, 57.1 g | 156.3 min, 61.3 g | 37.7 g | 0 g |
| 2, nozzle 0.2 mm | 49.2 min, 4.2 g | 48.1 min, 4.4 g | 2.7 g | 0 g |
| 1, 320 mm wide | 15.9 min, 6.4 g | 15.6 min, 6.5 g | none | 0 g |
| 4, four parts of two colors one after another, each with its purge piece | 163.5 min, 89.2 g | 177.3 min, 92.3 g | none, the pieces | 0 g |
| 4 parts of one color each, one after another | 55.4 min, 16.9 g | 53.9 min, 16.8 g | none | 0 g |
| P3C (seven tools), 1 | 14.8 min, 2.0 g | 14.7 min, 2.0 g | none | 0 g |
| P3C, 2 | 27.4 min, 9.0 g | 27.6 min, 9.0 g | 5.1 g | 0 g |
| P3C, 4 | 60.0 min, 21.2 g | 59.3 min, 22.2 g | 13.5 g | 0 g |

Made-up shapes with support, and a figure 100 mm tall in 0.12 mm layers that is held up all the way (`tools/bambu/numberCases.ts`, `tools/bambu/nine-tools.ts`):

| Shape | Bambu Studio | our estimate | before | tower | changes, sliced and ours |
|---|---|---|---|---|---|
| Top on a leg, 60 mm high | 43.4 min, 12.8 g | 42.8 min, 13.2 g | 76.1 min, 16.7 g | none | 0, 0 |
| The same, Support for PLA where it touches | 73.8 min, 35.9 g | 96.1 min, 33.8 g | 138.1 min, 26.6 g | 11.7 g | 4, 4 |
| Two colors, 100 mm high | 101.7 min, 42.6 g | 105.3 min, 42.6 g | 102.1 min, 43.2 g | 25.4 g | 500, 500 |
| Figure | 140.9 min, 34.4 g | 140.8 min, 34.0 g | 244.3 min, 41.5 g | none | 0, 0 |
| Figure, Support for PLA where it touches | 257.4 min, 82.3 g | 247.2 min, 78.3 g | 257.9 min, 42.9 g | 44.9 g | 236, 218 |

The same with contact layers and parts tilted back, measured again on 2026-12-30 with everything joined:

| Shape | Bambu Studio | our estimate | changes, sliced and ours |
|---|---|---|---|
| Top on a leg, 14 mm high, Support for PLA where it touches | 35.9 min, 14.8 g | 42.3 min, 13.9 g | 4, 4 |
| The same with fine layers from a height up | 51.4 min, 17.4 g | 60.9 min, 17.9 g | 4, 4 |
| Tilted back on a foot of our own, one filament | 66.7 min, 24.9 g | 58.8 min, 25.5 g | 0, 0 |
| The same, Support for PLA where it touches | 91.6 min, 38.8 g | 74.9 min, 38.2 g | 26, 26 |
| Figure in eight colors with the usual tower (`tools/bambu/useful-tower.ts`) | 111.8 min, 52.3 g | 108.4 min, 57.5 g | 305, 334 |

- **A second filament that only touches the part makes a tower as high as the last place it touches.** On the figure that is 45 g of filament and two hours: more than the support itself.
- PLA and Support for PLA hardly stick to each other, so each gets a block of its own on the tower. Its size follows the thinnest layer, and it is laid full where a stretch with the second filament begins and ends.
- Support takes much less for a high place than its height says, because its branches grow together: 1100 mm² held up took 2.3 cm³ at 14 mm and 5.9 cm³ at 94 mm.
- Dense support under a flat top is laid quicker than we count: 96 for 74 minutes on the leg. Not mended, as figures have hardly any.

- A change is counted as about 7 s with the way to the tower, not as the 43 s of loading and taking out in the profile.
- One part after another: Bambu Studio took both plates with the room for the head that its profile gives (95 mm, 56 mm, 26 mm, 172 mm), which is what the app keeps. That is the slicer's check, not a print. With purge pieces our hours are about 8 % too long.
- **The command line does not check the tools.** It also slices ten colors for nine tools, and it counts all nine as tools for 1.75 mm. So this app says itself when there are too many.
- **The file names filaments, not tools** (`M620.6 ... H-1`, with `M620 M` for a new order). Which slot each one gets is chosen when the print is sent. Not known: whether Bambu Studio proposes slot 9 for the eighth color by itself.
- Not known: what an AMS 3H says over the network.
