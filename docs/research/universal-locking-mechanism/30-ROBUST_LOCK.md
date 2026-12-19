# Plate 25 | Captive direct bolt

> **Dropped by the owner on 18 December 2026, before printing.** The owner chose instead to give plate 24's slide a wide cap on its button ([plate 26](31-CAP_BUTTON.md)). Kept as a record.

Designed by Codex (LK-04) on the owner's request for a more robust lock: "high tolerance, printability, simple to operate, not preventing normal use, and compact". Round 1 used a glued loose spring and reached 7.7 beyond the rim; Claude returned it; revision 1 builds the springs into the rim. Reviewed by Claude (end of this note).

![Plate 25](figures/lock6.png)

LK-04 research for review. No change to the standard. [A] assumed inputs, [C] calculated, [E] estimates, [M] owner observations. Dimensions in mm. Plate, task, software and preset identifiers are names. No web access or external files used.

## Original concept comparison

[M] [17](TEST_SHEET_17.md) clicked but dragged, [18](TEST_SHEET_18.md) broke across layers, [23](TEST_SHEET_23.md) lost its cover grip and the knob ran past shut. The earlier [thumb bolt](10-THUMB_BOLT.md) moved well but pulled out. [24](29-SLIDE_V5.md) remains the compact comparison, unprinted. Test whether a thumb can drive the bolt itself while a separate leaf handles the click and two full shoulders limit travel.

[E] Scores from 1 poor to 5 best, equal weight. T tolerance, P printing, O operation including assembly, U unobstructed use, C compactness. Counts are loose pieces per site. Sizes along rim x maximum beyond the [A] 5 lip. Rim always prints pressing face down.

| Concept | Pieces and size | T | P | O | U | C | Sum |
|---|---|---:|---:|---:|---:|---:|---:|
| Original bolt and leaf | 2, 20.5 x 7.70 [C] | 5 | 5 | 3 | 3 | 2 | 18 |
| Side button V5 | 3, 20.06 x 5.20 [C] | 3 | 3 | 4 | 4 | 3 | 17 |
| Swinging sector | 2, 17 x 5 | 2 | 4 | 3 | 3 | 4 | 16 |
| Split bolt in a tunnel | 1, 13 x 8 | 2 | 4 | 3 | 3 | 3 | 15 |
| Bayonet stamp | 0, 10 x 0 per lug | 2 | 3 | 2 | 1 | 5 | 13 |

- **Direct**. Push the tall outer pad radially either way. A leaf lying across the track climbs a hill and drops behind it. Its ends run between stout posts. A wide guide tolerates size error without a drive linkage. Print the bolt belly down and leaf on its broad side. Bonding, spring set, dirt and pulling the grip back are risks.
- **V5**. Slide along the rim. A diagonal rib drives through a flared slot. Extra stroke pays for lost motion. Bolt on side, button on end, cover upright with open spring end. Loose fits can cock the rib and tight ones can wedge it. Cover hooks still take abuse.
- **Sector**. Swing a flat crescent into the notch around a vertical rivet with fixed fences. Flat arm, rivet head down. Oversize bore and a yielding in-plane detent take up variation. Pivot slop moves the tip and its arc can clip the narrow notch. The rivet can work out.
- **Split bolt**. Push a flat fork nose first into a bridged tunnel. Twin plan-view arms squeeze past ribs and spread in end pockets. Flat print. Arm compliance absorbs width error but needs length. The same arms take withdrawal loads and can set or pull free as on the early thumb design.
- **Bayonet**. Drop the stamp through matching breaks then twist its handle under fixed lands. Back down, short bridged slots, sloped lug roots. Wide entrances and tapered ramps take up play. Non-round outlines cannot reliably turn and lands obstruct plain stamps. Reject even if tiny.

## Revision 1

Keep the straight push and square stops. Move the click to a sideways spring in the rim to remove the loose leaf and bond. A second rim arm puts a square tooth in a side slot so pulling the grip meets a shoulder. Both arms start on the bed and bend in the layer plane. Shorten the tail and put the thumb rib over the shank. [C] One loose part per site. [E] The trade is a narrow grip and a more involved first fit.

## Layout and costs

[C] In the parts.py frame the stamp ends at x=0. The lip ends at 0.35 clearance + 2 wall + 5 lip = 7.35. The nose goes from -2.10 to +1.50. A 3.20 shank rides at z=1.56 under a 3.48 wide bridge with ceiling z=3.24. The roof ends at x=4.20 to keep the nose covered when open. This requires a new window. The pad starts at 4.75 for stop clearance, rises to 6.20 below the 8 wall and is 1.35 wide beside the slot.

[C] Each site uses 20 along the rim including the arm slots. Beyond the lip the fixed guard takes 2.25. The shut tail uses 1.60 (0.75 to the outer slot face and 0.85 of solid shoulder). Add 3.60 for travel and 0.30 for stop error to reach 5.50 open at worst, 5.20 nominal. No piece projects below the pressing face.

## Assembly and capture

[A] Spread the square arm 1.25 and the pointed arm 0.50 away from the track. Slide the flat bolt nose first from outside to the open stop. Release the square tooth into the side slot then let the follower touch the tail. See the [bench sheet](TEST_SHEET_25.md). The tooth has no withdrawal ramp. Reversing assembly requires moving the tooth sideways by hand.

[C] The slot runs from 3.45 to 8.10 around a tooth from 7.05 to 8.10. Its solid ends stop both directions. A post backs the tooth after 0.30 outward movement. At either end the window blocks lift and side translation and the floor blocks downward motion. Even with 0.51 lift the bolt top is at 3.39 below the 5 high tooth. At maximum play the tooth still catches the shoulder. These are rigid translation checks. Prying, yaw, arm rotation under pull and failure loads need bench tests.

## Evidence

Run `python -B cad/lock6_check.py` here with CadQuery. [Calculated results and estimates](data/lock6.json). [C] Both source solids valid and both STL meshes closed single volumes. Zero common volume during spread, insertion, seating, 27 slide samples, home and open stamp release. Forced stamp lift or drop of 0.85 gives at least 2.476 cubic mm interference shut or 0.30 off shut. Driving 0.30 past either stop gives at least 0.245 cubic mm even at the sampled play and lift limits. At both ends forced up, down and side moves give at least 1.636 cubic mm interference.

[A] Independent fit shifts of -0.15, zero and +0.15 per fit. [C] Two groups of 2187 combinations. The first varies both tooth faces, both shoulders, pocket depth, wall and cam registration. The second varies total play, stamp alignment, vertical registration, roof gap, tooth reach, preload and rise. Use the longest ramp and smallest rise for drop. This is an analytical envelope around nominal CAD, with parallel sliding and a seated bolt for feel.

| Minimum [C] | mm |
|---|---:|
| Delivered travel / pad clearance | 3.00 / 0.10 |
| Open setback from bore / nose under roof | 0.70 / 2.25 |
| Locked bite / pocket depth left | 1.65 / 0.45 |
| Track play / roof | 0.13 / 0.21 |
| Stamp side / below / above | 0.32 / 0.26 / 0.27 |
| Stop overlap / slot clearance | 0.47 / 0.65 |
| Tail past follower centre / preload / drop | 0.05 / 0.09 / 0.4845 |

[A] PETG modulus 1500 MPa for comparison only. Nominal beam thicknesses and effective spans to head centres. [C] A 0.32 flat follower crosses a 0.72 hill on 1.25 ramps. At worst the usable ramp distance is 1.80 - 0.30 - 0.15 - 0.16 = 1.19. Drop is 0.57 times 1.19 / 1.40. Push through the short flat at the crest.

[E] With width 5, thickness 0.68 and length 7.65, cantilever stiffness Ebt^3/(4L^3) is 1.32 N/mm. At the weak corner the 0.66 peak bend times stiffness times slope 0.57/1.40 gives about 0.35 N peak thumb force before friction and about 0.64 N change in normal force on descent. This could be a light click. Peak strain 1.5td/L^2 is 2.95% including full side float at 1.69 bend. The 0.72 gate over 6.775 reaches about 2.94% during nominal assembly. Little reserve. Actual line width, rigid head length, root concentration, friction, creep and bridge sag may dominate. No tactile or strength qualification.

[C] Mode `scripts/slice-coupon.ts lock6` places one two-site strip and three bolts with over 6 between bounding boxes. Node syntax checked. [A] Lead to check A1 PETG HF GFG02 toolpaths, especially thin arms, wall skin at roots, bridge, clear slots and bed adhesion. Test cleaning, snagging and grip before considering a full cutter. No slicing, print or independent verification of this revision yet.

## Claude's review (18 December 2026)

- Re-ran `cad/lock6_check.py` independently: every check passes [C].
- Sliced headless for the A1 in Bambu PETG HF: **success, 18 minutes, 1.36 g, no warnings** [C, Bambu Studio's prediction]. Not printed.
- Good: one loose part per site, no glue, no cover; both springs are upright walls in the rim that bend along the layers; solid stops; the bolt is held by a square tooth in a side slot; 5.2 beyond the rim when open (5.5 at worst).
- Doubts to settle by the owner's test:
  - **The click is light**: about 0.35 N at the worst fit [E], against about 2.6 N for plate 24's slide [E]. It may not hold the bolt where it is put.
  - **Fiddly first fit**: both thin arms must be spread by hand, the holding arm by 1.25 (about 2.9 % strain once [E]).
  - **Small grip**: the thumb pad is 1.35 wide.
  - The springs are thin walls 0.68 and 0.72 wide: two lines of a 0.4 nozzle.
