## Changelog

### Smooth support: the closed lid is the app's own support now

- The second support test is printed and rated (below). The closed, ironed lid with one empty layer came off best and left the cleanest underside, so `belowDefaults.kind` is `lid`.
- **Print makes it by itself.** Where a part has enough that hangs, hidden or not, and Bambu Studio makes no support, a smooth block stands below it from the plate up. One empty layer stays between it and the part, so it touches the part nowhere: the part is lifted off.
- It is not made by itself where "From Bambu Studio" is chosen as support, for a figure that was tilted onto a foot of ours (the foot stays), where a small part can lie flat (that is said, as before), or for a very small part. A check box in "Smooth support" switches it off or on for each part.
- **One empty layer at the layer height that is printed.** The lid ends one layer height below the lowest skin near it, whatever the height is (0.08 to 0.2 mm tested). Layers lie one height apart, so exactly one stays empty wherever the layers begin. Sideways it keeps 0.25 mm.
- **Only the lid is ironed.** In the file the lid is a part of its own inside the object, with one line round it, a tenth filled, three closed layers on top and its top ironed: as the rated samples were printed. The part itself has none of these settings.
- **Never the slicer's support as what is left.** A part with a lid has Bambu Studio's support switched off. What hangs over the part itself has nothing below it; the row says how many mm² and to lay the part another way or cut it. Only where someone painted green that the lid does not reach, that painting stays.
- A lid stands by itself: a tall narrow post gets a flat foot or a tie, as worked out for the kinds before. The row says so when one still stands badly.
- Also for a model that is not cut, which has no hidden faces.
- **On the page:** the group is called "Smooth support". Each part has one line, "Smooth support, made to lift off: about … g, … min.". The first choice of "Support" reads "Ours, smooth". The thin ribs of before are under "More options" in the same group; they are no longer chosen by themselves anywhere.
- The hollow support with small touches of before is not offered on the page any more. It stays in the code as value 5 of "Our support".
- **What it costs is said before slicing:** the row gives grams and minutes, worked out from the lid's outline, its foot and the layer height, fitted to sliced lids (below).
- **Not in this change:** the thin lid on walls and the walls with nothing joined are not made by Print. A part whose layers change in height gets the room of its usual layer, and the row says that the room is not one layer everywhere. A lid stands on the plate only, not on the part.

## Test results

### 2026-12-31, the second support test, printed and rated

- **What was printed:** 24 samples on one plate, one print, A1, 0.12 mm layers, PLA (matte or basic was not noted). One rating by the owner, 1 to 5, 5 best: how easily it came off / how clean the underside was.

| Kind | Flat | Round one way | Ball | Strands of hair | Mean |
|---|---|---|---|---|---|
| Closed lid, ironed, one empty layer | 5 / 5 | 4 / 4 | 5 / 5 | 3 / 4 | **4.3 / 4.5** |
| The same with two empty layers | 2 / 2, not printed well | 5 / 3 | | | 3.5 / 2.5 |
| The lid not ironed | 1 / 5 | | | | 1 / 5 |
| The lid with a grip | 2 / 5 | | | | 2 / 5 |
| The lid in three strips | 2 / 4 | | | | 2 / 4 |
| Thin lid on thin walls | 3 / 4 | 4 / 4 | 5 / 3 | 2 / 4 | 3.5 / 3.8 |
| Ribs 2.7 mm apart | 1 / 1, not printed well | 3 / 3 | | | 2 / 2 |
| Wavy wall with four teeth | | 2 / 1 | 3 / 2 | 3 / 2 | 2.7 / 1.7 |
| Wavy wall, nothing joined | | 4 / 2 | 5 / 2 | 5 / 3 | 4.7 / 2.3 |
| Bambu Studio, tree | | 2 / 4 | | | 2 / 4 |
| Bambu Studio, normal | | 4 / 4 | | | 4 / 4 |
| Nothing below, rising at 45 degrees | | | | clean 5 | |

- **What follows:** lie so that nothing is needed first; then the closed lid, ironed, with one empty layer; the thin lid on walls where time or filament counts; walls with nothing joined only below faces nobody sees; never teeth on a face that shows, never ribs. Ironing matters: the same lid not ironed was very hard to take off.
- One sample of each on one printer: a difference of one point means little.
- The notes at `belowDefaults`, `below.ts` and `belowStand.ts` no longer say that nothing was printed. Still not printed: a lid made by the app below a real part, its ties and feet, and any layer height but 0.12 mm.

### 2026-12-31, the closed lid for real parts

- `lidSupport.test.ts`, made-up shapes: the lid is one closed body below all that hangs and keeps its room sideways; exactly one layer stays empty for 0.08, 0.12, 0.16 and 0.2 mm layers, two first layers and six heights, also for a face that lies exactly on a layer; none where nothing hangs, below a face rising at 45 degrees, or too low; what hangs over the part itself is left and counted; nothing below what is painted red; a tall narrow post gets a foot and stands below the bar.
- In the written file: made by itself where the slicer makes none, also without hidden faces; not with Bambu Studio's support or when switched off; asked for, the object has `enable_support` 0 and only the lid has `ironing_type` top.

### 2026-12-31, the app's lid below real parts: sliced, NOT PRINTED

Private models, built by the same code as Print with "Ours, smooth" and nothing else chosen, sliced in Bambu Studio and read layer by layer with `readLayers` and `readBelow`. Nothing of this was printed.

| Part | Printer, layers | Without support | With the lid | Lid joined to the part | One / two / three empty layers |
|---|---|---|---|---|---|
| Hair part 1 | X2D, 0.12 mm | 23 min, 2.3 g | 38 min, 3.6 g | 0.6 mm² | 6 / 30 / 22 % |
| Hair part 2 | X2D, 0.12 mm | 43 min, 8.7 g | 73 min, 11.9 g | 5.4 mm² | 44 / 34 / 8 % |
| Hair part 2 | X2D, 0.08 mm | 59 min, 8.6 g | 101 min, 11.8 g | 8.5 mm² | 32 / 36 / 12 % |
| Hair part 2 | X2D, 0.2 mm | 31 min, 8.7 g | 52 min, 11.7 g | 2.3 mm² | 57 / 29 / 6 % |
| Hair part 3 | X2D, 0.12 mm | 66 min, 12.6 g | 195 min, 23.7 g | 8.2 mm² | 10 / 37 / 22 % |
| Whole figure 1, tilted | H3C, 0.12 mm | 141 min, 45 g | 371 min, 78 g | 7.0 mm² | 10 / 70 / 15 % |
| Whole figure 2, tilted | H3C, 0.12 mm | 137 min, 47 g | 475 min, 92 g | 11.3 mm² | 6 / 54 / 24 % |
| Whole figure 3, tilted | H3C, 0.12 mm | 118 min, 32 g | 253 min, 49 g | 5.8 mm² | 13 / 65 / 13 % |
| Whole figure 4, tilted | H3C, 0.12 mm | 114 min, 34 g | 308 min, 63 g | 8.7 mm² | 5 / 55 / 30 % |
| Whole figure 5, tilted | H3C, 0.12 mm | 231 min, 62 g | 532 min, 96 g | 39 mm² | 15 / 46 / 15 % |

- **No support of the slicer in any of them** (0 mm of support line), and nothing of a part begins on the lid, but for two specks of 0.6 mm² together on one whole figure.
- **The lid still touches the part in specks:** 0.6 to 11 mm², under 1 % of the lid, and 39 mm² (1 %) on one whole figure. The rated samples touched nowhere; three hair parts mended by hand got down to 0.2 to 0.8 mm². Where the specks come from is not found yet.
- **One empty layer only below a flat or nearly flat skin.** Below a skin that rises, the lid keeps 0.25 mm sideways from it, and that makes two or three empty layers there. The rated samples were made the same way; two empty layers were rated well below a round skin (5 / 3) and badly below a flat one.
- **What hangs over the part itself has nothing below it**, as the row says: 3 to 121 mm² on the hair parts, 273 to 753 mm² on the whole figures, where 5 to 32 small places begin in the air.
- A sixth whole figure was not sliced by Bambu Studio for either printer, with or without the lid ("Failed slicing the model"): not looked into here.
- **Where the time goes:** into the line round the lid, not into what fills it. Filled solid: 8 minutes more on hair part 2. A thinner closed top: 3 minutes less. The same lid at 0.2, 0.12 and 0.08 mm layers added 20, 30 and 42 minutes. `lidCost` is fitted to these ten lids: grams within 5 %, minutes within about a third.
- **Tried and not kept:** a lid with a smooth outline in place of steps of 0.25 mm. It saved 3, 5 and 30 minutes on the hair parts and 38 on a whole figure, but left 1.6 to 2.8 times as much of the lid unprinted in thin places. It would need a print of its own.
- **The rule for the thin lid on walls**, said and not built: where the closed lid would add more than the part itself takes (hair part 3, every whole figure). A whole figure is better laid another way or cut.

